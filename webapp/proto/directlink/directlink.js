// Direct link (PROTOTYPE): Web Bluetooth Heart Rate service -> beats on screen -> optionally the live relay (webapp/API.md).
// Never tried with the band. ?sample=1 plays hand-made packets through the same parser (labelled SAMPLE, never relayed);
// ?sample=norr plays packets with heart rate but no intervals.
import { parseHRM, createBeatClock, newSessionId, payload } from "./hrm.js";

const $ = id => document.getElementById(id);
const q = new URLSearchParams(location.search);
const SAMPLE = q.get("sample");
const NO_RR_GIVE_UP_MS = 10000, WINDOW_MS = 60000, PUSH_URL = "api/live/push";

const ui = { go: $("go"), status: $("status"), more: $("more"), bpm: $("bpm"), bpmBlock: $("bpmBlock"), dev: $("dev"), rr: $("rr"),
  beats: $("beats"), last: $("last"), packets: $("packets"), contact: $("contact"), relay: $("relay"), relayNote: $("relayNote"),
  relayState: $("relayState"), relaySession: $("relaySession"), pushes: $("pushes"), tokenBox: $("tokenBox"), token: $("token"),
  tacho: $("tacho"), slipWhen: $("slipWhen") };

// status: idle | asking | connecting | live | lost | failed | unsupported
const S = { status: "idle", name: null, device: null, ch: null, hr: null, contact: null, packets: 0, rrPackets: 0, firstAt: 0,
  rrPresent: null, beats: [], total: 0, lastRR: null, error: null };
const clock = createBeatClock();

/* ---------- the relay: one sealed payload a second, a failed one resent unchanged ---------- */
const R = { on: false, session: null, seq: 0, queue: [], pending: [], inFlight: false, pushes: 0, failed: 0, timer: 0, needToken: false, error: null };
function seal(beats, event = null) {
  R.seq += 1;
  R.queue.push(JSON.stringify(payload({ session: R.session, seq: R.seq, beats, hr: S.hr, event, device: S.name })));
  if (R.queue.length > 600) R.queue.splice(0, R.queue.length - 600);
}
function headers() {
  const h = { "Content-Type": "application/json" }, t = ui.token.value.trim();
  if (t) h["X-EK-Token"] = t;
  return h;
}
async function flush() {
  if (R.inFlight) return;
  R.inFlight = true;
  try {
    while (R.queue.length) {
      let res, body = null;
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 2000);
        res = await fetch(PUSH_URL, { method: "POST", headers: headers(), body: R.queue[0], signal: ctl.signal });
        clearTimeout(to);
        try { body = await res.json(); } catch { body = null; }
      } catch { R.failed++; R.error = "The laptop's live relay did not answer. Retrying each second."; break; }
      if (res.ok && body && body.ok) { R.queue.shift(); R.pushes++; R.error = null; R.needToken = false; continue; }
      R.failed++;
      if (res.status === 401) { R.needToken = true; R.error = "The server wants its live token. Type it below; the beats wait until then."; }
      else if (res.status === 404) R.error = "There is no live relay on this server. Start it with webapp/server.py.";
      else if (res.status === 400) { R.error = (body && body.error) || "The relay refused a push."; R.queue.shift(); continue; }
      else R.error = (body && body.error) || `The relay answered ${res.status}. Retrying each second.`;
      break;
    }
  } finally { R.inFlight = false; paint(); }
}
function relayStart() {
  if (SAMPLE || !(S.status === "live" && S.rrPresent)) { ui.relay.checked = false; return; }
  R.on = true; R.session = newSessionId(); R.seq = 0; R.queue = []; R.pending = []; R.pushes = 0; R.failed = 0; R.error = null;
  seal([], "start");
  flush();
  clearInterval(R.timer);
  R.timer = setInterval(() => { const b = R.pending; R.pending = []; seal(b); flush(); }, 1000);
  paint();
}
function relayStop() {
  if (!R.on) return;
  clearInterval(R.timer); R.on = false;
  const b = R.pending; R.pending = [];
  seal(b, "stop"); flush();
  ui.relay.checked = false;
  paint();
}
addEventListener("pagehide", () => {
  if (!R.on) return;
  R.on = false;
  const b = R.pending; R.pending = []; seal(b, "stop");
  for (const body of R.queue.slice(-3)) { try { fetch(PUSH_URL, { method: "POST", headers: headers(), body, keepalive: true }); } catch { /* leaving */ } }
});

