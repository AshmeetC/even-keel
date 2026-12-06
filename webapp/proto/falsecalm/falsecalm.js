// CALM, OR JUST BREATHING SLOWLY? Prototype. Two axes per moment of a session:
//   across: pacer_score (the tested Pacer check, js/sb/pacer.js) on the last 30 s of beat intervals;
//   up:     pulse size from the raw green optical signal, relative to the first 30 s (rough, untested method below).
// Replays the wearer's own recordings (data/optical_recordings.json + state.json) or the live stream (?source=live).
// URL: ?rec=1..6  ?t=<seconds> (hold there)  ?speed=1|10  ?source=live  ?pace=6
import { h, s } from "../../js/ui/dom.js";
import { fmt } from "../../js/ui/format.js";
import { pacer_score, THRESHOLD_5PCT_DEV } from "../../js/sb/pacer.js";

const main = document.getElementById("main");
const params = new URLSearchParams(location.search);
const Q = Object.fromEntries(params.entries());
if (Q.motion === "reduce") document.documentElement.dataset.motion = "reduce";
const setQuery = patch => {
  const n = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(patch)) (v === null || v === undefined || v === "") ? n.delete(k) : n.set(k, String(v));
  history.replaceState(null, "", location.pathname + (n.toString() ? "?" + n : ""));
};

const PASS = THRESHOLD_5PCT_DEV[30];          // 0.187: a 30 s window "passes" above this (tested threshold)
const WIN_S = 30, PULSE_WIN_S = 20, STEP_S = 1, SMOOTH_S = 6;
const X_DOM = [-0.45, 0.85];                  // pacer score shown
const Y_DOM = [-0.75, 0.75];                  // log2(pulse size / start): about -40% .. +68%

// ---------- features ----------
function movingAvg(x, k) {
  const out = new Float64Array(x.length); let sum = 0, n = 0; const half = k >> 1;
  const q = [];
  // simple centred mean ignoring NaN
  const pre = new Float64Array(x.length + 1), cnt = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) { const v = x[i]; pre[i + 1] = pre[i] + (Number.isFinite(v) ? v : 0); cnt[i + 1] = cnt[i] + (Number.isFinite(v) ? 1 : 0); }
  for (let i = 0; i < x.length; i++) {
    const a = Math.max(0, i - half), b = Math.min(x.length, i + half + 1);
    const c = cnt[b] - cnt[a]; out[i] = c ? (pre[b] - pre[a]) / c : NaN;
  }
  void sum; void n; void q;
  return out;
}
const med = a => { const b = a.filter(Number.isFinite).sort((p, q) => p - q); if (!b.length) return NaN; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };

