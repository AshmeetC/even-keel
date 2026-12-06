// Seeded property & hostile-input fuzz suite for webapp/js/sb/*.js.
// Run with: node gemini/tests/fuzz_properties.mjs
import { Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as sb from "../../webapp/js/sb/index.js";
import {
  mulberry32, randInt, randn, synthBreathRR, randomRealisticRR, randomIrregularRR,
  buildHostileSeries, fmtVal,
} from "./_helpers.mjs";

const __dir = dirname(fileURLToPath(import.meta.url));
const WORKER_PATH = join(__dir, "_hang_worker.mjs");
const SEED = 20261206;

// Reusable isolated worker runner with per-call timeout to catch hangs & OOM crashes safely.
class SafeRunner {
  constructor(timeoutMs = 1500) {
    this.timeoutMs = timeoutMs;
    this.worker = null;
    this.nextId = 1;
    this.pending = null;
  }
  _spawn() {
    this.worker = new Worker(WORKER_PATH);
    this.worker.on("message", (msg) => {
      if (this.pending && msg.id === this.pending.id) {
        const p = this.pending;
        this.pending = null;
        clearTimeout(p.timer);
        p.resolve(msg);
      }
    });
    this.worker.on("error", (err) => {
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        clearTimeout(p.timer);
        p.resolve({ ok: false, crash: true, error: `WorkerError: ${err.message}` });
      }
      this.worker = null;
    });
    this.worker.on("exit", (code) => {
      if (this.pending) {
        const p = this.pending;
        this.pending = null;
        clearTimeout(p.timer);
        p.resolve({ ok: false, crash: true, error: `WorkerExit(code=${code})` });
      }
      this.worker = null;
    });
  }
  async call(fn, args, timeoutMs = this.timeoutMs) {
    if (!this.worker) this._spawn();
    const id = this.nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(async () => {
        if (this.pending && this.pending.id === id) {
          this.pending = null;
          const w = this.worker;
          this.worker = null;
          try { await w.terminate(); } catch {}
          resolve({ ok: false, hang: true, error: `HANG (>${timeoutMs}ms)` });
        }
      }, timeoutMs);
      this.pending = { id, resolve, timer };
      this.worker.postMessage({ id, fn, args });
    });
  }
  async close() {
    if (this.worker) {
      const w = this.worker;
      this.worker = null;
      try { await w.terminate(); } catch {}
    }
  }
}

const failures = [];
let totalChecks = 0;

function recordFailure(fn, category, label, detail, sampleInput) {
  failures.push({ fn, category, label, detail, sampleInput: fmtVal(sampleInput) });
}

// Validators for each function's contract ("finite number or documented no-answer value")
function checkPacerScore(res) {
  if (typeof res !== "number" || !Number.isFinite(res)) return `non-finite return: ${res}`;
  // R^2 <= 1, lambda=0.5, R^2 >= 0 => mathematical range [-0.5, 1.0], plus LOW = -1.0
  if (res < -1.0001 || res > 1.0001) return `out of expected [-1, 1] range: ${res}`;
  return null;
}

function checkBreathRate(res) {
  if (res === null) return null; // documented "no answer"
  if (typeof res !== "number" || !Number.isFinite(res)) return `non-finite return: ${res}`;
  if (res < 3 - 1e-9 || res > 45 + 1e-9) return `out of documented [3, 45] range: ${res}`;
  return null;
}

function checkRhythmScore(res) {
  if (typeof res !== "number" || !Number.isFinite(res)) return `non-finite return: ${res}`;
  if (res < -1e-12 || res > Math.log(12) + 1e-9) return `out of [0, ln(12)] entropy range: ${res}`;
  return null;
}

function checkArousalScores(res, expectedLen) {
  if (!Array.isArray(res) || res.length !== expectedLen) return `bad length: got ${res?.length}, expected ${expectedLen}`;
  for (let i = 0; i < res.length; i++) {
    if (typeof res[i] !== "number" || !Number.isFinite(res[i])) return `non-finite element at [${i}]: ${res[i]}`;
  }
  return null;
}

