"""Look for Bluetooth heart-rate senders near this laptop. PROTOTYPE, not yet tried with the band.

    python webapp\\tools\\ble_probe.py                      scan about 12 s, list every device seen (passive, connects to nothing)
    python webapp\\tools\\ble_probe.py --seconds 20         scan longer
    python webapp\\tools\\ble_probe.py --connect ADDRESS    connect to one device, list its services, and listen to its
                                                          Heart Rate Measurement for a few seconds to see if RR intervals come

The standard Heart Rate service is 0x180D; its measurement characteristic 0x2A37 carries the heart rate and, when bit 4
of its flags is set, one or more RR intervals in 1/1024 s. The breathing check needs those intervals.

--connect is for the wearer to run: connecting may take the band off its phone for a moment. The plain scan only
listens to advertisements. Needs the bleak package (pip install bleak).
"""
import argparse
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ble_bridge import HR_SERVICE, HR_MEASUREMENT, parse_hrm  # noqa: E402

BAND_HINTS = ("sensor", "sb", "senbio")


def short(uuid):
    """'0000180d-0000-1000-8000-00805f9b34fb' -> '0x180D'; anything else unchanged."""
    u = str(uuid).lower()
    if u.startswith("0000") and u.endswith("-0000-1000-8000-00805f9b34fb"):
        return "0x" + u[4:8].upper()
    return u


async def scan(seconds):
    from bleak import BleakScanner
    print(f"Scanning for {seconds:g} s (reading advertisements; connects to nothing, pairs with nothing)...", flush=True)
    found = await BleakScanner.discover(timeout=seconds, return_adv=True)
    rows = []
    for address, (dev, adv) in found.items():
        uuids = [short(u) for u in (adv.service_uuids or [])]
        name = adv.local_name or dev.name or ""
        rows.append((adv.rssi if adv.rssi is not None else -999, address, name, uuids))
    rows.sort(key=lambda r: -r[0])
    hr_n = hint_n = 0
    for rssi, address, name, uuids in rows:
        hr = "0x180D" in uuids
        hint = any(h in name.lower() for h in BAND_HINTS)
        hr_n += hr
        hint_n += hint and not hr
        mark = "HR " if hr else ("?  " if hint else "   ")
        print(f"{mark}{address}  {rssi:>4} dBm  {name or '(no name)':<28} {', '.join(uuids) or '-'}")
    print(f"\n{len(rows)} devices seen, {hr_n} advertising the Heart Rate service (0x180D, marked HR).")
    if hint_n:
        print(f"{hint_n} marked ? : the name looks like it could be the band.")
    print("Many devices list their services only after a connection, and a band held by its phone may not advertise "
          "at all, so a device without 0x180D here may still have it (try --connect, as the wearer).")
    return 0


async def probe(address, listen_s):
    from bleak import BleakClient
    print(f"Connecting to {address} ...", flush=True)
    async with BleakClient(address, timeout=20.0) as client:
        services = client.services
        has_hr = False
        for svc in services:
            print(f"service {short(svc.uuid)}  {svc.description}")
            for ch in svc.characteristics:
                print(f"    char {short(ch.uuid)}  {ch.description}  [{', '.join(ch.properties)}]")
                if short(ch.uuid) == "0x2A37":
                    has_hr = True
        if not has_hr:
            print("\nNo Heart Rate Measurement (0x2A37) on this device. The direct link cannot use it.")
            return 2
        print(f"\nHeart Rate Measurement found. Listening {listen_s:g} s for notifications...", flush=True)
        seen = {"packets": 0, "with_rr": 0, "rr": 0}

        def on_data(_, data):
            try:
                m = parse_hrm(bytes(data))
            except ValueError as e:
                print(f"  a notification could not be read ({e}): {bytes(data).hex()}")
                return
            seen["packets"] += 1
            if m["rr_present"]:
                seen["with_rr"] += 1
                seen["rr"] += len(m["rr_ms"])
            rr = ", ".join(f"{x:.0f}" for x in m["rr_ms"]) or "none"
            print(f"  hr {m['hr']} bpm, contact {m['contact']}, RR ms: {rr}")

        await client.start_notify(HR_MEASUREMENT, on_data)
        await asyncio.sleep(listen_s)
        await client.stop_notify(HR_MEASUREMENT)
    if seen["packets"] == 0:
        print("No notifications arrived. The sensor may need to be worn, or another app may hold it.")
        return 3
    if seen["with_rr"]:
        print(f"\nYES: {seen['with_rr']} of {seen['packets']} notifications carried RR intervals ({seen['rr']} in all). "
              "ble_bridge.py can feed the breathing check from it.")
        return 0
    print(f"\nNO RR: {seen['packets']} notifications, none with RR intervals (flags bit 4 never set). Heart rate only; "
          "the breathing check cannot use it.")
    return 4


def main(argv=None):
    ap = argparse.ArgumentParser(description="List Bluetooth devices nearby and look for the Heart Rate service.")
    ap.add_argument("--seconds", type=float, default=12.0, help="scan length (default 12)")
    ap.add_argument("--connect", metavar="ADDRESS", help="connect to this device and check its Heart Rate service")
    ap.add_argument("--listen", type=float, default=10.0, help="with --connect: seconds to listen (default 10)")
    a = ap.parse_args(argv)
    try:
        import bleak  # noqa: F401
    except ImportError:
        print("Needs the bleak package: python -m pip install bleak", file=sys.stderr)
        return 1
    try:
        return asyncio.run(probe(a.connect, a.listen) if a.connect else scan(a.seconds))
    except Exception as e:  # Bluetooth off, adapter missing, device gone
        print(f"Bluetooth error: {type(e).__name__}: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
