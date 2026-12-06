// POCKET RECEIPT: the SIMULATED fingertip. Not a person. The beats come from the Breathe screen's own simulated heart
// (js/screens/breathe/engine.js createSim: a resting rate, a swing at the pacer's rate, a slow drift and noise), so every
// beat time is known and the detector can be checked against it. Each beat darkens a red field for a moment (a fast rise,
// a slower fall and a small second bump), breathing at the pacer's rate moves the light level and the pulse size, and
// the frame gets pixel noise, 8-bit rounding and a few milliseconds of timing error.
import { createSim, mulberry32 } from "../../js/screens/breathe/engine.js";

export const SYNTH = { dc: [182, 34, 22], amp: 2.2, pixelNoise: 7, jitterMs: 4, breathLight: 1.6, drift: 3 };

function pulse(s) {
  if (s < 0 || s > 0.9) return 0;
  const rise = 0.11;
  if (s < rise) { const u = Math.sin(0.5 * Math.PI * s / rise); return u * u; }
  return Math.exp(-(s - rise) / 0.24) + 0.22 * Math.exp(-(((s - 0.36) / 0.045) ** 2));
}

/** createSynthFinger({rate, follow, seed}) -> {beats (known, filled as time runs), brightness(t) -> {r,g,b}, frameTime(k)} */
export function createSynthFinger({ rate = 6, follow = true, seed = 18 } = {}) {
  const sim = createSim({ rate, follow, seed });
  const rand = mulberry32(seed * 7 + 1);
  const gauss = () => { let u = 0; while (u === 0) u = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand()); };
  const beats = [];   // known beat times, s
  let pulled = 0;
  function ensure(t) { if (t + 2 > pulled) { for (const b of sim.pull(t + 2)) beats.push(b.t); pulled = t + 2; } }
  function level(t) {
    ensure(t);
    const br = Math.sin(2 * Math.PI * (rate / 60) * t);
    let p = 0;
    for (let i = beats.length - 1; i >= 0; i--) { const s = t - beats[i]; if (s > 0.9) break; p += pulse(s); }
    const a = SYNTH.amp * (1 + 0.15 * br);
    const base = SYNTH.breathLight * br + SYNTH.drift * Math.sin(2 * Math.PI * 0.013 * t + 0.7);
    return { base, p: a * p };
  }
  return {
    beats,
    /** mean colour of the field at true time t, before pixel noise */
    colour(t) { const { base, p } = level(t); return { r: SYNTH.dc[0] + base - p, g: SYNTH.dc[1] + 0.2 * base - 0.2 * p, b: SYNTH.dc[2] }; },
    /** the true moment frame k was exposed (its timestamp says k / 30) */
    trueTime(k, fps = 30) { return k / fps + (SYNTH.jitterMs / 1000) * gauss(); },
    /** one frame's mean colour as a 32x24 camera would give it: pixel noise, then 8-bit rounding, then the mean */
    frameMean(t, w = 32, h = 24) {
      const c = this.colour(t); let r = 0, g = 0, b = 0; const n = w * h;
      for (let i = 0; i < n; i++) {
        r += Math.max(0, Math.min(255, Math.round(c.r + SYNTH.pixelNoise * gauss())));
        g += Math.max(0, Math.min(255, Math.round(c.g + SYNTH.pixelNoise * gauss())));
        b += Math.max(0, Math.min(255, Math.round(c.b + SYNTH.pixelNoise * gauss())));
      }
      return { r: r / n, g: g / n, b: b / n };
    },
    /** paint one frame into a 2D context (the on-screen SIMULATED camera) */
    paint(ctx, t, w, h) {
      const c = this.colour(t), img = ctx.createImageData(w, h), d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        d[i] = c.r + SYNTH.pixelNoise * gauss(); d[i + 1] = c.g + SYNTH.pixelNoise * gauss(); d[i + 2] = c.b + SYNTH.pixelNoise * gauss(); d[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    },
  };
}

/**
 * Match found beats to known beats and compare the intervals. A constant delay (where the detector puts a beat on the
 * pulse shape) is taken out first. Returns {matched, missed, extra, lagMs, meanAbsMs, p95AbsMs, maxAbsMs, n}.
 */
export function scoreAgainstKnown(found, known, from = 0, to = Infinity, tol = 0.15) {
  const K = known.filter(t => t >= from && t <= to), F = found.filter(t => t >= from - 1 && t <= to + 1);
  // best constant lag: median of nearest differences
  const diffs = [];
  for (const k of K) { let best = null; for (const f of F) { const d = f - k; if (Math.abs(d) < 0.5 && (best === null || Math.abs(d) < Math.abs(best))) best = d; } if (best !== null) diffs.push(best); }
  diffs.sort((a, b) => a - b);
  const lag = diffs.length ? diffs[diffs.length >> 1] : 0;
  const pair = new Map();
  for (const k of K) { let best = null, bd = tol; for (const f of F) { const d = Math.abs(f - lag - k); if (d < bd) { bd = d; best = f; } } if (best !== null) pair.set(k, best); }
  const errs = [];
  for (let i = 1; i < K.length; i++) {
    const a = pair.get(K[i - 1]), b = pair.get(K[i]);
    if (a === undefined || b === undefined) continue;
    errs.push(Math.abs((b - a) - (K[i] - K[i - 1])) * 1000);
  }
  errs.sort((a, b) => a - b);
  const q = p => errs.length ? errs[Math.min(errs.length - 1, Math.floor(p * errs.length))] : null;
  return {
    known: K.length, matched: pair.size, missed: K.length - pair.size,
    extra: Math.max(0, F.filter(f => f >= from && f <= to).length - pair.size),
    lagMs: lag * 1000, n: errs.length,
    meanAbsMs: errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : null,
    p95AbsMs: q(0.95), maxAbsMs: errs.length ? errs[errs.length - 1] : null,
  };
}
