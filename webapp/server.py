"""Even Keel local server: the web app's static files plus a two-call API that pulls fresh band data.

    E:\\sensorbio\\research\\venv\\Scripts\\python.exe webapp\\server.py [--port 8770] [--host 127.0.0.1]

    GET  /api/health   {"ok":true,"sync":true}
    POST /api/sync     {"ok":true,"took_s":n,"last_rest_reading_ms":n,"nights":n,"new_nights":n,"new_readings":n}
                       or {"ok":false,"error":"a plain sentence"}

A sync pulls the wearer's newest computed data from the Sensor Bio REST API into <data dir>\\data\\live\\<user id>\\,
merges it with the earlier pull under <data dir>\\data\\org (read only: this file never writes there), writes the
union to ...\\live\\<user id>\\merged\\ and rebuilds data\\state.json with build_state.build(). state.json is replaced
in one step, and only when every step before it worked. Responses and log lines never carry the key, the wearer id
or a stack trace. Standard library only, plus this project's own modules. More in API.md.
"""
import argparse
import datetime as dt
import json
import os
import re
import socket
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import unquote, urlsplit

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
STATE = DATA / "state.json"

# Only these file types are served, each with a fixed type (the Windows registry can mislabel .js, which breaks modules).
TYPES = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".txt": "text/plain; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json", ".map": "application/json", ".webmanifest": "application/manifest+json",
    ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf",
    ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".webp": "image/webp", ".avif": "image/avif", ".gif": "image/gif", ".ico": "image/x-icon",
}

PULL_DAYS = 4            # how far back every sync looks, so late rows are picked up
MAX_BACK_DAYS = 30       # never look further back than this, however old the earlier pull is
DAY_MS, SIX_HOURS_MS = 86_400_000, 6 * 60 * 60 * 1000
CONNECT_S, READ_S = 8.0, 20.0   # per network call
PULL_BUDGET_S = 90.0            # for all network calls of one sync together
RETRY_STATUS = (429, 500, 502, 503, 504)
MAX_PAGES = 400                 # pages hold 50 rows at most, so this is far beyond 30 days of readings

MSG_BUSY = "A sync is already running."
MSG_TOOLS = "This server was started without the tools a sync needs, so it cannot sync."
MSG_SETUP = "The Sensor Bio key or the wearer id is not set up on this laptop."
MSG_NO_HISTORY = "This laptop does not hold the wearer's earlier band data, so there is nothing to add a sync to."
MSG_OFFLINE = "Could not reach the Sensor Bio API. Check the internet connection and try again."
MSG_SLOW = "The Sensor Bio API took too long to answer. Try again in a moment."
MSG_UNREADABLE = "The Sensor Bio API sent an answer this app could not read. Try again in a moment."
MSG_BUILD = "The new data arrived, but the app's data file could not be rebuilt, so the earlier one was kept."
MSG_SAVE = "The new data arrived, but it could not be saved on this laptop, so the earlier data was kept."
MSG_GENERIC = "The sync stopped for an unexpected reason, so the earlier data was kept."

SYNC_LOCK = threading.Lock()    # one sync at a time
BUILD_LOCK = threading.Lock()   # one build at a time (a sync waits for the start-up warm-up to finish)
STATE_LOCK = threading.Lock()   # reading data\*.json for a browser against replacing state.json

PIPE = None                     # the project's own modules and the wearer's folders, once loaded
UNAVAILABLE = MSG_TOOLS         # why PIPE is None
_SECRETS = []                   # strings that must never reach a log line or a response


def _scrub(text):
    for secret in _SECRETS:
        text = text.replace(secret, "[hidden]")
    return text


def log(message):
    print(time.strftime("[%H:%M:%S] ") + _scrub(message), flush=True)


class SyncProblem(Exception):
    """A failed sync: a sentence that is safe to read aloud, and a note that is safe to log (no ids, no key)."""

    def __init__(self, sentence, note=""):
        super().__init__(sentence)
        self.sentence, self.note = sentence, note


# ---------- the project's own modules --------------------------------------------------------------------------
def _memo(fn):
    """Cache a pure function of one list of beat intervals: the same intervals always give the same number."""
    cache = {}

    def cached(rr_ms):
        key = tuple(rr_ms)
        if key not in cache:
            cache[key] = fn(rr_ms)
        return cache[key]
    return cached


