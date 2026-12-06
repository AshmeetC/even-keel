// Ports of python/sbfeatures/_sig.py (which match scipy.signal 1.18). No dependencies.
import { median } from "./_num.js";

export function medfilt(x, k) {
  const h = k >> 1, n = x.length, o = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const w = [];
    for (let j = i - h; j <= i + h; j++) w.push(j >= 0 && j < n ? x[j] : 0);
    o[i] = median(w);
  }
  return o;
}

function sinc(v) { if (v === 0) return 1; const y = Math.PI * v; return Math.sin(y) / y; }

function firwinHalfBand(numtaps) {
  const h = new Float64Array(numtaps); let s = 0;
  for (let i = 0; i < numtaps; i++) {
    const m = i - 0.5 * (numtaps - 1);
    const fac = -Math.PI + (2 * Math.PI * i) / (numtaps - 1);
    h[i] = 0.5 * sinc(0.5 * m) * (0.54 + 0.46 * Math.cos(i === numtaps - 1 ? Math.PI : fac));
  }
  for (const v of h) s += v;
  for (let i = 0; i < numtaps; i++) h[i] /= s;
  return h;
}

export function decimate2_fir(x) {
  const h = firwinHalfBand(41), n = x.length, nOut = (n >> 1) + (n % 2), o = new Float64Array(nOut);
  for (let k = 0; k < nOut; k++) {
    const c = 2 * k + 20; let s = 0;
    for (let j = 0; j < 41; j++) { const idx = c - j; if (idx >= 0 && idx < n) s += h[j] * x[idx]; }
    o[k] = s;
  }
  return o;
}

export function butter2_bandpass_sos(lo, hi, fs) {
  // complex helpers as [re, im]
  const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  const div = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
  const csqrt = (a) => { const r = Math.hypot(a[0], a[1]); const re = Math.sqrt((r + a[0]) / 2); const im = Math.sqrt((r - a[0]) / 2); return [re, a[1] < 0 ? -im : im]; };
  const p = [-1, 1].map(m => [-Math.cos(Math.PI * m / 4), -Math.sin(Math.PI * m / 4)]);
  const w = [lo, hi].map(v => 4 * Math.tan(Math.PI * (2 * v / fs) / 2));
  const bw = w[1] - w[0], wo2 = w[0] * w[1];
  const pbp = [];
  for (const sgn of [1, -1]) for (const q of p) {
    const pl = [q[0] * bw / 2, q[1] * bw / 2];
    const sq = mul(pl, pl); const s = csqrt([sq[0] - wo2, sq[1]]);
    pbp.push([pl[0] + sgn * s[0], pl[1] + sgn * s[1]]);
  }
  const pz = pbp.map(q => div([4 + q[0], q[1]], [4 - q[0], -q[1]]));
  let den = [1, 0]; for (const q of pbp) den = mul(den, [4 - q[0], -q[1]]);
  const k = bw * bw * div([16, 0], den)[0];
  const up = pz.filter(q => q[1] > 0);
  return up.map((q, i) => {
    const b = i === 0 ? [k, -2 * k, k] : [1, 2, 1];
    return [...b, 1, -2 * q[0], q[0] * q[0] + q[1] * q[1]];
  });
}

function sosfilt(sos, x, zi) {
  let y = Float64Array.from(x);
  sos.forEach((sec, s) => {
    const [b0, b1, b2, , a1, a2] = sec; let [z0, z1] = zi[s]; const o = new Float64Array(y.length);
    for (let n = 0; n < y.length; n++) {
      const xn = y[n], yn = b0 * xn + z0;
      z0 = b1 * xn - a1 * yn + z1; z1 = b2 * xn - a2 * yn; o[n] = yn;
    }
    y = o;
  });
  return y;
}

function sosfiltZi(sos) {
  let scale = 1;
  return sos.map(([b0, b1, b2, , a1, a2]) => {
    const B0 = b1 - a1 * b0, B1 = b2 - a2 * b0, z0 = (B0 + B1) / (1 + a1 + a2);
    const r = [scale * z0, scale * (B1 - a2 * z0)];
    scale *= (b0 + b1 + b2) / (1 + a1 + a2);
    return r;
  });
}

export function sosfiltfilt(sos, x) {
  const n = 3 * (2 * sos.length + 1), L = x.length, ext = [];
  for (let i = n; i >= 1; i--) ext.push(2 * x[0] - x[i]);
  for (let i = 0; i < L; i++) ext.push(x[i]);
  for (let i = L - 2; i >= L - n - 1; i--) ext.push(2 * x[L - 1] - x[i]);
  const zi = sosfiltZi(sos);
  let y = sosfilt(sos, ext, zi.map(z => [z[0] * ext[0], z[1] * ext[0]]));
  const yl = y[y.length - 1];
  y = sosfilt(sos, Float64Array.from(y).reverse(), zi.map(z => [z[0] * yl, z[1] * yl])).reverse();
  return y.slice(n, y.length - n);
}

export function find_peaks(x) {
  const out = []; let i = 1; const iMax = x.length - 1;
  while (i < iMax) {
    if (x[i - 1] < x[i]) {
      let j = i + 1;
      while (j < iMax && x[j] === x[i]) j++;
      if (x[j] < x[i]) { out.push((i + j - 1) >> 1); i = j; }
    }
    i++;
  }
  return out;
}
