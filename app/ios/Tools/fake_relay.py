#!/usr/bin/env python3
"""A stand-in for the laptop's live relay (CONTRACTS 1), for testing the phone app without the web app.

    python3 Tools/fake_relay.py --port 8770 --token demo

POST /api/live/push   checks X-EK-Token (when --token is given), prints one line per push and the whole first
                      body, warns about anything that breaks the contract, answers {"ok":true,"server_ms":n} or
                      {"ok":false,"error":"..."}.
GET  /api/live/status {"connected","last_push_ms","session","beats_buffered"}.
Binds 0.0.0.0. Python standard library only. Memory only; nothing is written to disk.
"""
import argparse
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

TOKEN = None
LOCK = threading.Lock()
STATE = {"first_printed": False, "session": None, "last_push_ms": None, "sessions": {}}
NULLABLE = ("hr", "snr", "worn", "pacer_bpm", "event")


def now_ms():
    return int(time.time() * 1000)


def contract_warnings(body):
    """Things the phone must do (CONTRACTS 1.1) that the real server would let pass."""
    out = []
    for key in NULLABLE:
        if key not in body:
            out.append(f'"{key}" missing (must be present, null when unknown)')
    if "ppg" in body and body["ppg"] is None:
        out.append('"ppg" is null (must be absent when not sent)')
    for name in ("seq", "t_ms"):
        if not isinstance(body.get(name), int) or isinstance(body.get(name), bool):
            out.append(f'"{name}" is not an integer')
    beats = body.get("beats") if isinstance(body.get("beats"), list) else []
    if len(beats) > 120:
        out.append(f"{len(beats)} beats (at most 120)")
    last = None
    for b in beats:
        if not isinstance(b, dict) or not isinstance(b.get("rr_ms"), int) or not isinstance(b.get("t_ms"), int):
            out.append("a beat without integer t_ms and rr_ms")
            break
        if not 100 <= b["rr_ms"] <= 5000:
            out.append(f"rr_ms {b['rr_ms']} outside 100...5000")
        if last is not None and b["t_ms"] <= last:
            out.append("beats not in ascending t_ms")
        last = b["t_ms"]
    if body.get("event") not in (None, "start", "stop"):
        out.append(f'event {body.get("event")!r}')
    return out


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):   # one line per push is printed instead
        pass

    def answer(self, code, value):
        data = json.dumps(value, separators=(",", ":")).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.split("?")[0] != "/api/live/status":
            return self.answer(404, {"ok": False, "error": "This server has no such API call."})
        with LOCK:
            last, sid = STATE["last_push_ms"], STATE["session"]
            buffered = len(STATE["sessions"].get(sid, {}).get("beats", ())) if sid else 0
        self.answer(200, {"connected": last is not None and now_ms() - last < 5000, "last_push_ms": last,
                          "session": sid, "beats_buffered": buffered})

    def do_POST(self):
        if self.path.split("?")[0] != "/api/live/push":
            return self.answer(404, {"ok": False, "error": "This server has no such API call."})
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length > 0 else b""
        if TOKEN is not None and self.headers.get("X-EK-Token") != TOKEN:
            print(f"{time.strftime('%H:%M:%S')} REFUSED: wrong or missing X-EK-Token", flush=True)
            return self.answer(401, {"ok": False, "error": "This server needs the right X-EK-Token header for live pushes."})
        try:
            body = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, ValueError):
            return self.answer(400, {"ok": False, "error": "The body is not valid JSON."})
        if not isinstance(body, dict) or not isinstance(body.get("session"), str) or not isinstance(body.get("beats"), list):
            return self.answer(400, {"ok": False, "error": "The body needs a \"session\" string and a \"beats\" list."})
        now = now_ms()
        with LOCK:
            if not STATE["first_printed"]:
                STATE["first_printed"] = True
                print("first body:", raw.decode("utf-8"), flush=True)
            s = STATE["sessions"].setdefault(body["session"], {"beats": {}, "seqs": set()})
            dup = body.get("seq") in s["seqs"]
            s["seqs"].add(body.get("seq"))
            for b in body["beats"]:
                if isinstance(b, dict) and "t_ms" in b:
                    s["beats"][b["t_ms"]] = b.get("rr_ms")
            STATE["session"], STATE["last_push_ms"] = body["session"], now
        print(f"{time.strftime('%H:%M:%S')} session={body['session']} seq={body.get('seq')} "
              f"event={body.get('event')} beats={len(body['beats'])} hr={body.get('hr')} "
              f"pacer_bpm={body.get('pacer_bpm')}" + (" ppg" if "ppg" in body else "") + (" DUPLICATE" if dup else ""),
              flush=True)
        for w in contract_warnings(body):
            print("   CONTRACT:", w, flush=True)
        self.answer(200, {"ok": True, "server_ms": now})


def main():
    global TOKEN
    ap = argparse.ArgumentParser(description="Fake Even Keel live relay (CONTRACTS 1).")
    ap.add_argument("--port", type=int, default=8770)
    ap.add_argument("--token", default=None, help="require this X-EK-Token on pushes")
    args = ap.parse_args()
    TOKEN = args.token or None
    httpd = ThreadingHTTPServer(("0.0.0.0", args.port), Handler)
    print(f"fake relay on 0.0.0.0:{args.port}" + (" (token required)" if TOKEN else " (no token)"), flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
