// Direct link: pure logic, no DOM, so node can test it (test_hrm.mjs). The same rules as webapp/tools/ble_bridge.py.

/** Heart Rate Measurement (0x2A37) -> {hr, contact, energy, rrPresent, rr} (rr in ms, unrounded).
 *  flags bit 0: heart rate is uint16 (else uint8); bits 1-2: sensor contact (bit 2 = supported, bit 1 = detected);
 *  bit 3: energy expended uint16 follows; bit 4: one or more RR intervals follow, uint16 each, in 1/1024 s.
 *  Accepts a DataView (what Web Bluetooth gives), an ArrayBuffer, a Uint8Array or a plain array of bytes. */
export function parseHRM(input) {
  const b = input instanceof DataView ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
    : input instanceof ArrayBuffer ? new Uint8Array(input) : Uint8Array.from(input);
  if (b.length < 2) throw new Error("measurement too short");
  const flags = b[0];
  let i, hr;
  if (flags & 0x01) { if (b.length < 3) throw new Error("measurement too short for a 16-bit heart rate"); hr = b[1] | (b[2] << 8); i = 3; }
  else { hr = b[1]; i = 2; }
  const contact = flags & 0x04 ? !!(flags & 0x02) : null;
  let energy = null;
  if (flags & 0x08 && i + 1 < b.length) { energy = b[i] | (b[i + 1] << 8); i += 2; }
  const rrPresent = !!(flags & 0x10), rr = [];
  if (rrPresent) for (; i + 1 < b.length; i += 2) rr.push(((b[i] | (b[i + 1] << 8)) * 1000) / 1024);
  return { hr, contact, energy, rrPresent, rr };
}

/** The sensor sends intervals, not times. The newest interval in a notification ends "now" (this laptop's clock); the
 *  rest step back from it. Later notifications continue the cursor unless it has drifted more than 1.5 s (a gap). */
export function createBeatClock() {
  let cursor = null;
  return {
    place(rrList, nowMs) {
      const total = rrList.reduce((a, x) => a + x, 0);
      // on a resync, never step back past a beat already placed: beat times only go forward
      if (cursor === null || Math.abs(cursor + total - nowMs) > 1500) cursor = cursor === null ? nowMs - total : Math.max(nowMs - total, cursor);
      const out = [];
      for (const rr of rrList) {
        cursor += rr;
        const r = Math.round(rr);
        if (r >= 1 && r <= 10000) out.push({ t_ms: Math.round(cursor), rr_ms: r });
      }
      return out;
    },
    reset() { cursor = null; },
  };
}

/** "bt-direct-<8 base36>": not an ek- phone id, so the app never takes it for the phone app; no sim/test/fake in it. */
export function newSessionId(rand = Math.random) {
  const abc = "0123456789abcdefghijklmnopqrstuvwxyz";
  let s;
  do { s = ""; for (let k = 0; k < 8; k++) s += abc[Math.floor(rand() * 36)]; } while (/mock|test|fake|sim/.test(s));   // the app reads those as a test sender
  return "bt-direct-" + s;
}

/** One relay payload (webapp/API.md, POST /api/live/push). Real beats: "simulated" is false; "source" names the route. */
export function payload({ session, seq, beats, hr = null, event = null, pacer = null, device = null, now = Date.now() }) {
  return { session, seq, t_ms: Math.round(now), beats, hr, snr: null, worn: null, pacer_bpm: pacer, event, simulated: false,
    source: "ble-direct", device };
}
