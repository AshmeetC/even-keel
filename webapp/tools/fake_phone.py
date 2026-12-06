"""A stand-in for the iPhone app: posts beats to the laptop's live relay in real time, the way the phone will.

    python webapp\\tools\\fake_phone.py --mode follow --rate 6                 heart rhythm follows a 6/min pacer
    python webapp\\tools\\fake_phone.py --mode off --rate 6                    breathing at its own rate instead
    python webapp\\tools\\fake_phone.py --mode switch --rate 6 --after 90      follows, then stops following
    python webapp\\tools\\fake_phone.py --mode recording --index 1             replays recording 1 of data\\state.json

Options: --url (default http://127.0.0.1:8770), --token (or $EK_LIVE_TOKEN), --speed (2 = twice real time),
--duration (seconds of band time; synthetic modes only), --flaky (drop, repeat, delay and re-send some pushes),
--ppg (add a synthetic 50 Hz green PPG block to each push), --no-stop (vanish without the "stop" push, as a phone
that walks out of wifi range would), --truth FILE (write every beat generated, for tests), --seed,
--kind breathe|rhythm|link (session id ek-<kind>-sim-<n>, so a screen that lists sessions by kind sees one).

Every push carries "simulated": true, and the server marks the session SIMULATED in every status, beats event,
listing and saved file: these beats are made up and must never be shown as the band.

What it does, so the Swift app can do the same:
- one push per second of band time; the first carries "event":"start" and may have no beats, the last "stop";
- seq starts at 0 and goes up by 1 for every push, whether or not it got through;
- beats a push failed to deliver stay pending and go out again in the next push (the server drops beats it already
  holds), so a lost request loses no beats;
- beat t_ms is the phone clock at the beat, rr_ms the interval ending at that beat, both whole milliseconds.
Synthetic beats are made up (a sine on the heart rate plus noise and drift); they are nobody's data.
Standard library only.
"""
import argparse
import json
import math
import os
import random
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

STATE = Path(__file__).resolve().parents[1] / "data" / "state.json"


def synthetic_beats(mode, rate, other, after, duration, rng):
    """(t_s, rr_ms) for a made-up wearer. 'follow': the heart rate swings with the pacer (respiratory sinus
    arrhythmia, about 3 to 5 bpm each way at slow rates); 'off': it swings at the wearer's own, irregular breathing
    rate; 'switch': follow until `after` seconds, then off."""
    base = rng.uniform(62, 70)
    amp_follow, amp_off = rng.uniform(3.5, 5.0), rng.uniform(1.5, 2.5)
    drift_period, drift_phase = rng.uniform(50, 90), rng.uniform(0, 2 * math.pi)
    phase, own = rng.uniform(0, 2 * math.pi), other
    t, out = 0.0, []
    while t < duration:
        following = mode == "follow" or (mode == "switch" and t < after)
        if following:
            f, amp = rate * rng.uniform(0.97, 1.03), amp_follow   # people follow a pacer closely, not exactly
        else:
            own = min(max(own + rng.gauss(0, 0.3), other * 0.8), other * 1.2)   # spontaneous breathing wanders
            f, amp = own, amp_off
        hr = base + amp * math.sin(phase) + 1.5 * math.sin(2 * math.pi * t / drift_period + drift_phase)
        rr = 60000.0 / hr + rng.gauss(0, 12)
        rr = int(round(min(max(rr, 350), 1600)))
        phase += 2 * math.pi * (f / 60.0) * rr / 1000.0
        t += rr / 1000.0
        out.append((t, rr))
    return out


def recording_beats(index):
    rec = json.loads(STATE.read_text(encoding="utf-8"))["recordings"][index]
    return [(float(s), int(rr)) for s, rr in zip(rec["beat_s"], rec["rr_ms"])], rec


def fake_ppg(t0_s, hr, rng, hz=50):
    return [round(1000 + 40 * math.sin(2 * math.pi * hr / 60 * (t0_s + i / hz)) + rng.gauss(0, 4), 1)
            for i in range(hz)]


class Phone:
    def __init__(self, url, token, timeout=3.0):
        self.url, self.token, self.timeout = url.rstrip("/") + "/api/live/push", token, timeout
        self.counts = {"sent": 0, "ok": 0, "failed": 0, "lost": 0, "repeated": 0, "late": 0, "unacked": 0}

    def post(self, body):
        data = json.dumps(body, separators=(",", ":")).encode("utf-8")
        req = urllib.request.Request(self.url, data=data, method="POST",
                                     headers={"Content-Type": "application/json"})
        if self.token:
            req.add_header("X-EK-Token", self.token)
        self.counts["sent"] += 1
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                ok = json.loads(r.read()).get("ok") is True
        except urllib.error.HTTPError as e:
            try:
                msg = json.loads(e.read()).get("error")
            except ValueError:
                msg = None
            print(f"push {body['seq']}: HTTP {e.code} {msg or ''}".rstrip(), file=sys.stderr)
            ok = False
        except (OSError, ValueError) as e:
            print(f"push {body['seq']}: {type(e).__name__}", file=sys.stderr)
            ok = False
        self.counts["ok" if ok else "failed"] += 1
        return ok


