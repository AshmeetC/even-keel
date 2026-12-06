// FIND YOUR RATE (prototype). A guided sweep: the pacer steps through six slow breathing rates, each stage is scored with the
// tested pacer_score (did the heart rhythm follow?) and with the size of the heart-rate swing at that rate, and the rate with the
// biggest swing that still followed is printed as a poster. The sweep method itself is NOT tested: the page says so.
//
// URL: ?source=sim|replay|live &speed=1|10|30 &state=idle|running|done &at=<seconds of sweep time> &hold=1
//      &best=4.5..7 (where the SIMULATED heart swings most) &rec=<index in state.recordings> &motion=reduce
import { h, s } from "../../js/ui/dom.js";
import { fmt } from "../../js/ui/format.js";
import { initReceipts, receiptTab } from "../../js/ui/receipt.js";
import { pacer_score, THRESHOLD_5PCT_DEV } from "../../js/sb/index.js";
import { lstsq } from "../../js/sb/_num.js";
import { createReplay, mulberry32, RR_MIN, RR_MAX, INHALE, breathPos } from "../../js/screens/breathe/engine.js";
import { createLive } from "../../js/screens/breathe/live.js";

const RATES = [4.5, 5, 5.5, 6, 6.5, 7];
const SPEEDS = [1, 10, 30];
const BESTS = [4.5, 5, 5.5, 6.5, 7];
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const rateTxt = r => fmt.num(r, r % 1 ? 1 : 0);
const frac = v => ((v % 1) + 1) % 1;

/* ---------- the numbers: score and swing for one stage ---------- */
/** Size of the heart-rate swing at the pacer's rate: a sinusoid at exactly that rate fitted to heart rate (60000 / interval)
 *  against beat time. Returns peak-to-trough in beats a minute, or null with too few beats. */
function swingAt(beats, rate) {
  const ok = beats.filter(b => b.rr >= RR_MIN && b.rr <= RR_MAX);
  if (ok.length < 8) return null;
  const w = (2 * Math.PI * rate) / 60;
  const X = ok.map(b => [1, Math.cos(w * b.t), Math.sin(w * b.t)]), y = ok.map(b => 60000 / b.rr);
  const c = lstsq(X, y);
  const amp = Math.hypot(c[1], c[2]);
  return Number.isFinite(amp) ? 2 * amp : null;
}
function scoreStage(beats, rate, threshold) {
  const rr = beats.filter(b => b.rr >= RR_MIN && b.rr <= RR_MAX).map(b => b.rr);
  const score = pacer_score(rr, rate);
  return { score, passed: score > threshold, n: rr.length, swing: swingAt(beats, rate) };
}
/** The rule: among stages whose rhythm followed the pacer, the one with the biggest swing. */
function pickRate(stages) {
  const ok = stages.map((st, k) => ({ ...st, k })).filter(st => st && st.passed && st.swing !== null);
  if (!ok.length) return null;
  return ok.sort((a, b) => b.swing - a.swing)[0];
}

/* ---------- SIMULATED heart: follows whatever rate the pacer is at, and swings most near `best` ---------- */
function createSweepSim({ best, stageS, seed = 18 }) {
  const rand = mulberry32(seed);
  const gauss = () => { let u = 0; while (u === 0) u = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand()); };
  let t = 0, phase = 0, next = null;
  const make = () => {
    const r = RATES[Math.min(RATES.length - 1, Math.floor(t / stageS))];
    const p2t = 2.4 + 13 / (1 + ((r - best) / 0.8) ** 2);          // peak-to-trough swing in bpm: a resonance curve, invented
    const hr = 61 + (p2t / 2) * Math.sin(phase) + 1.8 * Math.sin(2 * Math.PI * 0.011 * t + 0.7) + 1.1 * gauss();
    const rr = Math.round(60000 / hr);
    t += rr / 1000; phase += 2 * Math.PI * (r / 60) * (rr / 1000);
    return { t, rr };
  };
  return { kind: "sim", pull(clock) { const out = []; if (!next) next = make(); while (next.t <= clock) { out.push(next); next = make(); } return out; } };
}

