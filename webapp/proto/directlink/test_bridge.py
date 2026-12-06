"""ble_bridge.py end to end without hardware: a stand-in bleak module feeds hand-made 0x2A37 bytes to the bridge's own
run(), which pushes to a server this test starts itself (spare port, throwaway live folder, a token). It never touches the
pitch server or the real live folder.

    python webapp\\proto\\directlink\\test_bridge.py [--port 8793]      about 25 s; exit code 0 = all passed

Checks: a sensor with RR intervals gives a bt-direct- session, not simulated, start then beats then stop, every interval
as sent; a sensor with heart rate only pushes nothing and exits 4; a wrong token exits 5 and says why.
"""
import argparse
import asyncio
import json
import subprocess
import sys
import tempfile
import time
import types
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
WEBAPP = HERE.parents[1]
sys.path.insert(0, str(WEBAPP / "tools"))
TOKEN = "k9k9k9"
fails = 0


def check(name, ok, detail=""):
    global fails
    fails += not ok
    print(f"{'ok  ' if ok else 'FAIL'} {name}" + (f"  ({detail})" if detail and not ok else ""))


def packet(hr, rrs):
    """8-bit heart rate, contact detected, RR intervals in 1/1024 s when given."""
    b = [0x06 | (0x10 if rrs else 0), hr]
    for rr in rrs:
        u = round(rr * 1.024)
        b += [u & 255, u >> 8]
    return bytes(b)


def stand_in_bleak(packets, every_s):
    """A module that looks like bleak to ble_bridge.run(): one device with the Heart Rate service, which sends the given
    packets and then drops the connection."""
    mod = types.ModuleType("bleak")

    class Ch:
        uuid, description, properties = "00002a37-0000-1000-8000-00805f9b34fb", "Heart Rate Measurement", ["notify"]

    class Svc:
        uuid, description, characteristics = "0000180d-0000-1000-8000-00805f9b34fb", "Heart Rate", [Ch()]

    class Client:
        def __init__(self, address, timeout=20.0, disconnected_callback=None):
            self.cb, self.name, self.services, self.task = disconnected_callback, "Stand-in strap", [Svc()], None

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            if self.task:
                self.task.cancel()

        async def start_notify(self, uuid, fn):
            async def feed():
                for p in packets:
                    fn(None, bytearray(p))
                    await asyncio.sleep(every_s)
                if self.cb:
                    self.cb(self)
            self.task = asyncio.get_running_loop().create_task(feed())

        async def stop_notify(self, uuid):
            if self.task:
                self.task.cancel()

    mod.BleakClient = Client
    return mod


def get(port, path):
    with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=5) as r:
        return json.loads(r.read())


def run_bridge(port, packets, every_s, token=TOKEN, give_up_s=None):
    import ble_bridge
    sys.modules["bleak"] = stand_in_bleak(packets, every_s)
    if give_up_s is not None:
        ble_bridge.NO_RR_GIVE_UP_S = give_up_s
    args = ["--address", "00:00:00:00:00:00", "--url", f"http://127.0.0.1:{port}", "--pacer", "6"]
    return ble_bridge.main(args + (["--token", token] if token else []))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8793)
    a = ap.parse_args()
    if a.port == 8770:
        sys.exit("Refusing to use the pitch server's port.")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        live = Path(tmp) / "live"
        proc = subprocess.Popen([sys.executable, str(WEBAPP / "server.py"), "--port", str(a.port), "--no-sync",
                                 "--live-token", TOKEN, "--live-dir", str(live)],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                try:
                    get(a.port, "/api/health")
                    break
                except OSError:
                    time.sleep(0.1)
            else:
                sys.exit(f"The test server did not start on {a.port} (is the port taken?).")

            # 1. a sensor that sends RR intervals: 24 packets, 4 a second, about 6 s, then it drops the connection
            rrs = [[800], [820, 840], [860], [880], [900, 760], [780]] * 4
            code = run_bridge(a.port, [packet(72, r) for r in rrs], 0.25)
            st = get(a.port, "/api/live/status")
            sess = st.get("session") or ""
            check("exit code 0 after the sensor drops", code == 0, code)
            check("session id is bt-direct-, not a phone id", sess.startswith("bt-direct-"), sess)
            check("not marked simulated", st.get("simulated") is False, st)
            check("stop push arrived", st.get("stopped") is True, st)
            held = get(a.port, f"/api/live/beats?session={sess}")
            got = [b["rr_ms"] for b in held.get("beats", [])]
            want = [round(round(x * 1.024) * 1000 / 1024) for r in rrs for x in r]
            check("every interval arrived, as sent", got == want, f"{len(got)} of {len(want)}")
            ts = [b["t_ms"] for b in held.get("beats", [])]
            check("beat times only go forward", all(q > p for p, q in zip(ts, ts[1:])))
            check("pacer rate passed on", held.get("pacer_bpm") == 6, held.get("pacer_bpm"))
            saved = live / f"{sess}.json"
            for _ in range(30):
                if saved.is_file():
                    break
                time.sleep(0.1)
            doc = json.loads(saved.read_text()) if saved.is_file() else {}
            check("saved as a real session (not under simulated)", doc.get("simulated") is False and doc.get("stopped") is True,
                  saved.name)

            # 2. heart rate only: nothing pushed, exit 4
            code = run_bridge(a.port, [packet(70, [])] * 20, 0.25, give_up_s=2.0)
            st2 = get(a.port, "/api/live/status")
            check("heart rate only: exit code 4", code == 4, code)
            check("heart rate only: nothing pushed", st2.get("session") == sess, st2.get("session"))

            # 3. wrong token: refused, exit 5
            code = run_bridge(a.port, [packet(72, [800])] * 12, 0.25, token="wrong0")
            check("wrong token: exit code 5", code == 5, code)

            # 4. ble_probe.py --connect (the wearer's check) on the same stand-ins: says YES with RR, NO RR without
            import ble_probe
            sys.modules["bleak"] = stand_in_bleak([packet(72, [800, 820])] * 8, 0.2)
            check("probe --connect: RR present, exit 0", ble_probe.main(["--connect", "00:00:00:00:00:00", "--listen", "1.5"]) == 0)
            sys.modules["bleak"] = stand_in_bleak([packet(72, [])] * 8, 0.2)
            check("probe --connect: heart rate only, exit 4", ble_probe.main(["--connect", "00:00:00:00:00:00", "--listen", "1.5"]) == 4)
            sys.modules["bleak"] = stand_in_bleak([bytes([0x10])] + [packet(72, [800])] * 4, 0.2)
            check("probe --connect: a short packet is reported, not a crash",
                  ble_probe.main(["--connect", "00:00:00:00:00:00", "--listen", "1.5"]) == 0)
        finally:
            proc.terminate()
            proc.wait(timeout=5)
    print("all passed" if not fails else f"{fails} failed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
