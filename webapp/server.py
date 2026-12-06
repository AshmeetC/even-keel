"""Even Keel local server: the web app's static files plus a two-call API that pulls fresh band data.

    E:\\sensorbio\\research\\venv\\Scripts\\python.exe webapp\\server.py [--port 8770] [--host 127.0.0.1]

    GET  /api/health   {"ok":true,"sync":true}
    POST /api/sync     {"ok":true,"took_s":n,"last_rest_reading_ms":n,"nights":n,"new_nights":n,"new_readings":n}
                       or {"ok":false,"error":"a plain sentence"}

    Live relay (the phone pushes beats during a recording; browsers read them as they arrive; memory only):
    POST /api/live/push      the phone, once a second            GET /api/live/stream   Server-Sent Events
    GET  /api/live/status    who is connected                    GET /api/live/beats    the session so far
    POST /api/live/save      write the session to <live dir>\\<session>.json (and return it as a recording)
    GET  /api/live/sessions  the 20 newest sessions, held in memory or saved (each finished one is saved by itself)

    --host other than loopback (a phone on the wifi): POST /api/sync only from this laptop, live push and save only
    with the token (one is made up and printed if none is given), everything else read-only.

A sync pulls the wearer's newest computed data from the Sensor Bio REST API into <data dir>\\data\\live\\<user id>\\,
merges it with the earlier pull under <data dir>\\data\\org (read only: this file never writes there), writes the
union to ...\\live\\<user id>\\merged\\ and rebuilds data\\state.json with build_state.build(). state.json is replaced
in one step, and only when every step before it worked. Responses and log lines never carry the key, the wearer id
or a stack trace. Standard library only, plus this project's own modules. More in API.md.
"""
import argparse
import collections
import datetime as dt
import hmac
import ipaddress
import json
import math
import os
import queue
import re
import secrets
import socket
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import parse_qs, unquote, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ask_backend  # noqa: E402  POST /api/ask: Ask the receipts (a model writes the words, code checks every figure)

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
STATE = DATA / "state.json"

