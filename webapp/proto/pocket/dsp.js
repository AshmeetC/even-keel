// POCKET RECEIPT: the camera pulse maths. Pure functions, no DOM, so Node runs the same code as the phone.
// Frames -> mean colour of the fingertip -> one channel (red unless red is clipped) resampled to 30 Hz ->
// zero-phase band-pass 0.6..3.2 Hz -> peaks of the inverted trace (more blood under the fingertip = darker) ->
// sub-frame peak time from a parabola through three samples -> beats committed once 1.5 s old (the filter has settled) ->
// intervals checked against a range, the recent median and gaps in the signal.
// Reused from proto/twosensors/pulse.js: the biquad band-pass, the resampler and the adaptive peak threshold.

export const FS = 30;              // resampling rate, Hz
export const SPAN_S = 12;          // seconds of trace re-filtered on every pass
export const SETTLE_S = 1.5;       // a peak is only trusted once it is this far from the newest frame
export const BAND = [0.6, 3.2];    // Hz: 36 to 192 beats a minute
export const RR_LO = 333, RR_HI = 1500;   // ms: 40 to 180 beats a minute
export const JUMP = 0.3;           // an interval more than 30% off the recent median is set aside

function biquad(type, f0, fs, q = Math.SQRT1_2) {
  const w = 2 * Math.PI * f0 / fs, c = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === "lp") { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  else { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  const a0 = 1 + al;
  return [b0 / a0, b1 / a0, b2 / a0, -2 * c / a0, (1 - al) / a0];
}
function run(x, [b0, b1, b2, a1, a2], startAt) {
  const y = new Float64Array(x.length);
  let x1 = x[0], x2 = x[0], y1 = startAt ? x[0] : 0, y2 = y1;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
/** zero-phase band-pass: forward and backward through a high-pass and a low-pass */
export function bandpass(x, fs = FS, lo = BAND[0], hi = BAND[1]) {
  const hp = biquad("hp", lo, fs), lp = biquad("lp", hi, fs);
  let y = Float64Array.from(x);
  const m = y.reduce((a, b) => a + b, 0) / (y.length || 1);
  for (let i = 0; i < y.length; i++) y[i] -= m;
  y = run(run(y, hp, false), lp, true);
  y.reverse(); y = run(run(y, hp, false), lp, true); y.reverse();
  return y;
}

/** samples [{t, v}] (t in s, any spacing) -> {t0, x} at FS by linear interpolation over [tStart, tEnd] */
export function resample(samples, tStart, tEnd, fs = FS) {
  if (samples.length < 4) return null;
  tStart = Math.max(samples[0].t, tStart);
  const n = Math.floor((tEnd - tStart) * fs);
  if (n < fs * 3) return null;
  const x = new Float64Array(n);
  let j = 0;
  while (j < samples.length - 2 && samples[j + 1].t < tStart) j++;
  for (let i = 0; i < n; i++) {
    const t = tStart + i / fs;
    while (j < samples.length - 2 && samples[j + 1].t < t) j++;
    const a = samples[j], b = samples[j + 1];
    const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
    x[i] = a.v + (b.v - a.v) * f;
  }
  return { t0: tStart, x };
}

export function median(a) {
  if (!a.length) return NaN;
  const s = Float64Array.from(a).sort(), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}

/** peaks of y with an adaptive threshold (a share of the spread 2 s either side) and sub-frame timing. Returns sample positions. */
export function pickPeaks(y, minGapS = 0.33, fs = FS) {
  const n = y.length, out = [], half = fs * 2, minGap = minGapS * fs;
  const pre = new Float64Array(n + 1), pre2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { pre[i + 1] = pre[i] + y[i]; pre2[i + 1] = pre2[i] + y[i] * y[i]; }
  for (let i = 2; i < n - 2; i++) {
    if (!(y[i] > y[i - 1] && y[i] >= y[i + 1] && y[i] > y[i - 2] && y[i] >= y[i + 2])) continue;
    const a = Math.max(0, i - half), b = Math.min(n, i + half), k = b - a;
    const mu = (pre[b] - pre[a]) / k, sd = Math.sqrt(Math.max(0, (pre2[b] - pre2[a]) / k - mu * mu));
    if (y[i] < mu + 0.4 * sd) continue;
    const den = y[i - 1] - 2 * y[i] + y[i + 1];
    const off = den !== 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (y[i - 1] - y[i + 1]) / den)) : 0;
    const p = i + off;
    const last = out[out.length - 1];
    if (last && p - last.p < minGap) { if (y[i] > last.h) { last.p = p; last.h = y[i]; } continue; }
    out.push({ p, h: y[i] });
  }
  return out.map(o => o.p);
}