/** rec: {beat_s[], rr_ms[], optical[] (25 Hz, relative ints or null), optical_offset_s (optical index 0 relative to beat onset), base, hz} */
function buildTrack(rec, pace) {
  const hz = rec.hz;
  const x = Float64Array.from(rec.optical || [], v => (v === null ? NaN : v));
  const ma = movingAvg(x, Math.round(1.5 * hz));
  const hp = x.map((v, i) => v - ma[i]);
  // per-beat pulse height: max - min of the high-passed signal over the beat's own interval, over the local level
  const beats = [];
  for (let i = 0; i < rec.beat_s.length; i++) {
    const tb = rec.beat_s[i], rr = rec.rr_ms[i] / 1000;
    const a = Math.round((tb - rr - rec.optical_offset_s) * hz), b = Math.round((tb - rec.optical_offset_s) * hz);
    let amp = NaN;
    if (x.length && a >= 0 && b < x.length && b - a >= 4) {
      let lo = Infinity, hi = -Infinity, bad = false;
      for (let j = a; j <= b; j++) { const v = hp[j]; if (!Number.isFinite(v)) { bad = true; break; } if (v < lo) lo = v; if (v > hi) hi = v; }
      const dc = Math.abs(rec.base + ma[Math.round((a + b) / 2)]);
      if (!bad && dc > 0) amp = (hi - lo) / dc;
    }
    beats.push({ t: tb, rr: rec.rr_ms[i], amp });
  }
  // reject artefacts: pulses over 3x or under a third of the session's median (movement, strap shift)
  const gm = med(beats.map(b => b.amp));
  let used = 0;
  for (const b of beats) { b.ok = Number.isFinite(b.amp) && b.amp < 3 * gm && b.amp > gm / 3; if (b.ok) used++; }
  const t0 = beats.length ? beats[0].t : 0;
  const startAmp = med(beats.filter(b => b.ok && b.t <= t0 + WIN_S).map(b => b.amp));
  const end = beats.length ? beats[beats.length - 1].t : 0;
  const pts = [];
  for (let T = t0 + WIN_S; T <= end + 1e-6; T += STEP_S) {
    const w = beats.filter(b => b.t > T - WIN_S && b.t <= T).map(b => b.rr);
    const sc = w.length >= 6 ? pacer_score(w, pace) : null;
    const pw = beats.filter(b => b.ok && b.t > T - PULSE_WIN_S && b.t <= T).map(b => b.amp);
    const pm = pw.length >= 5 && Number.isFinite(startAmp) ? med(pw) / startAmp : null;
    pts.push({ T, x: sc, y: pm === null ? null : Math.log2(pm), ratio: pm, n: w.length, np: pw.length });
  }
  // display smoothing: trailing mean over SMOOTH_S seconds (the window jumps as single beats enter and leave)
  const raw = pts.map(p => ({ x: p.x, y: p.y }));
  pts.forEach((p, k) => {
    const w = raw.slice(Math.max(0, k - SMOOTH_S + 1), k + 1);
    const xs = w.map(q => q.x).filter(v => v !== null), ys = w.map(q => q.y).filter(v => v !== null);
    if (p.x !== null) p.x = xs.reduce((a, b) => a + b, 0) / xs.length;
    if (p.y !== null) { p.y = ys.reduce((a, b) => a + b, 0) / ys.length; p.ratio = 2 ** p.y; }
  });
  return { pts, beats, hp, used, total: beats.length, t0, end, startAmp };
}

function corner(p) {
  if (!p || p.x === null) return null;
  const right = p.x > PASS;
  if (p.y === null) return right ? "R" : "L";
  return (p.y >= 0 ? "T" : "B") + (right ? "R" : "L");
}
const CORNERS = {
  TR: { name: "Calm by both", line: "Swinging at the pacer's rate, pulse as big as at the start or bigger." },
  BR: { name: "Breathing slowly, pulse smaller", line: "Swinging at the pacer's rate while the pulse got smaller than at the start. Worth a second look." },
  TL: { name: "Not following, pulse open", line: "Heart rhythm not swinging at the pacer's rate; pulse as big as at the start or bigger." },
  BL: { name: "Not following, pulse smaller", line: "Heart rhythm not swinging at the pacer's rate, and the pulse smaller than at the start." },
};

// ---------- load ----------
const [state, optical] = await Promise.all([
  fetch("../../data/state.json").then(r => r.json()),
  fetch("../../data/optical_recordings.json").then(r => r.json()).catch(() => null),
]);
const pace = Number(Q.pace) || 6;
const recs = state.recordings.map((r, i) => {
  const o = optical && optical.recordings[i] && optical.recordings[i].t_ms === r.t_ms ? optical.recordings[i] : null;
  return {
    i, t_ms: r.t_ms, dur_s: r.dur_s, beat_s: r.beat_s, rr_ms: r.rr_ms, hz: optical ? optical.hz : 25,
    optical: o ? o.optical : [], base: o ? o.optical_base : 0,
    optical_offset_s: o ? (o.optical_t0_ms - r.t_ms) / 1000 : 0,
  };
});
const tracks = recs.map(r => buildTrack(r, pace));
// default: the recording that spends the most time in the corner the page is about, else the first
let defIdx = 0, best = -1;
tracks.forEach((t, i) => { const n = t.pts.filter(p => corner(p) === "BR").length; if (n > best) { best = n; defIdx = i; } });

let source = Q.source === "live" ? "live" : "rec";
let recIdx = Math.min(recs.length - 1, Math.max(0, (Number(Q.rec) || defIdx + 1) - 1));
let speed = Number(Q.speed) === 1 ? 1 : 10;
let T = null, playing = !Q.t, raf = 0, last = 0;

