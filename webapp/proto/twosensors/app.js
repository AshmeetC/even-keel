// TWO SENSORS, ONE HEART (prototype). A fingertip on a camera and the band on the wrist: do they see the same heartbeat?
//
// URL: ?cam=camera|same|other   camera = the real camera; same / other = a SYNTHETIC fingertip video made from the band's
//                               own beats (same) or from a made-up heart with a similar rate (other)
//      &band=replay|live        replay = the wearer's own recording from state.json, played back; live = /api/live/stream
//      &rec=<index>             which recording to replay (default: the one with the most beats)
//      &warm=<s>                run the synthetic sources this many seconds ahead before the first frame (pictures, rehearsal)
//      &camstate=nocam|denied|insecure|busy   show a camera problem without a camera
//      &motion=reduce
import { h, s, clear } from "../../js/ui/dom.js";
import { fmt } from "../../js/ui/format.js";
import { findBeats, intervals, compare, WINDOW_S } from "./pulse.js";
import { replayHeart, madeUpHeart, paintFrame, rng } from "./heart.js";

const Q = Object.fromEntries(new URLSearchParams(location.search));
const CAM = ["camera", "same", "other"].includes(Q.cam) ? Q.cam : "same";
const BAND = ["replay", "live"].includes(Q.band) ? Q.band : CAM === "camera" ? "live" : "replay";
const WARM = Math.max(0, Math.min(60, Number(Q.warm) || 0));
const SYN = CAM !== "camera";
const LATENCY = 2.5;               // the comparison looks this far back, so the band's beats have arrived
const SAME_AT = 0.7, OTHER_AT = 0.4, HOLD_S = 3;
const root = document.getElementById("ts-main");

const setURL = patch => {
  const q = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(patch)) v === null ? q.delete(k) : q.set(k, v);
  return `?${q.toString()}`;
};

/* ---------------- data: the wearer's own recording, for the band replay ---------------- */
let recs = [];
try {
  const st = await fetch("../../data/state.json", { cache: "no-store" }).then(r => r.json());
  recs = (st.recordings || []).filter(r => r.rr_ms && r.rr_ms.length > 60);
} catch { recs = []; }
const recIndex = recs[Number(Q.rec)] ? Number(Q.rec) : recs.map((r, i) => [i, r.rr_ms.length]).sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
const rec = recs[recIndex] || null;

/* ---------------- clock ---------------- */
const t0 = performance.now();
const now = () => (performance.now() - t0) / 1000 + WARM;

/* ---------------- hearts ---------------- */
const bandHeart = rec ? replayHeart(rec.rr_ms, 0) : madeUpHeart(950, 3, 0);
const camHeart = CAM === "same" ? bandHeart : madeUpHeart(bandHeart.meanRR * 0.985, Number(Q.seed) || 11, 0);
const noise = rng(5);

/* ---------------- state ---------------- */
const S = {
  samples: [],          // [{t, v}] red brightness per frame
  camBeats: [], camIv: [], trace: null,
  bandIv: [],           // [{t, rr}] on our clock
  bandState: BAND === "replay" ? "replay" : "waiting",
  camState: SYN ? "synthetic" : "starting",
  finger: SYN, fps: 0, frames: [],
  cmp: null, ema: null, since: null, cand: null, candSince: 0, verdict: "listening", fullSince: null,
  feed: SYN ? "video" : "camera",
};

/* ---------------- layout ---------------- */
clear(root);
const chip = (txt, sim) => h("span", { class: "chip" + (sim ? " chip--sim" : "") }, txt);

const head = h("header", { class: "ts-head" },
  h("p", { class: "ts-kicker" }, "Bench · Prototype"),
  h("h1", {}, h("span", {}, "Two sensors."), " ", h("span", {}, "One heart.")),
  h("div", { class: "ts-head__side" }, h("div", { class: "ts-proto" },
    h("span", { class: "stamp stamp--xl ts-proto__stamp", dataset: { grade: "none" } }, "Prototype"),
    h("p", { class: "ts-proto__line" }, "Not yet tested on people it has never seen.")),
  h("p", { class: "ts-lede" }, "A fingertip on a camera lens shows the pulse as a tiny change in brightness. The band feels the same pulse at the wrist. ",
    "Line the two rows of beat-to-beat intervals up for 15 seconds: if they rise and fall together, the page calls it the same heart.")));

const seg = (label, items, cur) => h("div", { class: "ts-seg", role: "group", "aria-label": label },
  h("span", { class: "ts-seg__k" }, label),
  ...items.map(([val, txt, href]) => h("a", { class: "ts-seg__b", href, "aria-current": val === cur ? "true" : null }, txt)));
