// BREATHE live sources. Both hand over beats as {t_ms, rr_ms} on the sender's own clock; the screen pins them to the session clock.
//  - createLive: the band through the phone app. The phone posts beats to this laptop and server.py relays them (see API.md):
//      EventSource /api/live/stream: "hello" {server_ms}, "status" {connected, session, last_push_ms, stopped},
//      "beats" {session, seq, beats: [{t_ms, rr_ms}], hr, snr, worn, pacer_bpm, event}; GET /api/live/status -> {connected, last_push_ms, session, ...}
//      GET /api/live/beats?session=<id>[&since_ms=n] -> the session's beats so far (a page opened mid-session, and after a reconnect)
//    On a plain static host (or an older server) the endpoint is absent: available becomes false and nothing else happens.
//    Who is sending is read from the session id (app\ios\SPEC\CONTRACTS.md 2): "ek-breathe-..." a Breathe session in the phone app,
//    "ek-sim-..." simulated beats from a debug build, "ek-replay-..." a saved recording sent again, "ek-link-" / "ek-rhythm-" the
//    stream with no pacer, "fake-..." tools\fake_phone.py (made-up beats), "bt-direct-..." the Direct link (a Bluetooth heart
//    sensor read directly, proto\directlink and tools\ble_bridge.py). Anything else is an unknown sender.
//  - createStrap: experimental. A Bluetooth chest strap through the standard Heart Rate service (0x180D), which carries RR intervals.
import { RR_MIN, RR_MAX } from "./engine.js";
import { PUBLIC } from "../../ui/publicmode.js";

const STATUS_URL = "api/live/status", STREAM_URL = "api/live/stream", BEATS_URL = "api/live/beats";
const parse = text => { try { return JSON.parse(text); } catch { return null; } };
const numOf = v => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);

/** "ek-breathe-mxc5cg00" -> "breathe"; also sim | replay | stream | fake | direct | unknown; null for no session */
export function sessionKind(id) {
  const s = typeof id === "string" ? id : "";
  if (!s) return null;
  if (s.startsWith("ek-breathe-")) return "breathe";
  if (s.startsWith("ek-sim-")) return "sim";
  if (s.startsWith("ek-replay-")) return "replay";
  if (/^ek-(link|rhythm)-/.test(s)) return "stream";
  if (s.startsWith("fake-")) return "fake";
  if (s.startsWith("bt-direct-")) return "direct";      // the Direct link: a Bluetooth heart sensor read directly, not the phone app
  return "unknown";
}

/** One beat as sent, or null if it is corrupt: times and intervals must be finite numbers, intervals 300 to 2000 ms. */
export function cleanBeat(b) {
  const t = numOf(b && b.t_ms), rr = numOf(b && b.rr_ms);
  if (!Number.isFinite(t) || t <= 0 || !Number.isFinite(rr) || rr < RR_MIN || rr > RR_MAX) return null;
  return { t_ms: t, rr_ms: rr };
}

/**
 * createLive({onBeats(beats, state, meta), onChange(state), onEvent(type, state), backfill}) -> {state, start(), stop()}
 * onBeats gets only clean beats it has not had before, in time order within the batch; meta = {session, event, backfill}.
 * onEvent: "start" (the sender's first push of a session), "stop" (its last), "session" (a new session id seen without a start).
 * backfill: true to fetch the beats a session already holds when the page opens mid-session or the stream reconnects.
 */
