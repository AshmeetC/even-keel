// TWO SENSORS: the signal maths. Pure functions, no DOM, so Node can run them too.
// Camera: brightness of the red channel per frame -> resample to 30 Hz -> band-pass 0.7..3.5 Hz (zero phase) ->
// peaks of the inverted signal (more blood under the fingertip = darker) -> sub-frame timing by parabolic interpolation.
// Comparison: two beat series -> interval tachograms at 4 Hz over the last 15 s -> best Pearson r within +-1 s of lag.

export const FS = 30;            // resampling rate for the camera trace, Hz
export const WINDOW_S = 15;      // the rolling comparison window
export const TACHO_HZ = 4;

/** RBJ biquad coefficients. type "lp" | "hp" */
function biquad(type, f0, fs, q = Math.SQRT1_2) {
  const w = 2 * Math.PI * f0 / fs, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === "lp") { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  else { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  const a0 = 1 + al;
  return [b0 / a0, b1 / a0, b2 / a0, -2 * c / a0, (1 - al) / a0];
}
function run(x, [b0, b1, b2, a1, a2]) {
  const y = new Float64Array(x.length);
  let x1 = x[0], x2 = x[0], y1 = 0, y2 = 0;
  // start the low-pass at the first value, the high-pass at rest
  if (b1 > 0) { y1 = x[0]; y2 = x[0]; }
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
/** zero-phase band-pass: forward and backward through a high-pass and a low-pass */
export function bandpass(x, fs = FS, lo = 0.7, hi = 3.5) {
  const hp = biquad("hp", lo, fs), lp = biquad("lp", hi, fs);
  let y = Float64Array.from(x);
  const m = y.reduce((a, b) => a + b, 0) / (y.length || 1);
  for (let i = 0; i < y.length; i++) y[i] -= m;
  y = run(run(y, hp), lp);
  y.reverse(); y = run(run(y, hp), lp); y.reverse();
  return y;
}

/** samples [{t, v}] (t in s, any spacing) -> {t0, x: Float64Array at FS} by linear interpolation, last `span` seconds */
export function resample(samples, span = 20, fs = FS) {
  if (samples.length < 4) return null;
  const tEnd = samples[samples.length - 1].t, tStart = Math.max(samples[0].t, tEnd - span);
  const n = Math.floor((tEnd - tStart) * fs);
  if (n < fs * 3) return null;
  const x = new Float64Array(n);
  let j = 0;
  while (j < samples.length - 1 && samples[j + 1].t < tStart) j++;
  for (let i = 0; i < n; i++) {
    const t = tStart + i / fs;
    while (j < samples.length - 2 && samples[j + 1].t < t) j++;
    const a = samples[j], b = samples[j + 1];
    const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    x[i] = a.v + (b.v - a.v) * f;
  }
  return { t0: tStart, x };
}

/** find beats in a filtered trace. Returns {beats: [t], y (the filtered, inverted trace), t0, amp} */
export function findBeats(samples, span = 20) {
  const rs = resample(samples, span);
  if (!rs) return { beats: [], y: null, t0: 0, amp: 0 };
  const y = bandpass(rs.x);
  for (let i = 0; i < y.length; i++) y[i] = -y[i];            // a beat darkens the fingertip: flip so a beat is a peak
  const n = y.length, beats = [];
  const minGap = Math.round(FS * 0.33);                        // nothing faster than 180 a minute
  // adaptive threshold: a share of the local spread (2 s either side)
  const half = FS * 2;
  const pre = new Float64Array(n + 1), pre2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { pre[i + 1] = pre[i] + y[i]; pre2[i + 1] = pre2[i] + y[i] * y[i]; }
  let last = -1e9;
  for (let i = 2; i < n - 2; i++) {
    if (!(y[i] > y[i - 1] && y[i] >= y[i + 1] && y[i] > y[i - 2] && y[i] >= y[i + 2])) continue;
    const a = Math.max(0, i - half), b = Math.min(n, i + half), k = b - a;
    const mu = (pre[b] - pre[a]) / k, sd = Math.sqrt(Math.max(0, (pre2[b] - pre2[a]) / k - mu * mu));
    if (y[i] < mu + 0.45 * sd) continue;
    // sub-frame timing: the top of the parabola through three samples
    const den = y[i - 1] - 2 * y[i] + y[i + 1];
    const off = den !== 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (y[i - 1] - y[i + 1]) / den)) : 0;
    const ti = i + off;
    if (ti - last < minGap) {
      if (beats.length && y[i] > y[Math.round(last)]) { beats[beats.length - 1] = rs.t0 + ti / FS; last = ti; }
      continue;
    }
    beats.push(rs.t0 + ti / FS); last = ti;
  }
  let s2 = 0; for (let i = 0; i < n; i++) s2 += y[i] * y[i];
  return { beats, y, t0: rs.t0, amp: Math.sqrt(s2 / n) };
}

