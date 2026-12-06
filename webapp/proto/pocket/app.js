// POCKET RECEIPT (prototype). A fingertip over the phone's back camera -> pulse -> beat intervals -> the Breathe screen's
// own session engine and pacer check (read-only imports) while the person breathes 4 s in, 6 s out -> a stamped receipt.
// Nothing leaves the phone: no request is made after the page loads, and nothing is stored.
// URL: ?synth=1 (SIMULATED fingertip, no camera) &speed=1..20 (synth only) &follow=0 (synth heart ignores the pacer)
//      &noise=1..10 (synth only: times the pixel noise, to see the meter and the refusal) &len=short|full
//      &auto=1 (start without a tap; synth only)
import { createTracker, median } from "./dsp.js";
import { createSynthFinger, scoreAgainstKnown, SYNTH } from "./synth.js";
import { createSession, breathPos, INHALE, THIN_BEATS, TESTED_MIN_PASS } from "../../js/screens/breathe/engine.js";
import { THRESHOLD_5PCT_DEV } from "../../js/sb/pacer.js";

const Q = new URLSearchParams(location.search);
const SYN = Q.get("synth") === "1";
const SPEED = SYN ? Math.max(1, Math.min(20, Number(Q.get("speed")) || 1)) : 1;
const FOLLOW = Q.get("follow") !== "0";
const NOISE = SYN ? Math.max(1, Math.min(10, Number(Q.get("noise")) || 1)) : 1;
if (SYN) SYNTH.pixelNoise *= NOISE;
const RATE = 6, WIN = 30, CUT = THRESHOLD_5PCT_DEV[WIN];
const LEN = { short: { n: 2, min: null, label: "1 minute, short version" }, full: { n: 6, min: 4, label: "3 minutes, full check" } };
const POOR_MAX = 0.25;          // a window with the meter at none or poor for more than a quarter of its time is not scored
const LOCK_S = 5;               // seconds of fair or good signal before the pulse is shown as found

const root = document.getElementById("pk");
const chips = document.getElementById("pk-chips");
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === "class") el.className = v; else if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k.nodeType ? k : String(k));
  return el;
};
if (SYN) chips.append(" ", h("span", { class: "chip chip--sim" }, "Simulated"));

/* ---------- state ---------- */
const S = { stage: "intro", len: Q.get("len") === "full" ? "full" : "short", torch: null, cam: null, problem: null,
  tracker: null, goodSince: null, session: null, t0: null, fed: 0, windows: [], aborted: null, startedAt: null, synth: null, clipNote: false };
let raf = 0, stream = null, video = null, synthClock0 = 0, synthK = 0;

const clock = () => SYN ? (performance.now() - synthClock0) / 1000 * SPEED : performance.now() / 1000;

/* ---------- frame sources ---------- */
const ana = document.createElement("canvas"); ana.width = 32; ana.height = 24;
const anaCtx = ana.getContext("2d", { willReadFrequently: true });
function measure(from) {
  anaCtx.drawImage(from, 0, 0, ana.width, ana.height);
  const d = anaCtx.getImageData(0, 0, ana.width, ana.height).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4;
  return { r: r / n, g: g / n, b: b / n };
}

