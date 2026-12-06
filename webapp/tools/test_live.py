"""End-to-end test of the live relay: a server on a spare port, the fake phone, and browsers reading the stream.

    python webapp\\tools\\test_live.py [--port 8772] [--keep]

Starts webapp\\server.py with --no-sync (no key is read), a test token and a throw-away save folder, then checks
ordering, de-duplication, the status transitions (waiting, live, stalled), two browsers at once, a browser that
leaves, token refusal, bad and oversized bodies, that /api/health and static files answer while streams are open,
scores a 3-minute "follow" and an "off" session with the browser feature code (node + js/sb/pacer.js), checks the
SIMULATED mark, the session list and the automatic save of finished sessions, and then restarts the server on the
same port with --host 0.0.0.0 to check the shared-network rules (sync from this laptop only, token for push and save).
Standard library only. Exit code 0 when every check passes.
"""
import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

WEBAPP = Path(__file__).resolve().parents[1]
SERVER = WEBAPP / "server.py"
PHONE = WEBAPP / "tools" / "fake_phone.py"
PACER = WEBAPP / "js" / "sb" / "pacer.js"
TOKEN = "test-token-not-a-secret"
SPEED = 20

RESULTS = []


def check(name, ok, detail=""):
    RESULTS.append((name, bool(ok)))
    print(f"  {'PASS' if ok else 'FAIL'}  {name}" + (f"  ({detail})" if detail else ""), flush=True)
    return ok


class Browser:
    """A minimal EventSource over a raw socket: records every event and comment with its arrival time."""

    def __init__(self, port, query=""):
        self.events, self.comments, self.stop = [], 0, threading.Event()
        self.sock = socket.create_connection(("127.0.0.1", port), timeout=5)
        self.sock.sendall(f"GET /api/live/stream{query} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
                          f"Accept: text/event-stream\r\n\r\n".encode())
        self.sock.settimeout(0.5)
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()

    def _run(self):
        buf, headers_done = b"", False
        name, data = None, []
        while not self.stop.is_set():
            try:
                chunk = self.sock.recv(65536)
            except socket.timeout:
                continue
            except OSError:
                break
            if not chunk:
                break
            buf += chunk
            if not headers_done:
                if b"\r\n\r\n" not in buf:
                    continue
                head, buf = buf.split(b"\r\n\r\n", 1)
                self.head = head.decode()
                headers_done = True
            while b"\n" in buf:
                line, buf = buf.split(b"\n", 1)
                line = line.decode("utf-8").rstrip("\r")
                if line == "":
                    if name and data:
                        self.events.append((time.monotonic(), name, json.loads("\n".join(data))))
                    name, data = None, []
                elif line.startswith(":"):
                    self.comments += 1
                elif line.startswith("event:"):
                    name = line[6:].strip()
                elif line.startswith("data:"):
                    data.append(line[5:].lstrip())

    def of(self, kind):
        return [e[2] for e in self.events if e[1] == kind]

    def close(self):
        self.stop.set()
        try:
            self.sock.close()
        except OSError:
            pass
        self.thread.join(2)


def call(port, path, body=None, headers=None, raw=None, method=None):
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(f"http://127.0.0.1:{port}{path}", data=data, method=method,
                                 headers={"Content-Type": "application/json", **(headers or {})})
    t = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            content, code = r.read(), r.status
    except urllib.error.HTTPError as e:
        content, code = e.read(), e.code
    took = time.monotonic() - t
    try:
        return code, json.loads(content), took
    except ValueError:
        return code, content, took


def wait_for(fn, timeout, step=0.1):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        if fn():
            return True
        time.sleep(step)
    return fn()


def run_phone(port, *args):
    out = subprocess.run([sys.executable, str(PHONE), "--url", f"http://127.0.0.1:{port}", "--token", TOKEN, *args],
                         capture_output=True, text=True, timeout=120)
    lines = [l for l in out.stdout.splitlines() if l.startswith("{")]
    return json.loads(lines[-1]) if lines else {"error": out.stderr[-500:]}


