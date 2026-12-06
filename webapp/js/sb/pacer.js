// Pacer check (port of python/sbfeatures/pacer.py, frozen pacecheck-r1-sinusoid-15070ff1).
import { median, mean, cumsum, lstsq } from "./_num.js";

const LOW = -1.0, LAMBDA = 0.5, DELTA_BPM = 1.0;
// 5% of OPEN DEV negatives of each window length flagged (score > threshold); see python/sbfeatures/pacer.py
export const THRESHOLD_5PCT_DEV = { 15: 0.32715010578445225, 20: 0.2678233254987359, 30: 0.18677590798103294, 45: 0.11108151527914456 };

function r2At(rr, t, ss, g) {
  const w = (2 * Math.PI * g) / 60;
  const X = rr.map((_, i) => [1, Math.cos(w * t[i]), Math.sin(w * t[i])]);
  const b = lstsq(X, rr);
  let rs = 0;
  for (let i = 0; i < rr.length; i++) { const r = rr[i] - (b[0] + X[i][1] * b[1] + X[i][2] * b[2]); rs += r * r; }
  return 1 - rs / ss;
}

export function pacer_score(rr_ms, pacer_bpm) {
  const f = Number(pacer_bpm);
  if (rr_ms.length < 6) return LOW;
  const t0 = cumsum(rr_ms).map(v => v / 1000), med = median(rr_ms);
  const rr = [], t = [];
  rr_ms.forEach((v, i) => { if (v > 0.6 * med && v < 1.6 * med) { rr.push(v); t.push(t0[i]); } });
  if (rr.length < 6) return LOW;
  const m = mean(rr); let ss = 0; for (const v of rr) ss += (v - m) ** 2;
  if (!(ss > 0)) return LOW;
  const s = r2At(rr, t, ss, f) - LAMBDA * Math.max(r2At(rr, t, ss, f - DELTA_BPM), r2At(rr, t, ss, f + DELTA_BPM));
  return Number.isFinite(s) ? s : LOW;
}

export function pacer_window_passes(rr_ms, pacer_bpm, window_s = 30) {
  return pacer_score(rr_ms, pacer_bpm) > THRESHOLD_5PCT_DEV[window_s];
}

// Six consecutive non-overlapping 30 s windows; "following" if at least min_pass (3; 4 = stricter) pass.
export function pacer_session(windows_rr_ms, pacer_bpm, window_s = 30, min_pass = 3) {
  const scores = windows_rr_ms.map(w => pacer_score(w, pacer_bpm));
  const passed = scores.map(s => s > THRESHOLD_5PCT_DEV[window_s]);
  const n_pass = passed.filter(Boolean).length;
  return { scores, passed, n_pass, following: n_pass >= min_pass };
}
