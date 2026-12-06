// BREATHE live sources. Both hand over beats as {t_ms, rr_ms} on the sender's own clock; the screen pins them to the session clock.
//  - createLive: the band through the phone app. The phone posts beats to this laptop and server.py relays them (see API.md):
//      EventSource /api/live/stream: "hello" {server_ms}, "status" {connected, session, last_push_ms},
//      "beats" {session, seq, beats: [{t_ms, rr_ms}], hr, snr, worn, pacer_bpm}; GET /api/live/status -> {connected, last_push_ms, session, beats_buffered}
//    On a plain static host (or an older server) the endpoint is absent: available becomes false and nothing else happens.
//  - createStrap: experimental. A Bluetooth chest strap through the standard Heart Rate service (0x180D), which carries RR intervals.

const STATUS_URL = "api/live/status", STREAM_URL = "api/live/stream";
const parse = text => { try { return JSON.parse(text); } catch { return null; } };

/** createLive({onBeats(beats, meta), onChange()}) -> {state, start(), stop()} */
export function createLive({ onBeats, onChange }) {
  // available: null = not asked yet, false = no such endpoint, true = the relay is there
  const state = { available: null, open: false, connected: false, session: null, lastPushMs: 0, lastBeatAt: 0, hr: null, snr: null, worn: null, pacerBpm: null, beatsSeen: 0 };
  let es = null, stopped = false, retry = 0, seqs = new Set(), stamps = new Set();
  const changed = () => { if (!stopped && onChange) onChange(state); };

  function newSession(id) {
    if (id === undefined || id === null || id === state.session) return;
    state.session = id; seqs = new Set(); stamps = new Set();       // a new phone session starts its sequence numbers again
  }
  function onStatus(j) {
    if (!j) return;
    newSession(j.session);
    state.connected = !!j.connected;
    if (j.last_push_ms) state.lastPushMs = j.last_push_ms;
    changed();
  }
  function onBeatsEvent(j) {
    if (!j || !Array.isArray(j.beats)) return;
    newSession(j.session);
    if (j.seq !== undefined && j.seq !== null) { if (seqs.has(j.seq)) return; seqs.add(j.seq); }        // a batch sent twice
    const fresh = [];
    for (const b of j.beats) {
      const t = Number(b && b.t_ms), rr = Number(b && b.rr_ms);
      if (!Number.isFinite(t) || !(rr > 0) || stamps.has(t)) continue;                                  // a beat sent twice
      stamps.add(t); fresh.push({ t_ms: t, rr_ms: rr });
    }
    fresh.sort((a, b) => a.t_ms - b.t_ms);                                                              // order inside a batch; across batches the session files them
    state.connected = true; state.lastBeatAt = performance.now(); state.beatsSeen += fresh.length;
    for (const k of ["hr", "snr", "worn"]) if (j[k] !== undefined) state[k] = j[k];
    if (j.pacer_bpm !== undefined) state.pacerBpm = j.pacer_bpm;
    if (fresh.length && onBeats) onBeats(fresh, state);
    changed();
  }
  function open() {
    if (stopped || es || !("EventSource" in window)) return;
    es = new EventSource(STREAM_URL);
    es.addEventListener("open", () => { state.open = true; changed(); });
    es.addEventListener("hello", () => { state.open = true; changed(); });
    es.addEventListener("status", e => onStatus(parse(e.data)));
    es.addEventListener("beats", e => onBeatsEvent(parse(e.data)));
    es.addEventListener("error", () => {
      state.open = false;
      if (es && es.readyState === 2) { es.close(); es = null; state.connected = false; retry = setTimeout(probe, 4000); }      // closed for good: ask again
      changed();
    });
  }
  async function probe() {
    if (stopped) return;
    let ok = false, j = null;
    try { const r = await fetch(STATUS_URL, { cache: "no-store" }); ok = r.ok; if (ok) j = await r.json().catch(() => null); } catch { ok = false; }
    if (stopped) return;
    if (ok && j && typeof j === "object") { state.available = true; onStatus(j); open(); }
    else { state.available = false; changed(); retry = setTimeout(probe, 10000); }                       // the relay may be started later
  }
  return {
    state,
    start() { stopped = false; probe(); },
    stop() { stopped = true; clearTimeout(retry); if (es) { es.close(); es = null; } },
  };
}

/** createStrap({onBeats(beats, meta), onChange()}) -> {state, supported, connect(), stop()}. Needs a tap: browsers only show the device picker after one. */
export function createStrap({ onBeats, onChange }) {
  const supported = typeof navigator !== "undefined" && !!navigator.bluetooth;
  const state = { supported, status: "idle", name: null, hr: null, lastBeatAt: 0, hasRR: null, error: null };   // status: idle | asking | connecting | live | lost | failed
  let device = null, ch = null, cursor = null, stopped = false;
  const changed = () => { if (!stopped && onChange) onChange(state); };

  function onValue(e) {
    const dv = e.target.value; if (!dv || dv.byteLength < 2) return;
    const flags = dv.getUint8(0); let i = 1;
    state.hr = flags & 1 ? dv.getUint16(i, true) : dv.getUint8(i); i += flags & 1 ? 2 : 1;
    if (flags & 8) i += 2;                                           // energy expended
    const rrs = [];
    if (flags & 16) for (; i + 1 < dv.byteLength; i += 2) rrs.push((dv.getUint16(i, true) / 1024) * 1000);   // RR in 1/1024 s
    state.hasRR = !!(flags & 16) || (state.hasRR === true);
    if (rrs.length) {
      // the strap sends intervals, not times: the newest beat is taken as "now", the rest are stepped back from it
      const now = Date.now(), sum = rrs.reduce((a, b) => a + b, 0);
      if (cursor === null || Math.abs(cursor + sum - now) > 1500) cursor = now - sum;
      const beats = rrs.map(rr => { cursor += rr; return { t_ms: cursor, rr_ms: rr }; });
      state.lastBeatAt = performance.now();
      if (onBeats) onBeats(beats, state);
    }
    changed();
  }
  return {
    state, supported,
    async connect() {
      if (!supported) return;
      try {
        state.status = "asking"; state.error = null; changed();
        device = await navigator.bluetooth.requestDevice({ filters: [{ services: ["heart_rate"] }] });
        state.name = device.name || "Heart rate strap"; state.status = "connecting"; changed();
        device.addEventListener("gattserverdisconnected", () => { state.status = "lost"; cursor = null; changed(); });
        const server = await device.gatt.connect();
        const svc = await server.getPrimaryService("heart_rate");
        ch = await svc.getCharacteristic("heart_rate_measurement");
        ch.addEventListener("characteristicvaluechanged", onValue);
        await ch.startNotifications();
        state.status = "live"; changed();
      } catch (err) {
        state.status = err && err.name === "NotFoundError" ? "idle" : "failed";       // NotFoundError: the picker was closed
        state.error = state.status === "failed" ? String((err && err.message) || err) : null; changed();
      }
    },
    stop() {
      stopped = true;
      try { if (ch) ch.removeEventListener("characteristicvaluechanged", onValue); } catch { /* already gone */ }
      try { if (device && device.gatt && device.gatt.connected) device.gatt.disconnect(); } catch { /* already gone */ }
    },
  };
}