const controls = h("nav", { class: "ts-controls", "aria-label": "Sources" },
  seg("Fingertip", [
    ["camera", "My camera", setURL({ cam: "camera", band: "live", warm: null, camstate: null })],
    ["same", "Synthetic · same heart", setURL({ cam: "same", band: "replay", camstate: null })],
    ["other", "Synthetic · someone else", setURL({ cam: "other", band: "replay", camstate: null })],
  ], CAM),
  seg("Band", [
    ["replay", "Recording, replayed", setURL({ band: "replay" })],
    ["live", "Live stream", setURL({ band: "live", cam: CAM === "same" ? "camera" : CAM, warm: null })],
  ], BAND));

/* camera block */
const video = h("video", { class: "ts-cam__video", muted: true, playsinline: true, autoplay: true, "aria-hidden": "true" });
video.muted = true;
const camHR = h("span", { class: "num ts-hr" }, "--");
const camWave = h("canvas", { class: "ts-wave", "aria-hidden": "true" });
const camNote = h("p", { class: "ts-block__note" });
const camMsg = h("div", { class: "ts-msg", hidden: true });
const camChip = h("span", { class: "ts-block__chips" });
const camBlock = h("section", { class: "ts-block ts-block--cam", "aria-label": "Camera" },
  h("div", { class: "ts-block__top" }, h("div", {}, h("h2", {}, "Camera"), h("p", { class: "ts-block__sub" }, "Fingertip on the lens")), camChip),
  h("div", { class: "ts-block__mid" },
    h("div", { class: "ts-cam__lens" }, video, h("i", { class: "ts-cam__ring" })),
    h("p", { class: "ts-hrline" }, camHR, h("span", { class: "unit" }, "bpm"))),
  camWave, camNote, camMsg);

/* band block */
const bandHR = h("span", { class: "num ts-hr" }, "--");
const bandWave = h("canvas", { class: "ts-wave", "aria-hidden": "true" });
const bandNote = h("p", { class: "ts-block__note" });
const bandChip = h("span", { class: "ts-block__chips" });
const bandMsg = h("div", { class: "ts-msg", hidden: true });
const bandBlock = h("section", { class: "ts-block ts-block--band", "aria-label": "Band" },
  h("div", { class: "ts-block__top" }, h("div", {}, h("h2", {}, "Band"), h("p", { class: "ts-block__sub" }, "Sensor Bio, on the wrist")), bandChip),
  h("div", { class: "ts-block__mid" },
    h("div", { class: "ts-band__glyph", "aria-hidden": "true" }, h("i"), h("b")),
    h("p", { class: "ts-hrline" }, bandHR, h("span", { class: "unit" }, "bpm"))),
  bandWave, bandNote, bandMsg);

/* verdict */
const vWord = h("p", { class: "ts-verdict__word", "aria-live": "polite" });
const vSub = h("p", { class: "ts-verdict__sub" });
const meterFill = h("i", { class: "ts-meter__fill" });
const meterNeedle = h("b", { class: "ts-meter__needle" });
const meterVal = h("span", { class: "num ts-meter__val" }, "--");
const vRows = h("dl", { class: "ts-verdict__rows" });
const verdict = h("section", { class: "ts-verdict", "aria-label": "Verdict" },
  h("p", { class: "ts-verdict__k" }, "Verdict · rolling 15 s"),
  vWord, vSub,
  h("div", { class: "ts-meter" },
    h("div", { class: "ts-meter__head" }, h("span", {}, "How well they move together"), meterVal),
    h("div", { class: "ts-meter__bar" }, meterFill,
      h("span", { class: "ts-meter__mark", style: { left: `${OTHER_AT * 100}%` } }),
      h("span", { class: "ts-meter__mark", style: { left: `${SAME_AT * 100}%` } }), meterNeedle),
    h("div", { class: "ts-meter__ticks" }, h("span", {}, "0 · unrelated"), h("span", { style: { left: `${OTHER_AT * 100}%` } }, fmt.num(OTHER_AT, 1)), h("span", { style: { left: `${SAME_AT * 100}%` } }, fmt.num(SAME_AT, 1)), h("span", {}, "1"))),
  vRows);

/* beat for beat strip */
const pairCanvas = h("canvas", { class: "ts-pairs__cv", role: "img", "aria-label": "Camera beats above, band beats below, joined where they pair up" });
const pairs = h("section", { class: "ts-pairs", "aria-label": "Beat for beat" },
  h("div", { class: "ts-pairs__head" }, h("h2", {}, "Beat for beat"),
    h("p", { class: "ts-pairs__key" }, h("span", { class: "ts-key ts-key--cam" }, "Camera"), h("span", { class: "ts-key ts-key--band" }, "Band"), h("span", { class: "ts-key ts-key--pair" }, "Paired within 150 ms"))),
  pairCanvas);

const grid = h("div", { class: "ts-grid" }, camBlock, bandBlock, verdict, pairs);