export function createLive({ onBeats, onChange, onEvent, backfill = false }) {
  // available: null = not asked yet, false = no such endpoint, true = the relay is there
  const state = { available: null, open: false, connected: false, session: null, kind: null, stopped: false, started: false,
    lastPushMs: 0, lastBeatAt: 0, hr: null, snr: null, worn: null, pacerBpm: null, beatsSeen: 0, firstBeat: null, newestMs: 0,
    simulated: false, startMs: null };   // simulated: the server marks the stand-in and debug senders; startMs: the start push's own t_ms, if relayed
  let es = null, stopped = false, retry = 0, seqs = new Set(), stamps = new Set(), hellos = 0;
  const changed = () => { if (!stopped && onChange) onChange(state); };
  const emit = type => { if (!stopped && onEvent) onEvent(type, state); };

  function newSession(id) {
    if (id === undefined || id === null || id === state.session) return false;
    state.session = id; state.kind = sessionKind(id); state.stopped = false; state.started = false;
    state.firstBeat = null; state.newestMs = 0; state.pacerBpm = null; state.simulated = false; state.startMs = null;
    seqs = new Set(); stamps = new Set();       // a new phone session starts its sequence numbers again
    return true;
  }
  /** The server says who is made up: once a session is marked simulated it stays so. */
  const markSim = j => { if (j && j.simulated === true) state.simulated = true; };
  /** The relay restarted (or forgot the session): drop the old one instead of reading it as stalled. */
  function clearSession() {
    state.session = null; state.kind = null; state.stopped = false; state.started = false; state.firstBeat = null;
    state.newestMs = 0; state.lastBeatAt = 0; state.pacerBpm = null; state.simulated = false; state.startMs = null;
    seqs = new Set(); stamps = new Set();
    emit("session");
  }
  const dup = t => { const r = Math.round(t); for (let d = -2; d <= 2; d++) if (stamps.has(r + d)) return true; return false; };
  /** File beats for the current session: corrupt and repeated ones are dropped here, before anything can score them. */
  function take(list, meta) {
    const fresh = [];
    for (const raw of Array.isArray(list) ? list : []) {
      const b = cleanBeat(raw);
      if (!b || dup(b.t_ms)) continue;                                                               // corrupt, or a beat sent twice
      stamps.add(Math.round(b.t_ms)); fresh.push(b);
    }
    fresh.sort((a, b) => a.t_ms - b.t_ms);                                                          // order inside a batch; across batches the session files them
    for (const b of fresh) {
      if (!state.firstBeat || b.t_ms < state.firstBeat.t_ms) state.firstBeat = b;
      if (b.t_ms > state.newestMs) state.newestMs = b.t_ms;
    }
    state.beatsSeen += fresh.length;
    if (fresh.length && onBeats) onBeats(fresh, state, meta);
    return fresh.length;
  }
  function setPacer(v) { const p = numOf(v); if (Number.isFinite(p) && p > 0 && p <= 60) state.pacerBpm = p; }
  function onStatus(j) {
    if (!j) return;
    if (j.session === null && state.session !== null) clearSession();
    const isNew = newSession(j.session);
    markSim(j);
    state.connected = !!j.connected;
    if (j.last_push_ms) state.lastPushMs = j.last_push_ms;
    if (j.pacer_bpm !== undefined) setPacer(j.pacer_bpm);
    const wasStopped = state.stopped;
    if (j.stopped !== undefined) state.stopped = !!j.stopped;
    if (isNew) { emit("session"); if (backfill && !state.stopped) fill(); }
    if (state.stopped && !wasStopped) emit("stop");
    changed();
  }
  function onBeatsEvent(j) {
    if (!j || !Array.isArray(j.beats)) return;
    const isNew = newSession(j.session);
    markSim(j);
    if (j.seq !== undefined && j.seq !== null) { if (seqs.has(j.seq)) return; seqs.add(j.seq); }        // a batch sent twice
    if (j.pacer_bpm !== undefined) setPacer(j.pacer_bpm);
    for (const k of ["hr", "snr", "worn"]) if (j[k] !== undefined) state[k] = j[k];
    state.connected = true;
    if (j.event === "start") { state.started = true; const t = numOf(j.t_ms); if (Number.isFinite(t) && t > 0) state.startMs = t; }
    if (j.event === "start" || isNew) emit(j.event === "start" ? "start" : "session");
    const n = take(j.beats, { session: state.session, event: j.event || null, backfill: false });
    if (n) state.lastBeatAt = performance.now();
    if (j.event === "stop" && !state.stopped) { state.stopped = true; emit("stop"); }
    changed();
  }
  /** The beats a session already holds: for a page opened mid-session, and to fill the gap after a reconnect. */
  async function fill() {
    const id = state.session;
    if (!id) return;
    const since = state.newestMs ? `&since_ms=${encodeURIComponent(state.newestMs)}` : "";
    let j = null;
    try { const r = await fetch(`${BEATS_URL}?session=${encodeURIComponent(id)}${since}`, { cache: "no-store" }); if (r.ok) j = await r.json().catch(() => null); } catch { j = null; }
    if (stopped || !j || j.ok !== true || j.session !== state.session) return;
    if (j.pacer_bpm !== undefined) setPacer(j.pacer_bpm);
    markSim(j);
    if (j.stopped) state.stopped = true;
    const n = take(j.beats, { session: id, event: null, backfill: true });
    if (n) { if (j.last_push_ms) state.lastPushMs = j.last_push_ms; emit("backfill"); }
    changed();
  }
  function open() {
    if (stopped || es || !("EventSource" in window)) return;
    es = new EventSource(STREAM_URL);
    es.addEventListener("open", () => { state.open = true; changed(); });
    es.addEventListener("hello", () => { state.open = true; hellos++; if (backfill && hellos > 1) fill(); changed(); });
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
    if (PUBLIC.on) { state.available = false; changed(); return; }                 // a public copy has no relay: never ask, never retry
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
      const beats = rrs.map(rr => { cursor += rr; return { t_ms: cursor, rr_ms: rr }; }).map(cleanBeat).filter(Boolean);
      state.lastBeatAt = performance.now();
      if (beats.length && onBeats) onBeats(beats, state);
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
