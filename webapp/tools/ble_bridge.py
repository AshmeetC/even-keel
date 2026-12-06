"""Direct link: read heartbeats from a Bluetooth heart-rate sensor and push them to this laptop's live relay. PROTOTYPE.

    python webapp\\tools\\ble_bridge.py --address AA:BB:CC:DD:EE:FF            the device's address (from ble_probe.py)
    python webapp\\tools\\ble_bridge.py --name Polar                           first device advertising 0x180D whose name has it
    python webapp\\tools\\ble_bridge.py --address ... --pacer 6 --token abc    tell the page the pacer rate; token if the server has one
    python webapp\\tools\\ble_bridge.py --address ... --dry-run                print beats, push nothing

Not yet tried with the Sensor Bio band: it works only if the band (or a chest strap) exposes the standard Heart Rate
service 0x180D with RR intervals in its measurements (0x2A37, flags bit 4). Run ble_probe.py first.

What it sends (webapp\\API.md, POST /api/live/push), so the app never takes it for the phone app or for made-up beats:
- session id "bt-direct-<8 base36>": not an ek- phone id, so the app shows it as its own sender, not as the band
  through the phone app; "simulated" is false because the beats are real; extra keys "source":"ble-direct" and
  "device":"<advertised name>" say where they came from (the server ignores unknown keys);
- one push a second, seq from 1, "event":"start" on the first (no beats) and "stop" on the last (Ctrl+C or disconnect);
  a failed push is resent unchanged with the same seq;
- each beat: rr_ms is the interval the sensor sent (1/1024 s, rounded to whole ms). The sensor sends intervals, not
  times, so beat t_ms is this laptop's clock: the newest interval in a notification ends "now", earlier ones step back.
It never makes up an interval: a device that sends heart rate without RR intervals is reported and nothing is pushed.
"""
import argparse
import asyncio
import json
import os
import random
import sys
import time
import urllib.error
import urllib.request

HR_SERVICE = "0000180d-0000-1000-8000-00805f9b34fb"
HR_MEASUREMENT = "00002a37-0000-1000-8000-00805f9b34fb"
NO_RR_GIVE_UP_S = 10.0


def parse_hrm(data):
    """Heart Rate Measurement (0x2A37) bytes -> {hr, contact, energy, rr_present, rr_ms}.
    flags bit 0: heart rate is uint16 (else uint8); bits 1-2: sensor contact (bit 2 = supported, bit 1 = detected);
    bit 3: energy expended uint16 follows; bit 4: one or more RR intervals follow, uint16 each, in 1/1024 s."""
    b = bytes(data)
    if len(b) < 2:
        raise ValueError("measurement too short")
    flags, i = b[0], 1
    if flags & 0x01:
        if len(b) < 3:
            raise ValueError("measurement too short for a 16-bit heart rate")
        hr, i = b[1] | (b[2] << 8), 3
    else:
        hr, i = b[1], 2
    contact = bool(flags & 0x02) if flags & 0x04 else None
    energy = None
    if flags & 0x08 and i + 1 < len(b):
        energy, i = b[i] | (b[i + 1] << 8), i + 2
    rr_present = bool(flags & 0x10)
    rr = []
    if rr_present:
        while i + 1 < len(b):
            rr.append((b[i] | (b[i + 1] << 8)) * 1000.0 / 1024.0)
            i += 2
    return {"hr": hr, "contact": contact, "energy": energy, "rr_present": rr_present, "rr_ms": rr}


class BeatClock:
    """Turns RR intervals into beats on this laptop's clock. The newest interval in a notification ends now; when the
    running cursor drifts more than 1.5 s from that (a gap, a reconnect), it starts again from now."""

    def __init__(self):
        self.cursor = None

    def place(self, rr_list, now_ms):
        total = sum(rr_list)
        if self.cursor is None or abs(self.cursor + total - now_ms) > 1500:
            # on a resync, never step back past a beat already placed: beat times only go forward
            self.cursor = now_ms - total if self.cursor is None else max(now_ms - total, self.cursor)
        out = []
        for rr in rr_list:
            self.cursor += rr
            r = int(round(rr))
            if 1 <= r <= 10000:                           # the relay's own bounds; the page applies the physiological ones
                out.append({"t_ms": int(round(self.cursor)), "rr_ms": r})
        return out