async function startCamera() {
  if (!window.isSecureContext) return fail("insecure");
  if (!navigator.mediaDevices?.getUserMedia) return fail("nocam");
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 30, max: 30 } } });
  } catch (err) {
    return fail(err && (err.name === "NotAllowedError" || err.name === "SecurityError") ? "denied" : "nocam");
  }
  const track = stream.getVideoTracks()[0];
  S.torch = "unsupported";
  try {
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    if (caps.torch) { await track.applyConstraints({ advanced: [{ torch: true }] }); S.torch = "on"; }
  } catch { S.torch = "unsupported"; }
  // a steady exposure helps, where the browser allows it; ignored where it does not
  try { const caps = track.getCapabilities ? track.getCapabilities() : {}; if (caps.exposureMode?.includes?.("continuous")) await track.applyConstraints({ advanced: [{ exposureMode: "continuous" }] }); } catch { /* fine */ }
  video = h("video", { playsinline: true, muted: true, autoplay: true, class: "pk-cam__video", "aria-hidden": "true" });
  video.muted = true; video.playsInline = true;
  // in the page, tiny and nearly clear: some mobile browsers stop decoding a video that is not in the document
  document.body.append(video);
  video.srcObject = stream;
  try { await video.play(); } catch { /* iOS plays once the stream is live */ }
  S.cam = "on";
  let lastPush = -Infinity;
  const pushFrame = ts => { if (ts > lastPush + 0.004) { lastPush = ts; S.tracker.push(ts, measure(video)); } };
  if ("requestVideoFrameCallback" in video) {
    const onFrame = (now, meta) => {
      if (!stream) return;
      // the moment the frame was taken where the browser says so, else when it is shown; both on the page clock
      let tms = meta && (meta.captureTime || meta.expectedDisplayTime);
      if (!(tms > 0) || Math.abs(tms - performance.now()) > 1000) tms = now;
      if (video.videoWidth) pushFrame(tms / 1000);
      video.requestVideoFrameCallback(onFrame);
    };
    video.requestVideoFrameCallback(onFrame);
  } else {
    let lastT = -1;
    const poll = () => { if (!stream) return; if (video.videoWidth && video.currentTime !== lastT) { lastT = video.currentTime; pushFrame(performance.now() / 1000); } setTimeout(poll, 8); };
    poll();
  }
}
function stopCamera() {
  try { S.wake?.release(); } catch { /* fine */ } S.wake = null;
  if (stream) { for (const t of stream.getTracks()) t.stop(); stream = null; }
  if (video) { video.srcObject = null; video.remove(); video = null; }
}
function pumpSynth() {
  const vt = clock();
  while (synthK / 30 <= vt) { S.tracker.push(synthK / 30, S.synth.frameMean(S.synth.trueTime(synthK, 30))); synthK++; }
}

/* ---------- flow ---------- */
function fail(kind) { S.problem = kind; stopCamera(); go("problem"); }
async function begin(len) {
  S.len = len;
  S.tracker = createTracker();
  S.goodSince = null; S.session = null; S.fed = 0; S.windows = []; S.aborted = null; S.clipNote = false;
  S.findStart = null; S.foundAt = null; S.forced = false;
  S.startedAt = new Date();
  go("finger");
  // keep the screen awake for the minute, where the browser allows it
  try { if (navigator.wakeLock) S.wake = await navigator.wakeLock.request("screen"); } catch { S.wake = null; }
  if (SYN) { S.synth = createSynthFinger({ rate: RATE, follow: FOLLOW, seed: 18 }); synthClock0 = performance.now(); synthK = 0; S.torch = "synth"; S.cam = "synth"; }
  else await startCamera();
  if (S.stage !== "finger") return;
  loop();
}
function startBreathing() {
  const L = LEN[S.len];
  S.session = createSession({ rate: RATE, windowS: WIN, nWindows: L.n, threshold: CUT, minPass: L.min ?? L.n });
  S.t0 = clock(); S.fed = S.tracker.state.ivals.length; S.windows = [];
  go("breathe");
}
function finish() {
  cancelAnimationFrame(raf); raf = 0;
  const st = S.tracker.state;
  if (SYN) S.check = scoreAgainstKnown(st.beats, S.synth.beats, S.t0, S.t0 + S.session.total);
  stopCamera();
  go("receipt");
}
function abort(why) { S.aborted = why; cancelAnimationFrame(raf); raf = 0; stopCamera(); go("receipt"); }
function again() { S.stage = "intro"; S.check = null; go("intro"); }
document.addEventListener("visibilitychange", () => { if (document.hidden && (S.stage === "breathe" || S.stage === "finger" || S.stage === "found")) abort("The page went to the background, so the session stopped."); });

