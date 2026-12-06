"""A local stand-in for the Sensor Bio REST API, for testing #/connect without a real key.

    E:\\sensorbio\\research\\venv\\Scripts\\python.exe webapp/tools/sb_mock_api.py [--port 8797] [--pull DIR] [--delay-ms 40]

Replays the presenter's own merged REST pull (the one folder under E:\\sensorbio\\data\\live\\<id>\\merged, or --pull)
in the real response shapes, with the real API's CORS headers (Access-Control-Allow-Origin: *, Authorization allowed,
GET only; checked against api.sensorbio.com on 2026-12-06). Listens on 127.0.0.1 only.

Accepts only the dummy key TEST-KEY-NOT-REAL ("APIKey ..." or "Bearer ..."); anything else gets the API's 401.
The key lists two made-up ids: mock-user-0001 answers with the replayed pull, mock-user-0002 has no data (to test
the "no data" sentence). The presenter's real id is never served or printed. Logs method, path and status only.
"""
import argparse
import json
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlparse

DUMMY = "TEST-KEY-NOT-REAL"
IDS = ["mock-user-0001", "mock-user-0002"]
PAGE = 50
CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "Link", "Vary": "Origin"}


def find_pull():
    live = Path(r"E:\sensorbio\data\live")
    found = [d / "merged" for d in live.iterdir() if (d / "merged").is_dir()] if live.is_dir() else []
    if len(found) != 1:
        raise SystemExit(f"expected one merged pull under {live}; pass --pull")
    return found[0]


class Mock(BaseHTTPRequestHandler):
    server_version = "sb-mock/1"
    sleep, bio, delay = {}, [], 0.0

    def _send(self, code, body, extra=None):
        data = b"" if body is None else json.dumps(body).encode()
        self.send_response(code)
        for k, v in {**CORS, **(extra or {})}.items():
            self.send_header(k, v)
        if body is not None:
            self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self):
        self._send(200, None, {"Access-Control-Allow-Headers": "Authorization", "Access-Control-Allow-Methods": "GET",
                               "Access-Control-Max-Age": "300"})

    def do_GET(self):
        time.sleep(self.delay)
        u = urlparse(self.path)
        q = {k: v[-1] for k, v in parse_qs(u.query).items()}
        auth = self.headers.get("Authorization") or ""
        if not auth:
            return self._send(401, {"errors": [{"status": 401, "title": "Missing Authorization header"}]})
        scheme, _, key = auth.partition(" ")
        if key != DUMMY or scheme not in ("APIKey", "Bearer"):
            return self._send(401, {"errors": [{"status": 401, "title": "Invalid API Key"}]})
        if u.path == "/v1/organizations/users/ids":
            if scheme != "APIKey":
                return self._send(403, {"errors": [{"status": 403, "title": "Forbidden"}]})
            return self._send(200, {"user_ids": IDS})
        user = q.get("user_id") if scheme == "APIKey" else IDS[0]
        if scheme == "APIKey" and user not in IDS:
            return self._send(403, {"errors": [{"status": 403, "title": "User not in organization"}]})
        full = user == IDS[0]
        if u.path == "/v1/sleep":
            rows = self.sleep.get(q.get("date", "")) if full else None
            if not rows:
                return self._send(404, {"errors": [{"status": 404, "title": "No sleep data"}]})
            return self._send(200, {"data": rows})
        if u.path == "/v1/biometrics":
            try:
                since = int(float(q.get("last-timestamp", 0)))
            except ValueError:
                return self._send(400, {"errors": [{"status": 400, "title": "Bad last-timestamp"}]})
            rows = [r for r in (self.bio if full else []) if r.get("timestamp", 0) > since][:PAGE]
            body = {"data": rows}
            if rows:
                nxt = urlencode({"last-timestamp": rows[-1]["timestamp"], "limit": q.get("limit", 500), "user_id": user})
                body["links"] = {"next": f"/v1/biometrics?{nxt}"}
            return self._send(200, body)
        return self._send(404, {"errors": [{"status": 404, "title": "Not found"}]})

    def log_message(self, fmt, *args):
        pass

    def log_request(self, code="-", size="-"):
        print(f"{self.command} {urlparse(self.path).path} {code}", flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8797)
    ap.add_argument("--pull", default=None)
    ap.add_argument("--delay-ms", type=float, default=40)
    a = ap.parse_args()
    pull = Path(a.pull) if a.pull else find_pull()
    Mock.sleep = json.loads((pull / "sleep.json").read_text(encoding="utf-8"))
    Mock.bio = sorted(json.loads((pull / "biometrics.json").read_text(encoding="utf-8")), key=lambda r: r.get("timestamp", 0))
    Mock.delay = a.delay_ms / 1000
    print(f"mock Sensor Bio API on http://127.0.0.1:{a.port}: {len(Mock.sleep)} sleep dates, {len(Mock.bio)} readings", flush=True)
    ThreadingHTTPServer(("127.0.0.1", a.port), Mock).serve_forever()


if __name__ == "__main__":
    main()