// ---------- layout ----------
const W = 800, H = 800, ML = 64, MB = 64, MT = 8, MR = 8;
const PW = W - ML - MR, PH = H - MT - MB;
const sx = v => ML + ((Math.max(X_DOM[0], Math.min(X_DOM[1], v)) - X_DOM[0]) / (X_DOM[1] - X_DOM[0])) * PW;
const sy = v => MT + (1 - (Math.max(Y_DOM[0], Math.min(Y_DOM[1], v)) - Y_DOM[0]) / (Y_DOM[1] - Y_DOM[0])) * PH;
const xPass = sx(PASS), y0 = sy(0);

const trailCase = s("path", { class: "fc-trail__case", d: "" });
const trailInk = s("path", { class: "fc-trail__ink", d: "" });
const trailDots = s("g", { class: "fc-trail__dots" });
const nowRing = s("circle", { class: "fc-now__ring", r: 26, cx: -99, cy: -99 });
const nowDot = s("circle", { class: "fc-now", r: 15, cx: -99, cy: -99 });
const startMark = s("g", { class: "fc-start" }, s("rect", { x: -7, y: -7, width: 14, height: 14 }), s("text", { x: 0, y: -14, "text-anchor": "middle" }, "0:30"));

const label = (x, y, anchor, lines, cls) => s("text", { class: "fc-corner " + (cls || ""), x, y, "text-anchor": anchor },
  lines.map((l, k) => s("tspan", { x, dy: k ? "0.92em" : 0 }, l)));