/* the two rhythms, 15 s */
const tachoCanvas = h("canvas", { class: "ts-tacho__cv", role: "img", "aria-label": "Beat-to-beat intervals from the camera and from the band over the last 15 seconds" });
const tachoRead = h("p", { class: "ts-tacho__read", "aria-live": "polite" });
const tacho = h("section", { class: "ts-tacho" },
  h("h2", {}, "The two rhythms"),
  h("p", { class: "ts-tacho__lede" }, "Every beat-to-beat interval from each sensor, the last 15 seconds. The camera row is shifted by the best lag (within one second) before they are compared."),
  tachoCanvas, tachoRead);

/* the receipt: how it works, what it is not */
const rc = (k, v) => h("div", { class: "receipt__row" }, h("span", {}, k), h("span", {}, v));
const liveRows = h("div", {});
const receipt = h("article", { class: "receipt ts-receipt", "aria-label": "How it works" },
  h("div", { class: "receipt__roll" },
    h("div", { class: "receipt__head" }, h("h2", {}, "Two sensors, one heart"), h("span", { class: "stamp", dataset: { grade: "none" } }, "Prototype"),
      h("p", { class: "receipt__meta" }, "Not yet tested on people it has never seen.")),
    h("hr", { class: "receipt__cut" }),
    h("h3", {}, "What runs, in order"),
    h("ol", { class: "ts-steps" },
      h("li", {}, "Camera frames, about 30 a second. The red channel of each frame is averaged to one number."),
      h("li", {}, "Resampled to 30 Hz, band-passed 0.7 to 3.5 Hz, forwards and backwards so nothing shifts in time."),
      h("li", {}, "A beat darkens the fingertip: peaks of the flipped trace, timed between frames by a parabola through three samples."),
      h("li", {}, "Intervals from both sensors, 15 s, as two step lines at 4 Hz. The camera line may slide up to 1 s to meet the band's."),
      h("li", {}, `Lin's concordance of the two lines, smoothed over a few seconds. ${fmt.num(SAME_AT, 1)} and above for 3 s: same heart. Under ${fmt.num(OTHER_AT, 1)} for 3 s: not. In between: still listening.`)),
    h("hr", { class: "receipt__cut" }),
    h("h3", {}, "Right now"),
    liveRows,
    h("hr", { class: "receipt__cut" }),
    h("h3", {}, "Not tested"),
    h("p", { class: "small" }, `The ${fmt.num(SAME_AT, 1)} and ${fmt.num(OTHER_AT, 1)} cut-offs were set by hand on synthetic signals. A real test needs fingertip and band recorded together on people the cut-offs never saw, and pairs of different people.`),
    h("div", { class: "receipt__barcode", "aria-hidden": "true" })));
const notBlock = h("section", { class: "ts-not" },
  h("h2", {}, "No blood pressure."),
  h("p", {}, "Pulse arrival time is sometimes used as a hint about blood pressure. Not here: frames 33 ms apart, a phone clock and a band clock, and a network in between make the timing between these two sensors far too loose to measure anything about blood pressure, and none is claimed."),
  h("p", {}, "It is a wellness prototype. It compares two sensors; it says nothing about the heart itself."));
const lower = h("div", { class: "ts-lower" }, h("div", { class: "ts-lower__main" }, tacho, notBlock), h("div", { class: "ts-lower__side" }, receipt));

root.append(head, controls, grid, lower);

/* ---------------- canvases ---------------- */
function fit(cv) {
  const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(10, Math.round(r.width * d)), hh = Math.max(10, Math.round(r.height * d));
  if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; }
  const c = cv.getContext("2d"); c.setTransform(d, 0, 0, d, 0, 0);
  return { c, w: r.width, h: r.height };
}
const INK = "#0C0A08", PAPER = "#FBF5E6", RED = "#FF3D2E", BLUE = "#1F3FE0", YEL = "#FFD21F";

/* ---------------- the camera side: source -> analysis ---------------- */
const src = document.createElement("canvas"); src.width = 64; src.height = 48;
const srcCtx = src.getContext("2d", { willReadFrequently: true });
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
let offFrames = 0;
function addFrame(t, m) {
  const finger = m.r > 70 && m.r > 1.8 * m.g && m.r > 1.6 * m.b;
  if (!finger) {
    // a dark first frame from a starting video is not a lifted finger; half a second of no finger is
    if (++offFrames > 15) { if (S.finger) S.samples = []; S.finger = false; }
    return;
  }
  offFrames = 0;
  S.finger = true;
  S.samples.push({ t, v: m.r });
  while (S.samples.length && S.samples[0].t < t - 22) S.samples.shift();
  S.frames.push(t); while (S.frames.length && S.frames[0] < t - 2) S.frames.shift();
}
function analyse() {
  const res = findBeats(S.samples, 22);
  S.camBeats = res.beats; S.trace = res; S.camIv = intervals(res.beats);
}