def new_session_id(rng=random):
    while True:                                           # the app reads mock/test/fake/sim in an id as a test sender
        s = "".join(rng.choice("0123456789abcdefghijklmnopqrstuvwxyz") for _ in range(8))
        if not any(w in s for w in ("mock", "test", "fake", "sim")):
            return "bt-direct-" + s


class Relay:
    """Sealed payloads, one a second, sent in order; a failed one is resent unchanged (same seq)."""

    def __init__(self, url, token, session, device, pacer=None, timeout=2.0):
        self.url = url.rstrip("/") + "/api/live/push"
        self.token, self.session, self.device, self.pacer, self.timeout = token, session, device, pacer, timeout
        self.seq, self.queue, self.counts = 0, [], {"pushed": 0, "failed": 0, "beats": 0}
        self.fatal = None

    def seal(self, beats, hr=None, event=None):
        self.seq += 1
        body = {"session": self.session, "seq": self.seq, "t_ms": int(time.time() * 1000), "beats": beats,
                "hr": hr, "snr": None, "worn": None, "pacer_bpm": self.pacer, "event": event, "simulated": False,
                "source": "ble-direct", "device": self.device}
        self.queue.append(json.dumps(body, separators=(",", ":")).encode("utf-8"))
        if len(self.queue) > 600:                         # the server has been away 10 minutes: keep the newest
            del self.queue[:-600]

    def _post(self, data):
        req = urllib.request.Request(self.url, data=data, method="POST", headers={"Content-Type": "application/json"})
        if self.token:
            req.add_header("X-EK-Token", self.token)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                return json.loads(r.read()).get("ok") is True, None
        except urllib.error.HTTPError as e:
            try:
                msg = json.loads(e.read()).get("error")
            except ValueError:
                msg = None
            return False, (e.code, msg)
        except (OSError, ValueError) as e:
            return False, (None, type(e).__name__)

    def flush(self):
        """Send queued payloads in order; stop at the first failure (it goes again next time)."""
        while self.queue:
            ok, err = self._post(self.queue[0])
            if not ok:
                self.counts["failed"] += 1
                code, msg = err
                if code in (400, 401, 403):
                    self.fatal = f"HTTP {code}: {msg or ''}".strip()
                    if code == 401:
                        self.fatal += " (the server wants its token: --token or $EK_LIVE_TOKEN)"
                else:
                    print(f"push failed ({code or msg}); resending next second", file=sys.stderr)
                return False
            self.counts["beats"] += len(json.loads(self.queue.pop(0))["beats"])   # beats the server took
            self.counts["pushed"] += 1
        return True


async def find_device(name):
    from bleak import BleakScanner
    print(f"Scanning 12 s for a Heart Rate device whose name contains {name!r}...", flush=True)
    found = await BleakScanner.discover(timeout=12.0, return_adv=True)
    for address, (dev, adv) in found.items():
        n = adv.local_name or dev.name or ""
        if name.lower() in n.lower() and HR_SERVICE in [u.lower() for u in (adv.service_uuids or [])]:
            return address, n
    return None, None