const plot = s("svg", { class: "fc-plot", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Two-axis view: across, how well the heart rhythm follows the pacer; up, pulse size against the start of the session; the trail shows where the session has been." },
  // quadrants
  s("rect", { class: "fc-q fc-q--tl", x: ML, y: MT, width: xPass - ML, height: y0 - MT }),
  s("rect", { class: "fc-q fc-q--bl", x: ML, y: y0, width: xPass - ML, height: MT + PH - y0 }),
  s("rect", { class: "fc-q fc-q--tr", x: xPass, y: MT, width: ML + PW - xPass, height: y0 - MT }),
  s("rect", { class: "fc-q fc-q--br", x: xPass, y: y0, width: ML + PW - xPass, height: MT + PH - y0 }),
  s("rect", { class: "fc-plot__frame", x: ML, y: MT, width: PW, height: PH }),
  s("line", { class: "fc-plot__div", x1: xPass, x2: xPass, y1: MT, y2: MT + PH }),
  s("line", { class: "fc-plot__div", x1: ML, x2: ML + PW, y1: y0, y2: y0 }),
  // corner names
  label(ML + PW - 22, MT + 60, "end", ["Calm", "by both"], "fc-corner--on"),
  label(ML + PW - 22, MT + PH - 158, "end", ["Breathing", "slowly, pulse", "smaller?"], "fc-corner--hot"),
  s("text", { class: "fc-corner__sub", x: ML + PW - 22, y: MT + PH - 22, "text-anchor": "end" }, "Worth a second look"),
  // ticks
  s("text", { class: "fc-tick", x: xPass, y: MT + PH + 24, "text-anchor": "middle" }, `${fmt.num(PASS, 2)} = window passes`),
  s("text", { class: "fc-tick", x: ML, y: MT + PH + 24, "text-anchor": "start" }, fmt.num(X_DOM[0], 1)),
  s("text", { class: "fc-tick", x: ML + PW, y: MT + PH + 24, "text-anchor": "end" }, fmt.num(X_DOM[1], 1)),
  s("text", { class: "fc-axis", x: ML + PW, y: MT + PH + 54, "text-anchor": "end" }, `Heart rhythm follows a ${pace}/min pacer  →`),
  s("text", { class: "fc-tick", x: ML - 10, y: sy(Y_DOM[1]) + 14, "text-anchor": "end" }, `+${Math.round((2 ** Y_DOM[1] - 1) * 100)}%`),
  s("text", { class: "fc-tick", x: ML - 10, y: y0 + 5, "text-anchor": "end" }, "start"),
  s("text", { class: "fc-tick", x: ML - 10, y: sy(Y_DOM[0]) - 4, "text-anchor": "end" }, `−${Math.round((1 - 2 ** Y_DOM[0]) * 100)}%`),
  s("text", { class: "fc-axis", x: -(MT + 4), y: 22, "text-anchor": "end", transform: "rotate(-90)" }, "Pulse size vs the start  →"),
  trailCase, trailInk, trailDots,
  // the two ink corner names sit over the trail, on a halo of their own paper, so a trail through them never cuts a word
  label(ML + 22, MT + 52, "start", ["Pulse open,", "not following"], "fc-corner--ink fc-corner--halo-hi"),
  label(ML + 22, MT + PH - 62, "start", ["Pulse smaller,", "not following"], "fc-corner--ink fc-corner--halo-lo"),
  startMark, nowRing, nowDot,
);

// side
const numScore = h("span", { class: "num" }, "–");
const numPulse = h("span", { class: "num" }, "–");
const cornerName = h("p", { class: "fc-cornername" }, "");
const cornerLine = h("p", { class: "small fc-cornerline", "aria-live": "polite" }, "");
const stripPath = s("path", { class: "fc-strip__line", d: "" });
const stripTicks = s("g", { class: "fc-strip__ticks" });
const strip = s("svg", { class: "fc-strip__svg", viewBox: "0 0 600 96", preserveAspectRatio: "none", "aria-hidden": "true" }, stripTicks, stripPath);
const stripNote = h("span", { class: "fc-strip__note" }, "");
const clock = h("span", { class: "fc-clock" }, "");
const srcChip = h("span", { class: "chip chip--sim" }, "Replayed recording");
const scrub = h("input", { class: "slider fc-scrub", type: "range", min: 0, max: 1000, value: 0, "aria-label": "Position in the recording" });
const playBtn = h("button", { class: "btn fc-play", type: "button" }, "Pause");
const jumpBtn = h("button", { class: "btn btn--quiet fc-jump", type: "button" }, "Jump to the red corner");
const recRow = h("div", { class: "fc-seg__row" });
const spdRow = h("div", { class: "fc-seg__row" });
const shareNum = h("span", { class: "num" }, "–");
const shareLine = h("p", { class: "fc-share__line" }, "");
const quality = h("p", { class: "micro fc-quality" }, "");
const liveNote = h("p", { class: "small fc-livenote", hidden: true }, "");

function segBtn(text, on, pressed) { return h("button", { class: "fc-seg__btn", type: "button", "aria-pressed": pressed ? "true" : "false", onclick: on }, text); }
function drawSegs() {
  recRow.replaceChildren(...recs.map((r, i) => segBtn(String(i + 1), () => pickRec(i), source === "rec" && i === recIdx)),
    segBtn("Live band", () => pickLive(), source === "live"));
  spdRow.replaceChildren(segBtn("1×", () => { speed = 1; setQuery({ speed: 1 }); drawSegs(); }, speed === 1),
    segBtn("10×", () => { speed = 10; setQuery({ speed: null }); drawSegs(); }, speed === 10));
}

main.replaceChildren(
  h("section", { class: "fc-top" },
    h("div", { class: "fc-plotwrap" }, plot),
    h("div", { class: "fc-side" },
      h("div", { class: "fc-protorow" },
        h("span", { class: "stamp fc-stamp" }, "Prototype"),
        h("p", { class: "fc-protoline" }, "Not yet tested on people it has never seen."),
        srcChip),
      h("h1", { class: "fc-title" }, "Calm, or just breathing slowly?"),
      h("p", { class: "fc-lede" }, "Slow breathing makes the heart rhythm look calm. The pulse on the wrist can still shrink, as vessels narrow under stress. Two axes, the wearer's own band, every second of the session."),
      h("div", { class: "fc-reads" },
        h("div", { class: "fc-read fc-read--score" }, numScore, h("span", { class: "fc-read__label" }, `Pacer fit, last 30 s`)),
        h("div", { class: "fc-read fc-read--pulse" }, numPulse, h("span", { class: "fc-read__label" }, "Pulse size vs start"))),
      h("div", { class: "fc-where" }, cornerName, cornerLine),
      h("div", { class: "fc-strip" },
        h("div", { class: "fc-strip__head" }, h("span", {}, "Raw optical signal, green, last 8 s"), stripNote),
        strip),
      h("div", { class: "fc-controls" },
        h("fieldset", { class: "fc-seg" }, h("legend", {}, "Recording"), recRow),
        h("fieldset", { class: "fc-seg fc-seg--speed" }, h("legend", {}, "Speed"), spdRow),
        playBtn, jumpBtn),
      h("div", { class: "fc-scrubrow" }, scrub, clock),
      liveNote,
    )),
  h("section", { class: "fc-bottom", id: "bench" },
    h("div", { class: "fc-share" },
      shareNum,
      h("div", {}, h("p", { class: "fc-share__head" }, "of the session so far in the red corner"), shareLine, quality)),
    h("div", { class: "fc-caveat" },
      h("h2", {}, "The wrist lies too."),
      h("p", {}, "Pulse size on the wrist also changes with arm position, skin temperature and strap pressure. A moved arm or a loosened strap looks exactly like narrowing vessels here."),
      h("p", {}, "Nothing on this page has been tested against a stress reference. The corner names are the idea under test, not results: ", h("b", {}, "ILLUSTRATION"), ".")),
    buildReceipt(),
  ),
);

function buildReceipt() {
  const row = (k, v) => h("li", {}, h("span", {}, k), h("i", { "aria-hidden": "true" }), h("b", {}, v));
  return h("article", { class: "fc-receipt" },
    h("header", { class: "fc-receipt__head" }, h("span", { class: "fc-receipt__brand" }, "Even Keel"), h("span", {}, "Bench slip")),
    h("p", { class: "fc-receipt__sub" }, "What each number on this page is"),
    h("ul", { class: "fc-receipt__rows" },
      row("Pacer fit", "TESTED (one public study)"),
      row("  on this wrist", "NOT TESTED"),
      row("Pulse size", "ROUGH, NEW"),
      row("Stress reference", "NONE"),
      row("Recordings paced?", "NOT RECORDED")),
    h("p", { class: "fc-receipt__note" }, `Pacer fit is the Pacer check (held up on one public study) run on the band's own intervals against a ${pace}/min pacer. These six recordings have no pacer rate on file, so the across axis asks: did the rhythm happen to swing at ${pace}/min?`),
    h("p", { class: "fc-receipt__note" }, `Pulse size: height of each pulse in the raw green optical signal over its local level, median of the last ${PULSE_WIN_S} s, against the first 30 s; the dot is a ${SMOOTH_S} s average. Pulses over 3× or under a third of the session's median are dropped as movement.`),
    h("div", { class: "fc-receipt__stamp" }, h("span", { class: "stamp fc-stamp fc-stamp--sm" }, "Prototype")));
}

// ---------- drawing ----------
let cur = null;     // {track, label}
function setTrack(track) { cur = track; }

function render() {
  if (!cur) return;
  const { pts } = cur;
  const tStart = pts.length ? pts[0].T : 0, tEnd = pts.length ? pts[pts.length - 1].T : 0;
  if (T === null) T = tStart;
  T = Math.max(tStart, Math.min(tEnd, T));
  const upto = pts.filter(p => p.T <= T + 1e-6);
  const drawn = upto.filter(p => p.x !== null);
  const yv = p => (p.y === null ? 0 : p.y);
  // trail as a polyline with breaks where the score is missing
  let d = "", pen = false;
  for (const p of upto) {
    if (p.x === null || (p.y === null && cur.startAmp > 0)) { pen = false; continue; }
    d += (pen ? "L" : "M") + sx(p.x).toFixed(1) + "," + sy(yv(p)).toFixed(1); pen = true;
  }
  trailCase.setAttribute("d", d); trailInk.setAttribute("d", d);
  // a dot every 10 s along the trail
  trailDots.replaceChildren(...drawn.filter((p, k) => k % 10 === 0 && (p.y !== null || !(cur.startAmp > 0))).map(p => s("circle", { cx: sx(p.x), cy: sy(yv(p)), r: 5 })));
  const p = drawn[drawn.length - 1] || null;
  if (p) {
    for (const c of [nowDot, nowRing]) { c.setAttribute("cx", sx(p.x)); c.setAttribute("cy", sy(yv(p))); }
    nowDot.classList.toggle("is-unknown", p.y === null);
  }
  const f = drawn[0];
  if (f) startMark.setAttribute("transform", `translate(${sx(f.x).toFixed(1)},${sy(yv(f)).toFixed(1)})`);
  startMark.style.display = f ? "" : "none";
  numScore.textContent = p ? fmt.num(p.x, 2) : "–";
  const pct = p && p.ratio !== null ? Math.round((p.ratio - 1) * 100) : null;
  numPulse.replaceChildren(pct === null ? "n/a" : pct === 0 ? "0" : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}`, pct === null ? "" : h("span", { class: "unit" }, "%"));
  const c = corner(p);
  const info = c && CORNERS[c];
  cornerName.textContent = info ? info.name : (c === "R" ? "Swinging at the pacer's rate" : c === "L" ? "Not swinging at the pacer's rate" : "Warming up: first 30 s");
  cornerLine.textContent = info ? info.line : c ? (cur.startAmp > 0 ? "No usable optical pulse in this stretch: the pulse axis is held on the start line." : "Too few usable optical pulses in the first 30 s to set a start: the pulse axis is held on the start line.") : "The first point needs 30 s of beats.";
  document.documentElement.dataset.corner = c || "";
  // share of the session so far in the second-look corner
  const known = drawn.filter(q => q.y !== null);
  const br = known.filter(q => corner(q) === "BR").length;
  shareNum.replaceChildren(known.length ? String(Math.round((100 * br) / known.length)) : "–", h("span", { class: "unit" }, "%"));
  shareLine.textContent = known.length ? `${br} of ${known.length} seconds scored so far, ${cur.label}.` : "No seconds scored yet.";
  quality.textContent = `${cur.used} of ${cur.total} beats gave a usable pulse height. Computed in this browser from the wearer's own raw export.`;
  // strip: last 8 s of high-passed optical signal ending at T
  drawStrip();
  // clock and scrubber
  clock.textContent = `${mmss(T - cur.t0)} of ${mmss(tEnd - cur.t0)}`;
  if (document.activeElement !== scrub) scrub.value = String(tEnd > tStart ? Math.round(((T - tStart) / (tEnd - tStart)) * 1000) : 1000);
  scrub.style.setProperty("--fill", (Number(scrub.value) / 10) + "%");
}
const mmss = v => { const t = Math.max(0, Math.round(v)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };

function drawStrip() {
  const rec = cur.rec, hz = rec.hz, hp = cur.hp;
  const a = Math.round((T - 8 - rec.optical_offset_s) * hz), b = Math.round((T - rec.optical_offset_s) * hz);
  const seg = [];
  for (let j = a; j <= b; j++) seg.push(j >= 0 && j < hp.length && Number.isFinite(hp[j]) ? hp[j] : null);
  const vals = seg.filter(v => v !== null);
  if (vals.length < 10) { stripPath.setAttribute("d", ""); stripTicks.replaceChildren(); stripNote.textContent = "no optical samples here"; return; }
  const sorted = [...vals].sort((p, q) => p - q);
  const lo = sorted[Math.floor(sorted.length * 0.02)], hi = sorted[Math.floor(sorted.length * 0.98)] || lo + 1;
  let d = "", pen = false;
  seg.forEach((v, k) => {
    if (v === null) { pen = false; return; }
    const X = (k / (seg.length - 1)) * 600, Y = 90 - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo || 1)) * 84;
    d += (pen ? "L" : "M") + X.toFixed(1) + "," + Y.toFixed(1); pen = true;
  });
  stripPath.setAttribute("d", d);
  stripTicks.replaceChildren(...cur.beats.filter(bt => bt.t > T - 8 && bt.t <= T).map(bt => {
    const X = ((bt.t - (T - 8)) / 8) * 600;
    return s("line", { x1: X, x2: X, y1: 0, y2: 96, class: bt.ok ? "" : "is-dropped" });
  }));
  const nb = cur.beats.filter(bt => bt.t > T - 8 && bt.t <= T).length;
  stripNote.textContent = `${nb} beats ticked`;
}