export function mount(root, { state, evidence }) {
  initReceipts({ evidence, state });
  const q = Object.fromEntries(new URLSearchParams(location.search));
  const recs = state.recordings || [];
  const calm = q.motion === "reduce" || (q.motion !== "full" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  if (calm) document.documentElement.dataset.motion = "reduce";
  const longest = recs.map((r, i) => [i, Math.min(r.dur_s, r.beat_s[r.beat_s.length - 1] || 0)]).sort((a, b) => b[1] - a[1])[0];
  const S = {
    source: ["sim", "replay", "live"].includes(q.source) && (q.source !== "replay" || recs.length) ? q.source : "sim",
    speed: q.source !== "live" && SPEEDS.includes(Number(q.speed)) ? Number(q.speed) : 1,
    best: BESTS.includes(Number(q.best)) ? Number(q.best) : 5,
    rec: recs[Number(q.rec)] && q.rec !== "" && q.rec !== undefined ? Number(q.rec) : longest ? longest[0] : 0,
  };
  if (S.source === "live") S.speed = 1;
  const setQuery = patch => {
    const p = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(patch)) (v === null || v === undefined ? p.delete(k) : p.set(k, String(v)));
    history.replaceState(null, "", `${location.pathname}${p.toString() ? "?" + p : ""}`);
  };

  /* ---------- the sweep's timing for the chosen source ---------- */
  let STAGE = 60, SETTLE = 15, TOTAL = 360, WKEY = 45, TH = THRESHOLD_5PCT_DEV[45];
  function timing() {
    if (S.source === "replay" && recs[S.rec]) {
      const r = recs[S.rec], span = Math.min(r.dur_s, r.beat_s[r.beat_s.length - 1] || r.dur_s);
      STAGE = Math.min(60, Math.floor(span / RATES.length));
    } else STAGE = 60;
    SETTLE = Math.max(0, STAGE - 45);                                  // the first seconds of a stage are for settling into the new rate
    const L = STAGE - SETTLE;
    WKEY = [45, 30, 20, 15].find(k => k <= L + 0.5) || 15;            // the tested pass line for the nearest window length not longer than the scored part
    TH = THRESHOLD_5PCT_DEV[WKEY];
    TOTAL = STAGE * RATES.length;
  }

  /* ---------- sweep state ---------- */
  let beats = [], stages = [], feed = null, clock = 0, running = false, finished = false, held = false, anchor = null, rolling = null, rollAt = -1;
  let perf0 = 0, clock0 = 0;
  const clockNow = () => (running ? Math.min(TOTAL + (S.source === "live" ? 2 : 0), clock0 + ((performance.now() - perf0) / 1000) * S.speed) : clock);
  const stageOf = t => Math.min(RATES.length - 1, Math.max(0, Math.floor(t / STAGE)));
  const between = (a, b) => beats.filter(x => x.t >= a && x.t < b);
  function addBeat(t, rr) { if (!(rr > 0) || !Number.isFinite(t) || t < 0) return; let i = beats.length; while (i > 0 && beats[i - 1].t > t) i--; beats.splice(i, 0, { t, rr }); }
  const chosen = () => (finished && S.source !== "replay" ? pickRate(stages) : null);   // a replay was never a paced sweep: nothing is picked
  function fresh() {
    timing();
    beats = []; stages = new Array(RATES.length).fill(null); clock = 0; running = false; finished = false; held = false; anchor = null; rolling = null; rollAt = -1;
    feed = S.source === "replay" && recs[S.rec] ? createReplay(recs[S.rec]) : S.source === "sim" ? createSweepSim({ best: S.best, stageS: STAGE }) : null;
  }
  /** seal finished stages; refresh the open stage's running estimate about once a second of sweep time */
  function advance(t) {
    const sealed = [];
    const grace = S.source === "live" ? 2 : 0;
    for (let k = 0; k < RATES.length; k++) {
      if (stages[k] || t < (k + 1) * STAGE + grace) continue;
      stages[k] = scoreStage(between(k * STAGE + SETTLE, (k + 1) * STAGE), RATES[k], TH); sealed.push(k);
    }
    const k = stageOf(t);
    if (!stages[k] && t - k * STAGE > SETTLE + 12 && Math.abs(t - rollAt) >= 1) {
      rolling = { k, ...scoreStage(between(k * STAGE + SETTLE, t), RATES[k], TH) }; rollAt = t;
    } else if (stages[k] || t - k * STAGE <= SETTLE + 12) { if (rolling && rolling.k !== k) rolling = null; }
    return sealed;
  }
  function seek(t) {
    t = Math.max(0, Math.min(TOTAL, t));
    if (feed) for (const b of feed.pull(t)) addBeat(b.t, b.rr);
    advance(t); clock = t;
    if (t >= TOTAL) finished = true; else held = t > 0;
  }

  /* =====================================================================================
     LEFT: the pacer (the breathing screen's water, reused) / the poster when the sweep is done
     ===================================================================================== */
  const disc = h("div", { class: "br-disc" }, h("i", {}));
  const ripples = [0, 1, 2].map(() => h("i", { class: "br-ripple" }));
  const cueWord = h("span", { class: "br-cue__word" }, "In"), cueCount = h("span", { class: "br-cue__count num" }, "");
  const clockEl = h("b", { class: "br-time__now num" }, "0:00"), totalEl = h("span", {}, "");
  const tag = h("span", { class: "chip" }, "");
  const go = h("button", { class: "br-go", type: "button" }, "Start");
  const ladder = h("ol", { class: "fr-ladder", "aria-hidden": "true" }, RATES.map(r => h("li", {}, rateTxt(r))));
  const water = h("div", { class: "br-water fr-water", dataset: { lock: "0" } },
    h("div", { class: "br-water__rings", "aria-hidden": "true" }, [1.3, 1.72, 2.2, 2.75].map(k => h("i", { class: "br-still", style: { "--k": k } })), ripples, disc),
    h("div", { class: "br-water__top" }, tag, h("p", { class: "br-time" }, clockEl, totalEl)),
    ladder,
    h("p", { class: "br-cue", "aria-hidden": "true" }, cueWord, cueCount),
    go);

  const posterRate = h("span", { class: "num fr-poster__num" }, ""), posterHead = h("p", { class: "fr-poster__head" }, ""), posterUnit = h("p", { class: "fr-poster__unit" }, "");
  const posterLine = h("p", { class: "fr-poster__line" }, ""), posterChip = h("span", { class: "chip chip--sim" }, "");
  const again = h("button", { class: "br-go fr-poster__again", type: "button", onclick: () => { restart(); start(); } }, "Sweep again");
  const poster = h("div", { class: "fr-poster", role: "status", hidden: true, dataset: { tone: "found" } },
    h("div", { class: "fr-poster__top" }, posterChip, h("span", { class: "stamp stamp--sm fr-stamp-ink" }, "Prototype")),
    posterHead, posterRate, posterUnit, posterLine, again);

  let breathPhase = 0, lastWall = 0, shownCue = "", shownCount = "";
  function paintPacer(dtWall) {
    const k = stageOf(clock), r = RATES[k], T = 60 / r;
    breathPhase = frac(breathPhase + dtWall / T);                   // the disc always breathes at the current stage's rate, in real time
    const ph = breathPhase;
    if (!calm) {
      disc.style.transform = `scale(${(0.42 + 0.58 * (1 - Math.cos(2 * Math.PI * breathPos(ph))) / 2).toFixed(4)})`;
      ripples.forEach((el, i) => {
        const p = frac((ph - INHALE) / 3 + i / 3);
        el.style.transform = `scale(${(0.36 + 0.64 * p).toFixed(4)})`;
        el.style.opacity = Math.pow(1 - p, 1.4).toFixed(3);
      });
    }
    water.dataset.pose = calm ? "still" : "breathing";
    const cue = ph < INHALE ? "In" : "Out", left = (ph < INHALE ? INHALE - ph : 1 - ph) * T, count = String(Math.max(1, Math.ceil(left - 1e-6)));
    if (cue !== shownCue) { shownCue = cue; cueWord.textContent = cue; }
    if (count !== shownCount) { shownCount = count; cueCount.textContent = count; }
  }

  /* =====================================================================================
     RIGHT: title, stamp, controls, the current stage, the curve, six stage tickets
     ===================================================================================== */
  function seg(name, label, options, value, onPick) {
    const inputs = [];
    const el = h("fieldset", { class: "br-seg", dataset: { seg: name } }, h("legend", {}, label),
      h("div", { class: "br-seg__row" }, options.map(o => {
        const input = h("input", { type: "radio", name: `fr-${name}`, value: String(o.value), checked: String(o.value) === String(value), onchange: () => onPick(o.value) });
        inputs.push(input);
        return h("label", { class: "br-seg__opt" }, input, h("span", {}, o.label, o.sub && h("small", {}, o.sub)));
      })));
    return { el, set(v) { for (const i of inputs) i.checked = i.value === String(v); }, disable(v, yes) { for (const i of inputs) if (v === null || i.value === String(v)) i.disabled = yes; } };
  }
  const sourceSeg = seg("source", "Heart rhythm from", [["live", "Band live", "untested"], ["replay", "Recording"], ["sim", "Simulated"]].filter(([v]) => v !== "replay" || recs.length)
    .map(([value, label, sub]) => ({ value, label, sub })), S.source, v => setSource(v));
  const speedSeg = seg("speed", "Speed", SPEEDS.map(v => ({ value: v, label: `${v}×` })), S.speed, v => {
    const t = clockNow(); S.speed = Number(v); if (running) { clock0 = t; perf0 = performance.now(); }
    setQuery({ speed: S.speed === 1 ? null : S.speed }); paintStatus();
  });
  const bestSeg = seg("best", "Simulated peak", BESTS.map(v => ({ value: v, label: rateTxt(v) })), S.best, v => {
    S.best = Number(v); setQuery({ best: S.best === 5 ? null : S.best, state: null, at: null }); restart();
  });
  const recPick = h("select", { class: "br-select fr-select", "aria-label": "Recording", onchange: e => { S.rec = Number(e.target.value); setQuery({ rec: S.rec, state: null, at: null }); restart(); } },
    recs.map((r, i) => h("option", { value: String(i), selected: i === S.rec }, `${fmt.stamp(r.t_ms)}, ${fmt.num(Math.min(r.dur_s, 300))} s`)));
  const extra = h("div", { class: "fr-extra" });

  const stageUnit = h("span", { class: "fr-now__u" }, "breaths a minute"), stageNo = h("span", { class: "fr-now__no" }, ""), stageRate = h("span", { class: "num fr-now__rate" }, ""), stageSay = h("p", { class: "fr-now__say" }, "");
  const nowBlock = h("div", { class: "fr-now" }, h("div", { class: "fr-now__k" }, stageNo, stageUnit), stageRate, stageSay);
  const status = h("p", { class: "fr-status", role: "status" }, "");

  const chartBox = h("div", { class: "fr-chart__svg" });
  const chart = h("figure", { class: "fr-chart", role: "img", "aria-label": "" }, chartBox);
  const tickets = RATES.map((r, k) => {
    const sw = h("b", { class: "num" }, "--"), word = h("span", { class: "fr-tk__word" }, ""), sc = h("i", { class: "fr-tk__score" }, "");
    const fill = h("em", { class: "fr-tk__fill", "aria-hidden": "true" });
    return { sw, word, sc, fill, el: h("li", { class: "fr-tk", dataset: { s: "open" } }, fill, h("span", { class: "fr-tk__rate" }, `${rateTxt(r)}/min`), sw, word, sc) };
  });
  const ticketRow = h("ol", { class: "fr-tks", "aria-label": "The six stages" }, tickets.map(t => t.el));

  const protoStamp = h("div", { class: "fr-proto" },
    h("span", { class: "stamp stamp--xl fr-stamp-ink" }, "Prototype"),
    h("p", {}, "Not yet tested on people it has never seen."));

  const side = h("div", { class: "fr-side" },
    h("div", { class: "fr-titlebar" },
      h("h1", { tabindex: "-1" }, "Find your rate."),
      protoStamp),
    h("p", { class: "fr-lede" }, "Six a minute is the usual advice. The rate at which your heart swings most with your breath may be your own. Six slow rates, one minute each: the pacer steps through them, the beats are scored at each rate, and the curve shows where the swing peaks."),
    h("div", { class: "fr-controls" }, sourceSeg.el, speedSeg.el, extra),
    h("div", { class: "fr-mid" }, nowBlock, chart),
    ticketRow, status);

  const hero = h("section", { class: "fr-hero" }, h("div", { class: "fr-left" }, water, poster), side);

  /* ---------- the curve ---------- */
  let ch = null;
  function buildChart() {
    const W = Math.round(chartBox.clientWidth) || 600, H = Math.round(chartBox.clientHeight) || 300;
    const m = { l: 50, r: 22, t: 26, b: 46 };
    const x = r => m.l + ((r - 4.25) / 3) * (W - m.l - m.r);
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    const g = { bars: s("g", {}), grid: s("g", {}), line: s("path", { class: "fr-curve" }), dots: s("g", {}), live: s("g", {}), labels: s("g", {}) };
    svg.append(g.grid, g.bars, g.line, g.dots, g.live, g.labels);
    for (const r of RATES) svg.append(s("text", { class: "chart__tick fr-xt", x: x(r), y: H - m.b + 22, "text-anchor": "middle" }, rateTxt(r)));
    svg.append(s("text", { class: "chart__label", x: m.l, y: H - 4, "text-anchor": "start" }, "breaths a minute"));
    svg.append(s("line", { class: "chart__axis", x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }));
    const six = s("line", { class: "fr-six", x1: x(6), x2: x(6), y1: m.t, y2: H - m.b });
    const narrow = W < 480;              // on a phone the label sits at the top of the dashed line, clear of the axis words
    const sixT = s("text", { class: "chart__label fr-six__t", x: narrow ? x(6) + 6 : x(6), y: narrow ? m.t + 14 : H - 4, "text-anchor": narrow ? "start" : "middle" }, "the usual advice");
    svg.insertBefore(six, g.bars); svg.append(sixT);
    ch = { svg, W, H, m, x, g };
    chartBox.replaceChildren(svg);
  }
  function smooth(pts) {        // Catmull-Rom through the points, as cubic Beziers
    if (pts.length < 2) return "";
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d;
  }
  function paintChart(popK = []) {
    if (!ch) return;
    const { m, x, H, W, g } = ch;
    const vals = stages.filter(Boolean).map(st => st.swing || 0).concat(rolling ? [rolling.swing || 0] : []);
    const top = Math.max(12, Math.ceil((Math.max(0, ...vals) * (W < 480 ? 1.45 : 1.18)) / 4) * 4);      // headroom so a value label never meets the axis title
    const y = v => H - m.b - (Math.max(0, v) / top) * (H - m.b - m.t);
    g.grid.replaceChildren(...[0, top / 2, top].flatMap(v => [
      s("line", { class: "chart__grid", x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }),
      s("text", { class: "chart__tick", x: m.l - 8, y: y(v) + 4, "text-anchor": "end" }, fmt.num(v))]),
      s("text", { class: "chart__label", x: m.l + 8, y: m.t + 4 }, "swing, bpm"));
    const best = chosen(), bw = Math.min(64, (x(5) - x(4.5)) * 0.62);
    const bars = [], pts = [], dots = [], labels = [];
    stages.forEach((st, k) => {
      if (!st) return;
      const v = st.swing || 0, cx = x(RATES[k]);
      const bar = s("rect", { class: "fr-pillar", x: cx - bw / 2, y: y(v), width: bw, height: Math.max(0, H - m.b - y(v)), dataset: { s: best && best.k === k ? "best" : st.passed ? "pass" : "miss" } });
      if (popK.includes(k) && !calm) bar.classList.add("is-new");
      bars.push(bar);
      if (st.swing !== null) { pts.push([cx, y(v)]); dots.push(s("circle", { class: "fr-dot", cx, cy: y(v), r: best && best.k === k ? 11 : 8, dataset: { s: st.passed ? "pass" : "miss" } })); }
      labels.push(s("text", { class: "fr-val", x: cx, y: y(v) - 18, "text-anchor": "middle" }, st.swing === null ? "few beats" : fmt.num(st.swing, 1)));
    });
    g.bars.replaceChildren(...bars); g.dots.replaceChildren(...dots); g.labels.replaceChildren(...labels);
    g.line.setAttribute("d", smooth(pts));
    if (!stages.some(Boolean) && !(clock > 0)) labels.push(s("text", { class: "chart__label fr-empty", x: (m.l + W - m.r) / 2, y: (m.t + H - m.b) / 2, "text-anchor": "middle" }, W < 420 ? "Curve builds one bar per stage" : "The curve builds here, one bar per stage"));
    g.labels.replaceChildren(...labels);
    const live = [];
    const k = stageOf(clock);
    if (!finished && clock > 0 && !stages[k]) {
      const cx = x(RATES[k]);
      live.push(s("rect", { class: "fr-pillar fr-pillar--open", x: cx - bw / 2, y: m.t, width: bw, height: H - m.b - m.t }));
      if (rolling && rolling.k === k && rolling.swing !== null) {
        live.push(s("line", { class: "fr-live__stem", x1: cx, x2: cx, y1: y(rolling.swing), y2: H - m.b }));
        live.push(s("circle", { class: "fr-live", cx, cy: y(rolling.swing), r: 9 }));
      }
    }
    g.live.replaceChildren(...live);
    chart.setAttribute("aria-label", `Heart-rate swing at each breathing rate. ${stages.map((st, i) => st ? `${rateTxt(RATES[i])} a minute: ${st.swing === null ? "too few beats" : fmt.num(st.swing, 1) + " beats a minute"}, ${st.passed ? "followed the pacer" : "did not follow"}` : null).filter(Boolean).join("; ") || "No stage finished yet."}`);
  }

  /* ---------- the stage tickets, the stage block, the status line ---------- */
  function paintTickets(popK = []) {
    const best = chosen(), open = stageOf(clock), started = clock > 0 && !finished;
    tickets.forEach((tk, k) => {
      const st = stages[k], s2 = st ? (best && best.k === k ? "best" : st.passed ? "pass" : "miss") : started && k === open ? "live" : "open";
      tk.el.dataset.s = s2;
      tk.sw.textContent = st && st.swing !== null ? fmt.num(st.swing, 1) : "--";
      tk.word.textContent = s2 === "best" ? (S.source === "sim" || liveSim() ? "Its peak" : "Your peak") : s2 === "pass" ? "In step" : s2 === "miss" ? "Not picked up" : s2 === "live" ? "Listening" : "";
      tk.sc.textContent = st ? (st.n < 6 ? "few beats" : `score ${fmt.num(st.score, 2)}`) : "";
      if (s2 !== "live") tk.fill.style.transform = "";
      if (popK.includes(k) && !calm && tk.el.animate) tk.el.animate([{ transform: "scale(1.12)" }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" });
    });
    ladder.querySelectorAll("li").forEach((li, k) => { li.dataset.s = stages[k] ? "done" : k === open && (started || !finished) ? "now" : ""; });
  }
  function paintFill() {
    const k = stageOf(clock);
    if (clock > 0 && !finished && !stages[k]) tickets[k].fill.style.transform = `scaleX(${Math.min(1, (clock - k * STAGE) / STAGE).toFixed(4)})`;
  }
  let shownSec = -1;
  function paintClock() {
    const sec = Math.floor(Math.min(clock, TOTAL));
    if (sec !== shownSec) { shownSec = sec; clockEl.textContent = mmss(sec); }
  }
  function paintStatus() {
    const k = stageOf(clock), r = RATES[k], into = clock - k * STAGE;
    const pk = chosen(), six = stages[3];
    stageNo.textContent = finished ? "Sweep done" : `Stage ${k + 1} of ${RATES.length}`;
    const nPass = stages.filter(st => st && st.passed).length;
    stageUnit.textContent = finished ? (pk ? `bpm swing at ${rateTxt(RATES[pk.k])} a minute` : "stages followed") : "breaths a minute";
    stageRate.textContent = finished ? (pk ? fmt.num(pk.swing, 1) : `${nPass}/6`) : rateTxt(r);
    let say;
    if (finished) say = pk && six && six.swing !== null && pk.k !== 3 ? `At the usual 6: ${fmt.num(six.swing, 1)} bpm. Peak to trough, fitted at each pacer rate.` : "Peak to trough, fitted at each pacer rate.";
    else if (clock === 0) say = `${STAGE} seconds at each rate. The first ${SETTLE} settle in; the last ${STAGE - SETTLE} are scored.`;
    else if (into < SETTLE) say = `Settling in to ${rateTxt(r)} a minute. Scoring starts in ${Math.ceil(SETTLE - into)} s.`;
    else say = rolling && rolling.k === k ? `Scoring. So far the swing is ${rolling.swing === null ? "not readable" : fmt.num(rolling.swing, 1) + " bpm"}, score ${fmt.num(rolling.score, 2)}.` : "Scoring this stage.";
    stageSay.textContent = say;
    nowBlock.dataset.tone = finished ? (pk ? "done" : "none") : clock > 0 && into < SETTLE ? "settle" : clock > 0 ? "score" : "idle";
    let line = "";
    if (S.source === "sim") line = `SIMULATED heart, generated in the browser and built to swing most at ${rateTxt(S.best)} a minute. The sweep is not told that; the scoring is the real pacer check.`;
    else if (S.source === "replay") line = `A real band recording, replayed in ${fmt.num(STAGE)}-second stages. Nobody breathed with this pacer when it was recorded, so no rate can honestly be read from it.`;
    else {
      const st = live.state, quiet = st.lastBeatAt ? Math.round((performance.now() - st.lastBeatAt) / 1000) : null;
      line = st.available === null ? "Looking for the live relay on this server." : st.available === false ? "The live relay is not running here, so the band cannot be heard. The recording or the simulated heart still work."
        : liveSim() && quiet !== null && quiet < 4 ? "SIMULATED. A stand-in phone is sending made-up beats; no band is connected. Real time only: six minutes."
        : quiet !== null && quiet < 4 ? `Live: beats are arriving from the band${st.hr ? `, near ${fmt.num(st.hr)} a minute` : ""}. Real time only: six minutes.` : quiet !== null ? `Signal paused for ${fmt.plural(quiet, "second")}; the stage keeps the gap.` : "Waiting for the phone to start its live stream.";
    }
    if (held) line += " Held here: press resume.";
    if (S.speed > 1 && S.source !== "live") line += ` Playing at ${S.speed}× so the whole sweep fits a pitch; the pacer still breathes at the true rate.`;
    if (status.textContent !== line) status.textContent = line;
  }
  function paintGo() {
    let label = "Start", dis = false;
    if (running) label = "Stop"; else if (finished) label = "Again"; else if (held) label = "Resume";
    else if (S.source === "live" && !flowing()) { label = "Waiting for beats"; dis = true; }
    go.textContent = label; go.disabled = dis; go.dataset.act = running ? "stop" : "start";
    tag.textContent = srcChip(); tag.className = "chip" + (S.source === "live" && !liveSim() ? "" : " chip--sim");
    totalEl.textContent = ` of ${mmss(TOTAL)}`;
    speedSeg.disable(null, S.source === "live");
  }
  function paintExtra() {
    const want = S.source === "sim" ? "sim" : S.source === "replay" ? "replay" : "live";
    if (extra.dataset.for === want) return;
    extra.dataset.for = want;
    extra.replaceChildren(...(want === "sim" ? [bestSeg.el] : want === "replay" ? [h("fieldset", { class: "br-seg" }, h("legend", {}, "Recording"), recPick)] : []));
  }
  function paintPoster() {
    const best = pickRate(stages);
    const show = finished;
    poster.hidden = !show; water.hidden = show;
    if (!show) return;
    posterChip.textContent = srcChip(); posterChip.className = "chip" + (S.source === "live" && !liveSim() ? "" : " chip--sim");
    const six = stages[3];
    if (S.source === "replay") {
      poster.dataset.tone = "none";
      posterHead.textContent = "No rate"; posterRate.textContent = "?"; posterUnit.textContent = "to read";
      posterLine.textContent = `Real beats from the band, but nobody breathed with this pacer when they were recorded. The curve proves the scoring runs on the band's own data; it cannot pick a rate. ${fmt.int(stages.filter(st => st && st.passed).length)} of 6 stages passed anyway.`;
    } else if (!best) {
      poster.dataset.tone = "none";
      posterHead.textContent = "No rate"; posterRate.textContent = "0"; posterUnit.textContent = "stages followed";
      posterLine.textContent = "The heart rhythm did not follow the pacer at any of the six rates, so there is nothing to choose from. Try again, slower and steadier.";
    } else {
      poster.dataset.tone = "found";
      const r = RATES[best.k];
      posterHead.textContent = S.source === "sim" || liveSim() ? "Its rate" : "Your rate"; posterRate.textContent = rateTxt(r); posterUnit.textContent = "a minute";
      posterLine.textContent = `Biggest heart-rate swing that still followed the pacer: ${fmt.num(best.swing, 1)} beats a minute, peak to trough.`
        + (r !== 6 && six && six.swing !== null ? ` At the usual 6 it was ${fmt.num(six.swing, 1)}.` : r === 6 ? " Here the usual advice happens to fit." : "")
        + (S.source === "sim" ? (r === S.best ? ` The simulated heart was built to peak at ${rateTxt(S.best)}; the sweep was not told, and found it.` : ` The simulated heart was built to peak at ${rateTxt(S.best)}; noise moved the pick.`) : "");
    }
  }
  function paintAll(pop = []) { paintChart(pop); paintTickets(pop); paintStatus(); paintClock(); paintGo(); paintExtra(); paintPoster(); paintReceipt(); }

  /* ---------- live band ---------- */
  const live = createLive({ onBeats: bs => onPush(bs), onChange: () => { if (S.source === "live") { paintStatus(); paintGo(); } } });
  const flowing = () => live.state.available === true && live.state.lastBeatAt > 0 && performance.now() - live.state.lastBeatAt < 4000;
  /** The server marks the stand-in phone's beats as simulated (or the session id says so): never labelled as the band. */
  const liveSim = () => S.source === "live" && (live.state.simulated || ["fake", "sim"].includes(live.state.kind));
  const srcChip = () => (S.source === "sim" || liveSim() ? "Simulated" : S.source === "replay" ? "Replay" : "Band, live");
  function onPush(bs) {
    if (S.source !== "live" || !running || !bs.length) return;
    if (anchor === null) anchor = bs[bs.length - 1].t_ms - clockNow() * 1000;
    for (const b of bs) addBeat((b.t_ms - anchor) / 1000, b.rr_ms);
  }

  /* ---------- controls ---------- */
  function setSource(v) {
    S.source = v; sourceSeg.set(v);
    if (v === "live" && S.speed !== 1) { S.speed = 1; speedSeg.set(1); }
    setQuery({ source: v, state: null, at: null, speed: S.speed === 1 ? null : S.speed });
    restart();
  }
  function restart() { fresh(); buildChart(); paintAll(); }
  function start() {
    if (running) return;
    if (finished) fresh();
    held = false; running = true; clock0 = clock; perf0 = performance.now();
    setQuery({ state: null, at: null, hold: null });
    paintAll();
  }
  function stop() { setQuery({ state: null, at: null, hold: null }); restart(); }
  function finish() {
    running = false; finished = true; clock = TOTAL; advance(TOTAL + 5);
    paintAll();
    if (!calm && poster.animate) poster.animate([{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], { duration: 520, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
    if (!calm && posterRate.animate) posterRate.animate([{ transform: "translateY(40%) scale(1.25)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 520, delay: 160, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)", fill: "backwards" });
  }
  go.addEventListener("click", () => (running ? stop() : start()));

  /* =====================================================================================
     BELOW: the till receipt for this sweep, and what it would take to test it
     ===================================================================================== */
  const rRows = h("div", { class: "fr-rc__rows" }), rFoot = h("p", { class: "fr-rc__pick" }, "");
  const heldP = h("p", {}, "");
  function paintHeld() {                                               // the stage length can change with the chosen recording, so this is rebuilt with the receipt
    heldP.textContent = `Each stage's verdict is the pacer check from the Breathe screen: it asks whether heartbeat timing rose and fell at the pacer's rate. On people it had never seen it was graded on 30-second and 20-second windows. Here it scores the last ${STAGE - SETTLE} seconds of each stage against the pass line for that length, set on development data${[30, 20].includes(WKEY) ? "" : "; that window length was never on the sealed test"}.`;
  }
  function paintReceipt() {
    paintHeld();
    const best = chosen();
    rRows.replaceChildren(
      h("span", { class: "br-slip__row" }, h("span", {}, "source"), h("span", {}, srcChip())),
      h("span", { class: "br-slip__row" }, h("span", {}, "stage, scored part"), h("span", {}, `${STAGE} s, last ${STAGE - SETTLE} s`)),
      h("span", { class: "br-slip__row" }, h("span", {}, `pass line (${WKEY} s)`), h("span", {}, fmt.num(TH, 3))),
      h("span", { class: "fr-rc__hr" }, h("span", {}, "rate"), h("span", {}, "score"), h("span", {}, "swing bpm"), h("span", {}, "")),
      ...RATES.map((r, k) => {
        const st = stages[k];
        return h("span", { class: "fr-rc__line", dataset: { best: best && best.k === k ? "1" : "0" } },
          h("span", {}, rateTxt(r)), h("span", {}, st ? (st.n < 6 ? "few" : fmt.num(st.score, 2)) : "..."), h("span", {}, st && st.swing !== null ? fmt.num(st.swing, 1) : "..."),
          h("span", {}, st ? (best && best.k === k ? "PEAK" : st.passed ? "ok" : "no") : ""));
      }));
    rFoot.textContent = finished ? (S.source === "replay" ? "PICK: none (not a paced sweep)" : best ? `PICK: ${rateTxt(RATES[best.k])} a minute` : "PICK: none followed") : "PICK: sweep not finished";
  }
  const slip = h("div", { class: "br-slip fr-rc" },
    h("div", { class: "br-slip__paper" },
      h("span", { class: "br-slip__row br-slip__row--head" }, h("b", {}, "Even Keel"), h("span", {}, "rate sweep")),
      rRows, rFoot,
      h("span", { class: "br-slip__foot" }, h("span", { class: "stamp fr-stamp-ink br-slip__stamp" }, "Prototype"), h("span", {}, "Every number printed here was computed from the beats in this sweep."))));
  const below = h("section", { class: "section fr-below" },
    h("div", { class: "br-head" },
      h("h2", {}, "What is tested, and what is not"),
      h("p", { class: "section__lede" }, "One part of this page has been tested on people it had never seen. The idea built on top of it has not.")),
    h("div", { class: "fr-below__grid" },
      slip,
      h("div", { class: "fr-col fr-col--held" },
        h("h3", {}, "Partly tested: did the heart follow?"),
        heldP,
        h("div", { class: "claim" }, h("p", { class: "small" }, "The check's receipt, with its final-test numbers."), receiptTab("pacer"))),
      h("div", { class: "fr-col fr-col--proto" },
        h("h3", {}, "Not tested: is the peak really your rate?"),
        h("p", {}, "The swing is a sine wave at the pacer's rate fitted to heart rate; the pick is the biggest swing among stages that followed. Whether that pick is stable from day to day, or matches a lab's resonance-breathing test, nobody has checked."),
        h("p", { class: "fr-col__need" }, "A real test: twenty or more people each sweep twice on different days with the band and once with a lab chest strap, and the pick must agree with itself and with the lab."))));
  const foot = h("footer", { class: "br-foot" }, h("p", {}, "The band is a wellness device. This prototype suggests a breathing pace to try; it is not a diagnosis or medical advice."));

  root.replaceChildren(hero, below, foot);

  /* ---------- the frame loop ---------- */
  let raf = 0, alive = false, quick = 0, lastFrame = 0, autoRun = false;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = lastWall ? Math.min(0.1, (now - lastWall) / 1000) : 0; lastWall = now;
    if (!alive) { quick = now - lastFrame < 120 ? quick + 1 : 0; lastFrame = now; if (quick < 10) return; alive = true; if (autoRun) { autoRun = false; start(); } }
    if (running) {
      clock = clockNow();
      if (feed) for (const b of feed.pull(clock)) addBeat(b.t, b.rr);
      const before = rolling;
      const sealed = advance(clock);
      if (sealed.length || rolling !== before) { paintChart(sealed); paintTickets(sealed); paintReceipt(); }
      paintFill(); paintClock(); paintStatus();
      if (clock >= TOTAL + (S.source === "live" ? 2 : 0)) finish();
    }
    if (!finished) paintPacer(dt);
  }
  const tick = setInterval(() => { if (S.source === "live") { paintStatus(); paintGo(); } }, 1000);

  /* ---------- first state, from the URL ---------- */
  fresh();
  const want = ["running", "done"].includes(q.state) ? q.state : "idle";
  if (feed && want !== "idle") {
    const at = q.at !== undefined && q.at !== "" && Number.isFinite(Number(q.at)) ? Number(q.at) : want === "done" ? TOTAL : TOTAL * 0.55;
    seek(at);
    if (want === "running" && q.hold !== "1" && !finished) autoRun = true;
  }
  requestAnimationFrame(() => {
    buildChart(); paintAll(); paintFill();
    breathPhase = 0.3; paintPacer(0);
    const ro = new ResizeObserver(() => { const w = Math.round(chartBox.clientWidth), hh = Math.round(chartBox.clientHeight); if (ch && ch.W === w && ch.H === hh) return; buildChart(); paintChart(); });
    ro.observe(chartBox);
  });
  buildChart(); paintAll(); paintPacer(0);
  live.start();
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); clearInterval(tick); live.stop(); };
}