# Only these file types are served, each with a fixed type (the Windows registry can mislabel .js, which breaks modules).
TYPES = {
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".txt": "text/plain; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json", ".csv": "text/csv; charset=utf-8", ".map": "application/json", ".webmanifest": "application/manifest+json",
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


# ---------- live relay -----------------------------------------------------------------------------------------
LIVE_KEEP_MS = 15 * 60 * 1000       # beats and sessions older than this (by arrival) are forgotten
LIVE_CONNECTED_MS = 5000            # "connected": a push arrived within this long
LIVE_TICK_S = 5.0                   # each stream gets a keep-alive comment and a status event this often
LIVE_MAX_BODY = 256 * 1024
LIVE_DRAIN_MAX = 4 * 1024 * 1024    # an oversized body up to this size is read and dropped, so the 413 arrives
LIVE_MAX_BEATS = 2000               # per push
LIVE_MAX_PPG = 50 * 120             # samples per push
LIVE_QUEUE = 2000                   # events waiting for one browser before it counts as gone
LIVE_SESSION_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
LIVE_DIR = Path(r"E:\sensorbio\out\live")
LIVE_TOKEN = None                   # set with --live-token; pushes must then carry it in X-EK-Token
LIVE_DONE_QUIET_MS = 10_000         # a session with no push for this long counts as finished and is saved
LIVE_SESSIONS_MAX = 20              # GET /api/live/sessions lists at most this many, newest first
LIVE_KINDS = (("ek-breathe-", "breathe"), ("ek-rhythm-", "rhythm"), ("ek-link-", "link"), ("ek-replay-", "replay"),
              ("ek-sim-", "sim"))
SHARED = False                      # listening beyond loopback: sync only from this laptop, token for push and save
LOCAL_ADDRS = {"127.0.0.1", "::1"}  # this laptop's own addresses (filled in at start-up)


class LiveRefused(Exception):
    def __init__(self, code, sentence):
        super().__init__(sentence)
        self.code, self.sentence = code, sentence


def _now_ms():
    return int(time.time() * 1000)


def _bad(sentence):
    raise LiveRefused(400, sentence)


def _is_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


def _opt_num(body, key, lo=None, hi=None):
    v = body.get(key)
    if v is None:
        return None
    if not _is_num(v) or (lo is not None and v < lo) or (hi is not None and v > hi):
        _bad(f'"{key}" has to be a number{"" if lo is None else f" from {lo:g} to {hi:g}"} or null.')
    return v


def _no_constants(name):
    raise ValueError(name)


def parse_push(raw):
    """A push body as checked plain values, or LiveRefused(400) with a sentence saying what is wrong."""
    try:
        body = json.loads(raw.decode("utf-8"), parse_constant=_no_constants)   # NaN and Infinity are refused
    except (UnicodeDecodeError, ValueError, RecursionError):
        _bad("The body is not valid JSON.")
    if not isinstance(body, dict):
        _bad("The body has to be a JSON object.")
    session = body.get("session")
    if not isinstance(session, str) or not LIVE_SESSION_RE.match(session):
        _bad('"session" has to be 1 to 64 letters, digits, "-" or "_".')
    seq = body.get("seq")
    if not isinstance(seq, int) or isinstance(seq, bool) or not 0 <= seq < 2 ** 53:
        _bad('"seq" has to be a whole number, 0 or more.')
    if not _is_num(body.get("t_ms")) or body["t_ms"] <= 0:
        _bad('"t_ms" has to be the phone clock in Unix milliseconds.')
    beats = body.get("beats")
    if not isinstance(beats, list):
        _bad('"beats" has to be a list (it may be empty).')
    if len(beats) > LIVE_MAX_BEATS:
        _bad(f"A push can carry at most {LIVE_MAX_BEATS} beats.")
    clean = []
    for b in beats:
        if not isinstance(b, dict) or not _is_num(b.get("t_ms")) or b["t_ms"] <= 0:
            _bad('Every beat needs "t_ms", Unix milliseconds.')
        rr = b.get("rr_ms")
        if not _is_num(rr) or not 1 <= rr <= 10000:
            _bad('Every beat needs "rr_ms", whole milliseconds from 1 to 10000.')
        clean.append((int(round(b["t_ms"])), int(round(rr))))
    worn = body.get("worn")
    if worn is not None and not isinstance(worn, bool):
        _bad('"worn" has to be true, false or null.')
    simulated = body.get("simulated")
    if simulated is not None and not isinstance(simulated, bool):
        _bad('"simulated" has to be true, false or null.')
    event = body.get("event")
    if event not in (None, "start", "stop"):
        _bad('"event" has to be "start", "stop" or null.')
    ppg = body.get("ppg")
    if ppg is not None:
        if (not isinstance(ppg, dict) or not _is_num(ppg.get("t0_ms")) or not _is_num(ppg.get("hz"))
                or not 0 < ppg["hz"] <= 1000 or not isinstance(ppg.get("green"), list)):
            _bad('"ppg" has to be {"t0_ms":n,"hz":50,"green":[...]} or left out.')
        if len(ppg["green"]) > LIVE_MAX_PPG or not all(_is_num(x) for x in ppg["green"]):
            _bad(f'"ppg.green" has to be at most {LIVE_MAX_PPG} numbers.')
        ppg = {"t0_ms": ppg["t0_ms"], "hz": ppg["hz"], "green": ppg["green"]}
    return {"session": session, "seq": seq, "t_ms": body["t_ms"], "beats": sorted(clean),
            "hr": _opt_num(body, "hr", 0, 400), "snr": _opt_num(body, "snr"), "worn": worn,
            "pacer_bpm": _opt_num(body, "pacer_bpm", 0, 60), "event": event, "ppg": ppg,
            "simulated": simulated is True or is_simulated_id(session)}


def session_kind(sid):
    """breathe, rhythm, link, replay or sim from the phone's id prefix (ek-<kind>-...), else "other"."""
    return next((kind for prefix, kind in LIVE_KINDS if sid.startswith(prefix)), "other")


def is_simulated_id(sid):
    """Ids that only made-up beats use: the stand-in phone's "fake-..." and the phone's debug "ek-sim-..."."""
    return sid.startswith("fake-") or sid.startswith("ek-sim-") or "-sim-" in sid


class _Sub:
    """One open stream: its own queue, so a slow browser never holds up the phone or the other browsers."""

    def __init__(self, ppg):
        self.ppg, self.q, self.gone = ppg, queue.Queue(LIVE_QUEUE), False


def _sse(event, data):
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n".encode("utf-8")


class LiveHub:
    """The last 15 minutes of pushes, in memory. All state behind one lock; the lock is never held while writing."""

    def __init__(self):
        self.lock = threading.Lock()
        self.sessions = collections.OrderedDict()   # id -> dict, oldest first
        self.current = None                         # the newest session id
        self.subs = set()
        self.sent_key = None                        # the (connected, session, stopped) last announced

    # -- reading --
    def _status(self, now):
        s = self.sessions.get(self.current) if self.current else None
        last = s["last_push_ms"] if s else None
        return {"connected": bool(s) and now - last < LIVE_CONNECTED_MS, "session": self.current,
                "last_push_ms": last, "stopped": bool(s and s["stopped"]), "simulated": bool(s and s["simulated"]),
                "kind": session_kind(self.current) if self.current else None}

    def status(self):
        now = _now_ms()
        with self.lock:
            st = self._status(now)
            s = self.sessions.get(self.current) if self.current else None
            st.update(beats_buffered=len(s["beats"]) if s else 0, pacer_bpm=s["pacer_bpm"] if s else None,
                      browsers=len(self.subs))
            return st

    def beats(self, session=None, since_ms=None):
        with self.lock:
            sid = session or self.current
            s = self.sessions.get(sid) if sid else None
            if not s:
                return None
            out = [{"t_ms": t, "rr_ms": rr} for t, (rr, _) in sorted(s["beats"].items())
                   if since_ms is None or t > since_ms]
            return {"session": sid, "beats": out, "pacer_bpm": s["pacer_bpm"], "stopped": s["stopped"],
                    "first_push_ms": s["first_push_ms"], "last_push_ms": s["last_push_ms"],
                    "simulated": s["simulated"], "kind": session_kind(sid)}

    # -- streams --
    def subscribe(self, ppg):
        sub = _Sub(ppg)
        with self.lock:
            self.subs.add(sub)
            return sub, self._status(_now_ms())

    def unsubscribe(self, sub):
        with self.lock:
            self.subs.discard(sub)

    def _broadcast(self, event, data, ppg=None):
        plain = _sse(event, data)
        rich = _sse(event, {**data, "ppg": ppg}) if ppg is not None else plain
        for sub in list(self.subs):
            try:
                sub.q.put_nowait(rich if sub.ppg else plain)
            except queue.Full:   # this browser stopped reading: let its thread end
                sub.gone = True
                self.subs.discard(sub)

    def _announce(self, now, force=False):
        st = self._status(now)
        key = (st["connected"], st["session"], st["stopped"])
        if force or key != self.sent_key:
            self.sent_key = key
            self._broadcast("status", st)

    # -- writing --
    def push(self, p):
        now = _now_ms()
        with self.lock:
            self._prune(now)
            s = self.sessions.get(p["session"])
            if s is None:
                s = self.sessions[p["session"]] = {"beats": {}, "seqs": set(), "first_push_ms": now,
                                                    "last_push_ms": now, "pacer_bpm": None, "pacers": [],
                                                    "stopped": False, "pushes": 0, "simulated": False,
                                                    "dirty": False}
                self.current = p["session"]
                log(f"live: session {p['session']} started")
            if p["seq"] in s["seqs"]:
                s["last_push_ms"] = now
                self._announce(now)
                return {"ok": True, "server_ms": now, "duplicate": True, "accepted": 0}
            s["seqs"].add(p["seq"])
            s["pushes"] += 1
            s["simulated"] = s["simulated"] or p["simulated"]   # once simulated, always simulated
            s["last_push_ms"] = now
            if p["pacer_bpm"] is not None and p["pacer_bpm"] != s["pacer_bpm"]:
                s["pacers"].append({"t_ms": p["t_ms"], "pacer_bpm": p["pacer_bpm"]})
            if p["pacer_bpm"] is not None or s["pacer_bpm"] is None:
                s["pacer_bpm"] = p["pacer_bpm"]
            new = []
            for t, rr in p["beats"]:   # a beat within 2 ms of one already held is the same beat sent again
                if not any((t + d) in s["beats"] for d in (-2, -1, 0, 1, 2)):
                    s["beats"][t] = (rr, now)
                    new.append({"t_ms": t, "rr_ms": rr})
            if new or p["event"] == "stop":
                s["dirty"] = True   # saved again once it is finished
            if p["event"] == "stop" and not s["stopped"]:
                s["stopped"] = True
                log(f"live: session {p['session']} stopped after {len(s['beats'])} beats")
            if p["session"] == self.current:
                self._announce(now)
                self._broadcast("beats", {"session": p["session"], "seq": p["seq"], "t_ms": p["t_ms"], "beats": new, "hr": p["hr"],
                                          "snr": p["snr"], "worn": p["worn"], "pacer_bpm": p["pacer_bpm"],
                                          "event": p["event"], "server_ms": now, "simulated": s["simulated"]},
                                p["ppg"])
            return {"ok": True, "server_ms": now, "accepted": len(new)}

    def _prune(self, now):
        for sid in [sid for sid, s in self.sessions.items() if now - s["last_push_ms"] > LIVE_KEEP_MS]:
            del self.sessions[sid]
            if sid == self.current:
                self.current = next(reversed(self.sessions), None)
        for s in self.sessions.values():
            old = [t for t, (_, at) in s["beats"].items() if now - at > LIVE_KEEP_MS]
            for t in old:
                del s["beats"][t]

    def tick(self):
        """Run every quarter second: forget old data, announce a connection that has gone quiet, and save each
        session that has finished (a "stop" push, or 10 s with no push) and holds beats not yet saved."""
        now = _now_ms()
        done = []
        with self.lock:
            self._prune(now)
            self._announce(now)
            for sid, s in self.sessions.items():
                if s["dirty"] and s["beats"] and (s["stopped"] or now - s["last_push_ms"] >= LIVE_DONE_QUIET_MS):
                    s["dirty"] = False
                    done.append(self._doc(sid, s, now, s["pacer_bpm"]))
        for doc in done:   # written outside the lock
            try:
                write_session(doc)
                log(f"live: kept {doc['session']} ({len(doc['beats'])} beats)")
            except OSError as e:
                log(f"live: could not keep {doc['session']} ({type(e).__name__})")

    def _doc(self, sid, s, now, paced):
        """The saved form of a session (lock held)."""
        return {"session": sid, "kind": session_kind(sid), "simulated": s["simulated"], "saved_ms": now,
                "first_push_ms": s["first_push_ms"], "last_push_ms": s["last_push_ms"], "stopped": s["stopped"],
                "pacer_bpm": paced, "pacer_changes": list(s["pacers"]),
                "beats": [{"t_ms": t, "rr_ms": rr} for t, (rr, _) in sorted(s["beats"].items())]}

    def held(self):
        """Every session in memory, in its saved form."""
        now = _now_ms()
        with self.lock:
            return [self._doc(sid, s, now, s["pacer_bpm"]) for sid, s in self.sessions.items() if s["beats"]]


HUB = LiveHub()


def _live_monitor():
    while True:
        time.sleep(0.25)
        try:
            HUB.tick()
        except Exception as e:   # never let the monitor die
            log(f"live monitor: {type(e).__name__}")


def as_recording(beats, paced_bpm):
    """The session in the shape of a state.json recording (build_state.py's rule: onset is the first beat minus its
    interval, beat_s counts from the onset, intervals outside 300..2000 ms are left out)."""
    pairs = [(b["t_ms"], b["rr_ms"]) for b in beats]
    if not pairs:
        return None
    onset = pairs[0][0] - pairs[0][1]
    ok = [(t, rr) for t, rr in pairs if 300 <= rr <= 2000]
    return {"t_ms": pairs[0][0], "dur_s": round((pairs[-1][0] - pairs[0][0]) / 1000.0, 1), "paced_bpm": paced_bpm,
            "beat_s": [round((t - onset) / 1000.0, 3) for t, _ in ok], "rr_ms": [rr for _, rr in ok],
            "source": "live"}


def live_save(body):
    sid = body.get("session")
    if sid is not None and (not isinstance(sid, str) or not LIVE_SESSION_RE.match(sid)):
        _bad('"session" has to be 1 to 64 letters, digits, "-" or "_".')
    paced = body.get("paced_bpm")
    if paced is not None and (not _is_num(paced) or not 0 < paced <= 60):
        _bad('"paced_bpm" has to be a number from 0 to 60 or null.')
    with HUB.lock:
        sid = sid or HUB.current
        s = HUB.sessions.get(sid) if sid else None
        if not s or not s["beats"]:
            raise LiveRefused(404, "There is no live session with beats to save.")
        doc = HUB._doc(sid, s, _now_ms(), s["pacer_bpm"] if paced is None else paced)
    try:
        target = write_session(doc)
    except OSError as e:
        log(f"live save failed: {type(e).__name__}")
        raise LiveRefused(500, "The session could not be written on this laptop.") from None
    log(f"live: saved {sid} ({len(doc['beats'])} beats)")
    out = {"ok": True, "session": sid, "file": target.name, "beats": len(doc["beats"]), "simulated": doc["simulated"]}
    if body.get("as_recording") is True:
        out["recording"] = as_recording(doc["beats"], doc["pacer_bpm"])
    return out


def write_session(doc):
    """<live dir>\\<session>.json, replaced in one step. Sessions of made-up beats go to <live dir>\\simulated\\, so
    the saved list (GET /api/live/sessions after a restart) holds only what a phone sent."""
    folder = LIVE_DIR / "simulated" if doc.get("simulated") else LIVE_DIR
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / f"{doc['session']}.json"
    tmp = target.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, target)
    return target