function tick(now) {
  raf = 0;
  if (!playing || !cur || source !== "rec") return;
  const dt = last ? Math.min(0.25, (now - last) / 1000) : 0; last = now;
  T += dt * speed;
  const tEnd = cur.pts.length ? cur.pts[cur.pts.length - 1].T : 0;
  if (T >= tEnd) { T = tEnd; playing = false; playBtn.textContent = "Replay"; }
  render();
  if (playing) raf = requestAnimationFrame(tick);
}
function play() { if (!playing) return; last = 0; if (!raf) raf = requestAnimationFrame(tick); }

function pickRec(i) {
  stopLive();
  source = "rec"; recIdx = i; T = null; playing = true; playBtn.textContent = "Pause";
  setQuery({ rec: i + 1, source: null, t: null });
  const r = recs[i];
  const track = tracks[i];
  setTrack({ ...track, rec: r, label: `recording ${i + 1} of ${recs.length} (${new Date(r.t_ms).toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${mmss(r.dur_s)} long)` });
  srcChip.textContent = "Replayed recording";
  liveNote.hidden = true; playBtn.hidden = false; scrub.disabled = false;
  spdRow.parentElement.hidden = false; jumpBtn.hidden = false; jumpBtn.disabled = firstBR() === null;
  jumpBtn.textContent = jumpBtn.disabled ? "Never in the red corner" : "Jump to the red corner";
  drawSegs(); render(); play();
}