/* synthetic: paint, play through a <video>, measure the video. Pre-run (?warm) measures the painted canvas directly. */
if (SYN) {
  for (let t = 0; t < WARM; t += 1 / 30) {
    paintFrame(srcCtx, src.width, src.height, camHeart, t, noise);
    addFrame(t, measure(src));
  }
  analyse();
  paintFrame(srcCtx, src.width, src.height, camHeart, now(), noise);
  try {
    const stream = src.captureStream(30);
    video.srcObject = stream;
    video.play().catch(() => {});
  } catch { S.feed = "canvas"; }
}

/* camera */
function camProblem(kind) {
  S.camState = kind;
  const T = {
    nocam: ["No camera found", "This device has no camera the browser can use. The synthetic test source runs the same pipeline."],
    denied: ["Camera permission refused", "The browser was told not to share the camera. Allow it from the camera icon in the address bar, or use the synthetic test source."],
    insecure: ["Camera needs a secure address", "Browsers only share a camera with https pages or this laptop's own address (127.0.0.1). Open it there, or use the synthetic test source."],
    busy: ["Camera is busy", "Another app is using the camera. Close it and try again, or use the synthetic test source."],
  }[kind];
  clear(camMsg).append(h("p", { class: "ts-msg__t" }, T[0]), h("p", { class: "ts-msg__p" }, T[1]),
    h("p", { class: "ts-msg__acts" },
      h("a", { class: "btn ts-msg__btn", href: setURL({ cam: "same", band: "replay", camstate: null }) }, "Use the synthetic source"),
      kind !== "insecure" ? h("a", { class: "btn btn--quiet", href: location.search }, "Try again") : null));
  camMsg.hidden = false;
  camBlock.dataset.problem = kind;
}
async function startCamera() {
  if (Q.camstate) return camProblem(Q.camstate);
  if (!window.isSecureContext) return camProblem("insecure");
  if (!navigator.mediaDevices?.getUserMedia) return camProblem("nocam");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 30 } }, audio: false });
    const track = stream.getVideoTracks()[0];
    try { await track.applyConstraints({ advanced: [{ torch: true }] }); } catch { /* no torch: room light through the finger will do */ }
    video.srcObject = stream;
    await video.play().catch(() => {});
    S.camState = "on";
  } catch (err) {
    const n = err && err.name;
    camProblem(n === "NotAllowedError" || n === "SecurityError" ? "denied" : n === "NotReadableError" || n === "AbortError" ? "busy" : "nocam");
  }
}
if (!SYN) startCamera();

/* frame pump: one measurement per new video frame (requestVideoFrameCallback when there is one) */
let lastVideoT = -1, stalled = 0;
function pump() {
  if (SYN) paintFrame(srcCtx, src.width, src.height, camHeart, now(), noise);
  if (S.camState === "on" || SYN) {
    const vt = video.currentTime;
    if (video.readyState >= 2 && video.videoWidth && S.feed !== "canvas") {
      if (vt !== lastVideoT || "requestVideoFrameCallback" in video === false) { lastVideoT = vt; addFrame(now(), measure(video)); stalled = 0; }
      else if (++stalled > 90 && SYN) S.feed = "canvas";
    } else if (SYN) {
      if (++stalled > 45) S.feed = "canvas";
      if (S.feed === "canvas") addFrame(now(), measure(src));
    }
  }
}
let lastPump = 0;
function frame(ts) {
  if (ts - lastPump >= 30) { lastPump = ts; pump(); }
  draw();
  requestAnimationFrame(frame);
}
// headless or background tabs draw no frames: keep measuring anyway
setInterval(() => { if (performance.now() - lastPump > 200) { lastPump = performance.now(); pump(); draw(); } }, 33);
setInterval(analyse, 100);