class _Features:
    """build_state's view of the feature package with one slow pure function cached. The package is untouched."""

    def __init__(self, real, **cached):
        self.__dict__.update(cached, _real=real)

    def __getattr__(self, name):
        return getattr(self._real, name)


def load_pipeline():
    """Import the builder and the API client and find the wearer's folders.
    Returns (pipeline, None, None), or (None, a sentence for the app, a note for the console)."""
    try:
        sys.path.insert(0, str(HERE))
        import build_state            # first: it sets the data folder default, then imports engine and the features
        import sensorbio_client as client
        import twin_common
    except (Exception, SystemExit) as e:
        return None, MSG_TOOLS, f"import failed: {type(e).__name__}"
    try:
        probe = client.SensorBio()    # reads the key and the wearer id the way every other script here does
        uid = probe.user_id
        probe.http.close()
    except (Exception, SystemExit) as e:
        return None, MSG_SETUP, f"client could not start: {type(e).__name__}"
    if not uid:
        return None, MSG_SETUP, "no wearer id"
    safe = re.sub(r"[^A-Za-z0-9_-]", "_", uid)
    _SECRETS[:] = sorted({s for s in [uid, safe, *(os.environ.get(k, "").strip() for k in (
        "SENSORBIO_API_KEY", "SENSORBIO_ACCESS_TOKEN", "SENSORBIO_SDK_KEY"))] if len(s) >= 6}, key=len, reverse=True)
    org = build_state.engine.org_folders().get(uid)
    if not org or not build_state.engine.raw_files_by_user().get(uid):
        return None, MSG_NO_HISTORY, "no earlier pull or no raw export for the wearer"

    # A build spends nearly all its time scoring each raw reading for breathing rate and rhythm. Both scores depend on
    # the reading's intervals alone, and a sync brings no new raw readings, so remembering them changes no number and
    # turns a 20-second rebuild into a 2-second one.
    build_state.sb = _Features(build_state.sb, breath_rate=_memo(build_state.sb.breath_rate))
    build_state.rhythm_score_learned = _memo(build_state.rhythm_score_learned)

    live_root = (client.DATA_ROOT / "data" / "live").resolve()
    return SimpleNamespace(build_state=build_state, client=client, twin=twin_common, uid=uid, org=Path(org),
                           live_root=live_root, live=live_root / safe), None, None


def warm_up(pipe):
    """Build once from the earlier pull so the per-reading scores are remembered before the first sync. Writes nothing."""
    t0 = time.monotonic()
    try:
        with BUILD_LOCK:
            pipe.build_state.build(pipe.uid, None)
        log(f"warm-up done in {time.monotonic() - t0:.0f} s: the next sync rebuilds quickly")
    except (Exception, SystemExit) as e:
        log(f"warm-up skipped ({type(e).__name__}): the first sync will take about 20 s longer")


# ---------- pulling --------------------------------------------------------------------------------------------
def _explain(e, path):
    """(sentence, log note) for a failed API call. Never uses the exception's own text, which can hold the wearer id."""
    status = getattr(e, "status", None)
    kinds = {c.__name__ for c in type(e).__mro__}
    if isinstance(status, int):
        note = f"{path}: HTTP {status}"
        if status == 401:
            return "The Sensor Bio API did not accept the key on this laptop.", note
        if status == 403:
            return "The Sensor Bio API refused access to this wearer's data.", note
        if status == 429:
            return "The Sensor Bio API asked us to slow down. Wait a minute and try again.", note
        if status == 464:
            return "This network blocks the kind of connection the Sensor Bio API needs. Try another network.", note
        if status >= 500:
            return "The Sensor Bio API had a problem on its side. Try again in a moment.", note
        return f"The Sensor Bio API answered with an error (HTTP {status}).", note
    note = f"{path}: {type(e).__name__}"
    if isinstance(e, SystemExit):
        return MSG_SETUP, note
    if "TimeoutException" in kinds or isinstance(e, TimeoutError):
        return MSG_SLOW, note
    if "TransportError" in kinds or isinstance(e, OSError):
        return MSG_OFFLINE, note
    if isinstance(e, ValueError):
        return MSG_UNREADABLE, note
    return MSG_GENERIC, note


