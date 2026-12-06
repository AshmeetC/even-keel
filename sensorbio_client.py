"""Minimal Sensor Bio REST client (https://developers.sensorbio.com).

Auth comes from .env (or the environment):
  SENSORBIO_API_KEY       organization API key  -> "Authorization: APIKey ..."
  SENSORBIO_ACCESS_TOKEN  OAuth2 access token   -> "Authorization: Bearer ..."
  SENSORBIO_USER_ID       user whose data to read (API-key auth only)

The API only speaks HTTP/2 (HTTP/1.x returns status 464), hence httpx[http2].
"""
from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import httpx

ROOT = Path(__file__).resolve().parent
SIX_HOURS_MS = 6 * 60 * 60 * 1000


def load_env(path: Path = ROOT / ".env") -> None:
    """Load KEY=VALUE lines from .env without overriding real env vars."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


load_env()
# Where data/, raw/ and out/ live. SENSORBIO_DATA_DIR in .env moves them off this drive.
DATA_ROOT = Path(os.environ.get("SENSORBIO_DATA_DIR", "").strip() or ROOT)


class SensorBioError(RuntimeError):
    def __init__(self, status: int, path: str, body: str):
        self.status, self.path, self.body = status, path, body
        hint = ""
        if status == 464:
            hint = " (request went out over HTTP/1.x; a proxy may be downgrading HTTP/2)"
        elif status == 401:
            hint = " (credential rejected: check the key/token in .env)"
        elif status == 403:
            hint = " (user_id is outside this key's organization, or the feature is not enabled)"
        super().__init__(f"HTTP {status} on {path}{hint}: {body[:300]}")


class SensorBio:
    def __init__(self, base_url: str | None = None):
        load_env()
        self.base_url = (base_url or os.environ.get("SENSORBIO_BASE_URL")
                         or "https://api.sensorbio.com").rstrip("/")
        api_key = os.environ.get("SENSORBIO_API_KEY", "").strip()
        token = os.environ.get("SENSORBIO_ACCESS_TOKEN", "").strip()
        if api_key:
            auth, self.mode = f"APIKey {api_key}", "apikey"
        elif token:
            auth, self.mode = f"Bearer {token}", "oauth"
        else:
            raise SystemExit(
                "No credentials found. Copy .env.example to .env and set "
                "SENSORBIO_API_KEY (see README.md, step 1)."
            )
        self.user_id = os.environ.get("SENSORBIO_USER_ID", "").strip() or None
        self.http = httpx.Client(http2=True, timeout=60,
                                 headers={"Authorization": auth})

    # ---- plumbing -------------------------------------------------------
    def get(self, path: str, user: bool = True, **params):
        """GET returning parsed JSON, or None when the API reports no data (204)."""
        params = {k: v for k, v in params.items() if v is not None}
        if user and self.mode == "apikey":
            if not self.user_id:
                raise SystemExit("Set SENSORBIO_USER_ID in .env "
                                 "(run: python check_setup.py to list user ids).")
            params.setdefault("user_id", self.user_id)
        res = self.http.get(self.base_url + path, params=params)
        if res.status_code == 204 or not res.content:
            if res.status_code < 300:
                return None
        if res.status_code >= 300:
            raise SensorBioError(res.status_code, path, res.text)
        return res.json()

    def paged(self, path: str, since_ms: int = 0, limit: int = 500, max_pages: int = 2000):
        """Yield records from a last-timestamp/limit watermark endpoint."""
        last = since_ms
        for _ in range(max_pages):
            body = self.get(path, **{"last-timestamp": last, "limit": limit})
            rows = (body or {}).get("data") or []
            if not rows:
                return
            yield from rows
            nxt = ((body.get("links") or {}).get("next")
                   if isinstance(body.get("links"), dict) else None)
            new_last = None
            if nxt:
                new_last = (parse_qs(urlparse(nxt).query).get("last-timestamp") or [None])[0]
            if new_last is None:
                stamps = [r.get("timestamp") for r in rows if isinstance(r, dict)]
                stamps = [s for s in stamps if isinstance(s, (int, float))]
                new_last = max(stamps) if stamps else None
            if new_last is None or int(new_last) <= int(last):
                return
            last = int(new_last)

    # ---- organization (API key only) -----------------------------------
    def org_user_ids(self):
        return self.get("/v1/organizations/users/ids", user=False)

    def org_users(self, page: int = 1, items_per_page: int = 50, q: str | None = None):
        return self.get("/v1/organizations/users", user=False,
                        page=page, items_per_page=items_per_page, q=q)

    # ---- per-user data --------------------------------------------------
    def user(self):
        return self.get("/v1/user")

    def device_info(self):
        return self.get("/v1/device-info")

    def biometrics(self, since_ms: int = 0):
        return list(self.paged("/v1/biometrics", since_ms))

    def steps(self, since_ms: int = 0):
        return list(self.paged("/v1/steps", since_ms))

    def activities(self, since_ms: int = 0):
        return list(self.paged("/v1/activities", since_ms, limit=50))

    def sleep(self, date: str):
        return self.get("/v1/sleep", date=date)

    def sleep_day(self, date: str):
        return self.get("/v1/sleep/details/day", date=date)

    def scores(self, date: str):
        return self.get("/v1/scores", date=date)

    def recovery(self, date: str, granularity: str = "day"):
        return self.get("/v1/scores/recovery/details", date=date, granularity=granularity)

    def step_details(self, date: str, granularity: str = "day"):
        return self.get("/v1/step/details", date=date, granularity=granularity)

    def calorie_details(self, date: str, granularity: str = "day"):
        return self.get("/v1/calorie/details", date=date, granularity=granularity)

    def timeseries(self, start_ms: int, end_ms: int, metric: str | None = None):
        """High-frequency HR / HRV / SpO2 / resp rate / IBI stream.

        metric: heart_rate | hrv | spo2 | resp_rate | ibi (None = all).
        The API allows 6 hours per call, so longer ranges are chunked here.
        NOTE: the docs mark this endpoint deprecated with API access ending
        30 Sep 2026, so it may already be switched off.
        """
        out, start = [], start_ms
        while start < end_ms:
            end = min(start + SIX_HOURS_MS, end_ms)
            body = self.get("/v1/timeseries/biometrics/cm", start_timestamp_ms=start,
                            end_timestamp_ms=end, metric_filter=metric)
            if isinstance(body, dict):
                rows = body.get("data")
                out.extend(rows if isinstance(rows, list) else [body])
            elif isinstance(body, list):
                out.extend(body)
            start = end
        return out