/** beat times [t] -> [{t, rr}] with the interval ending at each beat, implausible ones left out */
export function intervals(beats) {
  const out = [];
  for (let i = 1; i < beats.length; i++) {
    const rr = (beats[i] - beats[i - 1]) * 1000;
    if (rr >= 330 && rr <= 2000) out.push({ t: beats[i], rr });
  }
  return out;
}

/** [{t, rr}] -> step tachogram sampled on the grid t0 + k / hz: the interval that is running at each moment (null outside) */
function tacho(series, t0, t1, hz = TACHO_HZ) {
  const out = [];
  let j = 0;
  for (let t = t0; t <= t1 + 1e-9; t += 1 / hz) {
    while (j < series.length && series[j].t < t) j++;
    // interval running at t is the one that ends at the next beat, if it started before t
    const nx = series[j];
    out.push(nx && nx.t - nx.rr / 1000 <= t + 0.05 ? nx.rr : null);
  }
  return out;
}
function pearson(a, b) {
  let n = 0, sa = 0, sb = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== null && b[i] !== null) { n++; sa += a[i]; sb += b[i]; }
  if (n < 12) return null;
  const ma = sa / n, mb = sb / n;
  let cov = 0, va = 0, vb = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== null && b[i] !== null) { const x = a[i] - ma, y = b[i] - mb; cov += x * y; va += x * x; vb += y * y; }
  if (va <= 0 || vb <= 0) return null;
  // Lin's concordance: like Pearson r, but also marked down when the two sit at different levels or swing by different amounts
  const ccc = (2 * cov / n) / (va / n + vb / n + (ma - mb) ** 2);
  return { r: cov / Math.sqrt(va * vb), ccc, n, sdA: Math.sqrt(va / n), sdB: Math.sqrt(vb / n) };
}

/**
 * Compare two interval series over [tEnd - win, tEnd].
 * Returns {r, lag, sdCam, sdBand, nCam, nBand, hrCam, hrBand, meanAbs, pairs} or a reason when it cannot.
 */
export function compare(cam, band, tEnd, win = WINDOW_S) {
  const t0 = tEnd - win;
  const cw = cam.filter(b => b.t > t0 && b.t <= tEnd + 1), bw = band.filter(b => b.t > t0 && b.t <= tEnd);
  const hr = s => (s.length ? 60000 / (s.reduce((a, b) => a + b.rr, 0) / s.length) : null);
  const base = { nCam: cw.length, nBand: bw.length, hrCam: hr(cw), hrBand: hr(bw) };
  if (cw.length < 8 || bw.length < 8) return { ...base, r: null, why: "few" };
  const B = tacho(band, t0, tEnd);
  let best = null;
  for (let lag = -1; lag <= 1.0001; lag += 0.125) {
    const C = tacho(cam, t0 + lag, tEnd + lag);
    const p = pearson(C, B);
    if (p && (!best || p.ccc > best.ccc)) best = { ...p, lag };
  }
  if (!best) return { ...base, r: null, why: "few" };
  // beat-by-beat: pair each band beat with the camera beat nearest to it after the lag, within 150 ms
  let sum = 0, pairs = 0;
  const pairList = [];
  for (const b of bw) {
    let near = null, dmin = 0.15;
    for (const c of cw) { const d = Math.abs(c.t - best.lag - b.t); if (d < dmin) { dmin = d; near = c; } }
    if (near) { sum += Math.abs(near.rr - b.rr); pairs++; pairList.push({ c: near.t, b: b.t, d: near.rr - b.rr }); }
  }
  base.pairList = pairList;
  return { ...base, r: best.r, ccc: best.ccc, lag: best.lag, sdCam: best.sdA, sdBand: best.sdB, meanAbs: pairs ? sum / pairs : null, pairs };
}