class Pull:
    """One sync's network calls: the same endpoints and paging as pull_org.py, for the wearer only, with time limits."""

    def __init__(self, pipe):
        self.pipe = pipe
        self.deadline = time.monotonic() + PULL_BUDGET_S
        self.stop = threading.Event()
        self.tripped = set()   # optional endpoints that failed once in this sync and are not asked again
        self.calls = 0

    def client(self):
        try:
            sb = self.pipe.client.SensorBio()
        except (Exception, SystemExit) as e:
            raise SyncProblem(MSG_SETUP, f"client could not start: {type(e).__name__}") from None
        sb.user_id = self.pipe.uid
        sb.http.timeout = (CONNECT_S, READ_S, READ_S, CONNECT_S)   # connect, read, write, pool
        return sb

    def get(self, sb, path, required=True, tries=3, none_on=(), **params):
        """One GET. Required calls retry on throttling, server errors and network hiccups, then fail the sync.
        Optional calls are tried once; a failure skips that endpoint for the rest of the sync and returns None."""
        if not required and path in self.tripped:
            return None
        for attempt in range(tries if required else 1):
            if self.stop.is_set():
                raise SyncProblem(MSG_GENERIC, "stopped because another call failed")
            if time.monotonic() > self.deadline:
                raise SyncProblem(MSG_SLOW, f"{path}: the pull went over {PULL_BUDGET_S:.0f} s")
            self.calls += 1
            try:
                return sb.get(path, **params)
            except (Exception, SystemExit) as e:
                status = getattr(e, "status", None)
                if status in none_on:
                    return None
                again = status in RETRY_STATUS or (status is None and not isinstance(e, SystemExit))
                if required and again and attempt + 1 < tries:
                    self.stop.wait(1.5 * (attempt + 1))
                    continue
                if required:
                    raise SyncProblem(*_explain(e, path)) from None
                self.tripped.add(path)
                return None
        return None

    def stream(self, sb, path, since_ms, limit=500, required=True):
        """Every row after since_ms from a watermark endpoint (pages hold at most 50 rows whatever limit says)."""
        rows, last = [], int(since_ms)
        for _ in range(MAX_PAGES):
            body = self.get(sb, path, required, **{"last-timestamp": last, "limit": limit})
            page = (body.get("data") if isinstance(body, dict) else None) or []
            if not page:
                break
            rows.extend(page)
            stamps = [r.get("timestamp") for r in page if isinstance(r, dict)]
            stamps = [s for s in stamps if isinstance(s, (int, float))]
            if not stamps or int(max(stamps)) <= last:
                break
            last = int(max(stamps))
        return rows

    def nights(self, sb, dates):
        sleep, sleep_day, scores = {}, {}, {}
        for d in dates:
            s = self.get(sb, "/v1/sleep", none_on=(400, 404), date=d)
            if isinstance(s, dict) and s.get("data"):
                sleep[d] = s["data"]
                detail = self.get(sb, "/v1/sleep/details/day", required=False, date=d)
                if detail:
                    sleep_day[d] = detail
            score = self.get(sb, "/v1/scores", required=False, date=d)
            if score:
                scores[d] = score
        return {"sleep": sleep, "sleep_day": sleep_day, "scores": scores}

    def movement(self, sb, since_ms, now_ms):
        points, start = [], int(since_ms)
        while start < now_ms:
            end = min(start + SIX_HOURS_MS, now_ms - 60_000)
            if end <= start:
                break
            body = self.get(sb, "/v1/timeseries/activity-normalized", required=False,
                            start_timestamp_ms=start, end_timestamp_ms=end)
            points.extend((body.get("data") if isinstance(body, dict) else None) or [])
            start = end
        return {"activity_ts": points}

    def run(self, since, dates, now_ms):
        """Everything one sync needs, as {file stem: value}. Needs sleep, biometrics and steps; the rest is optional."""
        def with_client(job):
            sb = self.client()
            try:
                return job(sb)
            finally:
                sb.http.close()

        # one quick call first: with no network or a bad key this fails in seconds with the right sentence
        out = {"device_info": with_client(lambda sb: self.get(sb, "/v1/device-info", tries=1)) or {}}
        half = (len(dates) + 1) // 2
        jobs = [
            lambda sb: {"biometrics": self.stream(sb, "/v1/biometrics", since["biometrics"])},
            lambda sb: {"steps": self.stream(sb, "/v1/steps", since["steps"]),
                        "activities": self.stream(sb, "/v1/activities", since["activities"], 50, required=False)},
            lambda sb: self.nights(sb, dates[:half]),
            lambda sb: self.nights(sb, dates[half:]),
            lambda sb: self.movement(sb, since["activity_ts"], now_ms),
        ]
        failure = None
        with ThreadPoolExecutor(max_workers=len(jobs), thread_name_prefix="pull") as pool:
            for done in as_completed([pool.submit(with_client, job) for job in jobs]):
                try:
                    for name, value in done.result().items():
                        if isinstance(value, dict) and isinstance(out.get(name), dict):
                            out[name].update(value)
                        else:
                            out[name] = value
                except (Exception, SystemExit) as e:
                    self.stop.set()
                    failure = failure or e
        if failure:
            raise failure
        return out


