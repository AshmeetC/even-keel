// SYNTHETIC hearts and the SYNTHETIC fingertip video. Nothing here is anyone's measurement except the interval list
// handed to replayHeart(), which is the wearer's own recording (state.json recordings[].rr_ms) played back in order.

/** a seeded random source */
export function rng(seed = 18) {
  let a = seed >>> 0 || 1;
  return () => { a ^= a << 13; a >>>= 0; a ^= a >>> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; };
}
function gauss(r) { const u = Math.max(1e-9, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

/** a heart that plays an interval list (ms) in order, looping. beats(t1) returns every beat time (s) up to t1. */
export function replayHeart(rrList, start = 0) {
  const rr = rrList.filter(v => v >= 330 && v <= 2000);
  const beats = [], ivs = [];
  let t = start, k = 0;
  return {
    kind: "replay",
    meanRR: rr.reduce((a, b) => a + b, 0) / rr.length,
    beatsUntil(t1) {
      while (t <= t1 + 2) { const v = rr[k++ % rr.length]; t += v / 1000; beats.push(t); ivs.push(v); }
      return beats;
    },
    all: () => ({ beats, ivs }),
  };
}

/** a made-up heart: a breathing swing, a slow drift and beat-to-beat noise, around a chosen mean interval */
export function madeUpHeart(meanRR, seed = 7, start = 0) {
  const r = rng(seed);
  const beats = [], ivs = [];
  let t = start, ar = 0;
  const br = 0.2 + r() * 0.07, ph = r() * 6.28, sw = 38 + r() * 18;
  return {
    kind: "madeup",
    meanRR,
    beatsUntil(t1) {
      while (t <= t1 + 2) {
        ar = 0.75 * ar + gauss(r) * 14;
        const v = Math.max(400, Math.min(1600, meanRR + sw * Math.sin(2 * Math.PI * br * t + ph) + 30 * Math.sin(2 * Math.PI * 0.031 * t + ph * 2) + ar));
        t += v / 1000; beats.push(t); ivs.push(v);
      }
      return beats;
    },
    all: () => ({ beats, ivs }),
  };
}

/** the pulse wave at the fingertip, u seconds after the beat: a fast rise, a fall and a small second bump */
function wave(u) {
  if (u < 0 || u > 1.1) return 0;
  if (u < 0.13) { const s = Math.sin((u / 0.13) * Math.PI / 2); return s * s; }
  const d = u - 0.13;
  return Math.exp(-d / 0.24) + 0.18 * Math.exp(-((u - 0.4) ** 2) / 0.004);
}
const PTT = 0.21;   // seconds from the heart's beat to the pulse reaching the fingertip, a made-up constant

/** how much blood is under the fingertip at time t (0..~1.2), from a heart's beat times */
export function bloodAt(beats, t) {
  let v = 0;
  // beats are in order; only the last few matter
  for (let i = beats.length - 1; i >= 0; i--) {
    const u = t - beats[i] - PTT;
    if (u > 1.2) break;
    v += wave(u);
  }
  return v;
}

/**
 * Paint one SYNTHETIC frame of a fingertip pressed on a lens: deep red, a lit centre, grain, and a brightness that
 * dips with every pulse. ctx is a 2D context of a small canvas.
 */
export function paintFrame(ctx, w, h, heart, t, r) {
  const blood = bloodAt(heart.beatsUntil(t), t);
  const wander = 4 * Math.sin(2 * Math.PI * 0.17 * t) + 2 * Math.sin(2 * Math.PI * 0.043 * t + 1);
  const level = 196 + wander - 5.5 * blood + gauss(r) * 0.5;      // the red channel; a beat darkens it by a few levels
  const img = ctx.createImageData(w, h), d = img.data;
  const cx = w * 0.52, cy = h * 0.46, R = Math.hypot(w, h) * 0.55;
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const f = 1 - 0.38 * (Math.hypot(x - cx, y - cy) / R) ** 2;           // lit centre, darker rim
      const n = (r() - 0.5) * 14;
      d[i] = Math.max(0, Math.min(255, level * f + n + 22));
      d[i + 1] = Math.max(0, Math.min(255, (level - 150) * f * 0.5 + n * 0.3 + 4));
      d[i + 2] = Math.max(0, Math.min(255, (level - 160) * f * 0.4 + n * 0.3 + 10));
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}