def score(recording, rate, tmp):
    """Six 30 s windows from the onset, as build_state.py cuts them, scored by js/sb/pacer.js under node."""
    rec_path = Path(tmp) / f"rec-{time.monotonic_ns()}.json"
    rec_path.write_text(json.dumps(recording), encoding="utf-8")
    script = Path(tmp) / "score.mjs"
    script.write_text(
        f'import {{ pacer_session }} from "{PACER.as_uri()}";\n'
        'import { readFileSync } from "node:fs";\n'
        'const r = JSON.parse(readFileSync(process.argv[2], "utf8")), rate = Number(process.argv[3]);\n'
        'const w = [0,1,2,3,4,5].map(k => r.rr_ms.filter((v, i) => r.beat_s[i] >= 30*k && r.beat_s[i] < 30*k+30'
        ' && v >= 300 && v <= 2000));\n'
        'const s = pacer_session(w, rate, 30, 3);\n'
        'console.log(JSON.stringify({...s, n_beats: w.map(x => x.length)}));\n', encoding="utf-8")
    out = subprocess.run(["node", str(script), str(rec_path), str(rate)], capture_output=True, text=True, timeout=60)
    if out.returncode:
        raise RuntimeError(out.stderr[-800:])
    return json.loads(out.stdout)


def session_beats(browser, session):
    evs = [e for e in browser.of("beats") if e["session"] == session]
    return evs, [(b["t_ms"], b["rr_ms"]) for e in evs for b in e["beats"]]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8772)
    ap.add_argument("--keep", action="store_true", help="keep the temporary folder")
    a = ap.parse_args()
    port, tmp = a.port, tempfile.mkdtemp(prefix="ek-live-")
    live_dir = Path(tmp) / "live"
    proc = subprocess.Popen([sys.executable, str(SERVER), "--port", str(port), "--no-sync", "--live-token", TOKEN,
                             "--live-dir", str(live_dir)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    log_lines = []
    threading.Thread(target=lambda: [log_lines.append(l) for l in proc.stdout], daemon=True).start()
    browsers = []
    try:
        if not wait_for(lambda: _up(port), 15):
            print("server did not start:\n" + "".join(log_lines))
            return 1
        print(f"server up on {port} (save folder {live_dir})")

        print("\n[waiting] before any phone")
        code, st, _ = call(port, "/api/live/status")
        check("status says waiting", code == 200 and st["connected"] is False and st["session"] is None
              and st["last_push_ms"] is None and st["beats_buffered"] == 0, st)
        b1, b2, b3 = Browser(port), Browser(port), Browser(port, "?ppg=1")
        browsers += [b1, b2, b3]
        wait_for(lambda: all(b.of("status") for b in browsers), 3)
        check("each browser gets hello then status", all([e[1] for e in b.events[:2]] == ["hello", "status"]
                                                         for b in browsers))
        check("stream is text/event-stream", "text/event-stream" in b1.head)
        code, st, _ = call(port, "/api/live/status")
        check("status counts 3 browsers", st.get("browsers") == 3, st.get("browsers"))

        print("\n[refusals]")
        good = {"session": "refused", "seq": 0, "t_ms": time.time() * 1000, "beats": [{"t_ms": 1, "rr_ms": 800}]}
        code, r, _ = call(port, "/api/live/push", good)
        check("push without token -> 401", code == 401 and r["ok"] is False and r["error"], (code, r))
        code, r, _ = call(port, "/api/live/push", good, {"X-EK-Token": TOKEN + "x"})
        check("push with wrong token -> 401", code == 401, code)
        code, r, _ = call(port, "/api/live/push", raw=b"{" + b" " * (300 * 1024) + b"}", headers={"X-EK-Token": TOKEN})
        check("300 KB body -> 413", code == 413 and r["ok"] is False, (code, r))
        for name, body in [("not JSON", b"{nope"), ("bad session id", json.dumps({**good, "session": "a/b"}).encode()),
                           ("seq not a number", json.dumps({**good, "seq": "1"}).encode()),
                           ("beat without rr", json.dumps({**good, "beats": [{"t_ms": 5}]}).encode()),
                           ("NaN hr", json.dumps({**good, "hr": float("nan")}).encode()),
                           ("bad event", json.dumps({**good, "event": "pause"}).encode())]:
            code, r, _ = call(port, "/api/live/push", raw=body, headers={"X-EK-Token": TOKEN})
            check(f"{name} -> 400 with a sentence", code == 400 and isinstance(r, dict) and r["error"].endswith("."),
                  r.get("error") if isinstance(r, dict) else r)
        code, r, _ = call(port, "/api/live/push", method="GET")
        check("GET on push -> 405", code == 405, code)
        code, r, _ = call(port, "/api/live/save", {}, {"Origin": "http://evil.example"})
        check("save from another website -> 403", code == 403, code)
        time.sleep(0.3)
        check("refused pushes reached no browser", not b1.of("beats"))
        code, st, _ = call(port, "/api/live/status")
        check("refused pushes made no session", st["session"] is None, st)

        print("\n[live -> stalled] a phone that vanishes without a stop push")
        r = run_phone(port, "--mode", "follow", "--duration", "8", "--speed", "2", "--no-stop", "--session",
                      "test-stall", "--seed", "3")
        check("fake phone ran", "error" not in r, r)
        t_quiet = time.monotonic()
        code, st, _ = call(port, "/api/live/status")
        check("status live right after", st["connected"] is True and st["session"] == "test-stall", st)
        wait_for(lambda: any(s["session"] == "test-stall" and not s["connected"] for s in b1.of("status")), 8)
        seen = [(s["connected"], s["session"]) for s in b1.of("status")]
        compact = [x for i, x in enumerate(seen) if i == 0 or x != seen[i - 1]]
        check("status events: waiting -> live -> stalled",
              compact[:3] == [(False, None), (True, "test-stall"), (False, "test-stall")], compact)
        stalled_after = next((t for t, n, d in b1.events if n == "status" and d["session"] == "test-stall"
                              and not d["connected"]), None)
        check("stalled announced about 5 s after the last push",
              stalled_after is not None and 4.0 <= stalled_after - t_quiet <= 6.5,
              f"{(stalled_after or 0) - t_quiet:.2f} s after the phone exited")
        code, st, _ = call(port, "/api/live/status")
        check("status stalled: not connected, session kept, last_push_ms set, not stopped",
              st["connected"] is False and st["session"] == "test-stall" and st["last_push_ms"] and not st["stopped"],
              st)

        print(f"\n[follow, flaky, {SPEED}x] 3-minute session with dropped, repeated, late and re-sent pushes")
        truth_path = Path(tmp) / "truth-follow.json"
        result = {}
        th = threading.Thread(target=lambda: result.update(run_phone(
            port, "--mode", "follow", "--rate", "6", "--speed", str(SPEED), "--flaky", "--ppg", "--seed", "7",
            "--session", "test-follow", "--truth", str(truth_path))))
        th.start()
        slow = []
        while th.is_alive():
            for path in ("/api/health", "/index.html", "/api/live/status"):
                code, _, took = call(port, path)
                if code != 200 or took > 1.0:
                    slow.append((path, code, round(took, 2)))
            time.sleep(0.4)
        th.join()
        time.sleep(0.5)
        print(f"  fake phone: {result}")
        check("health, static file and status answered in < 1 s during the stream", not slow, slow)
        check("flaky phone exercised lost, late, re-sent and repeated pushes",
              all(result.get(k, 0) > 0 for k in ("lost", "late", "unacked", "repeated")), result)
        truth = [(b["t_ms"], b["rr_ms"]) for b in json.loads(truth_path.read_text())["beats"]]
        e1, got1 = session_beats(b1, "test-follow")
        e2, got2 = session_beats(b2, "test-follow")
        e3, got3 = session_beats(b3, "test-follow")
        check("no beat delivered twice", len(got1) == len(set(got1)), f"{len(got1)} vs {len(set(got1))} unique")
        check("every beat delivered (union sorted by t_ms equals what the phone made)", sorted(got1) == truth,
              f"{len(got1)} of {len(truth)}")
        check("beats inside each event are in time order",
              all([b["t_ms"] for b in e["beats"]] == sorted(b["t_ms"] for b in e["beats"]) for e in e1))
        seqs = [e["seq"] for e in e1]
        late = sum(1 for i, s in enumerate(seqs) if i and s < max(seqs[:i]))
        check("no seq broadcast twice", len(seqs) == len(set(seqs)), f"{len(seqs)} events")
        check("late pushes are passed on (seq lower than one already sent)", late == result.get("late"),
              f"{late} late events, phone delayed {result.get('late')}")
        check("two browsers got identical events", e1 == e2, f"{len(e1)} and {len(e2)} events")
        check("ppg only on the ?ppg=1 stream", all("ppg" in e for e in e3) and not any("ppg" in e for e in e1)
              and got3 == got1)
        check("first event start, last event stop", e1[0]["event"] == "start" and e1[-1]["event"] == "stop",
              (e1[0]["event"], e1[-1]["event"]))
        check("events carry hr, snr, worn, pacer_bpm", all(e["pacer_bpm"] == 6 and e["worn"] is True for e in e1))
        code, st, _ = call(port, "/api/live/status")
        check("status after stop: session test-follow, stopped", st["session"] == "test-follow" and st["stopped"]
              and st["beats_buffered"] == len(truth), st)
        code, bb, _ = call(port, f"/api/live/beats?since_ms={truth[100][0]}")
        check("GET /api/live/beats?since_ms gives the rest", bb.get("ok") and
              [(b["t_ms"], b["rr_ms"]) for b in bb["beats"]] == truth[101:])

        code, saved, _ = call(port, "/api/live/save", {"as_recording": True, "paced_bpm": 6})
        f = live_dir / "simulated" / "test-follow.json"
        check("save wrote the session file", code == 200 and saved["ok"] and f.is_file()
              and len(json.loads(f.read_text())["beats"]) == len(truth), saved.get("file"))
        rec = saved.get("recording") or {}
        check("recording has t_ms, dur_s, paced_bpm, beat_s, rr_ms",
              all(k in rec for k in ("t_ms", "dur_s", "paced_bpm", "beat_s", "rr_ms"))
              and len(rec["beat_s"]) == len(rec["rr_ms"]) and rec["paced_bpm"] == 6 and rec["dur_s"] >= 180,
              f"dur_s {rec.get('dur_s')}, {len(rec.get('rr_ms', []))} beats")
        sc = score(rec, 6, tmp)
        print(f"  follow scores: {[round(s, 3) for s in sc['scores']]}  passed {sc['passed']}  beats {sc['n_beats']}")
        check("follow session passes at least 4 of 6 windows", sc["n_pass"] >= 4, f"{sc['n_pass']} of 6")

        print("\n[a browser leaves]")
        b2.close()
        browsers.remove(b2)
        ok = wait_for(lambda: call(port, "/api/live/status")[1].get("browsers") == 2, 12, 0.5)
        check("server notices within one keep-alive tick and drops it", ok, call(port, "/api/live/status")[1].get("browsers"))
        check("keep-alive comments arrive every 5 s", b1.comments >= 2, f"{b1.comments} comments")

        print(f"\n[off, {SPEED}x] breathing at its own rate while the pacer says 6")
        run_phone(port, "--mode", "off", "--rate", "6", "--speed", str(SPEED), "--seed", "11", "--session", "test-off")
        code, saved, _ = call(port, "/api/live/save", {"as_recording": True, "paced_bpm": 6})
        sc = score(saved["recording"], 6, tmp)
        print(f"  off scores: {[round(s, 3) for s in sc['scores']]}  passed {sc['passed']}")
        check("off session does not pass 4 of 6 windows", sc["n_pass"] < 4, f"{sc['n_pass']} of 6")
        check("off session is not 'following' even at the looser 3 of 6", not sc["following"], f"{sc['n_pass']} of 6")

        print(f"\n[switch, {SPEED}x] follows for 90 s, then stops following (reported, not a pass/fail)")
        run_phone(port, "--mode", "switch", "--rate", "6", "--after", "90", "--speed", str(SPEED), "--seed", "5",
                  "--session", "test-switch")
        code, saved, _ = call(port, "/api/live/save", {"as_recording": True})
        sc = score(saved["recording"], 6, tmp)
        print(f"  switch scores: {[round(s, 3) for s in sc['scores']]}  passed {sc['passed']}")
        check("save without paced_bpm uses the phone's pacer_bpm", saved["recording"]["paced_bpm"] == 6)

        print("\n[recording replay] state.json recording 1 at 40x")
        rec1 = json.loads((WEBAPP / "data" / "state.json").read_text(encoding="utf-8"))["recordings"][1]
        r = run_phone(port, "--mode", "recording", "--index", "1", "--speed", "40", "--session", "test-rec1")
        code, bb, _ = call(port, "/api/live/beats?session=test-rec1")
        got = [b["rr_ms"] for b in bb.get("beats", [])]
        check("replayed recording arrives beat for beat", got == rec1["rr_ms"], f"{len(got)} of {len(rec1['rr_ms'])}")
        check("recording without paced_bpm pushes pacer_bpm null", bb.get("pacer_bpm") is None)

        print("\n[simulated, session list, automatic save]")
        check("the stand-in phone's session is marked simulated in status and every beats event",
              call(port, "/api/live/status")[1].get("simulated") is True
              and all(e.get("simulated") is True for e in b1.of("beats")))
        check("a finished simulated session was kept by itself under simulated\\",
              wait_for(lambda: (live_dir / "simulated" / "test-stall.json").is_file(), 15),
              sorted(x.name for x in (live_dir / "simulated").glob("*.json")) if (live_dir / "simulated").is_dir() else "none")
        check("nothing simulated was saved at the top of the live folder",
              not any(json.loads(x.read_text()).get("simulated") for x in live_dir.glob("*.json")))
        real = "ek-rhythm-test0001"
        t0 = int(time.time() * 1000) - 60_000
        rr = [800 + (i % 7) * 10 for i in range(40)]
        tb = [t0 + sum(rr[:i + 1]) for i in range(40)]
        for k in range(2):
            beats = [{"t_ms": t, "rr_ms": r} for t, r in zip(tb, rr)][k * 20:(k + 1) * 20]
            code, r, _ = call(port, "/api/live/push", {"session": real, "seq": k + 1, "t_ms": tb[-1], "beats": beats,
                                                       "event": "start" if k == 0 else "stop"}, {"X-EK-Token": TOKEN})
        check("a phone rhythm check (ek-rhythm-...) is accepted", code == 200 and r.get("ok"), r)
        check("a finished phone session is saved by itself, at once after its stop push",
              wait_for(lambda: (live_dir / f"{real}.json").is_file(), 3))
        doc = json.loads((live_dir / f"{real}.json").read_text()) if (live_dir / f"{real}.json").is_file() else {}
        check("the kept file holds every beat, kind rhythm, not simulated",
              len(doc.get("beats", [])) == 40 and doc.get("kind") == "rhythm" and doc.get("simulated") is False,
              {k: doc.get(k) for k in ("kind", "simulated")})
        code, lst, _ = call(port, "/api/live/sessions")
        ss = lst.get("sessions", []) if isinstance(lst, dict) else []
        check("GET /api/live/sessions lists sessions newest first, at most 20",
              code == 200 and 0 < len(ss) <= 20 and [x["t_ms"] for x in ss] == sorted((x["t_ms"] for x in ss),
                                                                                       reverse=True), len(ss))
        top = next((x for x in ss if x["session"] == real), {})
        check("each entry has session, kind, t_ms, dur_s, beats, pacer_bpm",
              all(all(k in x for k in ("session", "kind", "t_ms", "dur_s", "beats", "pacer_bpm")) for x in ss)
              and top.get("kind") == "rhythm" and len(top.get("beats", [])) == 40 and top["t_ms"] == tb[0]
              and top["dur_s"] == round((tb[-1] - tb[0]) / 1000, 1), {k: top.get(k) for k in ("kind", "t_ms", "dur_s")})
        check("stand-in sessions are listed as simulated, kind other",
              all(x["simulated"] and x["kind"] == "other" for x in ss if x["session"].startswith("test-")))

        print("\n[existing routes unchanged]")
        code, r, _ = call(port, "/api/health")
        check("GET /api/health", code == 200 and r == {"ok": True, "sync": False}, r)
        code, r, _ = call(port, "/api/sync")
        check("GET /api/sync -> 405", code == 405, code)
        code, r, _ = call(port, "/api/sync", {})
        check("POST /api/sync answers ok:false when sync is off", code == 200 and r["ok"] is False, r)
        code, r, _ = call(port, "/api/nothing")
        check("unknown API -> 404", code == 404, code)
        code, r, _ = call(port, "/server.py")
        check("server.py is not served", code == 404, code)
        check("the token never appears in the server log", not any(TOKEN in l for l in log_lines))

        print("\n[shared network] the same server restarted with --host 0.0.0.0 and the same save folder")
        for b in browsers:
            b.close()
        browsers.clear()
        proc.terminate()
        proc.wait(5)
        proc = subprocess.Popen([sys.executable, str(SERVER), "--port", str(port), "--host", "0.0.0.0", "--no-sync",
                                 "--live-token", TOKEN, "--live-dir", str(live_dir)],
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        shared_log = []
        threading.Thread(target=lambda: [shared_log.append(l) for l in proc.stdout], daemon=True).start()
        check("shared server started", wait_for(lambda: _up(port), 15), "".join(shared_log)[-400:])
        code, lst, _ = call(port, "/api/live/sessions")
        check("after a restart the list comes from the saved files, without the simulated ones",
              [x["session"] for x in lst.get("sessions", [])] == [real]
              and lst["sessions"][0]["source"] == "saved" and len(lst["sessions"][0]["beats"]) == 40,
              [(x["session"], x["source"], len(x["beats"])) for x in lst.get("sessions", [])])
        good = {"session": "ek-breathe-test0002", "seq": 1, "t_ms": time.time() * 1000,
                "beats": [{"t_ms": int(time.time() * 1000), "rr_ms": 800}], "event": "start"}
        code, r, _ = call(port, "/api/live/push", good)
        check("shared: push without token -> 401", code == 401, code)
        code, r, _ = call(port, "/api/live/push", good, {"X-EK-Token": TOKEN})
        check("shared: push with the token -> 200", code == 200 and r.get("ok"), r)
        code, r, _ = call(port, "/api/live/save", {})
        check("shared: save without token -> 401, even from this laptop", code == 401, code)
        code, r, _ = call(port, "/api/live/save", {}, {"X-EK-Token": TOKEN})
        check("shared: save with the token -> 200", code == 200 and r.get("ok"), r)
        code, r, _ = call(port, "/api/sync", {})
        check("shared: sync from this laptop is let through (here it answers that sync is off)",
              code == 200 and r["ok"] is False and "laptop itself" not in r["error"], r)
        code, r, _ = call(port, "/api/health")
        check("shared: reading still works", code == 200, code)
        check("shared: the server says what is read-only and that a sync is laptop-only",
              any("only from this laptop" in l for l in shared_log), "".join(shared_log)[-300:])
        check("shared: the token never appears in the log", not any(TOKEN in l for l in shared_log))
    finally:
        for b in browsers:
            b.close()
        proc.terminate()
        try:
            proc.wait(5)
        except subprocess.TimeoutExpired:
            proc.kill()
        if not a.keep:
            shutil.rmtree(tmp, ignore_errors=True)
    failed = [n for n, ok in RESULTS if not ok]
    print(f"\n{len(RESULTS) - len(failed)} of {len(RESULTS)} checks passed" + (f"; failed: {failed}" if failed else ""))
    return 1 if failed else 0


def _up(port):
    try:
        return call(port, "/api/health")[0] == 200
    except OSError:
        return False


if __name__ == "__main__":
    sys.exit(main())
