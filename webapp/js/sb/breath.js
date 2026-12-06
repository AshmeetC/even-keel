// Breathing rate from one 45 s burst of intervals, no fitted parameters (port of python/sbfeatures/breath.py,
// frozen candidate breath-r1-ar-counting-7b825e28). Median of breath counting, zero crossings and Burg AR pole.
// Hardened against invalid input (gemini/tests/REPORT.md): on invalid input only, this browser code is stricter than
// the research code in python/sbfeatures (which is not changed); on valid input every value is the same as before.
import { median, mean, std, percentile, cumsum, arange, interp, lstsq, roots } from "./_num.js";
import { medfilt, decimate2_fir, butter2_bandpass_sos, sosfiltfilt, find_peaks } from "./_sig.js";

const FS = 4.0, FS_AR = 2.0, F_LO = 0.06, F_HI = 0.70;
// REPORT #2: longest time axis accepted (2 h, 160 times the documented 45 s burst). One corrupt interval such as 1e10 ms
// used to stretch the 4 Hz grid to tens of millions of samples and hang the page; at this cap the work stays ~0.1 s.
const MAX_SPAN_S = 7200;

function tachogram(rrIn) {
  const rr = Float64Array.from(rrIn), t = cumsum(rr).map(v => v / 1000);
  const good = Array.from(rr, v => v > 280 && v < 2200);
  if (good.filter(Boolean).length >= 5) {
    const m = median(rr.filter((_, i) => good[i]));
    const med = medfilt(rr.map((v, i) => (good[i] ? v : m)), 7);
    for (let i = 0; i < rr.length; i++) good[i] = good[i] && Math.abs(rr[i] - med[i]) < 0.22 * med[i];
  }
  const tg = t.filter((_, i) => good[i]), vg = rr.filter((_, i) => good[i]);
  if (tg.length < 8) return null;
  // REPORT #1, #2: a NaN, infinite or negative interval stays in the cumulative time axis though it is dropped from
  // the beats, so the kept times are NaN or not strictly increasing (interp needs increasing times); no answer then
  for (let i = 1; i < tg.length; i++) if (!(tg[i] > tg[i - 1])) return null;
  // REPORT #3: perfectly constant intervals have no breathing modulation; the detrend left only ~1e-13 rounding
  // noise, whose peaks and crossings were counted as a rate
  if (vg.every(v => v === vg[0])) return null;
  const span = tg[tg.length - 1] - tg[0];
  if (span < 20) return null;
  if (!(span <= MAX_SPAN_S)) return null; // REPORT #2: one huge interval, see MAX_SPAN_S
  const grid = arange(tg[0], tg[tg.length - 1], 1 / FS);
  const x = interp(grid, tg, vg), gm = mean(grid), sc = Math.max(span, 1);
  const A = Array.from(grid, g => { const tt = (g - gm) / sc; return [1, tt, tt * tt]; });
  const b = lstsq(A, x);
  return x.map((v, i) => v - (A[i][0] * b[0] + A[i][1] * b[1] + A[i][2] * b[2]));
}

function burg(x, order) {
  const n = x.length; let a = [1]; let f = x.slice(1), b = x.slice(0, -1);
  for (let m = 0; m < order; m++) {
    let num = 0, den = 0;
    for (let i = 0; i < f.length; i++) { num += b[i] * f[i]; den += f[i] * f[i] + b[i] * b[i]; }
    const k = den > 0 ? (-2 * num) / den : 0;
    const a2 = [...a, 0]; a = a2.map((v, i) => v + k * a2[a2.length - 1 - i]);
    const fn = [], bn = [];
    for (let i = 1; i < f.length; i++) fn.push(f[i] + k * b[i]);
    for (let i = 0; i < f.length - 1; i++) bn.push(b[i] + k * f[i]);
    f = fn; b = bn;
    if (f.length === 0) break;
  }
  return a;
}

function arMag(x) {
  let xd = decimate2_fir(x); const m = mean(xd); xd = xd.map(v => v - m);
  const s = std(xd) + 1e-9; xd = Array.from(xd, v => v / s);
  const fr = [];
  for (let p = 4; p <= 20; p++) {
    if (p >= Math.floor(xd.length / 3)) break;
    const r = roots(burg(xd, p));
    let best = -1, bf = NaN;
    for (let i = 0; i < r.re.length; i++) {
      const f = (Math.atan2(r.im[i], r.re[i]) / (2 * Math.PI)) * FS_AR, mag = Math.hypot(r.re[i], r.im[i]);
      if (f >= F_LO && f <= F_HI && mag > best) { best = mag; bf = f; }
    }
    if (best >= 0) fr.push(bf * 60);
  }
  return fr.length ? median(fr) : NaN;
}

function countFeats(x) {
  const y = sosfiltfilt(butter2_bandpass_sos(F_LO, F_HI, FS), x);
  const up = [];
  for (let i = 0; i < y.length - 1; i++) if (y[i] < 0 && !(y[i + 1] < 0)) up.push(i);
  // np.signbit also treats -0.0 as negative; y is never exactly -0 in practice
  const zc = up.length >= 2 ? (60 * (up.length - 1)) / ((up[up.length - 1] - up[0]) / FS) : NaN;
  const pk = find_peaks(y), tr = find_peaks(y.map(v => -v));
  let cnt = NaN;
  if (pk.length >= 2 && tr.length >= 1) {
    const thp = 0.2 * percentile(pk.map(i => y[i]), 75), tht = 0.2 * percentile(tr.map(i => y[i]), 25);
    const P = pk.filter(i => y[i] > thp), T = tr.filter(i => y[i] < tht);
    const durs = [];
    for (let i = 0; i < P.length - 1; i++) if (T.filter(j => j > P[i] && j < P[i + 1]).length === 1) durs.push((P[i + 1] - P[i]) / FS);
    if (durs.length) cnt = 60 / mean(durs);
  }
  return [cnt, zc];
}

export function breath_rate(rr_ms) {
  const x = tachogram(rr_ms);
  if (x === null) return null;
  const [cnt, zc] = countFeats(x);
  const v = [cnt, zc, arMag(x)].filter(Number.isFinite);
  return v.length ? Math.min(45, Math.max(3, median(v))) : null;
}