playBtn.addEventListener("click", () => {
  if (source !== "rec") return;
  const tEnd = cur.pts.length ? cur.pts[cur.pts.length - 1].T : 0;
  if (!playing && T >= tEnd - 0.01) T = null;
  playing = !playing; playBtn.textContent = playing ? "Pause" : "Play";
  setQuery({ t: playing ? null : Math.round(T - cur.t0) });
  render(); play();
});
scrub.addEventListener("input", () => {
  if (source !== "rec") return;
  const tStart = cur.pts[0].T, tEnd = cur.pts[cur.pts.length - 1].T;
  T = tStart + (Number(scrub.value) / 1000) * (tEnd - tStart);
  playing = false; playBtn.textContent = "Play"; setQuery({ t: Math.round(T - cur.t0) });
  render();
});
plot.addEventListener("click", () => playBtn.click());
function firstBR() { const p = cur.pts.find(q => corner(q) === "BR"); return p ? p.T : null; }
jumpBtn.addEventListener("click", () => {
  if (source !== "rec") return;
  const t = firstBR(); if (t === null) return;
  T = t; playing = false; playBtn.textContent = "Play"; setQuery({ t: Math.round(T - cur.t0) }); render();
});

// ---------- live ----------
let es = null;
const live = { beats: [], ppg: [], t0: null, pace: null, sim: false };
// a stand-in phone (tools/fake_phone.py, ek-sim- sessions) is never the band: the relay marks it simulated
const isSim = d => !!(d && (d.simulated === true || /^(fake|ek-sim)-/.test(String(d.session || ""))));
function markSim(d) {
  if (live.sim || !isSim(d)) return;
  live.sim = true; srcChip.textContent = "Simulated stand-in";
}
const simPre = () => (live.sim ? "SIMULATED. A stand-in phone is sending made-up beats; no band is connected. " : "");
function stopLive() { if (es) { es.close(); es = null; } }
function pickLive() {
  stopLive(); cancelAnimationFrame(raf); raf = 0;
  source = "live"; playing = false; setQuery({ source: "live", rec: null, t: null });
  live.beats = []; live.ppg = []; live.t0 = null; live.sim = false;
  srcChip.textContent = "Live stream";
  playBtn.hidden = true; jumpBtn.hidden = true; scrub.disabled = true; spdRow.parentElement.hidden = true;
  liveNote.hidden = false; liveNote.textContent = "Waiting for the band: start a session on the phone (or the stand-in, tools/fake_phone.py --ppg). Optical samples are optional; without them only the across axis moves.";
  drawSegs();
  setTrack({ pts: [], beats: [], hp: [], used: 0, total: 0, t0: 0, end: 0, rec: { hz: 25, optical_offset_s: 0 }, label: "live session" });
  T = null; render();
  try { es = new EventSource("/api/live/stream?ppg=1"); } catch { liveNote.textContent = "No live server on this page's host."; return; }
  es.addEventListener("beats", ev => {
    const m = JSON.parse(ev.data);
    markSim(m);
    if (m.pacer_bpm) live.pace = m.pacer_bpm;
    for (const b of m.beats || []) {
      if (live.beats.some(q => q.t_ms === b.t_ms)) continue;
      live.beats.push(b);
    }
    live.beats.sort((p, q) => p.t_ms - q.t_ms);
    if (m.ppg && Array.isArray(m.ppg.green)) {
      const step = 1000 / (m.ppg.hz || 50);
      m.ppg.green.forEach((v, k) => live.ppg.push({ t: m.ppg.t0_ms + k * step, v }));
    }
    rebuildLive();
  });
  es.addEventListener("status", ev => {
    const st = JSON.parse(ev.data);
    markSim(st);
    if (!st.session) liveNote.textContent = "Waiting for the band: no session yet.";
    else if (st.connected) liveNote.textContent = `${simPre()}${live.sim ? "" : "Live. "}${live.beats.length} beats so far${live.ppg.length ? ", with optical samples" : ", no optical samples in the stream"}.`;
    else if (st.stopped) liveNote.textContent = `${simPre()}Session finished.`;
    else liveNote.textContent = `${simPre()}Stalled: no push from the phone for 5 s.`;
  });
  es.onerror = () => { if (!live.beats.length) liveNote.textContent = "No live stream reachable. Start the server and the phone or tools/fake_phone.py --ppg."; };
}
let liveBusy = false;
function rebuildLive() {
  if (liveBusy || live.beats.length < 8) return;
  liveBusy = true;
  requestAnimationFrame(() => {
    liveBusy = false;
    const b0 = live.beats[0].t_ms;
    const beat_s = live.beats.map(b => (b.t_ms - b0) / 1000), rr_ms = live.beats.map(b => b.rr_ms);
    let optical = [], base = 0, off = 0;
    if (live.ppg.length > 50) {
      live.ppg.sort((p, q) => p.t - q.t);
      const g0 = live.ppg[0].t, gEnd = live.ppg[live.ppg.length - 1].t;
      const vals = live.ppg.map(p => p.v); base = med(vals);
      let j = 0;
      for (let t = g0; t <= gEnd; t += 40) {       // 25 Hz grid, nearest sample, gap > 200 ms -> null
        while (j < live.ppg.length - 1 && live.ppg[j + 1].t <= t) j++;
        const near = Math.abs(live.ppg[j].t - t) < 200 ? live.ppg[j].v - base : null;
        optical.push(near);
      }
      off = (g0 - b0) / 1000;
    }
    const rec = { beat_s, rr_ms, optical, base, hz: 25, optical_offset_s: off };
    const tr = buildTrack(rec, live.pace || pace);
    setTrack({ ...tr, rec, label: "live session" });
    T = tr.pts.length ? tr.pts[tr.pts.length - 1].T : null;
    if (T === null) { cornerName.textContent = "Warming up: first 30 s"; cornerLine.textContent = `${live.beats.length} beats so far.`; drawStrip(); return; }
    render();
  });
}

// ---------- start ----------
drawSegs();
if (source === "live") pickLive();
else {
  pickRec(recIdx);
  // a bare open lands on the moment the page is about (the red corner), paused; Play runs the whole recording
  if (Q.t === "red" || (!Q.t && !Q.rec)) { jumpBtn.click(); }
  else if (Q.t) { playing = false; playBtn.textContent = "Play"; T = cur.t0 + Number(Q.t); setQuery({ t: Q.t }); render(); }
}
if (Q.scroll === "bench") document.getElementById("bench").scrollIntoView({ block: "start" });