/** normalised autocorrelation of y: the best value at a lag of 0.35 to 1.6 s (one heartbeat). 1 = perfectly regular. */
export function periodicity(y, fs = FS) {
  const n = y.length;
  if (n < fs * 3) return 0;
  let e = 0; for (let i = 0; i < n; i++) e += y[i] * y[i];
  if (!(e > 0)) return 0;
  let best = 0;
  for (let L = Math.round(0.35 * fs); L <= Math.round(1.6 * fs) && L < n - fs; L++) {
    let s = 0, ea = 0, eb = 0;
    for (let i = 0; i + L < n; i++) { s += y[i] * y[i + L]; ea += y[i] * y[i]; eb += y[i + L] * y[i + L]; }
    const r = s / Math.sqrt(ea * eb);
    if (r > best) best = r;
  }
  return best;
}

/** is a fingertip over the lens? from the mean colour of the last frames */
export function fingerFrom({ r, g, b }) {
  if (!(r > 40)) return { on: false, why: "dark" };
  // a strong camera light can saturate red and lift green and blue, so a clipped red is allowed a paler tint (untested guess)
  const clipped = r >= 250;
  if (!(r > (clipped ? 1.2 : 1.4) * g && r > (clipped ? 1.3 : 1.6) * b)) return { on: false, why: "colour" };
  return { on: true, clipped };
}

/**
 * The online tracker. push(t, {r, g, b}) once per camera frame (t in seconds, increasing); update() whenever you like.
 * State: beats (committed times), ivals [{t, rr, ok, why}], quality {level: none|poor|fair|good, ...}, view (the trace).
 */