function checkArousalFlags(res, expectedLen) {
  if (!Array.isArray(res) || res.length !== expectedLen) return `bad length: got ${res?.length}, expected ${expectedLen}`;
  for (let i = 0; i < res.length; i++) {
    if (typeof res[i] !== "boolean") return `non-boolean element at [${i}]: ${res[i]}`;
  }
  return null;
}

function checkPersonalBaseline(res) {
  if (!res || typeof res !== "object") return `non-object return: ${res}`;
  for (const k of ["resting_hr", "resting_hrv", "sleep_score"]) {
    const o = res[k];
    if (!o || typeof o !== "object") return `missing target ${k}`;
    for (const f of ["value", "lo80", "hi80"]) {
      if (typeof o[f] !== "number" || !Number.isFinite(o[f])) return `${k}.${f} is non-finite: ${o[f]}`;
    }
    if (!(o.lo80 < o.value && o.value < o.hi80)) {
      return `${k} ordering violated: lo80=${o.lo80}, value=${o.value}, hi80=${o.hi80}`;
    }
  }
  return null;
}

function checkCutBursts(res) {
  if (!Array.isArray(res)) return `non-array return: ${res}`;
  for (let i = 0; i < res.length; i++) {
    const b = res[i];
    if (!b || typeof b !== "object") return `burst[${i}] not object`;
    if (typeof b.t_start !== "number" || !Number.isFinite(b.t_start)) return `burst[${i}].t_start non-finite: ${b.t_start}`;
    if (typeof b.t_end !== "number" || !Number.isFinite(b.t_end)) return `burst[${i}].t_end non-finite: ${b.t_end}`;
    if (b.t_start > b.t_end) return `burst[${i}] t_start (${b.t_start}) > t_end (${b.t_end})`;
    if (!Array.isArray(b.rr_ms) || b.rr_ms.length === 0) return `burst[${i}].rr_ms empty or invalid`;
    for (let j = 0; j < b.rr_ms.length; j++) {
      if (typeof b.rr_ms[j] !== "number" || !Number.isFinite(b.rr_ms[j])) {
        return `burst[${i}].rr_ms[${j}] non-finite: ${b.rr_ms[j]}`;
      }
    }
  }
  return null;
}

async function runHostileCall(runner, fn, label, args, validator, category = "hostile") {
  totalChecks++;
  const r = await runner.call(fn, args);
  if (!r.ok) {
    recordFailure(fn, category, label, r.hang ? r.error : (r.crash ? r.error : `THREW ${r.error}`), args);
    return;
  }
  const err = validator(r.res);
  if (err) recordFailure(fn, category, label, err, args);
}

// Fast in-process runner for realistic random corpora (with try/catch)
function runDirect(fn, label, args, validator, category = "realistic") {
  totalChecks++;
  try {
    const res = sb[fn](...args);
    const err = validator(res);
    if (err) recordFailure(fn, category, label, err, args);
  } catch (e) {
    recordFailure(fn, category, label, `THREW ${e.name}: ${e.message}`, args);
  }
}

