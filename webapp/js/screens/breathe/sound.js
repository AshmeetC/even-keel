// BREATHE pacer sound, copied from proto/sound/pacer-sound.js (GRAFT_PLAN.md, graft C); changes: start(phase) starts mid-breath; the swell peaks at 40% of the breath (4 s in, 6 s out at 6 a minute, like the phone).
// pacer-sound.js — Synthesised breathing pacer & verdict audio using only the Web Audio API.
// Zero audio files, zero downloads. Tuned for small laptop speakers in a noisy room at low volume.
//
// Exports:
//   createPacerSound(audioContext, options?)
//     -> { setRate(bpm), start(), stop(), setVolume(0..1), mark(kind),
//          setPreset(id), getPreset(), getPresets(), getState(), getAnalyser(), dispose() }
import { INHALE, breathPos } from "./engine.js";

const PRESETS = [
  {
    id: "warm-tide",
    name: "Warm Tide",
    ship: true,
    short: "Harmonic sine fourth (D4 to G4) with soft filtered air",
    bandHz: [293.66, 920],
    summary: "Blends a D4 to G4 sine swell with faint pink-noise breath air. Reads clearly through room noise at low laptop volume without sounding clinical.",
  },
  {
    id: "surf-hush",
    name: "Surf Hush",
    ship: false,
    short: "Dual-bandpass pink noise swell, no musical pitch",
    bandHz: [330, 1820],
    summary: "Non-tonal surf-like swell shaped from generated pink noise. Natural on headphones in a quiet room, but masks easily against HVAC and crowd chatter.",
  },
  {
    id: "wood-flute",
    name: "Wood & Glass",
    ship: false,
    short: "Filtered triangle third (D4 to F#4) with fifth bloom",
    bandHz: [293.66, 1420],
    summary: "Mellow wooden-flute tone with a quiet fifth harmonic near peak inhale. Cuts through loud rooms, though slightly more musical than neutral over three minutes.",
  },
];

const PRESET_IDS = new Set(PRESETS.map(p => p.id));

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const frac = v => ((v % 1) + 1) % 1;

/** Perceptual loudness curve so 10% to 50% stays genuinely quiet on laptop speakers. */
export function perceptualGain(vol) {
  const v = clamp(Number(vol) || 0, 0, 1);
  if (v <= 0.0001) return 0;
  return Math.pow(v, 1.8) * 0.55;
}

/** Raised-cosine breath contour: 0 at start of inhale (ph = 0), 1 at peak (ph = INHALE, 0.4: 4 s in, 6 s out like the phone), 0 at end of exhale (ph = 1). */
export function breathSwell(phase) {
  return 0.5 * (1 - Math.cos(2 * Math.PI * breathPos(phase)));
}

/** Click-free AudioParam interruption anchored explicitly at time t so linearRampToValueAtTime never slopes from an older event. */
function anchorParam(param, t, exactValue) {
  param.cancelScheduledValues(t);
  param.setValueAtTime(exactValue, t);
}

/**
 * Generates a truly seamless 4-second stereo-decorrelated pink noise AudioBuffer
 * using Paul Kellet's 7-stage filter, DC removal, and an equal-power loop crossfade
 * from an extra tail segment into the start of the buffer (zero loop seam).
 */