# ---------- merging and rebuilding -----------------------------------------------------------------------------
def _read_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _by_date(old, new, cutoff):
    """The rule twin_common.merge_raw uses for sleep: dates up to the cutoff from the earlier pull, later ones new."""
    out = {}
    for k in sorted(set(old) | set(new)):
        out[k] = (old.get(k) or new.get(k)) if k <= cutoff else (new.get(k) or old.get(k))
    return out


def _put(pipe, folder, files):
    """Write {file name: value} into a folder under the live root, each file replaced in one step."""
    folder = Path(folder).resolve()
    if pipe.live_root != folder and pipe.live_root not in folder.parents:
        raise SyncProblem(MSG_SAVE, "refused to write outside the live folder")
    folder.mkdir(parents=True, exist_ok=True)
    for name, value in files.items():
        tmp = folder / (name + ".tmp")
        tmp.write_text(value if isinstance(value, str) else json.dumps(value), encoding="utf-8")
        os.replace(tmp, folder / name)


def _lost_key(old, new, at=""):
    """The first key the earlier state has and the new one lacks (walking dicts, not lists), or None."""
    if not isinstance(old, dict):
        return None
    if not isinstance(new, dict):
        return at or "(whole file)"
    for k, v in old.items():
        here = f"{at}.{k}" if at else str(k)
        if k not in new:
            return here
        lost = _lost_key(v, new[k], here)
        if lost:
            return lost
    return None


def _replace_state(text):
    tmp = STATE.with_name("state.sync.tmp")
    try:
        tmp.write_text(text, encoding="utf-8")
        for attempt in range(30):   # on Windows the swap fails while another program holds the file open
            try:
                with STATE_LOCK:
                    os.replace(tmp, STATE)
                return
            except PermissionError:
                if attempt == 29:
                    raise
                time.sleep(0.1)
    except OSError as e:
        try:
            tmp.unlink()
        except OSError:
            pass
        raise SyncProblem(MSG_SAVE, f"state.json: {type(e).__name__}") from None