def _summary(doc, source):
    """One entry of GET /api/live/sessions from a saved-form session, or None if it holds no usable beat."""
    beats = [{"t_ms": int(b["t_ms"]), "rr_ms": int(b["rr_ms"])} for b in doc.get("beats") or []
             if isinstance(b, dict) and _is_num(b.get("t_ms")) and _is_num(b.get("rr_ms"))]
    sid = doc.get("session")
    if not beats or not isinstance(sid, str) or not LIVE_SESSION_RE.match(sid):
        return None
    pacer = doc.get("pacer_bpm")
    return {"session": sid, "kind": session_kind(sid), "t_ms": beats[0]["t_ms"],
            "dur_s": round((beats[-1]["t_ms"] - beats[0]["t_ms"]) / 1000.0, 1), "beats": beats,
            "pacer_bpm": pacer if _is_num(pacer) else None, "stopped": doc.get("stopped") is True,
            "simulated": doc.get("simulated") is True or is_simulated_id(sid), "source": source}


def live_sessions():
    """Sessions held in memory and those saved in the live folder, newest first (by first beat), at most 20. A session
    both held and saved is listed once, from whichever copy has more beats (memory forgets beats after 15 min)."""
    found = {}
    for doc in HUB.held():
        got = _summary(doc, "memory")
        if got:
            found[got["session"]] = got
    try:
        files = sorted(LIVE_DIR.glob("*.json"), key=lambda f: f.stat().st_mtime, reverse=True)[:3 * LIVE_SESSIONS_MAX]
    except OSError:
        files = []
    for f in files:
        got = _summary(_read_json(f, {}), "saved")
        if got and len(got["beats"]) > len(found.get(got["session"], {}).get("beats", ())):
            found[got["session"]] = got
    return sorted(found.values(), key=lambda x: x["t_ms"], reverse=True)[:LIVE_SESSIONS_MAX]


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
        elif path == "/api/live/stream":
            self._live_stream(parse_qs(urlsplit(self.path).query).get("ppg") == ["1"])
        elif path == "/api/live/status":
            self._json(200, HUB.status())
        elif path == "/api/live/beats":
            q = parse_qs(urlsplit(self.path).query)
            sid = (q.get("session") or [None])[0]
            try:
                since = int((q.get("since_ms") or [None])[0]) if q.get("since_ms") else None
            except ValueError:
                since = None
            got = HUB.beats(sid) if sid is None or LIVE_SESSION_RE.match(sid) else None
            if got and since is not None:
                got["beats"] = [b for b in got["beats"] if b["t_ms"] > since]
            self._json(200, {"ok": True, **got} if got else {"ok": False, "error": "There is no such live session."})
        elif path == "/api/live/sessions":
            self._json(200, {"sessions": live_sessions()})
        elif path in ("/api/live/push", "/api/live/save"):
            self._json(405, {"ok": False, "error": "This call has to be made with POST."}, Allow="POST")
        elif path.startswith("/api/"):
            self._json(404, {"ok": False, "error": "This server has no such API call."})
        else:
            self._static(path, body=True)

    def do_HEAD(self):
        self._static(urlsplit(self.path).path, body=False)

    def do_POST(self):
        if urlsplit(self.path).path.startswith("/api/live/"):
            return self._live_post(urlsplit(self.path).path)
        if urlsplit(self.path).path == "/api/ask":
            return self._json(*ask_backend.handle(self.headers, self.rfile, self._same_origin()))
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
        if SHARED and not self._from_laptop():
            return self._json(403, {"ok": False, "error": "A sync can only be started on the laptop itself."})
        self._json(200, run_sync())

    # -- live relay --
    def _live_post(self, path):
        try:
            if self.headers.get("Transfer-Encoding"):
                self.close_connection = True
                raise LiveRefused(411, "Send the body with a Content-Length.")
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                length = -1
            if length < 0:
                self.close_connection = True
                raise LiveRefused(400, "The Content-Length is not a number.")
            if length > LIVE_MAX_BODY:
                self.close_connection = True
                if length <= LIVE_DRAIN_MAX:   # read it away, or Windows resets the socket before the answer arrives
                    left = length
                    while left > 0:
                        chunk = self.rfile.read(min(65536, left))
                        if not chunk:
                            break
                        left -= len(chunk)
                raise LiveRefused(413, f"That request is larger than {LIVE_MAX_BODY // 1024} KB.")
            raw = self.rfile.read(length) if length > 0 else b""
            # the token: always for a push when the server has one; on a shared network for a save too (and there
            # the server always has one, made up at start-up if none was given)
            needs_token = path == "/api/live/push" and LIVE_TOKEN is not None or (
                SHARED and path in ("/api/live/push", "/api/live/save"))
            if needs_token and (LIVE_TOKEN is None or not self._token_ok()):
                what = "live pushes" if path == "/api/live/push" else "saving a live session"
                raise LiveRefused(401, f"This server needs the right X-EK-Token header for {what}.")
            if path == "/api/live/push":
                if LIVE_TOKEN is None and not self._same_origin():
                    raise LiveRefused(403, "Live pushes are not accepted from another website.")
                return self._json(200, HUB.push(parse_push(raw)))
            if path == "/api/live/save":
                if not self._same_origin():
                    raise LiveRefused(403, "A live session can only be saved from this app.")
                try:
                    body = json.loads(raw.decode("utf-8")) if raw.strip() else {}
                except (UnicodeDecodeError, ValueError):
                    body = None
                if not isinstance(body, dict):
                    raise LiveRefused(400, "The body has to be a JSON object or empty.")
                return self._json(200, live_save(body))
            raise LiveRefused(404, "This server has no such API call.")
        except LiveRefused as e:
            self._json(e.code, {"ok": False, "error": e.sentence})

    def _token_ok(self):
        return hmac.compare_digest((self.headers.get("X-EK-Token") or "").encode("utf-8"), LIVE_TOKEN.encode("utf-8"))

    def _from_laptop(self):
        """True when the request comes from this laptop (loopback or one of its own addresses)."""
        addr = (self.client_address[0] if self.client_address else "") or ""
        addr = addr[7:] if addr.startswith("::ffff:") else addr
        return addr.startswith("127.") or addr in LOCAL_ADDRS

    def _same_origin(self):
        origin = self.headers.get("Origin")
        return not origin or urlsplit(origin).netloc.lower() == (self.headers.get("Host") or "").lower()

    def _live_stream(self, ppg):
        sub, st = HUB.subscribe(ppg)
        self.close_connection = True
        try:
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Accel-Buffering", "no")
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(b"retry: 2000\n\n" + _sse("hello", {"server_ms": _now_ms()}) + _sse("status", st))
            tick = time.monotonic() + LIVE_TICK_S
            while not sub.gone and not getattr(self.server, "closing", False):
                wait = tick - time.monotonic()
                if wait <= 0:
                    tick += LIVE_TICK_S
                    with HUB.lock:
                        st = HUB._status(_now_ms())
                    self.wfile.write(b": keep-alive\n\n" + _sse("status", st))
                    continue
                try:
                    self.wfile.write(sub.q.get(timeout=min(wait, 1.0)))
                except queue.Empty:
                    pass
        except OSError:
            pass   # the browser went away
        finally:
            HUB.unsubscribe(sub)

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
        if path in ("/api/live/push", "/api/live/status", "/api/live/beats", "/api/live/sessions") and isinstance(code, int) and code < 400:
            return   # once a second while the phone records: the session start and stop are logged instead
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