/* ---------------- the band side ---------------- */
let bandSentTo = -1;
const bandJitter = rng(9);
function bandReplayTick() {
  // the phone posts once a second; beats arrive about 1.2 s after they happen
  const t = now(), upTo = Math.floor(t) - 1.2;
  if (upTo <= bandSentTo) return;
  const beats = bandHeart.beatsUntil(t), ivs = bandHeart.all().ivs;
  for (let i = 0; i < beats.length; i++) {
    if (beats[i] > bandSentTo && beats[i] <= upTo) S.bandIv.push({ t: beats[i] + (bandJitter() - 0.5) * 0.006, rr: ivs[i] });
  }
  bandSentTo = upTo;
  while (S.bandIv.length && S.bandIv[0].t < t - 40) S.bandIv.shift();
}
let offsetMs = null, es = null, lastBeatMs = 0;
// a stand-in phone (fake_phone.py, ek-sim- debug sessions) is never "the band": the relay marks it simulated
const isSim = d => !!(d && (d.simulated === true || /^(fake|ek-sim)-/.test(String(d.session || ""))));
function bandLive() {
  if (typeof EventSource === "undefined") { S.bandState = "norelay"; return; }
  es = new EventSource("../../api/live/stream");
  let hellos = 0;
  es.addEventListener("hello", () => {
    hellos++;
    if (hellos > 1 && lastBeatMs) fetch(`../../api/live/beats?since_ms=${lastBeatMs}`).then(r => r.json()).then(j => j.ok && take(j.beats)).catch(() => {});
  });
  es.addEventListener("status", e => {
    const st = JSON.parse(e.data);
    S.bandSim = isSim(st);
    S.bandState = st.stopped ? "finished" : st.connected ? "live" : st.session ? "stalled" : "waiting";
  });
  es.addEventListener("beats", e => { const d = JSON.parse(e.data); if (d.simulated !== undefined || d.session) S.bandSim = S.bandSim || isSim(d); take(d.beats || []); });
  es.onerror = () => { if (es.readyState === 2) S.bandState = "norelay"; };
  function take(beats) {
    if (!beats.length) return;
    const arrive = now() * 1000;
    const newest = Math.max(...beats.map(b => b.t_ms));
    const off = newest - arrive;
    offsetMs = offsetMs === null ? off : Math.min(offsetMs, off);
    for (const b of beats) {
      if (b.rr_ms < 330 || b.rr_ms > 2000) continue;
      const t = (b.t_ms - offsetMs) / 1000 - 1.2;      // the phone's clock mapped onto ours; the relay is about 1.2 s late
      if (S.bandIv.some(x => Math.abs(x.t - t) < 0.003)) continue;
      S.bandIv.push({ t, rr: b.rr_ms });
      lastBeatMs = Math.max(lastBeatMs, b.t_ms);
    }
    S.bandIv.sort((a, b) => a.t - b.t);
    while (S.bandIv.length && S.bandIv[0].t < now() - 40) S.bandIv.shift();
  }
}
if (BAND === "replay") {
  // warm start: everything that would have arrived already
  bandReplayTick();
  setInterval(bandReplayTick, 100);
} else {
  // the relay only exists when server.py runs: check first so a static host says so calmly
  fetch("../../api/live/status").then(r => (r.ok ? r.json() : null)).then(j => (j ? bandLive() : (S.bandState = "norelay"))).catch(() => (S.bandState = "norelay"));
}

/* ---------------- the comparison and the verdict ---------------- */
function judge() {
  const t = now(), tEnd = t - LATENCY;
  const c = compare(S.camIv, S.bandIv, tEnd);
  S.cmp = c;
  const both = c.nCam >= 8 && c.nBand >= 8;
  if (!both) {
    S.lost = S.lost ?? t;
    if (t - S.lost > 3) { S.fullSince = null; S.ema = null; S.verdict = "listening"; S.cand = null; }
    return;
  }
  S.lost = null;
  if (S.fullSince === null) S.fullSince = t;
  if (c.ccc !== undefined && c.ccc !== null) S.ema = S.ema === null ? c.ccc : S.ema + (c.ccc - S.ema) * 0.12;
  const full = t - S.fullSince >= (SYN && WARM > WINDOW_S ? 0 : 8);
  if (!full || S.ema === null) return;
  const steady = c.sdCam !== undefined && c.sdCam < 12 && c.sdBand < 12;
  const cand = steady ? "steady" : S.ema >= SAME_AT ? "same" : S.ema < OTHER_AT ? "other" : null;
  if (cand !== S.cand) { S.cand = cand; S.candSince = t; }
  const need = S.verdict === "listening" ? HOLD_S : 6;
  if (cand && cand !== S.verdict && t - S.candSince >= need) S.verdict = cand;
}
// pre-run judging through the warm period so a jump-in URL arrives settled
if (SYN && WARM) {
  // replay the judge over the warm period at 4 Hz, on the clock it would have had
  const realNow = now;
  for (let tt = Math.max(0, WARM - 20); tt <= WARM; tt += 0.25) {
    const fake = () => tt;
    const c = compare(S.camIv, S.bandIv.filter(b => b.t <= tt - 1.2), tt - LATENCY);
    void fake; void realNow;
    if (c.nCam >= 8 && c.nBand >= 8 && c.ccc != null) {
      S.ema = S.ema === null ? c.ccc : S.ema + (c.ccc - S.ema) * 0.12;
      if (S.fullSince === null) S.fullSince = tt;
    }
  }
  if (S.ema !== null && WARM - (S.fullSince ?? WARM) >= 8) S.verdict = S.ema >= SAME_AT ? "same" : S.ema < OTHER_AT ? "other" : "listening";
}
setInterval(judge, 250);

/* ---------------- drawing ---------------- */
const lastText = new Map();
const put = (el, txt) => { if (lastText.get(el) !== txt) { lastText.set(el, txt); el.textContent = txt; } };