function loop() {
  cancelAnimationFrame(raf);
  const tick = () => {
    if (SYN) pumpSynth();
    const st = S.tracker.update();
    const q = st.quality, now = clock();
    if (S.stage === "finger") {
      // red clipped by a strong light: read green instead, said on the receipt
      if (q.finger.on && q.finger.clipped && S.tracker.channel === "r") { S.tracker.setChannel("g"); S.clipNote = true; }
      if (q.level === "good" || q.level === "fair") { if (S.goodSince == null) S.goodSince = now; } else S.goodSince = null;
      const kept = st.ivals.filter(iv => iv.ok && iv.t > now - 10).length;
      if (S.findStart == null) S.findStart = now;
      if (S.goodSince != null && now - S.goodSince >= LOCK_S && kept >= 5) { S.foundAt = now; go("found"); }
      else if (now - S.findStart > 25 && V.anyway && V.anyway.hidden) {
        V.anyway.hidden = false;
        if (SYN && Q.get("force") === "1") { S.forced = true; startBreathing(); }   // synth only: press "Breathe anyway" for a picture
      }
    } else if (S.stage === "found") {
      if (now - S.foundAt >= 4) startBreathing();
    } else if (S.stage === "breathe") {
      const ses = S.session, rel = now - S.t0;
      for (; S.fed < st.ivals.length; S.fed++) { const iv = st.ivals[S.fed]; if (iv.ok && iv.t >= S.t0) ses.add(iv.t - S.t0, iv.rr); }
      // beats are committed 1.5 s late, so a window is sealed 1.6 s after it ends
      const sealed = ses.advance(rel - 1.6);
      for (const k of sealed) S.windows[k] = { poor: S.tracker.poorShare(S.t0 + k * WIN, S.t0 + (k + 1) * WIN) };
      if (rel >= ses.total + 1.7) { finish(); return; }
    }
    draw();
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

/* ---------- views ---------- */
let V = {};
function go(stage) {
  S.stage = stage; V = {};
  root.replaceChildren(VIEWS[stage]());
  root.dataset.stage = stage;
  root.focus({ preventScroll: true });
  scrollTo(0, 0);
}

const privacyLine = () => h("p", { class: "pk-private" }, h("b", {}, "Nothing leaves this phone."), " No upload, no account, nothing saved. Close the page and it is gone.");

const VIEWS = {
  intro() {
    return h("section", { class: "pk-intro" },
      h("h1", { class: "pk-h1" }, "Your own", h("br"), "receipt"),
      h("p", { class: "pk-lede" }, "One fingertip on the back camera. One minute of slow breathing. Then the same breathing check the band uses, printed as a receipt."),
      h("div", { class: "pk-stamps" }, h("span", { class: "pk-stamp" }, "Prototype"), h("span", { class: "pk-stamp pk-stamp--red" }, "Camera, not the band")),
      SYN && h("p", { class: "pk-simnote" }, h("span", { class: "chip chip--sim" }, "Simulated"), " No camera here: a made-up fingertip whose beats are known, ", FOLLOW ? "breathing with the pacer." : "not breathing with the pacer.", SPEED > 1 ? ` Running ${SPEED} times faster.` : ""),
      h("ol", { class: "pk-steps" },
        h("li", {}, h("span", {}, h("b", {}, "Cover"), " the back camera and its light with a fingertip. Press lightly.")),
        h("li", {}, h("span", {}, h("b", {}, "Watch"), " your pulse appear.")),
        h("li", {}, h("span", {}, h("b", {}, "Breathe"), " with the block: 4 seconds in, 6 seconds out."))),
      privacyLine(),
      !SYN && h("p", { class: "pk-simnote" }, "No phone to hand? ", h("a", { href: "?synth=1&speed=1" }, "Watch it run on a simulated fingertip"), ", labelled as such."),
      h("div", { class: "pk-actions" },
        h("button", { class: "btn pk-go", type: "button", onclick: () => begin("short") }, "Start, 1 minute"),
        h("button", { class: "btn btn--quiet pk-go2", type: "button", onclick: () => begin("full") }, "Full check, 3 minutes")));
  },
  problem() {
    const say = {
      insecure: ["Needs a secure link", "Phones only open the camera on an https link. Open this page from its https address."],
      denied: ["Camera turned down", "The browser was not allowed to use the camera. Allow it in the browser's settings for this site, then try again."],
      nocam: ["No camera found", "This browser did not give a back camera. Try Safari on an iPhone or Chrome on Android."],
    }[S.problem] || ["Camera did not start", "Try again, or open the page in another browser."];
    return h("section", { class: "pk-problem" },
      h("h1", { class: "pk-h1 pk-h1--sm" }, say[0]), h("p", { class: "pk-lede" }, say[1]),
      h("p", { class: "pk-lede" }, h("a", { href: "?synth=1&speed=1" }, "See it run on a simulated fingertip"), " instead, clearly labelled."),
      privacyLine(),
      h("div", { class: "pk-actions" }, h("button", { class: "btn pk-go", type: "button", onclick: again }, "Back")));
  },
  finger() {
    V.wave = h("canvas", { class: "pk-wave", "aria-hidden": "true" });
    V.meter = h("div", { class: "pk-meter", role: "meter", "aria-label": "Signal quality", "aria-valuemin": "0", "aria-valuemax": "3", "aria-valuenow": "0" },
      ...["No finger", "Too poor", "Fair", "Good"].map((t, i) => h("span", { "data-i": i }, t)));
    V.say = h("p", { class: "pk-say", "aria-live": "polite" }, SYN ? "" : "Starting the camera. Allow it if the browser asks.");
    V.bpm = h("span", { class: "pk-bpm__n" }, "--");
    V.swatch = h("span", { class: "pk-swatch", "aria-hidden": "true" });
    V.light = h("p", { class: "pk-light" }, "");
    V.anyway = h("div", { class: "pk-anyway", hidden: true },
      h("p", {}, "No steady pulse yet. You can breathe anyway: any window without a clean pulse is printed as not scored, never guessed."),
      h("button", { class: "btn btn--quiet", type: "button", onclick: () => { S.forced = true; startBreathing(); } }, "Breathe anyway"));
    return h("section", { class: "pk-find" },
      h("h1", { class: "pk-h1 pk-h1--sm" }, "Finding", h("br"), "your pulse"),
      V.meter, V.say,
      h("div", { class: "pk-wavebox" }, V.wave, h("div", { class: "pk-bpm" }, V.swatch, V.bpm, h("span", { class: "pk-bpm__u" }, "beats a minute"))),
      V.light,
      SYN && h("p", { class: "pk-simnote" }, h("span", { class: "chip chip--sim" }, "Simulated"), " a made-up fingertip, not a camera"),
      privacyLine(),
      V.anyway,
      h("div", { class: "pk-actions" }, h("button", { class: "btn btn--quiet", type: "button", onclick: () => abort("Stopped before the breathing began.") }, "Stop")));
  },
  found() {
    V.wave = h("canvas", { class: "pk-wave pk-wave--big", "aria-hidden": "true" });
    V.bpm = h("span", { class: "pk-bpm__n" }, "--");
    V.count = h("p", { class: "pk-count", "aria-live": "polite" }, "");
    return h("section", { class: "pk-found" },
      h("h1", { class: "pk-h1" }, SYN ? "A simulated" : "That is", h("br"), SYN ? "heart" : "your heart"),
      h("div", { class: "pk-wavebox pk-wavebox--red" }, V.wave, h("div", { class: "pk-bpm" }, V.bpm, h("span", { class: "pk-bpm__u" }, "beats a minute"))),
      V.count,
      h("p", { class: "pk-lede" }, "Keep the finger where it is. Next, breathe with the block: in while it grows, out while it shrinks."));
  },
  breathe() {
    V.block = h("div", { class: "pk-pacer__block" });
    V.word = h("span", { class: "pk-pacer__word" }, "In");
    V.secs = h("span", { class: "pk-pacer__secs" }, "");
    V.wins = h("ol", { class: "pk-wins", "aria-label": "Windows" }, ...Array.from({ length: LEN[S.len].n }, (_, k) => h("li", { "data-s": "open" }, h("i", {}), h("span", {}, `${k + 1}`))));
    V.wave = h("canvas", { class: "pk-wave pk-wave--thin", "aria-hidden": "true" });
    V.bpm = h("span", { class: "pk-bpm__n" }, "--");
    V.say = h("p", { class: "pk-say pk-say--small", "aria-live": "polite" }, "");
    V.left = h("span", { class: "pk-left" }, "");
    return h("section", { class: "pk-breathe" },
      h("div", { class: "pk-pacer", "aria-hidden": "true" }, V.block, h("div", { class: "pk-pacer__label" }, V.word, V.secs)),
      h("div", { class: "pk-breathe__row" }, V.wins, V.left),
      h("div", { class: "pk-wavebox pk-wavebox--thin" }, V.wave, h("div", { class: "pk-bpm" }, V.bpm, h("span", { class: "pk-bpm__u" }, "a minute"))),
      V.say,
      !SYN && !S.wake && h("p", { class: "pk-light" }, "This browser may let the screen dim. Touch it now and then. If the page goes to the background, the session stops."),
      SYN && h("p", { class: "pk-simnote" }, h("span", { class: "chip chip--sim" }, "Simulated"), " a made-up fingertip, not a camera"),
      h("div", { class: "pk-actions" }, h("button", { class: "btn btn--quiet", type: "button", onclick: () => abort("Stopped by hand before the windows were done.") }, "Stop")));
  },
  receipt() { return receipt(); },
};

/* ---------- drawing ---------- */
function drawWave(cv, st, secs = 5) {
  if (!cv) return;
  const dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const v = st.view;
  if (!v) { c.fillStyle = "#0C0A08"; c.font = "700 13px Inconsolata, monospace"; c.fillText("NO PULSE YET", 10, H / 2); return; }
  const y = v.y, n = y.length, from = Math.max(0, n - secs * 30);
  let mx = 1e-9; for (let i = from; i < n; i++) mx = Math.max(mx, Math.abs(y[i]));
  const X = i => (i - from) / (n - 1 - from) * W, Y = val => H / 2 - (val / mx) * (H * 0.42);
  c.lineWidth = 4; c.lineJoin = "round"; c.strokeStyle = "#0C0A08"; c.beginPath();
  for (let i = from; i < n; i++) { const px = X(i), py = Y(y[i]); i === from ? c.moveTo(px, py) : c.lineTo(px, py); }
  c.stroke();
  // committed beats: a red tick on top for a kept interval, an open one for an interval set aside
  const t0 = v.t0, tA = t0 + from / 30;
  const okAt = new Map(st.ivals.map(iv => [iv.t, iv.ok]));
  for (const b of st.beats) {
    if (b < tA) continue;
    const px = (b - tA) / ((n - 1 - from) / 30) * W;
    const ok = okAt.get(b) !== false;
    c.fillStyle = ok ? "#0C0A08" : "#FBF5E6"; c.strokeStyle = "#0C0A08"; c.lineWidth = 2;
    c.fillRect(px - 4, 2, 8, 14); c.strokeRect(px - 4, 2, 8, 14);
  }
}
function liveBpm(st, now) {
  const rr = st.ivals.filter(iv => iv.ok && iv.t > now - 10).map(iv => iv.rr);
  return rr.length >= 4 ? Math.round(60000 / median(rr)) : null;
}
const LEVELS = { none: 0, poor: 1, fair: 2, good: 3 };
function guidance(q) {
  if (!q.finger.on) {
    if (q.finger.why !== "dark") return "That does not look like a fingertip yet. Cover the lens completely.";
    return S.torch === "on" || SYN ? "Cover the back camera and its light with a fingertip." : "Too dark. Cover the lens with a fingertip and face a bright lamp or window.";
  }
  if (q.finger.clipped && S.tracker?.channel === "r") return "Very bright. Press a little lighter.";
  if (q.level === "poor") return "Hold still. Rest your hand on a table if you can.";
  return "Keep still. That is your pulse.";
}
function draw() {
  const st = S.tracker.state, q = st.quality, now = clock();
  if (V.meter) { const L = LEVELS[q.level] ?? 0; V.meter.dataset.level = q.level; V.meter.setAttribute("aria-valuenow", String(L)); V.meter.setAttribute("aria-valuetext", ["No finger", "Too poor", "Fair", "Good"][L]); }
  if (V.say) { const t = S.stage === "breathe" ? (q.level === "none" || q.level === "poor" ? "Lost the pulse. Keep the finger still and covering the light." : "Keep the finger still.") : guidance(q); if (V.say.textContent !== t) V.say.textContent = t; }
  if (V.swatch && q.col) V.swatch.style.background = `rgb(${q.col.r | 0},${q.col.g | 0},${q.col.b | 0})`;
  if (V.light) {
    const t = S.torch === "on" ? "The camera light is on." : S.torch === "synth" ? "No camera light: simulated." : "This browser will not switch the camera light on. Hold the phone so a bright lamp or window shines through your fingertip.";
    if (V.light.textContent !== t) V.light.textContent = t;
  }
  if (V.bpm) { const b = liveBpm(st, now); V.bpm.textContent = b ?? "--"; }
  drawWave(V.wave, st, S.stage === "breathe" ? 6 : 5);
  if (V.count && S.foundAt != null) { const left = Math.max(1, Math.ceil(4 - (now - S.foundAt))); V.count.textContent = `Breathing starts in ${left}`; }
  if (S.stage === "breathe" && V.block) {
    const rel = Math.max(0, now - S.t0), period = 60 / RATE, ph = (rel % period) / period, pos = breathPos(ph);
    const size = pos < 0.5 ? pos * 2 : 2 - 2 * pos;
    V.block.style.transform = `scaleY(${(0.12 + 0.88 * size).toFixed(4)})`;
    const inn = ph < INHALE, secLeft = Math.ceil(inn ? INHALE * period - ph * period : period - ph * period);
    V.word.textContent = inn ? "In" : "Out"; V.secs.textContent = String(secLeft);
    const ses = S.session, open = Math.min(ses.nWindows - 1, Math.floor(rel / WIN));
    [...V.wins.children].forEach((li, k) => {
      const w = ses.windows[k];
      const s = w ? (!scored(k) ? "none" : w.passed ? "pass" : "miss") : k === open ? "live" : "open";
      if (li.dataset.s !== s) li.dataset.s = s;
      if (!w && k === open) li.firstChild.style.transform = `scaleX(${Math.min(1, (rel - k * WIN) / WIN).toFixed(3)})`;
    });
    const left = Math.max(0, Math.ceil(ses.total - rel));
    V.left.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} left`;
  }
}
function scored(k) {
  const w = S.session?.windows[k], m = S.windows[k];
  return !!(w && m && w.n >= THIN_BEATS && m.poor <= POOR_MAX);
}

/* ---------- the receipt ---------- */
function receipt() {
  const L = LEN[S.len], ses = S.session, st = S.tracker?.state;
  const when = S.startedAt || new Date();
  const stamp = when.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const row = (k, v, cls) => h("div", { class: "pk-r__row" + (cls ? " " + cls : "") }, h("span", {}, k), h("b", {}, v));
  const rows = [];
  let verdict, verdictTone, line;
  const windowsDone = ses ? ses.windows.filter(Boolean).length : 0;
  const inSession = st && S.t0 != null ? st.ivals.filter(iv => iv.t >= S.t0 && iv.t <= S.t0 + (ses?.total ?? 0)) : [];
  const kept = inSession.filter(iv => iv.ok), aside = inSession.length - kept.length;
  let hr = kept.length >= THIN_BEATS ? Math.round(60000 / median(kept.map(iv => iv.rr))) : null;
  const nScored = ses ? ses.windows.filter((w, k) => w && scored(k)).length : 0;
  const nPass = ses ? ses.windows.filter((w, k) => w && scored(k) && w.passed).length : 0;

  if (S.aborted || !ses || windowsDone < L.n) {
    verdict = "Not scored"; verdictTone = "ink";
    line = S.aborted || "The session ended before its windows were done.";
  } else if (nScored === 0) {
    verdict = "Not scored"; verdictTone = "ink";
    line = "The signal was too poor in every window, so this refuses to guess. Try again with the finger still and a brighter light behind it.";
  } else {
    verdict = `${nPass} of ${nScored}`; verdictTone = nPass ? "blue" : "paper";
    line = `Followed the pacer in ${nPass} of ${nScored} ${nScored === 1 ? "window" : "windows"}${nScored < L.n ? ` scored; ${L.n - nScored} not scored, the signal was too poor` : ""}.`;
    if (L.min && nScored === L.n) line += ` ${L.min} of ${L.n} in step counts as following here; the research protocol's rule is ${TESTED_MIN_PASS}. Neither session rule has been tested. ${nPass >= L.min ? "By that line, this one counts as following." : "By that line, this one does not."}`;
  }

  rows.push(row("When", stamp));
  rows.push(row("Source", SYN ? "SIMULATED fingertip" : `phone camera, ${S.tracker?.channel === "g" ? "green" : "red"} channel`));
  if (!SYN) rows.push(row("Light", S.torch === "on" ? "camera light on" : "room light"));
  rows.push(row("Length", L.label));
  rows.push(row("Pacer", "6 a minute, 4 s in, 6 s out"));
  if (nScored === 0) hr = null;   // no window passed the quality bar: no number from that signal either
  const stoppedEarly = !ses || (S.aborted && windowsDone === 0);
  rows.push(row("Heart rate", hr ? `${hr} a minute` : stoppedEarly ? "not printed, stopped early" : nScored === 0 ? "not printed, signal too poor" : "not enough beats"));
  rows.push(row("Intervals", `${kept.length} kept, ${aside} set aside`));
  if (ses) ses.windows.forEach((w, k) => {
    const lbl = `Window ${k + 1}  ${k * WIN / 60 | 0}:${String(k * WIN % 60).padStart(2, "0")}`;
    if (!w) rows.push(row(lbl, "not finished"));
    else if (!scored(k)) rows.push(row(lbl, w.n < THIN_BEATS ? "not scored, few beats" : "not scored, poor signal", "is-none"));
    else rows.push(row(lbl, w.passed ? "in step" : "not picked up", w.passed ? "is-pass" : ""));
  });
  if (SYN && S.check && S.check.n) rows.push(row("Detector check", `interval error ${Math.round(S.check.meanAbsMs)} ms average, ${Math.round(S.check.maxAbsMs)} ms worst, ${S.check.missed} of ${S.check.known} beats missed`, "is-sim"));
  if (S.clipNote) rows.push(row("Note", "red light was saturated, so green was read"));
  if (S.forced) rows.push(row("Note", "started without a steady pulse"));

  return h("section", { class: "pk-done" },
    h("article", { class: "pk-r", "aria-label": "Receipt" },
      h("header", { class: "pk-r__head" }, h("b", {}, "EVEN KEEL"), h("span", {}, "POCKET RECEIPT")),
      h("div", { class: "pk-r__stamps" },
        h("span", { class: "pk-stamp" }, "Prototype"),
        h("span", { class: "pk-stamp pk-stamp--red" }, "Camera, not the band"),
        SYN && h("span", { class: "pk-stamp pk-stamp--sim" }, "Simulated")),
      h("div", { class: `pk-r__verdict pk-r__verdict--${verdictTone}` }, h("span", { class: "pk-r__big" }, verdict), h("span", { class: "pk-r__vsub" }, verdict === "Not scored" ? "" : "windows in step")),
      h("p", { class: "pk-r__line" }, line),
      h("div", { class: "pk-r__rows" }, ...rows),
      h("p", { class: "pk-r__fine" }, `The pacer check is the same code the band's Breathe screen runs, with its 30-second pass line unchanged. On the band only single 30-second windows were tested. ${S.len === "short" ? "The short version and the camera are both untested" : "The camera is untested"}: this makes no accuracy claim.`),
      h("p", { class: "pk-r__fine" }, "A wellness check, not a medical test. It looks at whether your heart rhythm rose and fell with the pacer, nothing else."),
      h("p", { class: "pk-r__fine" }, h("b", {}, "Nothing left this phone."), " This receipt is only on this screen; it is gone when you close the page.")),
    h("div", { class: "pk-actions" },
      h("button", { class: "btn pk-go", type: "button", onclick: again }, "Again"),
      h("a", { class: "btn btn--quiet", href: "../../#/breathe" }, "The band's Breathe screen")));
}

/* ---------- start ---------- */
// for the headless camera test (camtest.py) only: read the beats back in the same page; nothing is sent anywhere
window.__pk = { get stage() { return S.stage; }, get torch() { return S.torch; }, get channel() { return S.tracker?.channel; },
  beats: () => S.tracker ? S.tracker.state.beats.slice() : [], ivals: () => S.tracker ? S.tracker.state.ivals.slice() : [],
  get quality() { return S.tracker?.state.quality.level; }, begin, get t0() { return S.t0; } };
go("intro");
if (Q.get("auto") === "1" && SYN) begin(S.len);