def main(argv=None):
    ap = argparse.ArgumentParser(description="Post beats to the Even Keel live relay as the phone will.")
    ap.add_argument("--mode", choices=("follow", "off", "switch", "recording"), default="follow")
    ap.add_argument("--rate", type=float, default=None, help="pacer, breaths a minute (default 6; recording: none)")
    ap.add_argument("--other-rate", type=float, default=None, help="own breathing rate when not following")
    ap.add_argument("--after", type=float, default=90.0, help="switch: seconds of following before it stops")
    ap.add_argument("--duration", type=float, default=185.0, help="seconds of band time (synthetic modes)")
    ap.add_argument("--index", type=int, default=0, help="recording: which of state.json's recordings")
    ap.add_argument("--url", default="http://127.0.0.1:8770")
    ap.add_argument("--token", default=os.environ.get("EK_LIVE_TOKEN") or None)
    ap.add_argument("--speed", type=float, default=1.0)
    ap.add_argument("--flaky", action="store_true")
    ap.add_argument("--ppg", action="store_true")
    ap.add_argument("--no-stop", action="store_true")
    ap.add_argument("--session", default=None)
    ap.add_argument("--kind", choices=("breathe", "rhythm", "link"), default=None,
                    help="name the session the way the phone does (ek-<kind>-sim-...), still marked simulated")
    ap.add_argument("--truth", default=None)
    ap.add_argument("--seed", type=int, default=None)
    a = ap.parse_args(argv)
    rng = random.Random(a.seed)

    if a.mode == "recording":
        beats, rec = recording_beats(a.index)
        pacer = a.rate if a.rate is not None else rec.get("paced_bpm")
    else:
        pacer = a.rate if a.rate is not None else 6.0
        other = a.other_rate or (14.0 if abs(14.0 - pacer) >= 4 else pacer + 6)
        beats = synthetic_beats(a.mode, pacer, other, a.after, a.duration, rng)
    end_s = math.ceil(beats[-1][0]) if beats else 0
    session = a.session or (f"ek-{a.kind}-sim-{int(time.time())}" if a.kind else f"fake-{a.mode}-{int(time.time())}")
    phone = Phone(a.url, a.token)
    start_ms = int(time.time() * 1000)           # the phone clock at the start of the recording
    t_ms = lambda s: int(round(start_ms + s * 1000))
    truth = [{"t_ms": t_ms(s), "rr_ms": rr} for s, rr in beats]
    if a.truth:
        Path(a.truth).write_text(json.dumps({"session": session, "pacer_bpm": pacer, "beats": truth}),
                                 encoding="utf-8")
    print(f"session {session}: {len(beats)} beats over {end_s} s of band time, pacer {pacer}, "
          f"to {phone.url} at {a.speed:g}x", flush=True)

    pending, i, held, seq = [], 0, None, 0
    t0 = time.monotonic()
    for k in range(end_s + 1):                    # push k goes out k seconds into the recording
        time.sleep(max(0.0, t0 + k / a.speed - time.monotonic()))
        due = []
        while i < len(beats) and beats[i][0] <= k:
            due.append(truth[i])
            i += 1
        last = k == end_s
        recent = [b["rr_ms"] for b in (pending + due)[-5:]]
        body = {"session": session, "seq": seq, "t_ms": t_ms(k), "beats": pending + due,
                "hr": round(60000 / (sum(recent) / len(recent)), 1) if recent else None,
                "snr": round(rng.uniform(8, 18), 1), "worn": True, "pacer_bpm": pacer, "simulated": True,
                "event": "start" if k == 0 else ("stop" if last and not a.no_stop else None)}
        if a.ppg:
            body["ppg"] = {"t0_ms": t_ms(k - 1), "hz": 50, "green": fake_ppg(k - 1, body["hr"] or 60, rng)}
        if last and a.no_stop:
            break                                 # the phone vanished: this push never happens
        seq += 1
        roll = rng.random() if a.flaky and 0 < k < end_s else 1.0
        if roll < 0.04:                           # never left the phone: its beats ride along next time
            phone.counts["lost"] += 1
            pending = body["beats"]
            continue
        if roll < 0.08 and held is None:          # held up on the way: arrives after the next push
            phone.counts["late"] += 1
            held, pending = body, []
            continue
        ok = phone.post(body)
        if held is not None:
            phone.post(held)
            held = None
        if ok and roll < 0.12:                    # arrived, but the answer was lost: sent again with the next push
            phone.counts["unacked"] += 1
            pending = body["beats"]
        elif ok and roll < 0.16:                  # the same request sent twice
            phone.counts["repeated"] += 1
            phone.post(body)
            pending = []
        else:
            pending = [] if ok else body["beats"][-600:]
    if held is not None:
        phone.post(held)
    print(json.dumps({"session": session, "beats": len(beats), "pushes": seq, **phone.counts}), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
