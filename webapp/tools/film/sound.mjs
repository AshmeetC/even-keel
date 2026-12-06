// The film's sound, synthesised from scratch (no samples, so nothing to license):
// a low-mid drone (an octave above the first render, less bass) that swells at six breaths a minute, a quiet heartbeat pulse, and hits placed by the storyboard:
//   thud  a rubber stamp landing        tick  a short till-printer burst (every caption)
//   print a longer till-printer run     boom  the last stamp
import fs from "node:fs";

const SR = 48000;

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; }; }

export function synth({ duration, hits, bed = {}, out }) {
  const N = Math.ceil((duration + 0.05) * SR);
  const L = new Float32Array(N), R = new Float32Array(N);
  const noise = rng(18);

  /* ---- bed ---- */
  const level = bed.level ?? 0.16;
  const fadeIn = 1.2, fadeOut = bed.fadeOut ?? 2.8;
  const pulseUntil = bed.pulseUntil ?? duration - 5;
  // second render: no 55 Hz root and a lighter 110 Hz, so the bed sits in the low mids rather than the bass
  const tones = bed.tones || [[164.81, 0.16], [220, 0.34], [329.63, 0.32], [440, 0.22], [659.26, 0.12], [880, 0.05]];
  let brownL = 0, brownR = 0;
  for (let i = 0; i < N; i++) {
    const t = i / SR;
    const env = Math.min(1, t / fadeIn) * Math.min(1, Math.max(0, (duration - t) / fadeOut));
    const breath = 0.62 + 0.38 * Math.sin(2 * Math.PI * 0.1 * t - Math.PI / 2);   // six breaths a minute
    let l = 0, r = 0;
    for (const [f, a] of tones) {
      l += a * Math.sin(2 * Math.PI * f * t);
      r += a * Math.sin(2 * Math.PI * (f * 1.004) * t + 0.7);
    }
    brownL = 0.995 * brownL + 0.02 * noise(); brownR = 0.995 * brownR + 0.02 * noise();
    L[i] += level * env * breath * (l * 0.5 + brownL * 0.25);
    R[i] += level * env * breath * (r * 0.5 + brownR * 0.25);
  }

  /* ---- heartbeat pulse: lub-dub at 60 a minute, very low ---- */
  const pulse = bed.pulse ?? 0.22;
  for (let b = 1.0; b < pulseUntil; b += 1.0) {
    // pitched up from 58/38 Hz so it still reads on laptop speakers once the sub is filtered out
    addThump(L, R, b, 88, 52, 0.09, pulse);
    addThump(L, R, b + 0.27, 80, 50, 0.08, pulse * 0.6);
  }

  /* ---- hits ---- */
  for (const h of hits) {
    const g = h.gain ?? 1;
    if (h.sound === "thud") thud(L, R, h.at, g, noise);
    else if (h.sound === "boom") { thud(L, R, h.at, g, noise); addThump(L, R, h.at, 48, 30, 0.7, 0.55 * g); }
    else if (h.sound === "tick") ticks(L, R, h.at, 7, 0.021, 0.5 * g, noise);
    else if (h.sound === "print") ticks(L, R, h.at, h.count || 34, 0.019, 0.42 * g, noise);
  }

  /* ---- write 16-bit stereo WAV, peak at -1 dBFS (loudness is set afterwards by ffmpeg loudnorm) ---- */
  let peak = 1e-9;
  for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const k = 0.89 / peak;
  const buf = Buffer.alloc(44 + N * 4);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * k)) * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * k)) * 32767), 46 + i * 4);
  }
  fs.writeFileSync(out, buf);
}

function addThump(L, R, at, f0, f1, tau, gain) {
  const s = Math.floor(at * SR), n = Math.floor(tau * 6 * SR);
  let ph = 0;
  for (let j = 0; j < n && s + j < L.length; j++) {
    const t = j / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t / (tau * 0.6));
    ph += 2 * Math.PI * f / SR;
    const atk = Math.min(1, t / 0.004);
    const v = gain * atk * Math.exp(-t / tau) * Math.sin(ph);
    if (s + j >= 0) { L[s + j] += v; R[s + j] += v; }
  }
}

function thud(L, R, at, g, noise) {
  // body: a pitch-dropping sine; skin: low-passed noise; slap: a very short bright click
  addThump(L, R, at, 160, 58, 0.12, 0.9 * g);
  const s = Math.floor(at * SR), n = Math.floor(0.25 * SR);
  let lp = 0, hpPrev = 0, hp = 0;
  for (let j = 0; j < n && s + j < L.length; j++) {
    const t = j / SR, x = noise();
    lp += 0.12 * (x - lp);
    hp = 0.6 * (hp + x - hpPrev); hpPrev = x;
    const v = g * (0.55 * lp * Math.exp(-t / 0.035) + 0.22 * hp * Math.exp(-t / 0.008));
    if (s + j >= 0) { L[s + j] += v; R[s + j] += v * 0.96; }
  }
}

function ticks(L, R, at, count, gap, g, noise) {
  for (let c = 0; c < count; c++) {
    const s = Math.floor((at + c * gap + (c % 3 === 0 ? 0.002 : 0)) * SR), n = Math.floor(0.012 * SR);
    let hpPrev = 0, hp = 0;
    const pan = 0.5 + 0.12 * Math.sin(c);
    for (let j = 0; j < n && s + j < L.length; j++) {
      const t = j / SR, x = noise();
      hp = 0.7 * (hp + x - hpPrev); hpPrev = x;
      const v = g * (0.7 * hp * Math.exp(-t / 0.0018) + 0.35 * Math.sin(2 * Math.PI * 2900 * t) * Math.exp(-t / 0.003));
      if (s + j >= 0) { L[s + j] += v * (1.1 - pan); R[s + j] += v * (0.1 + pan); }
    }
  }
}
