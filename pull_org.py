"""Pull computed data for every user in the organization into data/org/.

    python pull_org.py                      # last 17 days, every user
    python pull_org.py --days 10 --workers 4
    python pull_org.py --users <id> <id>    # only these user ids

One folder per user, named by a running number plus the user id. Names and
emails are never requested or written: files hold user ids only.
Writes data/org/coverage.csv with one row per user saying how much data exists.
"""
import argparse
import csv
import datetime as dt
import json
import re
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from sensorbio_client import DATA_ROOT, SIX_HOURS_MS, SensorBio, SensorBioError

OUT = DATA_ROOT / "data" / "org"
_local = threading.local()


def client() -> SensorBio:
    if not hasattr(_local, "sb"):
        _local.sb = SensorBio()
    return _local.sb


def call(sb: SensorBio, path: str, errors: list, **params):
    """GET with a few retries on throttling / server errors. Returns None on failure."""
    for attempt in range(4):
        try:
            return sb.get(path, **params)
        except SensorBioError as e:
            if e.status in (429, 500, 502, 503, 504) and attempt < 3:
                time.sleep(2 * (attempt + 1))
                continue
            errors.append(f"{path} {e.status}")
            return None
        except Exception as e:  # network hiccup
            if attempt < 3:
                time.sleep(2 * (attempt + 1))
                continue
            errors.append(f"{path} {type(e).__name__}")
            return None


def paged(sb: SensorBio, path: str, since_ms: int, errors: list, limit: int = 500):
    rows, last = [], since_ms
    for _ in range(5000):
        body = call(sb, path, errors, **{"last-timestamp": last, "limit": limit})
        page = (body or {}).get("data") or []
        if not page:
            break
        rows.extend(page)
        stamps = [r.get("timestamp") for r in page if isinstance(r, dict)]
        stamps = [s for s in stamps if isinstance(s, (int, float))]
        if not stamps or int(max(stamps)) <= int(last):
            break
        last = int(max(stamps))
    return rows


def local_day(ts_ms: int, tz_mins: int) -> str:
    return time.strftime("%Y-%m-%d", time.gmtime((ts_ms + (tz_mins or 0) * 60000) / 1000))