function createPinkNoiseBuffer(ctx, durationS = 4) {
  const sr = ctx.sampleRate || 44100;
  const len = Math.max(1, Math.floor(sr * durationS));
  const fadeSamples = Math.min(Math.floor(len / 4), Math.floor(sr * 0.08));
  const totalLen = len + fadeSamples;
  const channels = Math.min(2, ctx.destination?.maxChannelCount || 2);
  const buf = ctx.createBuffer(channels, len, sr);

  for (let ch = 0; ch < channels; ch++) {
    const raw = new Float32Array(totalLen);
    // Deterministic xorshift32 per channel for decorrelated, reproducible stereo air
    let seed = ch === 0 ? 0x18e7e411 : 0x5c3a9b27;
    const rand = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return ((seed >>> 0) / 4294967296) * 2 - 1;
    };

    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let w = 0; w < 512; w++) {
      const white = rand();
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      b6 = white * 0.115926;
    }

    let sum = 0;
    for (let i = 0; i < totalLen; i++) {
      const white = rand();
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const sample = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
      raw[i] = sample;
      sum += sample;
    }

    // Remove DC offset and normalize to -1.4 dBFS headroom
    const mean = sum / totalLen;
    let peak = 0;
    for (let i = 0; i < totalLen; i++) {
      raw[i] -= mean;
      const a = Math.abs(raw[i]);
      if (a > peak) peak = a;
    }
    const norm = peak > 0 ? 0.85 / peak : 1;
    for (let i = 0; i < totalLen; i++) raw[i] *= norm;

    const out = buf.getChannelData(ch);
    out.set(raw.subarray(0, len));
    // Equal-power crossfade of the post-end continuation [len..len+fadeSamples) into [0..fadeSamples)
    for (let i = 0; i < fadeSamples; i++) {
      const a = i / fadeSamples;
      const wStart = Math.sin(0.5 * Math.PI * a);
      const wTail = Math.cos(0.5 * Math.PI * a);
      out[i] = raw[i] * wStart + raw[len + i] * wTail;
    }
  }
  return buf;
}

/** Normalises mark kind aliases into "window" | "following" | "not_following". */
function normalizeMark(kind) {
  const k = String(kind || "").toLowerCase().trim();
  if (k === "window" || k === "tick" || k === "30s" || k === "window_pass" || k === "step") return "window";
  if (k === "following" || k === "pass" || k === "yes" || k === "locked" || k === "verdict_following") return "following";
  if (
    k === "not_following" || k === "not-following" || k === "fail" || k === "failure" ||
    k === "miss" || k === "no" || k === "neutral" || k === "verdict_not_following"
  ) {
    return "not_following";
  }
  return "not_following";
}

/**
 * Create a browser-synthesised breathing pacer sound engine bound to a Web Audio AudioContext.
 * Does NOT call ctx.resume() or emit audio until start() or mark() is called from a user gesture.
 */