/* ---------- the sensor ---------- */
function onPacket(bytes, now = Date.now()) {
  let m;
  try { m = parseHRM(bytes); } catch { return; }
  S.packets++; S.firstAt = S.firstAt || now; S.hr = m.hr; S.contact = m.contact;
  if (m.rr.length) {
    S.rrPackets++; S.rrPresent = true;
    const beats = clock.place(m.rr, now).filter(b => b.rr_ms >= 250 && b.rr_ms <= 2500);
    S.beats.push(...beats); S.total += beats.length;
    if (beats.length) S.lastRR = beats[beats.length - 1].rr_ms;
    const cut = now - WINDOW_MS - 2000;
    while (S.beats.length && S.beats[0].t_ms < cut) S.beats.shift();
    if (R.on) R.pending.push(...beats);
    thump();
  } else if (S.rrPresent === null && now - S.firstAt > NO_RR_GIVE_UP_MS) {
    S.rrPresent = false;
  }
  paint();
}
function onValue(e) { onPacket(e.target.value); }
function onGone(e) {
  if (e && e.target && S.device && e.target !== S.device) return;   // an earlier sensor going away, not this one
  if (S.status === "idle" || S.status === "failed") return;
  S.status = "lost"; clock.reset();
  relayStop();
  paint();
}
async function subscribe() {
  S.status = "connecting"; paint();
  const server = await S.device.gatt.connect();
  const svc = await server.getPrimaryService("heart_rate");
  S.ch = await svc.getCharacteristic("heart_rate_measurement");
  S.ch.addEventListener("characteristicvaluechanged", onValue);
  S.firstAt = 0;
  await S.ch.startNotifications();
  S.status = "live"; paint();
}
// every: list every device nearby, not only those that advertise the Heart Rate service (many only show it after a connection)
async function connect(fresh = true, every = false) {
  if (!navigator.bluetooth) return;
  S.error = null;
  try {
    if (fresh || !S.device) {
      S.status = "asking"; paint();
      const d = await navigator.bluetooth.requestDevice(every ? { acceptAllDevices: true, optionalServices: ["heart_rate"] }
        : { filters: [{ services: ["heart_rate"] }] });
      if (S.device && S.device !== d) { S.device.removeEventListener("gattserverdisconnected", onGone); disconnect(); }
      S.device = d; S.name = d.name || "Unnamed sensor";
      S.packets = 0; S.rrPackets = 0; S.rrPresent = null; S.beats = []; S.total = 0; S.lastRR = null; S.hr = null; S.contact = null; clock.reset();
      d.addEventListener("gattserverdisconnected", onGone);
      drawTacho();
    }
    await subscribe();
  } catch (err) {
    const name = err && err.name, was = S.status;
    if (name === "NotFoundError" && was === "asking") { S.status = S.device ? "lost" : "idle"; S.error = "Nothing was chosen."; }
    else if (name === "SecurityError" && !window.isSecureContext) { S.status = "failed"; S.error = "Chrome allows Bluetooth only on a secure page. Open this page at http://127.0.0.1 on this laptop."; }
    else if (name === "NotFoundError" && was === "connecting") {
      S.status = "failed"; S.error = `${S.name} has no standard Heart Rate service, so this page cannot read its beats.`;
      try { S.device.gatt.disconnect(); } catch { /* gone */ }
    }
    else { S.status = "failed"; S.error = `Chrome said: ${String((err && err.message) || err).replace(/\.?$/, ".")}`; }
    paint();
  }
}
function disconnect() {
  relayStop();
  try { if (S.ch) S.ch.removeEventListener("characteristicvaluechanged", onValue); } catch { /* gone */ }
  const d = S.device; S.status = "idle";
  try { if (d && d.gatt && d.gatt.connected) d.gatt.disconnect(); } catch { /* gone */ }
  paint();
}

