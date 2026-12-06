// Small numeric helpers matching the numpy calls used by the Python modules. No dependencies.
// Hardened against invalid input (gemini/tests/REPORT.md): on invalid input only, this browser code is stricter than
// the research code in python/sbfeatures (which is not changed); on valid input every value is the same as before.

export function median(a) {
  const s = Float64Array.from(a).sort();
  const n = s.length, h = n >> 1;
  if (n % 2) return s[h];
  const m = (s[h - 1] + s[h]) / 2;
  // REPORT #15: two finite middle values near 1e308 overflow the sum to Infinity; halve first only in that case
  if (!Number.isFinite(m) && Number.isFinite(s[h - 1]) && Number.isFinite(s[h])) return s[h - 1] / 2 + s[h] / 2;
  return m;
}

export function mean(a) { let s = 0; for (const v of a) s += v; return s / a.length; }

export function std(a) { const m = mean(a); let s = 0; for (const v of a) s += (v - m) ** 2; return Math.sqrt(s / a.length); }

export function percentile(a, q) { // numpy default 'linear'
  const s = Float64Array.from(a).sort();
  const pos = (q / 100) * (s.length - 1), lo = Math.floor(pos), hi = Math.min(lo + 1, s.length - 1), t = pos - lo;
  return t >= 0.5 ? s[hi] - (s[hi] - s[lo]) * (1 - t) : s[lo] + (s[hi] - s[lo]) * t;
}

export function cumsum(a) { const o = new Float64Array(a.length); let s = 0; for (let i = 0; i < a.length; i++) { s += a[i]; o[i] = s; } return o; }

export function arange(start, stop, step) {
  const n = Math.max(0, Math.ceil((stop - start) / step)); const o = new Float64Array(n);
  for (let i = 0; i < n; i++) o[i] = start + i * step; return o;
}

export function interp(x, xp, fp) { // np.interp, xp increasing
  const o = new Float64Array(x.length); let j = 0; const n = xp.length;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    if (v <= xp[0]) { o[i] = fp[0]; continue; }
    if (v >= xp[n - 1]) { o[i] = fp[n - 1]; continue; }
    while (j > 0 && xp[j] > v) j--;
    while (j < n - 2 && xp[j + 1] <= v) j++;
    const slope = (fp[j + 1] - fp[j]) / (xp[j + 1] - xp[j]);
    o[i] = slope * (v - xp[j]) + fp[j];
  }
  return o;
}

// Least squares min ||X b - y|| by Householder QR. X: array of rows.
export function lstsq(X, y) {
  const n = X.length, p = X[0].length;
  const A = X.map(r => Float64Array.from(r)), b = Float64Array.from(y);
  for (let k = 0; k < p; k++) {
    let nrm = 0; for (let i = k; i < n; i++) nrm += A[i][k] * A[i][k];
    nrm = Math.sqrt(nrm); if (nrm === 0) continue;
    const alpha = A[k][k] > 0 ? -nrm : nrm;
    const v = new Float64Array(n); for (let i = k; i < n; i++) v[i] = A[i][k];
    v[k] -= alpha;
    let vv = 0; for (let i = k; i < n; i++) vv += v[i] * v[i];
    if (vv === 0) continue;
    for (let j = k; j < p; j++) {
      let s = 0; for (let i = k; i < n; i++) s += v[i] * A[i][j];
      s = 2 * s / vv; for (let i = k; i < n; i++) A[i][j] -= s * v[i];
    }
    let s = 0; for (let i = k; i < n; i++) s += v[i] * b[i];
    s = 2 * s / vv; for (let i = k; i < n; i++) b[i] -= s * v[i];
  }
  const beta = new Float64Array(p);
  // REPORT #4: a rank-deficient X (a collapsed time axis, pacer_bpm 0) leaves a diagonal entry that is rounding noise
  // instead of exactly 0, and dividing by it blew up the fit. Treat entries at or below a cutoff like numpy's lstsq
  // rcond (eps * max(n, p) * largest diagonal entry) as 0. Never reached on valid input.
  let dmax = 0; for (let k = 0; k < p; k++) dmax = Math.max(dmax, Math.abs(A[k][k]));
  const tol = Number.EPSILON * Math.max(n, p) * dmax;
  for (let k = p - 1; k >= 0; k--) {
    let s = b[k]; for (let j = k + 1; j < p; j++) s -= A[k][j] * beta[j];
    beta[k] = A[k][k] === 0 || Math.abs(A[k][k]) <= tol ? 0 : s / A[k][k];
  }
  return beta;
}

// Roots of polynomial c[0] x^m + ... + c[m] (like np.roots): eigenvalues of the balanced companion matrix,
// shifted QR (Numerical Recipes balanc + hqr). Returns {re, im}.
export function roots(c) {
  let a0 = 0; while (a0 < c.length && c[a0] === 0) a0++;
  let e = c.length - 1; let nz = 0; while (e > a0 && c[e] === 0) { e--; nz++; }
  const p = c.slice(a0, e + 1), n = p.length - 1;
  const re = [], im = [];
  for (let i = 0; i < nz; i++) { re.push(0); im.push(0); }
  if (n < 1) return { re, im };
  const a = []; for (let i = 0; i <= n; i++) a.push(new Float64Array(n + 1));
  for (let j = 1; j <= n; j++) a[1][j] = -p[j] / p[0];
  for (let i = 2; i <= n; i++) a[i][i - 1] = 1;
  balance(a, n);
  const wr = new Float64Array(n + 1), wi = new Float64Array(n + 1);
  hqr(a, n, wr, wi);
  for (let i = 1; i <= n; i++) { re.push(wr[i]); im.push(wi[i]); }
  return { re, im };
}

