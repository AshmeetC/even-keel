// Keep the invalid-input defects of gemini/tests/REPORT.md fixed: one test per defect, using the report's smallest input.
// The browser code is stricter than python/sbfeatures on invalid input only; valid input gives the same values as before.
// Run from the features folder: node tests/test_hostile.mjs
import * as sb from "../js/index.js";
import { median, lstsq } from "../js/_num.js";

let fails = 0, n = 0;
function test(name, fn) {
  n++;
  let err = null;
  try { const r = fn(); if (r !== true) err = `got ${r}`; } catch (e) { err = `threw ${e.name}: ${e.message}`; }
  if (err) fails++;
  console.log(`${err ? "FAIL" : "ok  "} ${name}${err ? `  (${err})` : ""}`);
}
const fill = (len, v) => new Array(len).fill(v);
const show = v => JSON.stringify(v);
const finiteIn = (x, lo, hi) => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;
// a clean 50 s series breathing at 12 per minute, for the "valid input still answers" side of each check
const clean = []; for (let t = 0; t < 50;) { const v = 850 + 45 * Math.sin(2 * Math.PI * 0.2 * t); clean.push(v); t += v / 1000; }

test("#1 breath_rate: NaN, a bad string or a leading Infinity gives null instead of throwing", () => {
  const r = [[NaN, ...fill(8, 800)], ["bad", ...fill(8, 800)], [Infinity, ...fill(8, 800)]].map(sb.breath_rate);
  return r.every(v => v === null) || show(r);
});

test("#2 breath_rate: one huge or infinite interval gives null quickly (no hang, no RangeError)", () => {
  const t0 = performance.now();
  const r = [[800, Infinity, ...fill(7, 800)], [800, 1e16, ...fill(7, 800)], [800, 1e10, ...fill(7, 800)], [...clean.slice(0, 30), -10000, ...clean.slice(30)]].map(sb.breath_rate);
  const ms = performance.now() - t0;
  return (r.every(v => v === null) && ms < 1000 && finiteIn(sb.breath_rate(clean), 11, 13)) || `${show(r)} in ${ms.toFixed(0)} ms`;
});

test("#3 breath_rate: perfectly constant intervals give null, not a rate counted from rounding noise", () => {
  const r = [sb.breath_rate(fill(11, 2100)), sb.breath_rate(fill(60, 900))];
  return r.every(v => v === null) || show(r);
});

test("#4 pacer_score / lstsq: a rank-deficient fit stays in [-0.5, 1] or gives LOW (-1)", () => {
  const r = [sb.pacer_score([1e20, 1124, 947, 646, 768, 923, 866], 6), sb.pacer_score([1e20, 1108, 809, 847, 950, 741, 1002], 6),
    sb.pacer_score([800, 810, 820, 830, 840, 850], 0)];
  // the pacer_bpm = 0 design: columns 1, cos(0) = 1, sin(0) = 0; the old code returned beta near +-5.5e16
  const b = lstsq(fill(6, [1, 1, 0]), [800, 810, 820, 830, 840, 850]);
  return (r[0] === -1 && r[1] === -1 && r[2] >= -0.5 && r[2] <= 1 && Math.abs(b[0] - 825) < 1e-9 && b[1] === 0 && b[2] === 0)
    || `${show(r)} beta ${show(Array.from(b))}`;
});

test("#5 pacer_score: numeric strings give the same score as numbers", () => {
  const num = [800, 850, 800, 750, 800, 850], str = num.map(String);
  const a = sb.pacer_score(num, 6), b = sb.pacer_score(str, 6), c = sb.pacer_score(clean, 6), d = sb.pacer_score(clean.map(String), 6);
  return (a === b && c === d) || show([a, b, c, d]);
});

test("#6 pacer_window_passes / pacer_session: a window length without a threshold gives null, not a silent false", () => {
  const p = sb.pacer_window_passes(clean, 12, 25), s = sb.pacer_session([clean, clean], 12, 25);
  const ok30 = sb.pacer_window_passes(clean, 12, 30) === sb.pacer_window_passes(clean, 12, "30");
  return (p === null && s.following === null && s.n_pass === null && s.passed.every(v => v === null) && s.scores.length === 2 && ok30) || show([p, s]);
});

test("#7 arousal_step_scores temporal: empty, NaN or zero-median bursts give 0, not NaN or +-Infinity", () => {
  const r = [[[], [800]], [[NaN], [800]], [[0], [800]], [[800], [0]]].map(b => sb.arousal_step_scores([0, 60], b, null, "temporal"));
  return r.every(x => x[0] === 0 && x[1] === 0) || show(r);
});

