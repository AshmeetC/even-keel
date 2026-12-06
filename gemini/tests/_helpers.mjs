// Shared seeded PRNG, synthetic signal generators, and hostile input corpora for sb fuzz & invariant tests.
// Zero external dependencies; Node ESM only.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randn(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

export function randInt(rng, lo, hi) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

export function shuffle(rng, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
  }
  return out;
}

// Generate a self-consistent synthetic RR interval series (ms) modulated by a breathing sinusoid.
// Beats occur at t_k where t_{k+1} = t_k + RR(t_k)/1000, matching physical RSA sampling.
export function synthBreathRR({
  breathBpm = 12,
  meanRrMs = 850,
  ampMs = 45,
  durationS = 45,
  phase = 0,
  noiseSdMs = 0,
  driftMsPerMin = 0,
  rng = null,
} = {}) {
  const f = breathBpm / 60;
  const rr = [];
  let t = 0;
  while (t < durationS) {
    const drift = (driftMsPerMin / 60) * t;
    const noise = noiseSdMs > 0 && rng ? noiseSdMs * randn(rng) : 0;
    const val = Math.max(300, meanRrMs + drift + ampMs * Math.sin(2 * Math.PI * f * t + phase) + noise);
    rr.push(val);
    t += val / 1000;
  }
  return rr;
}

// Generate a realistic resting or active RR burst (45s default) with RSA + low-freq drift + noise + occasional ectopics.
export function randomRealisticRR(rng, { durationS = 45, artifactProb = 0.02 } = {}) {
  const meanRrMs = 500 + rng() * 650; // ~52 to 120 bpm
  const breathBpm = 5 + rng() * 18;
  const ampMs = 5 + rng() * 70;
  const noiseSdMs = 2 + rng() * 25;
  const phase = rng() * 2 * Math.PI;
  const driftMsPerMin = (rng() - 0.5) * 40;
  const rr = synthBreathRR({ breathBpm, meanRrMs, ampMs, durationS, phase, noiseSdMs, driftMsPerMin, rng });
  if (artifactProb > 0) {
    for (let i = 0; i < rr.length; i++) {
      if (rng() < artifactProb) {
        const kind = rng();
        if (kind < 0.4) rr[i] *= 1.8 + rng(); // missed beat
        else if (kind < 0.8) rr[i] *= 0.4 + rng() * 0.2; // premature beat
        else rr[i] = 100 + rng() * 150; // glitch
      }
    }
  }
  return rr;
}

// Generate an AF-like irregular RR series (large beat-to-beat uncorrelated jitter).
export function randomIrregularRR(rng, { n = 55, meanRrMs = 780, sdMs = 150 } = {}) {
  const rr = [];
  for (let i = 0; i < n; i++) {
    rr.push(Math.min(1800, Math.max(320, meanRrMs + sdMs * randn(rng))));
  }
  return rr;
}