function balance(a, n) {
  const RADIX = 2, sqrdx = 4; let last = false;
  while (!last) {
    last = true;
    for (let i = 1; i <= n; i++) {
      let r = 0, c = 0;
      for (let j = 1; j <= n; j++) if (j !== i) { c += Math.abs(a[j][i]); r += Math.abs(a[i][j]); }
      if (c && r) {
        let g = r / RADIX, f = 1; const s = c + r;
        while (c < g) { f *= RADIX; c *= sqrdx; }
        g = r * RADIX;
        while (c > g) { f /= RADIX; c /= sqrdx; }
        if ((c + r) / f < 0.95 * s) {
          last = false; g = 1 / f;
          for (let j = 1; j <= n; j++) a[i][j] *= g;
          for (let j = 1; j <= n; j++) a[j][i] *= f;
        }
      }
    }
  }
}

const SIGN = (a, b) => (b >= 0 ? Math.abs(a) : -Math.abs(a));

function hqr(a, n, wr, wi) {
  let nn, m, l, k, j, its, i, mmin, z = 0, y = 0, x = 0, w = 0, v, u, t = 0, s, r = 0, q = 0, p = 0, anorm = 0;
  for (i = 1; i <= n; i++) for (j = Math.max(i - 1, 1); j <= n; j++) anorm += Math.abs(a[i][j]);
  nn = n;
  while (nn >= 1) {
    its = 0;
    do {
      for (l = nn; l >= 2; l--) {
        s = Math.abs(a[l - 1][l - 1]) + Math.abs(a[l][l]);
        if (s === 0) s = anorm;
        if (Math.abs(a[l][l - 1]) + s === s) { a[l][l - 1] = 0; break; }
      }
      x = a[nn][nn];
      if (l === nn) { wr[nn] = x + t; wi[nn--] = 0; }
      else {
        y = a[nn - 1][nn - 1]; w = a[nn][nn - 1] * a[nn - 1][nn];
        if (l === nn - 1) {
          p = 0.5 * (y - x); q = p * p + w; z = Math.sqrt(Math.abs(q)); x += t;
          if (q >= 0) { z = p + SIGN(z, p); wr[nn - 1] = wr[nn] = x + z; if (z) wr[nn] = x - w / z; wi[nn - 1] = wi[nn] = 0; }
          else { wr[nn - 1] = wr[nn] = x + p; wi[nn] = z; wi[nn - 1] = -z; }
          nn -= 2;
        } else {
          if (its === 300) throw new Error("hqr: too many iterations");
          if (its > 0 && its % 10 === 0) {
            t += x; for (i = 1; i <= nn; i++) a[i][i] -= x;
            s = Math.abs(a[nn][nn - 1]) + Math.abs(a[nn - 1][nn - 2]); y = x = 0.75 * s; w = -0.4375 * s * s;
          }
          ++its;
          for (m = nn - 2; m >= l; m--) {
            z = a[m][m]; r = x - z; s = y - z;
            p = (r * s - w) / a[m + 1][m] + a[m][m + 1]; q = a[m + 1][m + 1] - z - r - s; r = a[m + 2][m + 1];
            s = Math.abs(p) + Math.abs(q) + Math.abs(r); p /= s; q /= s; r /= s;
            if (m === l) break;
            u = Math.abs(a[m][m - 1]) * (Math.abs(q) + Math.abs(r));
            v = Math.abs(p) * (Math.abs(a[m - 1][m - 1]) + Math.abs(z) + Math.abs(a[m + 1][m + 1]));
            if (u + v === v) break;
          }
          for (i = m + 2; i <= nn; i++) { a[i][i - 2] = 0; if (i !== m + 2) a[i][i - 3] = 0; }
          for (k = m; k <= nn - 1; k++) {
            if (k !== m) {
              p = a[k][k - 1]; q = a[k + 1][k - 1]; r = 0;
              if (k !== nn - 1) r = a[k + 2][k - 1];
              if ((x = Math.abs(p) + Math.abs(q) + Math.abs(r)) !== 0) { p /= x; q /= x; r /= x; }
            }
            if ((s = SIGN(Math.sqrt(p * p + q * q + r * r), p)) !== 0) {
              if (k === m) { if (l !== m) a[k][k - 1] = -a[k][k - 1]; } else a[k][k - 1] = -s * x;
              p += s; x = p / s; y = q / s; z = r / s; q /= p; r /= p;
              for (j = k; j <= nn; j++) {
                p = a[k][j] + q * a[k + 1][j];
                if (k !== nn - 1) { p += r * a[k + 2][j]; a[k + 2][j] -= p * z; }
                a[k + 1][j] -= p * y; a[k][j] -= p * x;
              }
              mmin = nn < k + 3 ? nn : k + 3;
              for (i = l; i <= mmin; i++) {
                p = x * a[i][k] + y * a[i][k + 1];
                if (k !== nn - 1) { p += z * a[i][k + 2]; a[i][k + 2] -= p * r; }
                a[i][k + 1] -= p * q; a[i][k] -= p;
              }
            }
          }
        }
      }
    } while (l < nn - 1);
  }
}