def sync(pipe):
    """Pull, merge, rebuild, swap. Returns the success JSON; raises SyncProblem with state.json untouched otherwise."""
    t0 = time.monotonic()
    twin = pipe.twin
    old = twin.load_raw(pipe.org)
    old_more = {name: _read_json(pipe.org / f"{name}.json", {}) for name in ("sleep_day", "scores", "device_info")}

    # how far back to ask: PULL_DAYS, or back to where the earlier pull stops if that is further, so no gap can open
    now_ms, today = int(time.time() * 1000), dt.date.today()
    since = {}
    for name, key in (("biometrics", "timestamp"), ("steps", "timestamp"), ("activities", "timestamp"),
                      ("activity_ts", "timestamp_ms")):
        stamps = [r[key] for r in old[name] if isinstance(r, dict) and isinstance(r.get(key), (int, float))]
        since[name] = max(min([now_ms - PULL_DAYS * DAY_MS] + ([int(max(stamps))] if stamps else [])),
                          now_ms - MAX_BACK_DAYS * DAY_MS)
    cutoff = max(old["sleep"], default="")   # nights the earlier pull holds stay exactly as they were
    first = today - dt.timedelta(days=PULL_DAYS)
    try:
        first = min(first, dt.date.fromisoformat(cutoff) + dt.timedelta(days=1))
    except ValueError:
        pass
    first = max(first, today - dt.timedelta(days=MAX_BACK_DAYS))
    dates = [(first + dt.timedelta(days=i)).isoformat() for i in range((today - first).days + 1)]

    pull = Pull(pipe)
    new = pull.run(since, dates, now_ms)
    t_pull = time.monotonic()

    streams = ("sleep", "steps", "activities", "activity_ts", "biometrics")
    merged = twin.merge_raw(old, {name: new[name] for name in streams}, cutoff)
    merged["sleep_day"] = _by_date(old_more["sleep_day"], new["sleep_day"], cutoff)
    merged["scores"] = _by_date(old_more["scores"], new["scores"], cutoff)
    merged["device_info"] = new["device_info"] or old_more["device_info"]
    try:
        for folder, data in ((pipe.live, new), (pipe.live / "merged", merged)):
            _put(pipe, folder, {**{f"{name}.json": value for name, value in data.items()}, "user_id.txt": pipe.uid})
    except OSError as e:
        raise SyncProblem(MSG_SAVE, f"live folder: {type(e).__name__}") from None

    before = _read_json(STATE, None)
    try:
        with BUILD_LOCK:
            state = pipe.build_state.build(pipe.uid, computed=str(pipe.live / "merged"))
        text = json.dumps(state, separators=(",", ":"), allow_nan=False)
    except (Exception, SystemExit) as e:
        raise SyncProblem(MSG_BUILD, f"build: {type(e).__name__}") from None
    lost = _lost_key(before, state)
    if lost:
        raise SyncProblem(MSG_BUILD, f"the rebuilt state would lose the key {lost}")
    _replace_state(text)

    seen = {n.get("date") for n in (before or {}).get("nights") or [] if isinstance(n, dict)}
    rest_before = (((before or {}).get("meta") or {}).get("sources") or {}).get("rest_readings") or 0
    done = time.monotonic()
    log(f"sync: {pull.calls} API calls in {t_pull - t0:.1f} s, merge and rebuild in {done - t_pull:.1f} s"
        + (f", skipped {', '.join(sorted(pull.tripped))}" if pull.tripped else ""))
    return {"ok": True, "took_s": round(done - t0, 1),
            "last_rest_reading_ms": state["meta"]["last_rest_reading_ms"],
            "nights": len(state["nights"]),
            "new_nights": sum(1 for n in state["nights"] if n["date"] not in seen),
            "new_readings": max(0, state["meta"]["sources"]["rest_readings"] - rest_before)}


def run_sync():
    """One sync, or the reason there was none, as the JSON the app expects. Never raises."""
    if PIPE is None:
        return {"ok": False, "error": UNAVAILABLE}
    if not SYNC_LOCK.acquire(blocking=False):
        return {"ok": False, "error": MSG_BUSY}
    try:
        out = sync(PIPE)
        log(f"sync ok in {out['took_s']} s: {out['new_nights']} new nights, {out['new_readings']} new readings")
        return out
    except SyncProblem as e:
        log(f"sync failed: {e.sentence} ({e.note})")
        return {"ok": False, "error": e.sentence}
    except (Exception, SystemExit) as e:
        log(f"sync failed: unexpected {type(e).__name__}")
        return {"ok": False, "error": MSG_GENERIC}
    finally:
        SYNC_LOCK.release()


# ---------- HTTP -----------------------------------------------------------------------------------------------
def _target(url_path):
    """The file a URL path names inside the app folder, or None. Folders mean their index.html; no listings."""
    parts = [p for p in unquote(url_path).split("/") if p]
    if any(p.startswith(".") or "\\" in p or ":" in p for p in parts):
        return None
    target = HERE.joinpath(*parts)
    if not parts or url_path.endswith("/"):
        target = target / "index.html"
    return target if target.suffix.lower() in TYPES and target.is_file() else None