def _is_loopback(host):
    if host in ("localhost",):
        return True
    try:
        return ipaddress.ip_address(host).is_loopback
    except ValueError:
        return False


def _own_addresses():
    """This laptop's own IPv4 addresses: the hostname's, plus the one each network route out would use."""
    found = set()
    try:
        found.update(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass
    for probe in ("10.255.255.255", "192.168.255.255", "172.31.255.255", "8.8.8.8"):
        try:   # a UDP "connect" sends nothing; it only picks the address the route would use
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as u:
                u.connect((probe, 9))
                found.add(u.getsockname()[0])
        except OSError:
            pass
    return {a for a in found if a and not a.startswith("0.")}


def main():
    global PIPE, UNAVAILABLE, LIVE_TOKEN, LIVE_DIR, SHARED
    ap = argparse.ArgumentParser(description="Serve the Even Keel web app and its sync API.")
    ap.add_argument("--port", type=int, default=8770)
    ap.add_argument("--host", default="127.0.0.1",
                    help="address to listen on; 0.0.0.0 lets a phone on the same wifi open the app, and shows the "
                         "wearer's data to everyone else on that network too (read only: a sync is then accepted "
                         "only from this laptop, live pushes and saves only with the token)")
    ap.add_argument("--live-token", default=os.environ.get("EK_LIVE_TOKEN") or None,
                    help="live pushes must carry this in the X-EK-Token header (default: $EK_LIVE_TOKEN, else none)")
    ap.add_argument("--live-dir", default=str(LIVE_DIR), help="where POST /api/live/save writes sessions")
    ap.add_argument("--no-sync", action="store_true",
                    help="do not load the sync tools or the key (for tests and live-only use)")
    args = ap.parse_args()
    LIVE_TOKEN, LIVE_DIR = args.live_token, Path(args.live_dir)
    SHARED = not _is_loopback(args.host)
    made_token = False
    if SHARED and not LIVE_TOKEN:   # never open to pushes from the wifi: make one up and print it
        LIVE_TOKEN, made_token = "".join(secrets.choice("abcdefghjkmnpqrstuvwxyz23456789") for _ in range(8)), True
    if SHARED:
        LOCAL_ADDRS.update(_own_addresses())

    if args.no_sync:
        PIPE, why, note = None, MSG_TOOLS, "started with --no-sync"
    else:
        PIPE, why, note = load_pipeline()
    UNAVAILABLE = why or MSG_TOOLS
    if LIVE_TOKEN and len(LIVE_TOKEN) >= 6 and not made_token:
        _SECRETS.append(LIVE_TOKEN)   # never echoed in a log line or a response
    try:
        httpd = Server((args.host, args.port), Handler)
    except OSError:
        print(f"Port {args.port} on {args.host} is in use or not available. Stop the other server or pass --port.")
        return 1
    shown = "127.0.0.1" if args.host in ("0.0.0.0", "") else args.host
    print(f"Even Keel is at http://{shown}:{args.port}/   (Ctrl+C stops it)", flush=True)
    if SHARED:
        lan = sorted(a for a in LOCAL_ADDRS if "." in a and not a.startswith("127."))
        for a in (lan if args.host in ("0.0.0.0", "") else [args.host]):
            print(f"  on the same wifi: http://{a}:{args.port}/")
        print("  Shared network: anyone on this wifi can open the app and see the wearer's data (read only).\n"
              "  A sync is accepted only from this laptop; live pushes and saves need the token.", flush=True)
        if made_token:
            print(f"  No --live-token given, so this one was made up for this run: {LIVE_TOKEN}", flush=True)
    log("live relay: phone pushes to /api/live/push" + (" (token required)" if LIVE_TOKEN else " (no token)")
        + f", saves to {LIVE_DIR}")
    threading.Thread(target=_live_monitor, name="live-monitor", daemon=True).start()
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
        httpd.closing = True   # open live streams end within a second
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