export function createPacerSound(audioContext, options = {}) {
  if (!audioContext || typeof audioContext.createGain !== "function") {
    throw new TypeError("createPacerSound requires a valid Web Audio AudioContext.");
  }

  const ctx = audioContext;
  const isOffline = typeof ctx.startRendering === "function";

  let rate = clamp(Number(options.rate) || 6, 3, 20);
  let volume = clamp(options.volume === undefined ? 0.45 : Number(options.volume), 0, 1);
  let preset = PRESET_IDS.has(options.preset) ? options.preset : "warm-tide";

  let running = false;
  let disposed = false;
  let runToken = 0;

  // Phase clock anchored to ctx.currentTime so breath timing never drifts
  let anchorTime = 0;
  let anchorPhase = 0;
  let startedAt = 0;

  // Lookahead scheduler state
  const STEP_S = 0.04;
  const LOOKAHEAD_S = 0.14;
  let schedulerId = 0;
  let scheduledUntil = 0;

  // Speaker-safe master bus:
  //   breathBus + markBus -> masterGain -> speakerHPF (170 Hz) -> speakerLPF (3600 Hz) -> limiter -> analyser -> destination
  const breathBus = ctx.createGain();
  breathBus.gain.setValueAtTime(1.0, ctx.currentTime);

  const markBus = ctx.createGain();
  markBus.gain.setValueAtTime(1.0, ctx.currentTime);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(perceptualGain(volume), ctx.currentTime);

  const speakerHPF = ctx.createBiquadFilter();
  speakerHPF.type = "highpass";
  speakerHPF.frequency.setValueAtTime(170, ctx.currentTime);
  speakerHPF.Q.setValueAtTime(0.7, ctx.currentTime);

  const speakerLPF = ctx.createBiquadFilter();
  speakerLPF.type = "lowpass";
  speakerLPF.frequency.setValueAtTime(3600, ctx.currentTime);
  speakerLPF.Q.setValueAtTime(0.7, ctx.currentTime);

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.setValueAtTime(-12, ctx.currentTime);
  limiter.knee.setValueAtTime(18, ctx.currentTime);
  limiter.ratio.setValueAtTime(6, ctx.currentTime);
  limiter.attack.setValueAtTime(0.006, ctx.currentTime);
  limiter.release.setValueAtTime(0.14, ctx.currentTime);

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.82;

  breathBus.connect(masterGain);
  markBus.connect(masterGain);
  masterGain.connect(speakerHPF);
  speakerHPF.connect(speakerLPF);
  speakerLPF.connect(limiter);
  limiter.connect(analyser);
  analyser.connect(ctx.destination);

  // Lazy pink noise buffer shared by breath presets and window tick impulse
  let pinkBuffer = null;
  function getPinkBuffer() {
    if (!pinkBuffer) pinkBuffer = createPinkNoiseBuffer(ctx, 4);
    return pinkBuffer;
  }

  let rig = null;

  function phaseAt(audioTime) {
    if (!running) return anchorPhase;
    const dt = Math.max(0, audioTime - anchorTime);
    return frac(anchorPhase + (dt * rate) / 60);
  }

  /** Build the continuous Web Audio graph for the chosen timbre preset. */
  function buildBreathRig(presetId, startTime) {
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, startTime);
    out.gain.linearRampToValueAtTime(1.0, startTime + 0.38);
    out.connect(breathBus);

    const stopNodes = [];
    const allNodes = [out];
    const track = (node, isSource = false) => {
      allNodes.push(node);
      if (isSource) stopNodes.push(node);
      return node;
    };

    if (presetId === "warm-tide") {
      const osc1 = track(ctx.createOscillator(), true);
      const osc2 = track(ctx.createOscillator(), true);
      const osc3 = track(ctx.createOscillator(), true);
      osc1.type = "sine";
      osc2.type = "sine";
      osc3.type = "sine";

      const g1 = track(ctx.createGain());
      const g2 = track(ctx.createGain());
      const g3 = track(ctx.createGain());
      const toneLPF = track(ctx.createBiquadFilter());
      toneLPF.type = "lowpass";
      toneLPF.Q.setValueAtTime(0.65, startTime);

      const toneGain = track(ctx.createGain());

      osc1.connect(g1).connect(toneLPF);
      osc2.connect(g2).connect(toneLPF);
      osc3.connect(g3).connect(toneLPF);
      toneLPF.connect(toneGain).connect(out);

      const noise = track(ctx.createBufferSource(), true);
      noise.buffer = getPinkBuffer();
      noise.loop = true;

      const airBP = track(ctx.createBiquadFilter());
      airBP.type = "bandpass";
      airBP.Q.setValueAtTime(1.6, startTime);

      const airGain = track(ctx.createGain());
      noise.connect(airBP).connect(airGain).connect(out);

      g1.gain.setValueAtTime(0.76, startTime);
      g2.gain.setValueAtTime(0.16, startTime);
      g3.gain.setValueAtTime(0.03, startTime);

      const calc = (ph) => {
        const s = breathSwell(ph);
        const vel = Math.sin(2 * Math.PI * breathPos(ph));
        const f0 = 293.66 + (392.0 - 293.66) * s; // D4 -> G4
        return {
          f0,
          lpfHz: 700 + 680 * s + 160 * vel,
          h3: 0.014 + 0.032 * s + 0.024 * Math.max(0, vel),
          amp: 0.06 + 0.56 * Math.pow(s, 0.85) + 0.05 * Math.max(0, vel),
          airHz: 410 + 480 * s + 75 * vel,
          airAmp: 0.012 + 0.095 * Math.pow(s, 1.05) + 0.024 * Math.max(0, vel),
        };
      };

      const apply = (t, ph, instant) => {
        const v = calc(ph);
        if (instant) {
          osc1.frequency.setValueAtTime(v.f0, t);
          osc2.frequency.setValueAtTime(v.f0 * 2, t);
          osc3.frequency.setValueAtTime(v.f0 * 3, t);
          g3.gain.setValueAtTime(v.h3, t);
          toneLPF.frequency.setValueAtTime(v.lpfHz, t);
          toneGain.gain.setValueAtTime(v.amp, t);
          airBP.frequency.setValueAtTime(v.airHz, t);
          airGain.gain.setValueAtTime(v.airAmp, t);
        } else {
          osc1.frequency.linearRampToValueAtTime(v.f0, t);
          osc2.frequency.linearRampToValueAtTime(v.f0 * 2, t);
          osc3.frequency.linearRampToValueAtTime(v.f0 * 3, t);
          g3.gain.linearRampToValueAtTime(v.h3, t);
          toneLPF.frequency.linearRampToValueAtTime(v.lpfHz, t);
          toneGain.gain.linearRampToValueAtTime(v.amp, t);
          airBP.frequency.linearRampToValueAtTime(v.airHz, t);
          airGain.gain.linearRampToValueAtTime(v.airAmp, t);
        }
      };

      const cancel = (t, ph) => {
        const v = calc(ph);
        anchorParam(osc1.frequency, t, v.f0);
        anchorParam(osc2.frequency, t, v.f0 * 2);
        anchorParam(osc3.frequency, t, v.f0 * 3);
        anchorParam(g3.gain, t, v.h3);
        anchorParam(toneLPF.frequency, t, v.lpfHz);
        anchorParam(toneGain.gain, t, v.amp);
        anchorParam(airBP.frequency, t, v.airHz);
        anchorParam(airGain.gain, t, v.airAmp);
      };

      apply(startTime, phaseAt(startTime), true);
      osc1.start(startTime);
      osc2.start(startTime);
      osc3.start(startTime);
      noise.start(startTime);

      return { id: presetId, out, startTime, fadeEnd: startTime + 0.38, stopNodes, allNodes, apply, cancel };
    }

    if (presetId === "surf-hush") {
      const noise = track(ctx.createBufferSource(), true);
      noise.buffer = getPinkBuffer();
      noise.loop = true;

      const bodyBP = track(ctx.createBiquadFilter());
      bodyBP.type = "bandpass";
      bodyBP.Q.setValueAtTime(1.85, startTime);
      const bodyGain = track(ctx.createGain());

      const shimmerBP = track(ctx.createBiquadFilter());
      shimmerBP.type = "bandpass";
      shimmerBP.Q.setValueAtTime(2.5, startTime);
      const shimmerGain = track(ctx.createGain());

      const warmPeak = track(ctx.createBiquadFilter());
      warmPeak.type = "peaking";
      warmPeak.frequency.setValueAtTime(440, startTime);
      warmPeak.Q.setValueAtTime(2.2, startTime);
      warmPeak.gain.setValueAtTime(3.0, startTime);

      // Bandpass filtering removes ~85% of broadband pink-noise power; +12.5 dB makeup matches Warm Tide RMS
      const makeup = track(ctx.createGain());
      makeup.gain.setValueAtTime(4.2, startTime);

      noise.connect(bodyBP).connect(bodyGain).connect(warmPeak);
      noise.connect(shimmerBP).connect(shimmerGain).connect(warmPeak);
      warmPeak.connect(makeup).connect(out);

      const calc = (ph) => {
        const s = breathSwell(ph);
        const vel = Math.sin(2 * Math.PI * breathPos(ph));
        return {
          bodyHz: 330 + 440 * s + 55 * vel,
          shimmerHz: 860 + 960 * s + 130 * vel,
          bAmp: 0.08 + 0.72 * Math.pow(s, 0.9) + 0.07 * Math.max(0, vel),
          sAmp: 0.01 + 0.21 * Math.pow(s, 1.3) + 0.06 * Math.max(0, vel),
        };
      };

      const apply = (t, ph, instant) => {
        const v = calc(ph);
        if (instant) {
          bodyBP.frequency.setValueAtTime(v.bodyHz, t);
          shimmerBP.frequency.setValueAtTime(v.shimmerHz, t);
          bodyGain.gain.setValueAtTime(v.bAmp, t);
          shimmerGain.gain.setValueAtTime(v.sAmp, t);
        } else {
          bodyBP.frequency.linearRampToValueAtTime(v.bodyHz, t);
          shimmerBP.frequency.linearRampToValueAtTime(v.shimmerHz, t);
          bodyGain.gain.linearRampToValueAtTime(v.bAmp, t);
          shimmerGain.gain.linearRampToValueAtTime(v.sAmp, t);
        }
      };

      const cancel = (t, ph) => {
        const v = calc(ph);
        anchorParam(bodyBP.frequency, t, v.bodyHz);
        anchorParam(shimmerBP.frequency, t, v.shimmerHz);
        anchorParam(bodyGain.gain, t, v.bAmp);
        anchorParam(shimmerGain.gain, t, v.sAmp);
      };

      apply(startTime, phaseAt(startTime), true);
      noise.start(startTime);

      return { id: presetId, out, startTime, fadeEnd: startTime + 0.38, stopNodes, allNodes, apply, cancel };
    }

    // Preset 3: "wood-flute" — Filtered triangle third (D4 to F#4) + quiet fifth companion (A4 to C#5) + gentle vibrato
    const mainOsc = track(ctx.createOscillator(), true);
    mainOsc.type = "triangle";

    const fifthOsc = track(ctx.createOscillator(), true);
    fifthOsc.type = "sine";

    const lfo = track(ctx.createOscillator(), true);
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(3.6, startTime);
    const lfoGain = track(ctx.createGain());
    lfoGain.gain.setValueAtTime(0.45, startTime); // ~±2.6 cents gentle organic breath motion
    lfo.connect(lfoGain);
    lfoGain.connect(mainOsc.frequency);

    const fluteLPF = track(ctx.createBiquadFilter());
    fluteLPF.type = "lowpass";
    fluteLPF.Q.setValueAtTime(0.9, startTime);

    const mainGain = track(ctx.createGain());
    const fifthGain = track(ctx.createGain());

    mainOsc.connect(fluteLPF).connect(mainGain).connect(out);
    fifthOsc.connect(fifthGain).connect(out);

    const calc = (ph) => {
      const s = breathSwell(ph);
      const vel = Math.sin(2 * Math.PI * breathPos(ph));
      // D4 (293.66 Hz) -> F#4 (369.99 Hz); companion fifth A4 (440.00 Hz) -> C#5 (554.37 Hz)
      const f0 = 293.66 + (369.99 - 293.66) * s;
      return {
        f0,
        f5: f0 * 1.4983,
        cutoff: 540 + 880 * s + 110 * vel,
        mAmp: 0.06 + 0.50 * Math.pow(s, 0.85) + 0.05 * Math.max(0, vel),
        fAmp: 0.008 + 0.11 * Math.pow(s, 1.5) + 0.028 * Math.max(0, vel),
      };
    };

    const apply = (t, ph, instant) => {
      const v = calc(ph);
      if (instant) {
        mainOsc.frequency.setValueAtTime(v.f0, t);
        fifthOsc.frequency.setValueAtTime(v.f5, t);
        fluteLPF.frequency.setValueAtTime(v.cutoff, t);
        mainGain.gain.setValueAtTime(v.mAmp, t);
        fifthGain.gain.setValueAtTime(v.fAmp, t);
      } else {
        mainOsc.frequency.linearRampToValueAtTime(v.f0, t);
        fifthOsc.frequency.linearRampToValueAtTime(v.f5, t);
        fluteLPF.frequency.linearRampToValueAtTime(v.cutoff, t);
        mainGain.gain.linearRampToValueAtTime(v.mAmp, t);
        fifthGain.gain.linearRampToValueAtTime(v.fAmp, t);
      }
    };

    const cancel = (t, ph) => {
      const v = calc(ph);
      anchorParam(mainOsc.frequency, t, v.f0);
      anchorParam(fifthOsc.frequency, t, v.f5);
      anchorParam(fluteLPF.frequency, t, v.cutoff);
      anchorParam(mainGain.gain, t, v.mAmp);
      anchorParam(fifthGain.gain, t, v.fAmp);
    };

    apply(startTime, phaseAt(startTime), true);
    mainOsc.start(startTime);
    fifthOsc.start(startTime);
    lfo.start(startTime);

    return { id: presetId, out, startTime, fadeEnd: startTime + 0.38, stopNodes, allNodes, apply, cancel };
  }

  /** Smoothly fade out and release a breath voice rig with zero pops or leaked nodes. */
  function releaseRig(targetRig, fadeS = 0.28, atTime = ctx.currentTime) {
    if (!targetRig) return;
    try {
      const curOut = atTime >= targetRig.fadeEnd
        ? 1.0
        : Math.max(0.0001, 0.0001 + (1 - 0.0001) * Math.max(0, (atTime - targetRig.startTime) / 0.38));
      anchorParam(targetRig.out.gain, atTime, curOut);
      targetRig.out.gain.linearRampToValueAtTime(0.0001, atTime + fadeS);
      targetRig.out.gain.setValueAtTime(0, atTime + fadeS + 0.01);
    } catch { /* ignore if context already closed */ }

    const stopAt = atTime + fadeS + 0.03;
    for (const src of targetRig.stopNodes) {
      try { src.stop(stopAt); } catch { /* already stopped */ }
    }
    if (!isOffline) {
      setTimeout(() => {
        for (const n of targetRig.allNodes) {
          try { n.disconnect(); } catch { /* ignore */ }
        }
      }, Math.ceil((fadeS + 0.12) * 1000));
    }
  }

  /** Lookahead scheduler: queues smooth 40 ms linear ramps ahead of ctx.currentTime. */
  function pumpSchedule(horizonOverride) {
    if (!running || !rig || disposed) return;
    const now = ctx.currentTime;
    if (scheduledUntil < now) scheduledUntil = now;
    const horizon = horizonOverride !== undefined ? horizonOverride : now + LOOKAHEAD_S;
    while (scheduledUntil < horizon) {
      scheduledUntil += STEP_S;
      rig.apply(scheduledUntil, phaseAt(scheduledUntil), false);
    }
  }

  /** Gently dip breathBus during verdict cues so chords land cleanly without mud or pumping. */
  function duckBreath(t0, holdS, recoverS) {
    if (!running) return;
    try {
      anchorParam(breathBus.gain, t0, 1.0);
      breathBus.gain.linearRampToValueAtTime(0.67, t0 + 0.09);
      breathBus.gain.setValueAtTime(0.67, t0 + 0.09 + holdS);
      breathBus.gain.linearRampToValueAtTime(1.0, t0 + 0.09 + holdS + recoverS);
    } catch { /* ignore */ }
  }

  /** Schedule one-shot event marks cleanly on ctx.currentTime. */
  function playMarkNow(kind, atTime) {
    if (disposed || ctx.state === "closed") return;
    const t0 = atTime !== undefined ? atTime : ctx.currentTime + 0.015;

    if (kind === "window") {
      // Quiet, satisfying woody escapement tick when a 30-second window passes
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, t0);
      osc.frequency.exponentialRampToValueAtTime(659.25, t0 + 0.016);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.30, t0 + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.095);

      osc.connect(env).connect(markBus);
      osc.start(t0);
      osc.stop(t0 + 0.11);

      const click = ctx.createBufferSource();
      click.buffer = getPinkBuffer();
      const clickBP = ctx.createBiquadFilter();
      clickBP.type = "bandpass";
      clickBP.frequency.setValueAtTime(1850, t0);
      clickBP.Q.setValueAtTime(3.2, t0);

      const clickEnv = ctx.createGain();
      clickEnv.gain.setValueAtTime(0.0001, t0);
      clickEnv.gain.linearRampToValueAtTime(0.13, t0 + 0.002);
      clickEnv.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.018);

      click.connect(clickBP).connect(clickEnv).connect(markBus);
      click.start(t0);
      click.stop(t0 + 0.025);

      osc.onended = () => {
        try { osc.disconnect(); env.disconnect(); click.disconnect(); clickBP.disconnect(); clickEnv.disconnect(); } catch {}
      };
      return;
    }

    if (kind === "following") {
      duckBreath(t0, 0.55, 1.2);
      // Warm Dadd9 rolled chord (D4, A4, E5, F#5) — resolves directly out of Warm Tide's D4 root
      const notes = [
        { f: 293.66, delay: 0.000, gain: 0.23 },
        { f: 440.00, delay: 0.048, gain: 0.19 },
        { f: 659.25, delay: 0.098, gain: 0.14 },
        { f: 739.99, delay: 0.148, gain: 0.12 },
      ];
      const chordLPF = ctx.createBiquadFilter();
      chordLPF.type = "lowpass";
      chordLPF.frequency.setValueAtTime(2100, t0);
      chordLPF.frequency.exponentialRampToValueAtTime(900, t0 + 1.8);
      chordLPF.Q.setValueAtTime(0.7, t0);
      chordLPF.connect(markBus);

      const cleanups = [chordLPF];
      let lastOsc = null;
      for (const n of notes) {
        const nt = t0 + n.delay;
        const o1 = ctx.createOscillator();
        const o2 = ctx.createOscillator();
        o1.type = "sine";
        o2.type = "sine";
        o1.frequency.setValueAtTime(n.f, nt);
        o2.frequency.setValueAtTime(n.f * 2, nt);

        const g2 = ctx.createGain();
        g2.gain.setValueAtTime(0.16, nt);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, nt);
        env.gain.linearRampToValueAtTime(n.gain, nt + 0.04);
        env.gain.exponentialRampToValueAtTime(0.0001, nt + 1.85);

        o1.connect(env);
        o2.connect(g2).connect(env);
        env.connect(chordLPF);

        o1.start(nt);
        o2.start(nt);
        o1.stop(nt + 1.92);
        o2.stop(nt + 1.92);
        cleanups.push(o1, o2, g2, env);
        lastOsc = o1;
      }
      if (lastOsc) {
        lastOsc.onended = () => {
          for (const node of cleanups) { try { node.disconnect(); } catch {} }
        };
      }
      return;
    }

    // "not_following": soft, dignified neutral tone on home pitch D4 — no buzzer, no sad drop
    duckBreath(t0, 0.25, 0.55);
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = "sine";
    o2.type = "sine";
    o1.frequency.setValueAtTime(293.66, t0);
    o2.frequency.setValueAtTime(587.33, t0);

    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.10, t0);

    const lpf = ctx.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.setValueAtTime(920, t0);
    lpf.Q.setValueAtTime(0.7, t0);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(0.19, t0 + 0.045);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.68);

    o1.connect(lpf);
    o2.connect(g2).connect(lpf);
    lpf.connect(env).connect(markBus);

    o1.start(t0);
    o2.start(t0);
    o1.stop(t0 + 0.74);
    o2.stop(t0 + 0.74);
    o1.onended = () => {
      try { o1.disconnect(); o2.disconnect(); g2.disconnect(); lpf.disconnect(); env.disconnect(); } catch {}
    };
  }

  /** Ensure context is resumed (only ever called inside start() or mark(), after a user gesture). */
  function ensureResumed(onReady) {
    if (isOffline || ctx.state === "running") {
      onReady();
      return;
    }
    if (ctx.state === "closed") return;
    try {
      const p = ctx.resume();
      if (p && typeof p.then === "function") {
        p.then(() => { if (!disposed) onReady(); }, () => { /* autoplay blocked without gesture */ });
      } else {
        onReady();
      }
    } catch { /* ignore */ }
  }

  // ---- Public API ----

  function setRate(bpm) {
    const raw = Number(bpm);
    if (!Number.isFinite(raw) || raw <= 0) return;
    const next = clamp(raw, 3, 20);
    if (next === rate) return;
    const now = ctx.currentTime;
    if (running) {
      const phNow = phaseAt(now);
      anchorPhase = phNow;
      anchorTime = now;
      scheduledUntil = now;
      rate = next;
      if (rig && rig.cancel) rig.cancel(now, phNow);
      pumpSchedule(isOffline ? ctx.length / ctx.sampleRate : undefined);
    } else {
      rate = next;
    }
  }

  // BREATHE: start(phase) begins mid-breath, in phase with the disc (same contour as the disc, 40% in, 60% out).
  function start(phase0) {
    if (disposed || running) return;
    running = true;
    const token = ++runToken;
    const asked = performance.now();
    ensureResumed(() => {
      if (!running || disposed || token !== runToken) return;
      const now = ctx.currentTime;
      anchorTime = now;
      // the context may take a moment to resume: move the phase on by that delay so the tone stays on the disc
      anchorPhase = Number.isFinite(phase0) ? frac(phase0 + ((performance.now() - asked) / 1000) * rate / 60) : 0;
      startedAt = now;
      scheduledUntil = now;
      breathBus.gain.setValueAtTime(1.0, now);
      rig = buildBreathRig(preset, now);
      if (isOffline) {
        pumpSchedule(ctx.length / ctx.sampleRate);
      } else {
        pumpSchedule();
        if (schedulerId) clearInterval(schedulerId);
        schedulerId = setInterval(() => pumpSchedule(), 35);
      }
    });
  }

  function stop(atTime) {
    runToken++;
    if (!running && !rig) return;
    const t = atTime !== undefined ? atTime : ctx.currentTime;
    if (running) anchorPhase = phaseAt(t);
    running = false;
    if (schedulerId) {
      clearInterval(schedulerId);
      schedulerId = 0;
    }
    if (rig) {
      releaseRig(rig, 0.28, t);
      rig = null;
    }
  }

  function setVolume(level) {
    const raw = Number(level);
    volume = clamp(Number.isFinite(raw) ? raw : 0, 0, 1);
    const now = ctx.currentTime;
    const target = perceptualGain(volume);
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(target, now, 0.035);
  }

  function mark(kind, atTime) {
    if (disposed) return;
    const norm = normalizeMark(kind);
    ensureResumed(() => playMarkNow(norm, atTime));
  }

  function setPreset(id) {
    if (!PRESET_IDS.has(id) || id === preset) return;
    preset = id;
    if (running && rig && !disposed) {
      const now = ctx.currentTime;
      const oldRig = rig;
      releaseRig(oldRig, 0.34, now);
      scheduledUntil = now;
      rig = buildBreathRig(preset, now);
      pumpSchedule(isOffline ? ctx.length / ctx.sampleRate : undefined);
    }
  }

  function getState() {
    const ph = running ? phaseAt(ctx.currentTime) : anchorPhase;
    return {
      running,
      rate,
      volume,
      preset,
      phase: ph,
      inhale: ph < INHALE,
      swell: breathSwell(ph),
      elapsedS: running ? Math.max(0, ctx.currentTime - startedAt) : 0,
      contextState: ctx.state,
    };
  }

  function dispose() {
    stop();
    disposed = true;
    try {
      breathBus.disconnect();
      markBus.disconnect();
      masterGain.disconnect();
      speakerHPF.disconnect();
      speakerLPF.disconnect();
      limiter.disconnect();
      analyser.disconnect();
    } catch {}
  }

  return {
    setRate,
    start,
    stop,
    setVolume,
    mark,
    setPreset,
    getPreset: () => preset,
    getPresets: () => PRESETS.map(p => ({ ...p, bandHz: [...p.bandHz] })),
    getState,
    getAnalyser: () => analyser,
    dispose,
  };
}

export { PRESETS };
export default createPacerSound;