export async function runFuzzProperties() {
  const rng = mulberry32(SEED);
  const runner = new SafeRunner(1500);
  const hostileSeries = buildHostileSeries(rng);

  // -------------------------------------------------------------------------
  // 1. REALISTIC RANDOM SERIES (2,000 series across pacer, breath, rhythm)
  // -------------------------------------------------------------------------
  const N_REALISTIC = 2000;
  for (let i = 0; i < N_REALISTIC; i++) {
    const dur = 5 + rng() * 65; // 5s to 70s (covers too-short and normal bursts)
    const rr = i % 5 === 0
      ? randomIrregularRR(rng, { n: randInt(rng, 2, 90) })
      : randomRealisticRR(rng, { durationS: dur, artifactProb: rng() < 0.3 ? 0.08 : 0.01 });
    const pacerBpm = 3 + rng() * 22;

    runDirect("pacer_score", `realistic_${i}`, [rr, pacerBpm], checkPacerScore);
    runDirect("breath_rate", `realistic_${i}`, [rr], checkBreathRate);
    runDirect("rhythm_score", `realistic_${i}`, [rr], checkRhythmScore);
  }

  // 1b. Realistic random pacer_session (500 sessions)
  for (let i = 0; i < 500; i++) {
    const nWin = randInt(rng, 0, 8);
    const windows = Array.from({ length: nWin }, () => randomRealisticRR(rng, { durationS: 15 + rng() * 35 }));
    const bpm = 4 + rng() * 16;
    const winS = [15, 20, 30, 45][i % 4];
    const minPass = randInt(rng, 1, 5);
    runDirect("pacer_session", `realistic_session_${i}`, [windows, bpm, winS, minPass], (res) => {
      if (!res || res.scores.length !== nWin || res.passed.length !== nWin) return "length mismatch";
      for (const s of res.scores) { const e = checkPacerScore(s); if (e) return e; }
      const cnt = res.passed.filter(Boolean).length;
      if (res.n_pass !== cnt) return `n_pass mismatch: ${res.n_pass} vs ${cnt}`;
      if (res.following !== (cnt >= minPass)) return `following mismatch`;
      return null;
    });
  }

  // 1c. Realistic random arousal_step_scores & arousal_flags (500 streams x 2 variants)
  for (let i = 0; i < 500; i++) {
    const nb = randInt(rng, 0, 25);
    let t = rng() * 10000;
    const times = [], bursts = [], moving = [];
    for (let j = 0; j < nb; j++) {
      t += rng() < 0.2 ? rng() * 3600 : rng() * 600;
      times.push(t);
      bursts.push(randomRealisticRR(rng, { durationS: 20 + rng() * 30 }));
      moving.push(rng() < 0.3);
    }
    for (const variant of ["temporal", "freeform"]) {
      runDirect("arousal_step_scores", `realistic_${variant}_${i}`, [times, bursts, i % 2 ? moving : null, variant], r => checkArousalScores(r, nb));
      runDirect("arousal_flags", `realistic_${variant}_${i}`, [times, bursts, i % 2 ? moving : null, variant], r => checkArousalFlags(r, nb));
    }
  }

  // 1d. Realistic random personal_baseline (1,000 histories)
  for (let i = 0; i < 1000; i++) {
    const nNights = randInt(rng, 0, 40);
    const nights = [];
    for (let j = 0; j < nNights; j++) {
      nights.push({
        resting_hr: rng() < 0.1 ? null : 42 + rng() * 35,
        resting_hrv: rng() < 0.1 ? null : 15 + rng() * 110,
        sleep_score: rng() < 0.1 ? null : 35 + rng() * 65,
        hours_asleep: rng() < 0.1 ? null : 2 + rng() * 9,
      });
    }
    const hTonight = rng() < 0.25 ? null : 1 + rng() * 10;
    runDirect("personal_baseline", `realistic_${i}`, [nights, hTonight], checkPersonalBaseline);
  }

  // 1e. Realistic random cut_bursts (1,000 streams)
  for (let i = 0; i < 1000; i++) {
    const nb = randInt(rng, 0, 300);
    const times = [], rrs = [];
    let t = rng() * 5000;
    for (let j = 0; j < nb; j++) {
      const rr = 400 + rng() * 1000;
      t += rng() < 0.05 ? 31 + rng() * 300 : rr / 1000;
      times.push(t);
      rrs.push(rr);
    }
    runDirect("cut_bursts", `realistic_${i}`, [times, rrs], checkCutBursts);
  }

  // -------------------------------------------------------------------------
  // 2. HOSTILE SERIES (run in isolated worker with hang/crash timeout)
  // -------------------------------------------------------------------------
  for (const { name, rr } of hostileSeries) {
    await runHostileCall(runner, "pacer_score", `series=${name}`, [rr, 6.0], checkPacerScore);
    await runHostileCall(runner, "breath_rate", `series=${name}`, [rr], checkBreathRate);
    await runHostileCall(runner, "rhythm_score", `series=${name}`, [rr], checkRhythmScore);
  }

  // Hostile pacer_bpm & window_s arguments
  const goodRR = synthBreathRR({ breathBpm: 6, durationS: 30 });
  const hostileBpms = [0, -6, -0.001, 1e-12, 1e6, 1e308, NaN, Infinity, -Infinity, "6", "abc", null, undefined];
  for (const bpm of hostileBpms) {
    await runHostileCall(runner, "pacer_score", `pacer_bpm=${String(bpm)}`, [goodRR, bpm], checkPacerScore);
  }
  for (const ws of [15, 20, 30, 45, 0, -30, 25, NaN, "30", "bad", null]) {
    await runHostileCall(runner, "pacer_window_passes", `window_s=${String(ws)}`, [goodRR, 6.0, ws], (res) => {
      if (typeof res !== "boolean") return `non-boolean: ${res}`;
      return null;
    });
  }
  await runHostileCall(runner, "pacer_session", "empty_windows", [[], 6.0, 30, 3], (r) =>
    r.n_pass === 0 && r.following === false ? null : `bad empty session: ${fmtVal(r)}`
  );
  await runHostileCall(runner, "pacer_session", "hostile_windows", [[[], [NaN], [Infinity], new Array(60).fill(800)], 6.0, 30, 3], (r) => {
    for (const s of r.scores) { const e = checkPacerScore(s); if (e) return e; }
    return null;
  });

  // -------------------------------------------------------------------------
  // 3. RANDOM HOSTILE FUZZ (500 mixed random hostile series with injected poison)
  // -------------------------------------------------------------------------
  const poisonPool = [NaN, Infinity, -Infinity, 0, -1, -800, -1e9, 1e7, 1e12, 1e155, 1e308, "800", "bad", "", null, undefined];
  for (let i = 0; i < 300; i++) {
    const len = randInt(rng, 0, 80);
    const rr = Array.from({ length: len }, () =>
      rng() < 0.2 ? poisonPool[randInt(rng, 0, poisonPool.length - 1)] : 300 + rng() * 1400
    );
    await runHostileCall(runner, "pacer_score", `rand_hostile_${i}`, [rr, 6.0], checkPacerScore, "rand_hostile");
    await runHostileCall(runner, "breath_rate", `rand_hostile_${i}`, [rr], checkBreathRate, "rand_hostile");
    await runHostileCall(runner, "rhythm_score", `rand_hostile_${i}`, [rr], checkRhythmScore, "rand_hostile");
  }

  // -------------------------------------------------------------------------
  // 4. HOSTILE AROUSAL CASES
  // -------------------------------------------------------------------------
  const okBurst = synthBreathRR({ durationS: 45 });
  const hostileArousalCases = [
    { name: "empty", args: [[], []] },
    { name: "single_burst", args: [[0], [okBurst]] },
    { name: "empty_burst_inside", args: [[0, 300], [[], okBurst]] },
    { name: "second_burst_empty", args: [[0, 300], [okBurst, []]] },
    { name: "zero_median_burst", args: [[0, 300], [[0, 0, 0, 0, 0], okBurst]] },
    { name: "zero_median_second", args: [[0, 300], [okBurst, [0, 0, 0, 0, 0]]] },
    { name: "neg_pos_zero_median", args: [[0, 300], [[-800, 800], okBurst]] },
    { name: "nan_in_burst", args: [[0, 300], [[NaN, NaN, NaN], okBurst]] },
    { name: "inf_in_burst", args: [[0, 300], [[Infinity, Infinity], okBurst]] },
    { name: "huge_1e308_burst", args: [[0, 300], [[1e308, 1e308], okBurst]] },
    { name: "subnormal_burst", args: [[0, 300], [[1e-320, 1e-320], okBurst]] },
    { name: "string_bad_burst", args: [[0, 300], [["abc", "def"], okBurst]] },
    { name: "string_num_burst", args: [[0, 300], [["800", "810", "790", "805", "795"], okBurst]] },
    { name: "neg_rr_burst", args: [[0, 300], [[-800, -810, -790, -805, -795], okBurst]] },
    { name: "nan_time", args: [[0, NaN, 300], [okBurst, okBurst, okBurst]] },
    { name: "inf_time", args: [[0, Infinity, 300], [okBurst, okBurst, okBurst]] },
    { name: "ninf_time", args: [[-Infinity, 0, 300], [okBurst, okBurst, okBurst]] },
    { name: "string_times", args: [["0", "300", "600"], [okBurst, okBurst, okBurst]] },
    { name: "bad_string_times", args: [["foo", "bar"], [okBurst, okBurst]] },
    { name: "mismatched_lengths_more_times", args: [[0, 300], [okBurst]] },
    { name: "5000_bursts", args: [Array.from({ length: 5000 }, (_, i) => i * 60), Array.from({ length: 5000 }, () => [800, 810, 790, 805, 795])] },
  ];
  for (const c of hostileArousalCases) {
    for (const variant of ["temporal", "freeform"]) {
      const len = c.args[0].length;
      await runHostileCall(runner, "arousal_step_scores", `${variant}:${c.name}`, [...c.args, null, variant], r => checkArousalScores(r, len));
      await runHostileCall(runner, "arousal_flags", `${variant}:${c.name}`, [...c.args, null, variant], r => checkArousalFlags(r, len));
    }
  }

  // -------------------------------------------------------------------------
  // 5. HOSTILE PERSONAL_BASELINE CASES
  // -------------------------------------------------------------------------
  const hostileBaselineCases = [
    { name: "empty_nights", args: [[], null] },
    { name: "empty_nights_with_hours", args: [[], 7.0] },
    { name: "one_empty_obj", args: [[{}], null] },
    { name: "nan_hr", args: [[{ resting_hr: NaN, resting_hrv: 50, sleep_score: 80, hours_asleep: 7 }], 7] },
    { name: "inf_hr", args: [[{ resting_hr: Infinity, resting_hrv: 50, sleep_score: 80, hours_asleep: 7 }], 7] },
    { name: "ninf_hr", args: [[{ resting_hr: -Infinity }], null] },
    { name: "huge_1e308_two_nights", args: [[{ resting_hr: 1e308 }, { resting_hr: -1e308 }], null] },
    { name: "huge_1e200_two_nights", args: [[{ resting_hr: 1e200 }, { resting_hr: 2e200 }], null] },
    { name: "huge_1e17_single_night", args: [[{ resting_hr: 1e17 }], null] },
    { name: "string_numeric_values", args: [[{ resting_hr: "55", resting_hrv: "60", sleep_score: "80", hours_asleep: "7" }, { resting_hr: "57", resting_hrv: "65", sleep_score: "82", hours_asleep: "6.5" }], "7"] },
    { name: "string_bad_hr", args: [[{ resting_hr: "bad" }], null] },
    { name: "string_empty_hr", args: [[{ resting_hr: "" }], null] },
    { name: "neg_values", args: [[{ resting_hr: -50, resting_hrv: -20, sleep_score: -10, hours_asleep: -5 }], -3] },
    { name: "hours_tonight_nan", args: [[{ sleep_score: 80, hours_asleep: 7 }], NaN] },
    { name: "hours_tonight_inf", args: [[{ sleep_score: 80, hours_asleep: 7 }], Infinity] },
    { name: "hours_tonight_ninf", args: [[{ sleep_score: 80, hours_asleep: 7 }], -Infinity] },
    { name: "hours_tonight_bad_str", args: [[{ sleep_score: 80, hours_asleep: 7 }], "bad"] },
    { name: "hours_asleep_nan_in_night", args: [[{ sleep_score: 80, hours_asleep: NaN }], 7] },
    { name: "hours_asleep_ninf_in_night", args: [[{ sleep_score: 80, hours_asleep: -Infinity }], 7] },
    { name: "5000_nights", args: [Array.from({ length: 5000 }, (_, i) => ({ resting_hr: 50 + (i % 5), resting_hrv: 60 + (i % 10), sleep_score: 80 + (i % 6), hours_asleep: 6.5 })), 7.0] },
  ];
  for (const c of hostileBaselineCases) {
    await runHostileCall(runner, "personal_baseline", c.name, c.args, checkPersonalBaseline);
  }

  // -------------------------------------------------------------------------
  // 6. HOSTILE CUT_BURSTS CASES
  // -------------------------------------------------------------------------
  const hostileBurstCases = [
    { name: "empty", args: [[], []] },
    { name: "single_beat", args: [[100], [800]] },
    { name: "nan_time", args: [[0, NaN, 100], [800, 810, 820]] },
    { name: "inf_time", args: [[0, Infinity, 100], [800, 810, 820]] },
    { name: "ninf_time", args: [[-Infinity, 0, 100], [800, 810, 820]] },
    { name: "nan_rr", args: [[0, 1, 2], [800, NaN, 820]] },
    { name: "inf_rr", args: [[0, 1, 2], [800, Infinity, 820]] },
    { name: "neg_time_and_rr", args: [[-100, -99, -50], [-800, -810, -820]] },
    { name: "huge_times_and_rr", args: [[1e308, 1e308], [1e308, 1e307]] },
    { name: "strings_numeric", args: [["0", "1", "50"], ["800", "810", "820"]] },
    { name: "strings_bad", args: [["a", "b"], ["c", "d"]] },
    { name: "constant_times", args: [new Array(60).fill(100), Array.from({ length: 60 }, (_, i) => 700 + i)] },
    { name: "alternating_times", args: [Array.from({ length: 60 }, (_, i) => (i % 2 ? 1000 : 0)), Array.from({ length: 60 }, (_, i) => 700 + i)] },
    { name: "mismatched_longer_times", args: [[0, 1, 2], [800]] },
    { name: "mismatched_longer_rr", args: [[0], [800, 810, 820]] },
    { name: "gap_s_zero", args: [[0, 1, 2], [800, 810, 820], 0] },
    { name: "gap_s_negative", args: [[0, 0, 1], [800, 810, 820], -1] },
    { name: "gap_s_nan", args: [[0, 100, 200], [800, 810, 820], NaN] },
    { name: "5000_beats", args: [Array.from({ length: 5000 }, (_, i) => i * 0.8 + (i > 2500 ? 100 : 0)), Array.from({ length: 5000 }, () => 800)] },
  ];
  for (const c of hostileBurstCases) {
    await runHostileCall(runner, "cut_bursts", c.name, c.args, checkCutBursts);
  }

  await runner.close();
  return { totalChecks, failures };
}

// Allow direct CLI execution
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { totalChecks, failures } = await runFuzzProperties();
  console.log(`=== FUZZ & PROPERTY TESTS ===`);
  console.log(`Total checks: ${totalChecks}, Failures: ${failures.length}`);
  const grouped = new Map();
  for (const f of failures) {
    const key = `${f.fn} | ${f.category} | ${f.detail}`;
    if (!grouped.has(key)) grouped.set(key, { count: 0, example: f });
    grouped.get(key).count++;
  }
  for (const [k, { count, example }] of grouped) {
    console.log(`  [${count}x] ${example.fn} (${example.category}/${example.label}): ${example.detail}`);
  }
  process.exit(failures.length ? 1 : 0);
}