async def run(a):
    from bleak import BleakClient
    address, label = a.address, None
    if not address:
        address, label = await find_device(a.name)
        if not address:
            print("No such device advertising the Heart Rate service. Try ble_probe.py, then --address.", file=sys.stderr)
            return 2
    session = a.session or new_session_id()
    relay = Relay(a.url, a.token, session, label or address, a.pacer)
    clock = BeatClock()
    state = {"pending": [], "hr": None, "packets": 0, "rr_packets": 0, "first": None, "gone": False}

    def on_data(_, data):
        try:
            m = parse_hrm(bytes(data))
        except ValueError:
            return
        now = time.time() * 1000
        state["packets"] += 1
        state["first"] = state["first"] or now
        state["hr"] = m["hr"]
        if m["rr_ms"]:
            state["rr_packets"] += 1
            beats = clock.place(m["rr_ms"], now)
            state["pending"].extend(beats)
            if a.dry_run or a.verbose:
                print(f"hr {m['hr']:>3}  rr " + " ".join(str(b["rr_ms"]) for b in beats), flush=True)

    def on_gone(_):
        state["gone"] = True

    print(f"Connecting to {address} ...", flush=True)
    async with BleakClient(address, timeout=20.0, disconnected_callback=on_gone) as client:
        label = label or getattr(client, "name", None) or address
        relay.device = label
        if not any(s.uuid.lower() == HR_SERVICE for s in client.services):
            print("This device has no Heart Rate service (0x180D). Nothing to relay.", file=sys.stderr)
            return 2
        await client.start_notify(HR_MEASUREMENT, on_data)
        print(f"Listening. Waiting for RR intervals (giving up after {NO_RR_GIVE_UP_S:g} s without any).", flush=True)
        started = False
        try:
            while not state["gone"]:
                await asyncio.sleep(1.0)
                if not started:
                    if state["rr_packets"]:
                        started = True
                        if not a.dry_run:
                            relay.seal([], hr=state["hr"], event="start")
                        print(f"RR intervals present. Session {session} from {label} "
                              f"{'(dry run, not pushed)' if a.dry_run else 'to ' + relay.url}", flush=True)
                    elif state["first"] and time.time() * 1000 - state["first"] > NO_RR_GIVE_UP_S * 1000:
                        print(f"{label} sends heart rate ({state['hr']} bpm) but no RR intervals in "
                              f"{state['packets']} notifications. The breathing check needs real intervals, "
                              "so nothing was sent.", file=sys.stderr)
                        return 4
                    elif not state["first"] and a.wait and time.monotonic() > a.wait:
                        print("No notifications arrived. Is it worn, and not held by another app?", file=sys.stderr)
                        return 3
                    continue
                beats, state["pending"] = state["pending"], []
                if a.dry_run:
                    continue
                relay.seal(beats, hr=state["hr"])
                await asyncio.to_thread(relay.flush)
                if relay.fatal:
                    print(f"The server refused the push: {relay.fatal}", file=sys.stderr)
                    return 5
        except (KeyboardInterrupt, asyncio.CancelledError):
            pass
        finally:
            if started and not a.dry_run and not relay.fatal:
                relay.seal(state["pending"], hr=state["hr"], event="stop")
                state["pending"] = []
                for _ in range(3):
                    if await asyncio.to_thread(relay.flush):
                        break
            if state["gone"]:
                print("The device disconnected.", file=sys.stderr)
            print(json.dumps({"session": session, "device": label, "packets": state["packets"],
                              "with_rr": state["rr_packets"], **relay.counts}), flush=True)
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(description="Relay a Bluetooth heart-rate sensor's beats to the Even Keel live relay.")
    who = ap.add_mutually_exclusive_group(required=True)
    who.add_argument("--address", help="device address, from ble_probe.py")
    who.add_argument("--name", help="part of the device name; picks the first one advertising 0x180D")
    ap.add_argument("--url", default="http://127.0.0.1:8770")
    ap.add_argument("--token", default=os.environ.get("EK_LIVE_TOKEN") or None)
    ap.add_argument("--pacer", type=float, default=None, help="pacer rate shown on the page (breaths a minute)")
    ap.add_argument("--session", default=None, help="session id (default bt-direct-<random>)")
    ap.add_argument("--dry-run", action="store_true", help="print beats, push nothing")
    ap.add_argument("--verbose", action="store_true")
    a = ap.parse_args(argv)
    a.wait = time.monotonic() + 30.0
    try:
        import bleak  # noqa: F401
    except ImportError:
        print("Needs the bleak package: python -m pip install bleak", file=sys.stderr)
        return 1
    try:
        return asyncio.run(run(a))
    except KeyboardInterrupt:
        return 0
    except Exception as e:
        print(f"Bluetooth error: {type(e).__name__}: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