export function createTracker({ channel = "r" } = {}) {
  const frames = [];                 // {t, r, g, b}
  const beats = [];                  // committed beat times, s
  const ivals = [];                  // every interval between consecutive committed beats
  const qlog = [];                   // {t, level}
  let ch = channel, lastBreak = -Infinity, fingerOn = false, rejectRun = 0;
  const st = { beats, ivals, qlog, view: null, quality: { level: "none", finger: { on: false, why: "dark" }, per: 0, amp: 0 }, channel: ch };

  function push(t, rgb) {
    frames.push({ t, r: rgb.r, g: rgb.g, b: rgb.b });
    while (frames.length && frames[0].t < t - SPAN_S - 2) frames.shift();
  }
  function recentColour(sec) {
    const tEnd = frames[frames.length - 1].t;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = frames.length - 1; i >= 0 && frames[i].t >= tEnd - sec; i--) { r += frames[i].r; g += frames[i].g; b += frames[i].b; n++; }
    return { r: r / n, g: g / n, b: b / n };
  }
  function accepted(k = 7) {
    const out = [];
    for (let i = ivals.length - 1; i >= 0 && out.length < k; i--) { if (ivals[i].stale) break; if (ivals[i].ok) out.push(ivals[i].rr); }
    return out;
  }
  function commit(tb) {
    const prev = beats[beats.length - 1];
    beats.push(tb);
    if (prev === undefined) return;
    const rr = (tb - prev) * 1000;
    let ok = true, why = "";
    if (prev < lastBreak) { ok = false; why = "gap"; }
    else if (rr < RR_LO || rr > RR_HI) { ok = false; why = "range"; }
    else {
      const ref = accepted();
      if (ref.length >= 4) { const m = median(ref); if (Math.abs(rr - m) / m > JUMP) { ok = false; why = "jump"; } }
    }
    if (ok) rejectRun = 0;
    else if (why !== "gap" && ++rejectRun >= 5) {
      // five set aside in a row: the median it is judged against is probably the thing that is wrong; start it again
      for (const iv of ivals) iv.stale = true;
      rejectRun = 0;
    }
    ivals.push({ t: tb, rr, ok, why });
  }

  function update() {
    if (frames.length < 8) return st;
    const tEnd = frames[frames.length - 1].t;
    const col = recentColour(0.5);
    const finger = fingerFrom(col);
    if (!finger.on) { if (fingerOn) lastBreak = tEnd; fingerOn = false; }
    else if (!fingerOn) { fingerOn = true; lastBreak = tEnd; }
    // use only frames since the finger last went on, so a lift does not ring through the filter
    const from = Math.max(tEnd - SPAN_S, fingerOn ? lastBreak : tEnd);
    const sel = frames.filter(f => f.t >= from - 0.05).map(f => ({ t: f.t, v: f[ch] }));
    const rs = fingerOn ? resample(sel, from, tEnd) : null;
    if (!rs) {
      st.view = null;
      st.quality = { level: fingerOn ? "poor" : "none", finger, per: 0, amp: 0, col };
      qlog.push({ t: tEnd, level: st.quality.level });
      return st;
    }
    const y = bandpass(rs.x);
    for (let i = 0; i < y.length; i++) y[i] = -y[i];
    const ref = accepted(5);
    const gap = ref.length >= 3 ? Math.max(0.3, 0.55 * median(ref) / 1000) : 0.33;
    const peaks = pickPeaks(y, gap).map(p => rs.t0 + p / FS);
    const horizon = tEnd - SETTLE_S, early = rs.t0 + 1.2;
    const last = beats.length ? beats[beats.length - 1] : -Infinity;
    for (const tb of peaks) if (tb > early && tb <= horizon && tb > last + gap - 0.02) { commit(tb); }
    // quality: the last 6 s of trace, how regular it is and how big against the light level
    const tail = y.subarray(Math.max(0, y.length - 6 * FS));
    const per = periodicity(tail);
    let s2 = 0; for (const v of tail) s2 += v * v;
    const dc = sel.reduce((a, f) => a + f.v, 0) / sel.length;
    const amp = Math.sqrt(s2 / tail.length) / (dc || 1);
    const recent = ivals.filter(iv => iv.t > tEnd - 8), okShare = recent.length ? recent.filter(iv => iv.ok).length / recent.length : 0;
    let level = "poor";
    if (tEnd - lastBreak < 3) level = "poor";                         // still settling after the finger went on
    else if (per >= 0.6 && okShare >= 0.75) level = "good";
    else if (per >= 0.4 && okShare >= 0.5) level = "fair";
    if (finger.clipped && ch === "r" && level === "good") level = "fair";   // reading green, a clipped red does not matter
    st.view = { t0: rs.t0, y, tEnd };
    st.quality = { level, finger, per, amp, okShare, col };
    qlog.push({ t: tEnd, level });
    while (qlog.length && qlog[0].t < tEnd - 400) qlog.shift();
    return st;
  }
  /** share of time in [a, b) that the meter said none or poor */
  function poorShare(a, b) {
    let n = 0, bad = 0;
    for (const q of qlog) if (q.t >= a && q.t < b) { n++; if (q.level === "none" || q.level === "poor") bad++; }
    return n ? bad / n : 1;
  }
  return { push, update, poorShare, state: st, setChannel(c) { ch = c; st.channel = c; }, get channel() { return ch; } };
}