class Handler(BaseHTTPRequestHandler):
    def version_string(self):
        return "EvenKeel"

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/health":
            self._json(200, {"ok": True, "sync": PIPE is not None})
        elif path == "/api/sync":
            self._json(405, {"ok": False, "error": "A sync has to be asked for with POST."}, Allow="POST")
        elif path.startswith("/api/"):
            self._json(404, {"ok": False, "error": "This server has no such API call."})
        else:
            self._static(path, body=True)

    def do_HEAD(self):
        self._static(urlsplit(self.path).path, body=False)

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length > 65536:
            self.close_connection = True
            return self._json(413, {"ok": False, "error": "That request is too large."})
        if length > 0:
            self.rfile.read(length)   # nothing in the body is used
        if urlsplit(self.path).path != "/api/sync":
            return self._json(404, {"ok": False, "error": "This server has no such API call."})
        origin = self.headers.get("Origin")
        if origin and urlsplit(origin).netloc.lower() != (self.headers.get("Host") or "").lower():
            return self._json(403, {"ok": False, "error": "A sync can only be started from this app."})
        self._json(200, run_sync())

    def _static(self, path, body):
        try:
            target = _target(path)
            if target is None:
                return self._send(404, "text/plain; charset=utf-8", b"Not found\n", body, **{"Cache-Control": "no-store"})
            if target.suffix.lower() == ".json" and DATA in target.parents:
                with STATE_LOCK:   # the wearer's data: read in one go and never cached
                    content = target.read_bytes()
                return self._send(200, TYPES[".json"], content, body, **{"Cache-Control": "no-store"})
            info = target.stat()
            etag = f'"{info.st_mtime_ns:x}-{info.st_size:x}"'
            headers = {"Cache-Control": "no-cache", "ETag": etag}   # always re-check, so an edit shows on reload
            if self.headers.get("If-None-Match") == etag:
                return self._send(304, None, b"", False, **headers)
            self._send(200, TYPES[target.suffix.lower()], target.read_bytes(), body, **headers)
        except (OSError, ValueError):
            self._send(404, "text/plain; charset=utf-8", b"Not found\n", body, **{"Cache-Control": "no-store"})

    def _json(self, code, value, **headers):
        content = _scrub(json.dumps(value, separators=(",", ":"))).encode("utf-8")
        self._send(code, TYPES[".json"], content, True, **{"Cache-Control": "no-store", **headers})

    def _send(self, code, ctype, content, body, **headers):
        try:
            self.send_response(code)
            if ctype:
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(content)))
            self.send_header("X-Content-Type-Options", "nosniff")
            for name, value in headers.items():
                self.send_header(name, value)
            self.end_headers()
            if body:
                self.wfile.write(content)
        except OSError:
            self.close_connection = True   # the browser went away; nothing to do

    def log_request(self, code="-", size="-"):
        code = getattr(code, "value", code)
        path = urlsplit(getattr(self, "path", "")).path
        if path.startswith("/api/") or (isinstance(code, int) and code >= 400):
            log(f"{self.address_string()} {self.command} {path} -> {code}")

    def log_message(self, fmt, *args):   # errors from the base class; query strings and control characters removed
        text = re.sub(r"[\x00-\x1f\x7f-\x9f]", "?", fmt % args)
        log(f"{self.address_string()} " + re.sub(r"\?\S*", "?...", text))


class Server(ThreadingHTTPServer):
    daemon_threads = True
    # On Windows the usual "reuse address" switch would let this server and one already on the port both listen,
    # with requests landing on either. Ask for the port exclusively there, so a clash is an error at start-up.
    allow_reuse_address = os.name != "nt"

    def server_bind(self):
        if os.name == "nt":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

    def handle_error(self, request, client_address):
        log(f"request dropped ({type(sys.exc_info()[1]).__name__})")


def main():
    global PIPE, UNAVAILABLE
    ap = argparse.ArgumentParser(description="Serve the Even Keel web app and its sync API.")
    ap.add_argument("--port", type=int, default=8770)
    ap.add_argument("--host", default="127.0.0.1",
                    help="address to listen on; 0.0.0.0 lets a phone on the same wifi open the app, and shows the "
                         "wearer's data to everyone else on that network too")
    args = ap.parse_args()

    PIPE, why, note = load_pipeline()
    UNAVAILABLE = why or MSG_TOOLS
    try:
        httpd = Server((args.host, args.port), Handler)
    except OSError:
        print(f"Port {args.port} on {args.host} is in use or not available. Stop the other server or pass --port.")
        return 1
    shown = "127.0.0.1" if args.host in ("0.0.0.0", "") else args.host
    print(f"Even Keel is at http://{shown}:{args.port}/   (Ctrl+C stops it)", flush=True)
    if args.host in ("0.0.0.0", ""):
        try:
            lan = sorted({a for a in socket.gethostbyname_ex(socket.gethostname())[2] if not a.startswith("127.")})
        except OSError:
            lan = []
        for a in lan:
            print(f"  on the same wifi: http://{a}:{args.port}/")
        print("  Listening on every network: anyone on this wifi can open the app and see the wearer's data.", flush=True)
    if PIPE:
        log("sync is available (POST /api/sync)")
        threading.Thread(target=warm_up, args=(PIPE,), name="warm-up", daemon=True).start()
    else:
        log(f"sync is NOT available: {UNAVAILABLE} ({note})")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