/* ---------- painting ---------- */
const HEAT = [[40, "--heat-deep", 1], [50, "--heat-blue", 1], [58, "--heat-violet", 1], [65, "--heat-pink", 0], [73, "--heat-red", 0],
  [82, "--heat-orange", 0], [95, "--heat-yellow", 0], [120, "--heat-pale", 0]];
function heatFor(bpm) {
  let best = HEAT[0];
  for (const s of HEAT) if (Math.abs(s[0] - bpm) < Math.abs(best[0] - bpm)) best = s;
  return best;
}
function thump() {
  ui.bpmBlock.classList.remove("is-beat"); void ui.bpmBlock.offsetWidth; ui.bpmBlock.classList.add("is-beat");
  drawTacho();
}
function button(label, fn, quiet = true) {
  const b = document.createElement("button");
  b.type = "button"; b.className = quiet ? "btn btn--quiet" : "btn"; b.textContent = label; b.onclick = fn;
  return b;
}
function statusText() {
  if (SAMPLE) return S.rrPresent === false ? "SAMPLE. Heart rate only, no beat intervals: the breathing check cannot use this, so nothing would be relayed."
    : "SAMPLE. Hand-made packets, 16-bit and 8-bit, some carrying several intervals.";
  if (S.status === "unsupported") return window.isSecureContext ? "This browser has no Web Bluetooth. Open this page in Chrome or Edge on this laptop."
    : "Chrome allows Bluetooth only on a secure page. Open this page at http://127.0.0.1 on this laptop, not at its network address.";
  if (S.status === "asking") return "Choose the sensor in Chrome's list.";
  if (S.status === "connecting") return `Connecting to ${S.name}.`;
  if (S.status === "failed") return /Heart Rate service/.test(S.error || "") ? S.error
    : `Could not connect. ${S.error || ""} Check that the sensor is awake, worn and not held by another app.`;
  if (S.status === "lost") return S.error === "Nothing was chosen." ? "Nothing was chosen. Reconnect to the same sensor, or connect to another."
    : `Lost the connection to ${S.name}. ${R.session ? "The relay session was closed. " : ""}Press Reconnect when it is back in range.`;
  if (S.status === "live") {
    if (S.rrPresent === false) return `${S.name} sends heart rate but no beat intervals. The breathing check needs real intervals, so nothing is relayed.`;
    if (!S.packets) return `${S.name} is connected. Waiting for its first heartbeat.`;
    if (!S.rrPresent) return `${S.name} is sending heart rate. Waiting to see whether beat intervals come with it.`;
    return `Live from ${S.name}, beat by beat.`;
  }
  if (S.noAdapter) return "Chrome reports no Bluetooth on this laptop right now. Turn Bluetooth on, then press Connect.";
  return S.error === "Nothing was chosen." ? "Nothing was chosen. Press Connect and pick the sensor in the list, or list every device."
    : "Press Connect, then choose the sensor in Chrome's list.";
}
function paint() {
  const st = S.status;
  ui.go.disabled = st === "unsupported" || st === "asking" || st === "connecting" || st === "live" || !!SAMPLE;
  ui.go.dataset.state = st;
  ui.go.textContent = SAMPLE ? "Sample" : st === "live" ? "Connected" : st === "lost" ? "Reconnect" : st === "connecting" ? "Linking" : "Connect";
  ui.status.textContent = statusText();
  const every = button("List every device", () => connect(true, true));
  ui.more.replaceChildren(...(SAMPLE || st === "unsupported" || st === "asking" || st === "connecting" ? []
    : st === "live" ? [button("Disconnect", disconnect)] : st === "lost" ? [button("Connect another", () => connect(true)), every] : [every]));

  const has = S.hr !== null;
  ui.bpm.textContent = has && S.hr > 0 ? String(S.hr) : "--";
  ui.bpm.style.opacity = has && S.hr > 0 ? "" : "0.2";
  ui.bpmBlock.style.opacity = st === "lost" || st === "failed" ? "0.4" : "";      // the last number, no longer live
  if (has && S.hr > 0) {
    const [, v, dark] = heatFor(S.hr);
    ui.bpmBlock.style.background = `var(${v})`;
    if (dark) ui.bpmBlock.setAttribute("data-dark", ""); else ui.bpmBlock.removeAttribute("data-dark");
  } else { ui.bpmBlock.style.background = ""; ui.bpmBlock.removeAttribute("data-dark"); }

  ui.dev.textContent = SAMPLE ? "sample packets" : S.name || "none";
  ui.rr.textContent = S.rrPresent === true ? "yes, flags bit 4" : S.rrPresent === false ? "no, heart rate only" : st === "live" || st === "connecting" ? "waiting" : "-";
  ui.rr.dataset.tone = S.rrPresent === true ? "yes" : S.rrPresent === false ? "no" : "";
  ui.beats.textContent = String(S.total);
  ui.last.textContent = S.lastRR ? `${S.lastRR} ms` : "-";
  ui.packets.textContent = String(S.packets);
  ui.contact.textContent = S.contact === true ? "on the skin" : S.contact === false ? "not detected" : S.packets ? "not reported" : "-";

  const canRelay = !SAMPLE && st === "live" && S.rrPresent === true;
  ui.relay.disabled = !canRelay && !R.on;
  ui.relayNote.textContent = SAMPLE ? "Off in sample mode: made-up packets are never relayed."
    : R.on ? (R.error || `Pushing once a second as ${R.session}. Open the breathing check, live, and press Start.`)
    : S.rrPresent === false ? "This sensor sends no beat intervals, so there is nothing to relay."
    : canRelay ? "Off. Turn it on to feed the breathing check on this laptop." : "Needs beat intervals from a connected sensor first.";
  ui.relayState.textContent = R.on ? (R.error ? "retrying" : "on") : R.session ? "stopped" : "off";
  ui.relaySession.textContent = R.session || "-";
  ui.pushes.textContent = R.failed ? `${R.pushes} (${R.failed} failed)` : String(R.pushes);
  ui.tokenBox.hidden = !R.needToken;
  ui.slipWhen.textContent = SAMPLE ? "SAMPLE" : new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function drawTacho() {
  const c = ui.tacho, dpr = Math.min(devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return;
  if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const g = c.getContext("2d"), css = getComputedStyle(document.documentElement);
  const ink = css.getPropertyValue("--ink").trim() || "#0C0A08", red = css.getPropertyValue("--heat-red").trim() || "#FF3D2E";
  const soft = "rgba(12,10,8,0.18)", font = `600 ${12 * dpr}px Inconsolata, Consolas, monospace`;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.scale(dpr, dpr);
  const pad = { l: 66, r: 14, t: 14, b: 26 }, iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const bs = S.beats, end = bs.length ? bs[bs.length - 1].t_ms : Date.now(), start = end - WINDOW_MS;
  const vis = bs.filter(b => b.t_ms >= start);
  let lo = 600, hi = 1200;
  if (vis.length) { lo = Math.min(...vis.map(b => b.rr_ms)); hi = Math.max(...vis.map(b => b.rr_ms)); }
  const span = Math.max(200, hi - lo); lo = Math.floor((lo - span * 0.15) / 50) * 50; hi = Math.ceil((hi + span * 0.15) / 50) * 50;
  const x = t => pad.l + ((t - start) / WINDOW_MS) * iw, y = v => pad.t + (1 - (v - lo) / (hi - lo)) * ih;
  g.font = font.replace(`${12 * dpr}px`, "12px"); g.fillStyle = ink; g.strokeStyle = soft; g.lineWidth = 1;
  const step = (hi - lo) > 600 ? 200 : 100;
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    g.beginPath(); g.moveTo(pad.l, y(v) + 0.5); g.lineTo(w - pad.r, y(v) + 0.5); g.stroke();
    g.fillText(`${v} ms`, 6, y(v) + 4);
  }
  for (let s = 0; s <= 60; s += 15) g.fillText(s === 60 ? "now" : `-${60 - s}s`, x(start + s * 1000) - (s === 60 ? 24 : 10), h - 6);
  if (!vis.length) { g.fillStyle = "rgba(12,10,8,0.55)"; g.fillText("No beat intervals yet.", pad.l + 12, pad.t + ih / 2); return; }
  g.strokeStyle = ink; g.lineWidth = 2.5; g.lineJoin = "round"; g.beginPath();
  vis.forEach((b, i) => (i ? g.lineTo(x(b.t_ms), y(b.rr_ms)) : g.moveTo(x(b.t_ms), y(b.rr_ms)))); g.stroke();
  for (const b of vis) { g.fillStyle = ink; g.fillRect(x(b.t_ms) - 3, y(b.rr_ms) - 3, 6, 6); }
  const n = vis[vis.length - 1]; g.fillStyle = red; g.fillRect(x(n.t_ms) - 6, y(n.rr_ms) - 6, 12, 12);
}

/* ---------- sample mode: hand-made bytes through the same parser, clearly labelled, never relayed ---------- */
function startSample() {
  for (const id of ["sample", "bpmTag", "tachoTag"]) $(id).hidden = false;
  document.title = "SAMPLE | Direct link | Even Keel";
  const noRR = SAMPLE === "norr";
  let t = Date.now() - 45000, phase = 0, k = 0;
  const packet = rrs => {
    const hr = Math.round(60000 / (rrs.reduce((a, b) => a + b, 0) / rrs.length));
    const wide = k % 2 === 1, flags = (wide ? 1 : 0) | 0x06 | (noRR ? 0 : 0x10);
    const bytes = [flags, ...(wide ? [hr & 255, hr >> 8] : [hr])];
    if (!noRR) for (const rr of rrs) { const u = Math.round((rr * 1024) / 1000); bytes.push(u & 255, u >> 8); }
    k++;
    return bytes;
  };
  // a made-up rhythm that swings about once every 10 s, so the tachogram has something to show; labelled SAMPLE on screen
  const nextRR = () => { const rr = 900 + 90 * Math.sin((2 * Math.PI * phase) / 10) + 12 * Math.sin(phase * 7.3); phase += rr / 1000; return rr; };
  // 45 s of history at once, then one packet a second carrying the intervals that ended in that second (one or two), as a
  // real sensor does; their sum keeps pace with the clock, so the beat clock never runs ahead of it
  if (!noRR) while (t < Date.now()) { const rrs = k % 3 === 0 ? [nextRR(), nextRR()] : [nextRR()]; t += rrs.reduce((a, b) => a + b, 0); onPacket(packet(rrs), t); }
  S.status = "live"; S.name = "sample packets"; S.firstAt = noRR ? Date.now() - NO_RR_GIVE_UP_MS - 1 : S.firstAt;
  let next = nextRR();
  setInterval(() => {
    const now = Date.now();
    if (noRR) { onPacket(packet([nextRR()]), now); return; }
    const rrs = [];
    while (t + next <= now) { rrs.push(next); t += next; next = nextRR(); }
    if (rrs.length) onPacket(packet(rrs), t);
  }, 1000);
  paint();
}

/* ---------- wiring ---------- */
ui.go.addEventListener("click", () => {
  if (S.status === "live") return;
  if (S.status === "lost" && S.device) connect(false); else connect(true);
});
ui.relay.addEventListener("change", () => (ui.relay.checked ? relayStart() : relayStop()));
ui.token.addEventListener("change", () => { if (R.on) flush(); });
addEventListener("resize", drawTacho);

try { ui.token.value = sessionStorage.getItem("ek-live-token") || ""; } catch { /* storage off */ }
ui.token.addEventListener("input", () => { try { sessionStorage.setItem("ek-live-token", ui.token.value.trim()); } catch { /* storage off */ } });

if (SAMPLE) startSample();
else if (!navigator.bluetooth) S.status = "unsupported";
else if (navigator.bluetooth.getAvailability) {
  navigator.bluetooth.getAvailability().then(ok => { S.noAdapter = !ok; paint(); }).catch(() => {});
  navigator.bluetooth.addEventListener?.("availabilitychanged", e => { S.noAdapter = e.value === false; paint(); });
}
paint(); drawTacho();