// Hostile interval series covering every pathological category requested.
export function buildHostileSeries(rng) {
  const cases = [
    { name: "empty", rr: [] },
    { name: "one_normal", rr: [800] },
    { name: "one_zero", rr: [0] },
    { name: "one_neg", rr: [-800] },
    { name: "one_nan", rr: [NaN] },
    { name: "one_inf", rr: [Infinity] },
    { name: "one_ninf", rr: [-Infinity] },
    { name: "one_huge", rr: [1e308] },
    { name: "one_string_num", rr: ["800"] },
    { name: "one_string_bad", rr: ["abc"] },
    { name: "two_normal", rr: [800, 810] },
    { name: "two_zeros", rr: [0, 0] },
    { name: "two_neg_pos_zero_med", rr: [-800, 800] },
    { name: "two_huge", rr: [1e308, 1e308] },
    { name: "five_normal", rr: [800, 810, 790, 820, 780] },
    { name: "six_normal", rr: [800, 810, 790, 820, 780, 805] },
    { name: "constant_800_x60", rr: new Array(60).fill(800) },
    { name: "constant_0_x60", rr: new Array(60).fill(0) },
    { name: "constant_neg800_x60", rr: new Array(60).fill(-800) },
    { name: "constant_nan_x60", rr: new Array(60).fill(NaN) },
    { name: "constant_inf_x60", rr: new Array(60).fill(Infinity) },
    { name: "constant_ninf_x60", rr: new Array(60).fill(-Infinity) },
    { name: "constant_1e308_x60", rr: new Array(60).fill(1e308) },
    { name: "constant_1e155_x60", rr: new Array(60).fill(1e155) },
    { name: "constant_1e-300_x60", rr: new Array(60).fill(1e-300) },
    { name: "alternating_700_900_x60", rr: Array.from({ length: 60 }, (_, i) => (i % 2 ? 900 : 700)) },
    { name: "alternating_400_1600_x60", rr: Array.from({ length: 60 }, (_, i) => (i % 2 ? 1600 : 400)) },
    { name: "alternating_neg_pos_x60", rr: Array.from({ length: 60 }, (_, i) => (i % 2 ? 800 : -800)) },
    { name: "alternating_0_800_x60", rr: Array.from({ length: 60 }, (_, i) => (i % 2 ? 800 : 0)) },
    { name: "alternating_inf_ninf_x60", rr: Array.from({ length: 60 }, (_, i) => (i % 2 ? Infinity : -Infinity)) },
    { name: "alternating_huge_x60", rr: Array.from({ length: 60 }, (_, i) => (i % 2 ? 1e308 : 5e307)) },
    { name: "alternating_1e155_x60", rr: Array.from({ length: 60 }, (_, i) => (i % 2 ? 1e155 : 1.1e155)) },
    { name: "single_nan_at_start", rr: [NaN, ...synthBreathRR({ durationS: 45 })] },
    { name: "single_nan_in_middle", rr: (() => { const a = synthBreathRR({ durationS: 45 }); a[20] = NaN; return a; })() },
    { name: "single_nan_at_end", rr: [...synthBreathRR({ durationS: 45 }), NaN] },
    { name: "single_inf_at_start", rr: [Infinity, ...synthBreathRR({ durationS: 45 })] },
    { name: "single_inf_in_middle", rr: (() => { const a = synthBreathRR({ durationS: 45 }); a[20] = Infinity; return a; })() },
    { name: "single_ninf_in_middle", rr: (() => { const a = synthBreathRR({ durationS: 45 }); a[20] = -Infinity; return a; })() },
    { name: "single_huge_1e12_in_middle", rr: (() => { const a = synthBreathRR({ durationS: 45 }); a[20] = 1e12; return a; })() },
    { name: "single_huge_1e7_in_middle", rr: (() => { const a = synthBreathRR({ durationS: 45 }); a[20] = 1e7; return a; })() },
    { name: "single_neg_large_in_middle", rr: (() => { const a = synthBreathRR({ durationS: 45 }); a[20] = -50000; return a; })() },
    { name: "single_neg_small_in_middle", rr: (() => { const a = synthBreathRR({ durationS: 45 }); a[20] = -1000; return a; })() },
    { name: "all_strings_numeric_x60", rr: synthBreathRR({ durationS: 45 }).map(v => String(Math.round(v))) },
    { name: "all_strings_bad_x60", rr: new Array(60).fill("nope") },
    { name: "mixed_strings_and_nums", rr: synthBreathRR({ durationS: 45 }).map((v, i) => (i === 10 ? "oops" : i % 3 === 0 ? String(v) : v)) },
    { name: "strings_empty_x60", rr: new Array(60).fill("") },
    { name: "nulls_in_series", rr: synthBreathRR({ durationS: 45 }).map((v, i) => (i === 15 ? null : v)) },
    { name: "undefined_in_series", rr: synthBreathRR({ durationS: 45 }).map((v, i) => (i === 15 ? undefined : v)) },
    { name: "negative_realistic_x60", rr: synthBreathRR({ durationS: 45 }).map(v => -v) },
    { name: "subnormal_x60", rr: Array.from({ length: 60 }, (_, i) => (i + 1) * Number.MIN_VALUE) },
    { name: "near_boundary_281_x100", rr: new Array(100).fill(281) },
    { name: "near_boundary_2199_x20", rr: new Array(20).fill(2199) },
    { name: "ramp_500_to_1200_x60", rr: Array.from({ length: 60 }, (_, i) => 500 + (700 * i) / 59) },
    { name: "step_600_to_1000_x60", rr: Array.from({ length: 60 }, (_, i) => (i < 30 ? 600 : 1000)) },
    { name: "len_5000_realistic", rr: randomRealisticRR(rng, { durationS: 4200, artifactProb: 0.01 }).slice(0, 5000) },
    { name: "len_5000_constant", rr: new Array(5000).fill(800) },
    { name: "len_5000_alternating", rr: Array.from({ length: 5000 }, (_, i) => (i % 2 ? 950 : 650)) },
    { name: "len_5000_random_wide", rr: Array.from({ length: 5000 }, () => 300 + rng() * 1800) },
  ];
  return cases;
}

export function deepClone(x) {
  if (x === null || typeof x !== "object") return x;
  if (Array.isArray(x)) return x.map(deepClone);
  const out = {};
  for (const k of Object.keys(x)) out[k] = deepClone(x[k]);
  return out;
}

export function deepEqualStrict(a, b) {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqualStrict(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a), kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!Object.prototype.hasOwnProperty.call(b, k) || !deepEqualStrict(a[k], b[k])) return false;
  return true;
}

export function fmtVal(v, maxLen = 140) {
  let s;
  try {
    s = JSON.stringify(v, (_, x) => {
      if (typeof x === "number" && !Number.isFinite(x)) return String(x);
      if (x === undefined) return "undefined";
      return x;
    });
  } catch {
    s = String(v);
  }
  if (s && s.length > maxLen) return s.slice(0, maxLen) + `... (len=${Array.isArray(v) ? v.length : s.length})`;
  return s;
}
