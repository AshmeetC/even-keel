"""Unit tests for the 0x2A37 parser and beat clock in webapp/tools/ble_bridge.py. Hand-made bytes, no hardware.
    python webapp\\proto\\directlink\\test_hrm.py      exit code 0 = all passed"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "tools"))
from ble_bridge import BeatClock, Relay, new_session_id, parse_hrm  # noqa: E402

CASES = json.loads((Path(__file__).with_name("hrm_cases.json")).read_text(encoding="utf-8"))
fails = 0


def check(name, got, want):
    global fails
    if got != want:
        fails += 1
        print(f"FAIL {name}: got {got!r}, want {want!r}")
    else:
        print(f"ok   {name}")


for c in CASES:
    m = parse_hrm(bytes(c["bytes"]))
    check(c["name"] + " hr", m["hr"], c["hr"])
    check(c["name"] + " rr_present", m["rr_present"], c["rr_present"])
    check(c["name"] + " rr_ms", [round(x, 3) for x in m["rr_ms"]], c["rr_ms"])
    if "contact" in c:
        check(c["name"] + " contact", m["contact"], c["contact"])
    if "energy" in c:
        check(c["name"] + " energy", m["energy"], c["energy"])

try:
    parse_hrm(b"\x00")
    check("one byte refused", "accepted", "ValueError")
except ValueError:
    check("one byte refused", "ValueError", "ValueError")

# the beat clock: newest interval ends now, the rest step back; later packets continue the cursor
clk = BeatClock()
b1 = clk.place([1000.0, 500.0], 10_000)
check("clock first packet", b1, [{"t_ms": 9500, "rr_ms": 1000}, {"t_ms": 10000, "rr_ms": 500}])
b2 = clk.place([800.0], 10_900)                    # arrives 100 ms late: continue the cursor, do not jump
check("clock continues", b2, [{"t_ms": 10800, "rr_ms": 800}])
b3 = clk.place([800.0], 20_000)                    # after a gap: start again from now
check("clock resyncs after a gap", b3, [{"t_ms": 20000, "rr_ms": 800}])
b4 = clk.place([900.0, 900.0], 20_100)            # more intervals than time passed: never step back before 20000
check("clock never steps back", b4, [{"t_ms": 20900, "rr_ms": 900}, {"t_ms": 21800, "rr_ms": 900}])

# the relay payload: real beats, not simulated, never an ek- phone id, seq from 1, start first
r = Relay("http://127.0.0.1:1", None, new_session_id(), "Test strap", pacer=6)
r.seal([], hr=60, event="start")
r.seal(b1, hr=61)
p1, p2 = (json.loads(x) for x in r.queue)
check("session id is not a phone id", p1["session"].startswith("bt-direct-") and not p1["session"].startswith("ek-"), True)
check("seq from 1", (p1["seq"], p2["seq"]), (1, 2))
check("start event first", (p1["event"], p2["event"]), ("start", None))
check("not simulated, says its source", (p1["simulated"], p1["source"], p1["device"]), (False, "ble-direct", "Test strap"))
check("beats carried unchanged", p2["beats"], b1)

print("all passed" if not fails else f"{fails} failed")
sys.exit(1 if fails else 0)