function drawWave() {
  const { c, w, h: hh } = fit(camWave);
  c.clearRect(0, 0, w, hh);
  const tr = S.trace, span = 6, tEnd = now() - 0.15;
  c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.moveTo(0, hh - 1.5); c.lineTo(w, hh - 1.5); c.stroke();
  if (!tr || !tr.y || !S.finger) return;
  const n = tr.y.length, fs = 30, amp = tr.amp || 1;
  c.lineWidth = 3.5; c.lineJoin = "round"; c.strokeStyle = INK; c.beginPath();
  let started = false;
  for (let i = 0; i < n; i++) {
    const t = tr.t0 + i / fs; if (t < tEnd - span) continue;
    const x = ((t - (tEnd - span)) / span) * w, y = hh * 0.52 - (tr.y[i] / amp) * hh * 0.2;
    started ? c.lineTo(x, y) : c.moveTo(x, y); started = true;
  }
  c.stroke();
  for (const b of S.camBeats) {
    if (b < tEnd - span) continue;
    const x = ((b - (tEnd - span)) / span) * w;
    c.fillStyle = INK; c.fillRect(x - 1.5, 6, 3, 14);
    c.beginPath(); c.arc(x, 6, 5, 0, 7); c.fillStyle = PAPER; c.fill(); c.lineWidth = 2.5; c.strokeStyle = INK; c.stroke();
  }
}
function drawBandWave() {
  const { c, w, h: hh } = fit(bandWave);
  c.clearRect(0, 0, w, hh);
  const span = 6, tEnd = now() - LATENCY + 1.3;
  c.strokeStyle = PAPER; c.lineWidth = 2; c.beginPath(); c.moveTo(0, hh - 1.5); c.lineTo(w, hh - 1.5); c.stroke();
  for (const b of S.bandIv) {
    if (b.t < tEnd - span || b.t > tEnd) continue;
    const x = ((b.t - (tEnd - span)) / span) * w;
    const len = Math.min(1, b.rr / 1400) * (hh - 26);
    c.fillStyle = PAPER; c.fillRect(x - 2.5, hh - len, 5, len);
    c.beginPath(); c.arc(x, hh - len, 6, 0, 7); c.fill(); c.lineWidth = 2.5; c.strokeStyle = INK; c.stroke();
    c.font = "700 12px Inconsolata, monospace"; c.fillStyle = PAPER; c.textAlign = "center";
    if (x > 18 && x < w - 18) c.fillText(String(Math.round(b.rr)), x, hh - len - 12);
  }
}
function drawPairs() {
  const { c, w, h: hh } = fit(pairCanvas);
  c.clearRect(0, 0, w, hh);
  const cm = S.cmp, lag = cm?.lag ?? 0, span = 8, tEnd = now() - LATENCY, t0 = tEnd - span;
  const X = t => 14 + ((t - t0) / span) * (w - 28);      // 14 px clear at each end, so no beat is cut in half
  const yC = hh * 0.2, yB = hh * 0.8;
  c.lineWidth = 3; c.strokeStyle = INK;
  c.beginPath(); c.moveTo(0, yC); c.lineTo(w, yC); c.moveTo(0, yB); c.lineTo(w, yB); c.stroke();
  const paired = new Set();
  if (cm?.pairList) {
    c.lineWidth = 3; c.strokeStyle = INK;
    for (const p of cm.pairList) {
      if (p.b < t0) continue;
      paired.add(p.b);
      c.beginPath(); c.moveTo(X(p.c - lag), yC); c.lineTo(X(p.b), yB); c.stroke();
    }
  }
  for (const b of S.camBeats) {
    const x = X(b - lag); if (x < -10 || x > w + 10) continue;
    c.beginPath(); c.arc(x, yC, 10, 0, 7); c.fillStyle = RED; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
  }
  for (const b of S.bandIv) {
    const x = X(b.t); if (x < -10 || x > w + 10) continue;
    c.beginPath(); c.rect(x - 9, yB - 9, 18, 18); c.fillStyle = paired.has(b.t) ? BLUE : PAPER; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
  }
}
function step(series, t0, t1) {
  const pts = [];
  for (const b of series) {
    const a = b.t - b.rr / 1000;
    if (b.t < t0 || a > t1) continue;
    pts.push([Math.max(t0, a), b.rr], [Math.min(t1, b.t), b.rr]);
  }
  return pts;
}
function drawTacho() {
  const { c, w, h: hh } = fit(tachoCanvas);
  c.clearRect(0, 0, w, hh);
  const cm = S.cmp, lag = cm?.lag ?? 0, tEnd = now() - LATENCY, t0 = tEnd - WINDOW_S;
  const camShift = S.camIv.map(b => ({ t: b.t - lag, rr: b.rr }));
  const A = step(camShift, t0, tEnd), B = step(S.bandIv, t0, tEnd);
  const all = [...A, ...B].map(p => p[1]);
  const padL = 66, padB = 28, padT = 10, W = w - padL - 6, H = hh - padB - padT;
  let lo = all.length ? Math.min(...all) : 700, hi = all.length ? Math.max(...all) : 1200;
  const m = Math.max(60, (hi - lo) * 0.15); lo = Math.floor((lo - m) / 50) * 50; hi = Math.ceil((hi + m) / 50) * 50;
  const X = t => padL + ((t - t0) / WINDOW_S) * W, Y = v => padT + (1 - (v - lo) / (hi - lo)) * H;
  c.font = "700 13px Inconsolata, monospace"; c.fillStyle = "#3B3328"; c.textAlign = "right"; c.textBaseline = "middle";
  const stepV = (hi - lo) > 600 ? 200 : 100;
  for (let v = Math.ceil(lo / stepV) * stepV; v <= hi; v += stepV) {
    c.fillText(String(v), padL - 8, Y(v));
    c.strokeStyle = "rgba(12,10,8,0.24)"; c.lineWidth = 1; c.setLineDash([2, 5]); c.beginPath(); c.moveTo(padL, Y(v)); c.lineTo(padL + W, Y(v)); c.stroke(); c.setLineDash([]);
  }
  c.textAlign = "center"; c.textBaseline = "top";
  for (let s = 0; s <= 15; s += 5) { c.textAlign = s === 15 ? "right" : "center"; c.fillText(s === 15 ? "now" : `−${15 - s} s`, X(t0 + s), padT + H + 8); }
  c.strokeStyle = INK; c.lineWidth = 2.5; c.beginPath(); c.moveTo(padL, padT + H); c.lineTo(padL + W, padT + H); c.stroke();
  c.save(); c.translate(14, padT + H / 2); c.rotate(-Math.PI / 2); c.textAlign = "center"; c.font = "800 12px Inconsolata, monospace"; c.fillStyle = INK; c.fillText("INTERVAL, MS", 0, 0); c.restore();
  const line = (pts, color, width, outline) => {
    if (pts.length < 2) return;
    c.lineJoin = "round"; c.lineCap = "round";
    const path = () => { c.beginPath(); pts.forEach(([t, v], i) => (i ? c.lineTo(X(t), Y(v)) : c.moveTo(X(t), Y(v)))); };
    if (outline) { path(); c.strokeStyle = INK; c.lineWidth = width + 5; c.stroke(); }
    path(); c.strokeStyle = color; c.lineWidth = width; c.stroke();
  };
  line(B, BLUE, 8, true);
  line(A, RED, 4, true);
}