def pull_user(idx: int, uid: str, since_ms: int, now_ms: int, dates: list, with_activity: bool) -> dict:
    sb = client()
    sb.user_id = uid
    errors: list = []
    folder = OUT / f"{idx:02d}_{re.sub(r'[^A-Za-z0-9_-]', '_', uid)}"
    folder.mkdir(parents=True, exist_ok=True)

    def save(name, value):
        (folder / f"{name}.json").write_text(json.dumps(value), encoding="utf-8")

    (folder / "user_id.txt").write_text(uid, encoding="utf-8")
    dev = call(sb, "/v1/device-info", errors) or {}
    save("device_info", dev)
    devices = dev.get("devices") or []
    last_upload = max([d.get("last_data_uploaded_at_ts") or 0 for d in devices], default=0)

    bio = paged(sb, "/v1/biometrics", since_ms, errors)
    save("biometrics", bio)
    row = {
        "idx": idx, "user_id": uid,
        "device": ",".join(sorted({str(d.get("type")) for d in devices})),
        "battery": ",".join(str(d.get("battery_percentage")) for d in devices),
        "last_upload_utc": time.strftime("%Y-%m-%d %H:%M", time.gmtime(last_upload / 1000)) if last_upload else "",
        "bio_rows": len(bio),
    }
    if not bio and not last_upload:
        row.update(errors=";".join(sorted(set(errors))))
        return row

    per_day = Counter(local_day(r["timestamp"], r.get("tz_offset_mins", 0)) for r in bio if "timestamp" in r)
    row.update(
        bio_first=min(per_day) if per_day else "", bio_last=max(per_day) if per_day else "",
        days_100plus=sum(1 for v in per_day.values() if v >= 100),
        bio_hrv_rows=sum(1 for r in bio if r.get("hrv")),
        bio_brpm_rows=sum(1 for r in bio if r.get("brpm")),
        bio_spo2_rows=sum(1 for r in bio if r.get("spo2")),
    )

    steps = paged(sb, "/v1/steps", since_ms, errors)
    save("steps", steps)
    acts = paged(sb, "/v1/activities", since_ms, errors, limit=50)
    save("activities", acts)
    names = Counter(a.get("name") for a in acts)
    row.update(step_rows=len(steps), activities=len(acts), spot_checks=names.get("Spot Check", 0))

    sleep, sleep_day, scores = {}, {}, {}
    for d in dates:
        s = call(sb, "/v1/sleep", errors, date=d)
        if (s or {}).get("data"):
            sleep[d] = s["data"]
            sd = call(sb, "/v1/sleep/details/day", errors, date=d)
            if sd:
                sleep_day[d] = sd
        sc = call(sb, "/v1/scores", errors, date=d)
        if sc:
            scores[d] = sc
    save("sleep", sleep)
    save("sleep_day", sleep_day)
    save("scores", scores)
    sess = [x for v in sleep.values() for x in v]
    row.update(
        nights=len(sleep), sleep_sessions=len(sess),
        nights_4h_plus=sum(1 for v in sleep.values()
                           if max(((x.get("end_timestamp", 0) - x.get("start_timestamp", 0)) / 3.6e6 for x in v), default=0) >= 4),
    )

    if with_activity and bio:
        pts, start = [], since_ms
        while start < now_ms:
            end = min(start + SIX_HOURS_MS, now_ms - 60_000)
            if end <= start:
                break
            body = call(sb, "/v1/timeseries/activity-normalized", errors,
                        start_timestamp_ms=start, end_timestamp_ms=end)
            pts.extend((body or {}).get("data") or [])
            start = end
        save("activity_ts", pts)
        row.update(activity_points=len(pts))

    row.update(errors=";".join(sorted(set(errors))))
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--days", type=int, default=17)
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--users", nargs="*")
    ap.add_argument("--no-activity", action="store_true", help="skip the per-minute movement series")
    args = ap.parse_args()

    sb = SensorBio()
    ids = args.users or (sb.get("/v1/organizations/users/ids", user=False) or {}).get("user_ids") or []
    ids = sorted(ids)
    OUT.mkdir(parents=True, exist_ok=True)
    now_ms = int(time.time() * 1000)
    since_ms = now_ms - args.days * 86_400_000
    today = dt.date.today()
    dates = [(today - dt.timedelta(days=i)).isoformat() for i in range(args.days + 1)]
    print(f"{len(ids)} users, {args.days} days, {args.workers} workers", flush=True)

    rows, t0 = [], time.time()

    def job(item):
        idx, uid = item
        try:
            r = pull_user(idx, uid, since_ms, now_ms, dates, not args.no_activity)
        except Exception as e:
            r = {"idx": idx, "user_id": uid, "errors": f"crash {type(e).__name__}: {e}"}
        print(f"  [{idx:02d}] bio={r.get('bio_rows', 0)} nights={r.get('nights', 0)} "
              f"spot={r.get('spot_checks', 0)} err={r.get('errors', '')} ({time.time() - t0:.0f}s)", flush=True)
        return r

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        rows = list(pool.map(job, enumerate(ids, 1)))

    cols = ["idx", "user_id", "device", "battery", "last_upload_utc", "bio_rows", "bio_first", "bio_last",
            "days_100plus", "bio_hrv_rows", "bio_brpm_rows", "bio_spo2_rows", "step_rows", "activities",
            "spot_checks", "nights", "nights_4h_plus", "sleep_sessions", "activity_points", "errors"]
    with open(OUT / "coverage.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    print(f"\nDone in {time.time() - t0:.0f}s. Coverage table: {OUT / 'coverage.csv'}", flush=True)


if __name__ == "__main__":
    main()