test("#8 arousal_step_scores freeform: a NaN time does not chain onto earlier bursts or block later ones", () => {
  const a = sb.arousal_step_scores([0, NaN], [[1000], [600]], null, "freeform");
  const b = sb.arousal_step_scores([0, NaN, 60], [[1000], [600], [600]], null, "freeform");
  const c = sb.arousal_step_scores([500, NaN, 0], [[600], [700], [1000]], null, "freeform"); // finite times out of order
  return (show(a) === "[0,0]" && show(b) === "[0,0,40]" && show(c) === "[40,0,0]") || show([a, b, c]);
});

test("#9 arousal_step_scores / arousal_flags: more times than bursts gives 0 / false for the missing bursts", () => {
  const r = ["temporal", "freeform"].map(v => [sb.arousal_step_scores([0, 60], [[800]], null, v), sb.arousal_flags([0, 60], [[800]], null, v)]);
  return r.every(([s, f]) => show(s) === "[0,0]" && show(f) === "[false,false]") || show(r);
});

test("#10 personal_baseline: NaN, Infinity, bad or blank strings count as missing; numeric strings still count", () => {
  const prior = sb.personal_baseline([]);
  const r = [[{ resting_hr: NaN }], [{ resting_hr: Infinity }], [{ resting_hr: "bad" }], [{ resting_hr: "" }]].map(x => sb.personal_baseline(x).resting_hr);
  const h = [NaN, -Infinity, "bad"].map(x => sb.personal_baseline([{ sleep_score: 80, hours_asleep: 7 }], x).sleep_score);
  const s = sb.personal_baseline([{ resting_hr: "55" }]).resting_hr.value === sb.personal_baseline([{ resting_hr: 55 }]).resting_hr.value;
  return (r.every(o => show(o) === show(prior.resting_hr)) && h.every(o => [o.value, o.lo80, o.hi80].every(Number.isFinite)) && s) || show([r, h, s]);
});

test("#11 personal_baseline: a mean or variance that overflows gives the no-history range, not +-Infinity", () => {
  const prior = sb.personal_baseline([]).resting_hr;
  const r = [[{ resting_hr: 1e200 }, { resting_hr: 2e200 }], [{ resting_hr: 1e308 }, { resting_hr: -1e308 }], [{ resting_hr: 1e308 }, { resting_hr: 1e308 }]]
    .map(x => sb.personal_baseline(x).resting_hr);
  return r.every(o => show(o) === show(prior)) || show(r);
});

test("#13 cut_bursts: non-finite times, intervals or gap_s do not merge bursts or leak non-finite values", () => {
  const a = sb.cut_bursts([0, NaN, 1000], [800, 810, 820]), b = sb.cut_bursts([0, Infinity], [800, 810]);
  const c = sb.cut_bursts([0], [NaN]), d = sb.cut_bursts([0, 1000], [800, 810], NaN);
  return (show(a) === show([{ t_start: 0, t_end: 0, rr_ms: [800] }, { t_start: 1000, t_end: 1000, rr_ms: [820] }])
    && show(b) === show([{ t_start: 0, t_end: 0, rr_ms: [800] }]) && show(c) === "[]" && show(d) === "[]") || show([a, b, c, d]);
});

test("#14 cut_bursts: mismatched lengths pair up like Python's zip (no invented NaN beats)", () => {
  const a = sb.cut_bursts([0, 1], [800]), b = sb.cut_bursts([0], [800, 810]);
  const one = show([{ t_start: 0, t_end: 0, rr_ms: [800] }]);
  return (show(a) === one && show(b) === one) || show([a, b]);
});

test("#15 median: the midpoint of two values near 1e308 does not overflow; rhythm_score keeps scale invariance", () => {
  const m = median([1e308, 1e308]), a = sb.rhythm_score([1e308, 1e308, 5e307, 1e308]), b = sb.rhythm_score([10, 10, 5, 10]);
  return (m === 1e308 && a === b && median([1, 2]) === 1.5) || show([m, a, b]);
});

test("#16 rhythm_score: a NaN or infinite interval gives 0 (no answer), not an entropy over a short count", () => {
  const r = [[800, 1000, NaN, 800], [800, Infinity, 800], [800, "bad", 800, 810]].map(sb.rhythm_score);
  return r.every(v => v === 0) || show(r);
});

console.log(fails ? `${fails} of ${n} checks failed` : `all ${n} checks passed`);
process.exit(fails ? 1 : 0);