function render() {
  const cm = S.cmp, t = now();
  /* camera */
  if (camChip.dataset.k !== S.camState) { camChip.dataset.k = S.camState; camChip.replaceChildren(...(SYN ? [chip("Synthetic", true), h("span", { class: "ts-block__when" }, CAM === "same" ? (BAND === "replay" ? "made from the band's beats" : "made from your replayed recording") : "made-up heart, someone else")] : [chip(S.camState === "on" ? "Live camera" : "Camera", false)])); }
  const camHRv = cm?.hrCam ?? (S.camIv.length > 4 ? 60000 / (S.camIv.slice(-8).reduce((a, b) => a + b.rr, 0) / Math.min(8, S.camIv.length)) : null);
  put(camHR, camHRv && S.finger ? fmt.int(camHRv) : "--");
  S.fps = S.frames.length > 2 ? (S.frames.length - 1) / (S.frames[S.frames.length - 1] - S.frames[0]) : 0;
  put(camNote, SYN
    ? `A made-up video of a fingertip, ${S.feed === "canvas" ? "measured straight from the painted frames" : "played as a video and measured frame by frame"}: ${fmt.int(S.fps)} frames a second through the same steps as the camera. ${CAM === "same" ? (BAND === "replay" ? "Its pulse is made from the band's own beats." : "Its pulse is made from your replayed recording, not from the live band.") : "Its pulse comes from a made-up heart with a similar rate."}`
    : S.camState === "on" ? (S.finger ? `${fmt.int(S.fps)} frames a second. Keep the fingertip still and press lightly.` : "Cover the lens with a fingertip. A lamp or the screen behind it helps.") : S.camState === "starting" ? "Asking for the camera…" : "");
  camBlock.dataset.finger = S.finger ? "1" : "0";
  /* band */
  const bandLabel = BAND === "replay"
    ? [chip("Replayed", true), rec ? h("span", { class: "ts-block__when" }, `Your recording, ${fmt.dateOf(rec.t_ms)}`) : null]
    : S.bandSim ? [chip("Simulated", true), h("span", { class: "ts-block__when" }, "stand-in phone, no band")]
    : [chip({ live: "Live", waiting: "Waiting", stalled: "Stalled", finished: "Finished", norelay: "No relay" }[S.bandState] || "Live", false)];
  if (bandChip.dataset.k !== BAND + S.bandState + (S.bandSim ? "s" : "")) { bandChip.dataset.k = BAND + S.bandState + (S.bandSim ? "s" : ""); bandChip.replaceChildren(...bandLabel.filter(Boolean)); }
  put(bandHR, cm?.hrBand ? fmt.int(cm.hrBand) : "--");
  put(bandNote, BAND === "replay"
    ? (rec ? "The band's real beat-to-beat intervals from one of your recordings, played back in order, one batch a second as the phone would send them." : "No recording on file: a made-up beat series stands in. SIMULATED.")
    : S.bandSim && S.bandState !== "norelay" ? "SIMULATED. A stand-in phone is sending made-up beats; no band is connected."
    : { live: "Beats from the band through the phone, about a second behind.", waiting: "Start a recording in the phone app. Beats arrive here once a second.", stalled: "The phone stopped sending. Check it is still recording.", finished: "The recording on the phone has stopped.", norelay: "No live relay on this address: start server.py, or use the replayed recording." }[S.bandState]);
  bandBlock.dataset.state = S.bandState;

  /* verdict */
  const V = S.verdict;
  verdict.dataset.v = V;
  const fill = S.ema === null ? 0 : Math.max(0, Math.min(1, S.ema));
  meterFill.style.transform = `scaleX(${fill})`;
  meterNeedle.style.left = `${fill * 100}%`;
  put(meterVal, S.ema === null ? "--" : fmt.num(Math.max(0, S.ema), 2));
  const listened = S.fullSince === null ? 0 : Math.min(8, t - S.fullSince);
  if (V === "same") { put(vWord, "Same heart"); put(vSub, "The two rows of intervals rise and fall together, beat for beat."); }
  else if (V === "other") { put(vWord, "Not the same heart"); put(vSub, "The rates may look alike, but the rhythms do not move together."); }
  else if (V === "steady") { put(vWord, "Too steady to tell"); put(vSub, "Both rhythms are almost metronome-even, so there is nothing to line up. Breathe slowly for a few seconds."); }
  else {
    put(vWord, "Listening");
    // count what is already here, so the panel never says "waiting" while the band block shows beats
    const tEnd = t - LATENCY, span = a => { const w = a.filter(x => x.t <= tEnd && x.t > tEnd - WINDOW_S); return w.length > 1 ? w[w.length - 1].t - w[0].t : 0; };
    const have = Math.min(WINDOW_S, span(S.camIv), span(S.bandIv));
    put(vSub, !S.finger ? "Waiting for a fingertip on the lens."
      : !S.bandIv.length ? "Waiting for beats from the band."
      : (cm?.nBand ?? 0) < 8 || (cm?.nCam ?? 0) < 8 ? `Lining up beats: ${fmt.int(have)} of ${fmt.int(WINDOW_S)} s from both rows.`
      : `Both rows are in: ${fmt.int(listened)} of 8 seconds before a first call.`);
  }
  const rows = [
    ["Camera rate", camHRv && S.finger ? `${fmt.int(camHRv)} bpm` : "--"],
    ["Band rate", cm?.hrBand ? `${fmt.int(cm.hrBand)} bpm` : "--"],
    ["Beat pairs, 15 s", cm?.pairs != null ? `${fmt.int(cm.pairs)} of ${fmt.int(cm.nBand)}` : "--"],
    ["Pairs differ by", cm?.meanAbs != null ? `${fmt.int(cm.meanAbs)} ms avg` : "--"],
  ];
  const key = rows.map(r => r[1]).join("|");
  if (vRows.dataset.k !== key) {
    vRows.dataset.k = key;
    vRows.replaceChildren(...rows.map(([k, v]) => h("div", {}, h("dt", {}, k), h("dd", {}, v))));
  }
  put(tachoRead, cm?.ccc != null
    ? `Concordance ${fmt.num(cm.ccc, 2)} right now (Pearson r ${fmt.num(cm.r, 2)}), best lag ${fmt.num(cm.lag, 2)} s, ${fmt.int(cm.nCam)} camera and ${fmt.int(cm.nBand)} band intervals in the window. Swing: camera ${fmt.int(cm.sdCam)} ms, band ${fmt.int(cm.sdBand)} ms.`
    : "Not enough beats from both sensors yet.");
  const rk = [cm?.ccc?.toFixed(2), S.fps | 0, cm?.lag].join("|");
  if (liveRows.dataset.k !== rk) {
    liveRows.dataset.k = rk;
    liveRows.replaceChildren(
      rc("Fingertip source", SYN ? "SYNTHETIC video" : "camera"),
      rc("Band source", BAND === "replay" ? "your recording, REPLAYED" : "live stream"),
      rc("Frames a second", fmt.int(S.fps)),
      rc("Concordance now", cm?.ccc != null ? fmt.num(cm.ccc, 2) : "--"),
      rc("Smoothed", S.ema != null ? fmt.num(S.ema, 2) : "--"),
      rc("Best lag", cm?.lag != null ? `${fmt.num(cm.lag, 2)} s` : "--"));
  }
}

let lastRender = 0;
function draw() {
  drawWave(); drawBandWave(); drawPairs(); drawTacho();
  const p = performance.now();
  if (p - lastRender > 200) { lastRender = p; render(); }
}
render();
requestAnimationFrame(frame);
window.__ts = S;
