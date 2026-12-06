// Behavioral invariant tests for webapp/js/sb/*.js.
// Run with: node gemini/tests/invariants.mjs
import { fileURLToPath } from "node:url";
import * as sb from "../../webapp/js/sb/index.js";
import {
  mulberry32, randn, randInt, shuffle, synthBreathRR, randomRealisticRR, randomIrregularRR,
  deepClone, deepEqualStrict, fmtVal,
} from "./_helpers.mjs";

const SEED = 20261207;

export function runInvariants() {
  const rng = mulberry32(SEED);
  const results = [];

  function check(suite, name, ok, detail = "", sample = null) {
    results.push({ suite, name, ok, detail, sample: sample !== null ? fmtVal(sample) : null });
  }

  // =========================================================================
  // 1. DETERMINISM & INPUT NON-MUTATION (all exported functions)
  // =========================================================================
  {
    const rr1 = randomRealisticRR(rng, { durationS: 45 });
    const rr2 = randomRealisticRR(rng, { durationS: 30 });
    const wins = Array.from({ length: 6 }, () => randomRealisticRR(rng, { durationS: 30 }));
    const times = [100, 400, 700, 1000, 2500];
    const bursts = Array.from({ length: 5 }, () => randomRealisticRR(rng, { durationS: 45 }));
    const moving = [false, false, true, false, false];
    const nights = Array.from({ length: 10 }, () => ({
      resting_hr: 50 + rng() * 10, resting_hrv: 50 + rng() * 30,
      sleep_score: 70 + rng() * 20, hours_asleep: 5.5 + rng() * 2.5,
    }));
    const stTimes = Array.from({ length: 120 }, (_, i) => i * 0.8 + (i >= 60 ? 50 : 0));
    const stRR = Array.from({ length: 120 }, () => 750 + rng() * 100);

    const calls = [
      ["pacer_score", () => sb.pacer_score(rr2, 6.0), [rr2]],
      ["pacer_window_passes", () => sb.pacer_window_passes(rr2, 6.0, 30), [rr2]],
      ["pacer_session", () => sb.pacer_session(wins, 6.0, 30, 3), [wins]],
      ["breath_rate", () => sb.breath_rate(rr1), [rr1]],
      ["arousal_step_scores(temporal)", () => sb.arousal_step_scores(times, bursts, moving, "temporal"), [times, bursts, moving]],
      ["arousal_step_scores(freeform)", () => sb.arousal_step_scores(times, bursts, moving, "freeform"), [times, bursts, moving]],
      ["arousal_flags(temporal)", () => sb.arousal_flags(times, bursts, moving, "temporal"), [times, bursts, moving]],
      ["arousal_flags(freeform)", () => sb.arousal_flags(times, bursts, moving, "freeform"), [times, bursts, moving]],
      ["rhythm_score", () => sb.rhythm_score(rr1), [rr1]],
      ["personal_baseline", () => sb.personal_baseline(nights, 6.8), [nights]],
      ["cut_bursts", () => sb.cut_bursts(stTimes, stRR), [stTimes, stRR]],
    ];

    for (const [label, fn, inputs] of calls) {
      const snapBefore = deepClone(inputs);
      const r1 = fn();
      // Run unrelated noise in between to ensure no hidden module state leaks
      sb.breath_rate(randomRealisticRR(rng, { durationS: 45 }));
      const r2 = fn();
      const same = deepEqualStrict(r1, r2);
      const unmutated = deepEqualStrict(inputs, snapBefore);
      check("determinism", `${label} deterministic`, same, same ? "" : `r1=${fmtVal(r1)} vs r2=${fmtVal(r2)}`);
      check("determinism", `${label} non-mutating`, unmutated, unmutated ? "" : "input was mutated");
    }
  }

  // =========================================================================
  // 2. PACER_SCORE: highest near true modulation rate, low at +-3 bpm away
  // =========================================================================
  {
    const trueRates = [5, 6, 7, 8, 10, 12, 15, 18];
    const durations = [30, 45];
    for (const dur of durations) {
      for (const trueBpm of trueRates) {
        const rr = synthBreathRR({ breathBpm: trueBpm, meanRrMs: 800, ampMs: 55, durationS: dur, phase: 0.7 });
        // Scan candidate rates from 3 to 22 in steps of 0.25 bpm
        let bestRate = null, bestScore = -Infinity;
        for (let g = 3.0; g <= 22.0; g += 0.25) {
          const s = sb.pacer_score(rr, g);
          if (s > bestScore) { bestScore = s; bestRate = g; }
        }
        const nearTruth = Math.abs(bestRate - trueBpm) <= 0.5;
        check(
          "pacer_score",
          `peak near truth (${trueBpm} bpm, ${dur}s)`,
          nearTruth,
          nearTruth ? "" : `peak at ${bestRate} bpm (score=${bestScore.toFixed(4)}), score at truth=${sb.pacer_score(rr, trueBpm).toFixed(4)}`
        );

        const sTruth = sb.pacer_score(rr, trueBpm);
        const sPlus3 = sb.pacer_score(rr, trueBpm + 3);
        const sMinus3 = trueBpm - 3 >= 2 ? sb.pacer_score(rr, trueBpm - 3) : null;
        const th = sb.THRESHOLD_5PCT_DEV[dur];

        check(
          "pacer_score",
          `low at +3 bpm (${trueBpm} -> ${trueBpm + 3}, ${dur}s)`,
          sPlus3 < th && sPlus3 < sTruth * 0.35,
          `truth=${sTruth.toFixed(4)}, +3=${sPlus3.toFixed(4)}, th=${th.toFixed(4)}`
        );
        if (sMinus3 !== null) {
          check(
            "pacer_score",
            `low at -3 bpm (${trueBpm} -> ${trueBpm - 3}, ${dur}s)`,
            sMinus3 < th && sMinus3 < sTruth * 0.35,
            `truth=${sTruth.toFixed(4)}, -3=${sMinus3.toFixed(4)}, th=${th.toFixed(4)}`
          );
        }
      }
    }

    // Also probe pacer_score on 20s and 15s windows at 6 bpm (known tight spectral width)
    for (const dur of [15, 20]) {
      const rr = synthBreathRR({ breathBpm: 6, meanRrMs: 800, ampMs: 55, durationS: dur, phase: 0.3 });
      const s6 = sb.pacer_score(rr, 6);
      const s9 = sb.pacer_score(rr, 9);
      const s3 = sb.pacer_score(rr, 3);
      const th = sb.THRESHOLD_5PCT_DEV[dur];
      check("pacer_score", `short window ${dur}s: truth(6) > th and +-3 < th`,
        s6 > th && s9 < th && s3 < th,
        `s6=${s6.toFixed(4)}, s3=${s3.toFixed(4)}, s9=${s9.toFixed(4)}, th=${th.toFixed(4)}`
      );
    }

    // Also test pacer_score on numeric string intervals (bug check!)
    const rrNum = synthBreathRR({ breathBpm: 6, meanRrMs: 800, ampMs: 55, durationS: 30 });
    const rrStr = rrNum.map(v => String(v));
    const sNum = sb.pacer_score(rrNum, 6);
    const sStr = sb.pacer_score(rrStr, 6);
    check("pacer_score", "numeric strings match numbers",
      Math.abs(sNum - sStr) < 1e-9,
      `sNum=${sNum.toFixed(6)}, sStr=${sStr.toFixed(6)}`
    );

    // Rank-deficient lstsq blowup: R^2 - 0.5*max(R^2) must lie in [-0.5, 1.0] (or LOW=-1.0)
    const sHi = sb.pacer_score([1e20, 1124, 947, 646, 768, 923, 866], 6);
    const sLo = sb.pacer_score([1e20, 1108, 809, 847, 950, 741, 1002], 6);
    const sZeroBpm = sb.pacer_score([800, 810, 820, 830, 840, 850], 0);
    check("pacer_score", "rank-deficient X stays within theoretical [-0.5, 1.0] (high blowup)",
      sHi >= -1.0 && sHi <= 1.0,
      `got ${sHi} (> 1.0, triggers false-positive window pass)`
    );
    check("pacer_score", "rank-deficient X stays within theoretical [-0.5, 1.0] (low blowup)",
      sLo >= -1.0 && sLo <= 1.0,
      `got ${sLo} (< -1.0)`
    );
    check("pacer_score", "pacer_bpm=0 stays >= -0.5",
      sZeroBpm >= -0.5,
      `got ${sZeroBpm} (< -0.5 due to negative R^2 on collinear cos(0)=1)`
    );
    const w25 = sb.pacer_window_passes(rrNum, 6, 25);
    check("pacer_window_passes", "unsupported window_s=25 does not silently compare > undefined",
      w25 !== false,
      `pacer_score=${sNum.toFixed(4)} > THRESHOLD_5PCT_DEV[25] (undefined) silently returned false`
    );
  }

  // =========================================================================
  // 3. BREATH_RATE: within 1 bpm of truth for clean synthetic series 6..20 bpm
  // =========================================================================
  {
    const hrConfigs = [
      { label: "HR75(800ms)", meanRrMs: 800 },
      { label: "HR60(1000ms)", meanRrMs: 1000 },
      { label: "HR50(1200ms)", meanRrMs: 1200 },
      { label: "HR90(667ms)", meanRrMs: 667 },
    ];
    for (const cfg of hrConfigs) {
      for (let trueBpm = 6; trueBpm <= 20; trueBpm++) {
        // Test across 4 phases to avoid phase-lucky passes
        let worstErr = 0, worstEst = null, worstPhase = 0;
        let anyNull = false;
        for (const phase of [0, 0.8, 1.7, 2.5]) {
          const rr = synthBreathRR({ breathBpm: trueBpm, meanRrMs: cfg.meanRrMs, ampMs: 45, durationS: 45, phase });
          const est = sb.breath_rate(rr);
          if (est === null) { anyNull = true; worstEst = null; worstPhase = phase; break; }
          const err = Math.abs(est - trueBpm);
          if (err > worstErr) { worstErr = err; worstEst = est; worstPhase = phase; }
        }
        const ok = !anyNull && worstErr <= 1.0;
        check(
          "breath_rate",
          `${cfg.label} true=${trueBpm} bpm (45s, amp=45ms)`,
          ok,
          ok ? "" : `est=${worstEst === null ? "null" : worstEst.toFixed(3)} (err=${worstErr.toFixed(3)}, phase=${worstPhase})`
        );
      }
    }

    // Also test smaller amplitude (10ms) and larger amplitude (100ms) at HR=75
    for (const ampMs of [10, 100]) {
      for (let trueBpm = 6; trueBpm <= 20; trueBpm += 2) {
        const rr = synthBreathRR({ breathBpm: trueBpm, meanRrMs: 800, ampMs, durationS: 45, phase: 0.4 });
        const est = sb.breath_rate(rr);
        const ok = est !== null && Math.abs(est - trueBpm) <= 1.0;
        check(
          "breath_rate",
          `HR75 amp=${ampMs}ms true=${trueBpm} bpm`,
          ok,
          ok ? "" : `est=${est === null ? "null" : est.toFixed(3)} (err=${est === null ? "null" : Math.abs(est - trueBpm).toFixed(3)})`
        );
      }
    }

    // Constant (zero-modulation) RR series should return null, not hallucinate from float roundoff
    const constEst = sb.breath_rate(new Array(11).fill(2100));
    const constEst900 = sb.breath_rate(new Array(60).fill(900));
    check(
      "breath_rate",
      "constant zero-variance series returns null",
      constEst === null && constEst900 === null,
      `[2100 x 11] -> ${constEst}, [900 x 60] -> ${constEst900}`
    );
  }

  // =========================================================================
  // 4. RHYTHM_SCORE: higher for shuffled or random intervals than steady ones
  // =========================================================================
  {
    // 4a. Constant steady vs random irregular (100 trials)
    let randomBeatsSteady = 0;
    for (let i = 0; i < 100; i++) {
      const steady = synthBreathRR({ breathBpm: 12, meanRrMs: 800, ampMs: 30, durationS: 45, noiseSdMs: 5, rng });
      const irreg = randomIrregularRR(rng, { n: steady.length, meanRrMs: 800, sdMs: 140 });
      if (sb.rhythm_score(irreg) > sb.rhythm_score(steady)) randomBeatsSteady++;
    }
    check("rhythm_score", "AF-like random > steady sinus (100 trials)",
      randomBeatsSteady === 100,
      `${randomBeatsSteady}/100 passed`
    );

    // 4b. Shuffled RSA vs ordered RSA across amplitudes (reveals coarse-bin limit at small amplitudes!)
    for (const ampMs of [15, 30, 50, 100, 180]) {
      let higher = 0, equal = 0, lower = 0;
      let worstDiff = Infinity, worstPair = null;
      const TRIALS = 50;
      for (let i = 0; i < TRIALS; i++) {
        const steady = synthBreathRR({ breathBpm: 10, meanRrMs: 800, ampMs, durationS: 45, phase: rng() * 6.28 });
        const shuf = shuffle(rng, steady);
        const sSteady = sb.rhythm_score(steady);
        const sShuf = sb.rhythm_score(shuf);
        if (sShuf > sSteady + 1e-12) higher++;
        else if (sShuf < sSteady - 1e-12) lower++;
        else equal++;
        if (sShuf - sSteady < worstDiff) { worstDiff = sShuf - sSteady; worstPair = { sSteady, sShuf }; }
      }
      check(
        "rhythm_score",
        `shuffled > ordered RSA (amp=${ampMs}ms, 50 trials)`,
        higher === TRIALS,
        `higher=${higher}, equal=${equal}, lower=${lower}; worst (shuf-steady)=${worstDiff.toFixed(4)} (${fmtVal(worstPair)})`
      );
    }

    // 4c. Scale invariance (HR invariance: rhythm_score(c * rr) === rhythm_score(rr))
    const baseRR = randomIrregularRR(rng, { n: 60, meanRrMs: 800, sdMs: 140 });
    const sBase = sb.rhythm_score(baseRR);
    for (const scale of [0.5, 1.5, 2.0]) {
      const sScaled = sb.rhythm_score(baseRR.map(v => v * scale));
      check("rhythm_score", `HR scale invariance (x${scale})`,
        Math.abs(sBase - sScaled) < 1e-12,
        `base=${sBase}, scaled=${sScaled}`
      );
    }

    // 4d. Scale invariance at huge float64 (median sum overflow to Infinity)
    const sSmall = sb.rhythm_score([10, 10, 5, 10]);
    const sHuge = sb.rhythm_score([1e308, 1e308, 5e307, 1e308]);
    check("rhythm_score", "HR scale invariance at 1e308 (no median overflow)",
      Math.abs(sSmall - sHuge) < 1e-12,
      `small=${sSmall.toFixed(4)}, huge=${sHuge.toFixed(4)}`
    );
  }

  // =========================================================================
  // 4b. AROUSAL_STEP_SCORES: NaN timestamp must not chain onto prior still bursts
  // =========================================================================
  {
    const resNaN = sb.arousal_step_scores([0, NaN], [[1000], [600]], null, "freeform");
    check("arousal_step_scores", "freeform does not chain across NaN timestamp",
      resNaN[1] === 0,
      `got ${fmtVal(resNaN)} (expected [0, 0])`
    );
  }

  // =========================================================================
  // 5. CUT_BURSTS: never losing or duplicating a beat
  // =========================================================================
  {
    // 5a. 500 random streams with unique (t, rr) pairs, unsorted & multi-burst
    let allExact = true, failInfo = "";
    for (let trial = 0; trial < 500; trial++) {
      const n = randInt(rng, 1, 200);
      const pairs = [];
      let t = rng() * 1000;
      for (let i = 0; i < n; i++) {
        t += rng() < 0.08 ? 30.1 + rng() * 200 : 0.4 + rng() * 1.2;
        pairs.push([Number(t.toFixed(4)), Number((500 + rng() * 600).toFixed(2))]);
      }
      const perm = shuffle(rng, pairs);
      const times = perm.map(p => p[0]);
      const rrs = perm.map(p => p[1]);
      const bursts = sb.cut_bursts(times, rrs, 30.0);

      // Total beats preserved
      const totalOut = bursts.reduce((acc, b) => acc + b.rr_ms.length, 0);
      if (totalOut !== n) { allExact = false; failInfo = `trial ${trial}: count ${totalOut} != ${n}`; break; }

      // Exact beat multiset preserved in time order
      const expectedSorted = pairs.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(p => p[1]);
      const gotFlat = bursts.flatMap(b => b.rr_ms);
      if (!deepEqualStrict(expectedSorted, gotFlat)) { allExact = false; failInfo = `trial ${trial}: values mismatch`; break; }

      // Burst separation > gap_s
      for (let b = 1; b < bursts.length; b++) {
        if (!(bursts[b].t_start - bursts[b - 1].t_end > 30.0)) {
          allExact = false; failInfo = `trial ${trial}: gap ${bursts[b].t_start - bursts[b - 1].t_end} <= 30`; break;
        }
      }
      if (!allExact) break;
    }
    check("cut_bursts", "unique pairs: 500 unsorted streams preserve every beat", allExact, failInfo);

    // 5b. Duplicate (t, rr) pairs (documented deduplication) vs same-timestamp distinct rr
    {
      const bDup = sb.cut_bursts([10, 10, 11], [800, 800, 810]);
      const totalDup = bDup.reduce((a, b) => a + b.rr_ms.length, 0);
      check("cut_bursts", "exact duplicate (t,rr) drops duplicate (documented)", totalDup === 2, `got ${totalDup} beats`);

      const bSameT = sb.cut_bursts([10, 10, 11], [800, 820, 810]);
      const totalSameT = bSameT.reduce((a, b) => a + b.rr_ms.length, 0);
      check("cut_bursts", "same timestamp distinct rr keeps both beats", totalSameT === 3, `got ${totalSameT} beats`);
    }

    // 5c. Mismatched times_s / rr_ms lengths (loses or invents NaN beats!)
    {
      const bLongerT = sb.cut_bursts([0, 1, 2], [800]);
      const gotLongerT = bLongerT.flatMap(b => b.rr_ms);
      check("cut_bursts", "mismatched times_s longer than rr_ms does not invent NaN beats",
        gotLongerT.every(Number.isFinite) && gotLongerT.length === 1,
        `got ${fmtVal(gotLongerT)}`
      );

      const bLongerRR = sb.cut_bursts([0], [800, 810, 820]);
      const gotLongerRR = bLongerRR.flatMap(b => b.rr_ms);
      check("cut_bursts", "mismatched rr_ms longer than times_s does not silently drop beats",
        gotLongerRR.length === 3,
        `got ${fmtVal(gotLongerRR)}`
      );
    }

    // 5d. Floating-point boundary: exact 30.0s gap vs 30.000001s
    {
      const bExact = sb.cut_bursts([0, 30.0], [800, 810], 30.0);
      check("cut_bursts", "gap == 30.0 stays in same burst (strict > 30)", bExact.length === 1, `got ${bExact.length} bursts`);
      const bOver = sb.cut_bursts([0, 30.0001], [800, 810], 30.0);
      check("cut_bursts", "gap == 30.0001 splits into 2 bursts", bOver.length === 2, `got ${bOver.length} bursts`);
    }

    // 5e. NaN timestamp silently breaks burst splitting!
    {
      const bNaN = sb.cut_bursts([0, NaN, 1000], [800, 810, 820], 30.0);
      check("cut_bursts", "NaN timestamp does not merge bursts 1000s apart",
        bNaN.length >= 2 && bNaN.every(b => Number.isFinite(b.t_start) && Number.isFinite(b.t_end)),
        `got ${fmtVal(bNaN)}`
      );
    }
  }

  // =========================================================================
  // 6. PERSONAL_BASELINE: lo < value < hi AND widening with fewer nights
  // =========================================================================
  {
    // 6a. Ordering lo < value < hi over 200 random histories
    let orderFails = 0;
    for (let i = 0; i < 200; i++) {
      const n = randInt(rng, 0, 30);
      const nights = Array.from({ length: n }, () => ({
        resting_hr: 45 + rng() * 30, resting_hrv: 20 + rng() * 90,
        sleep_score: 50 + rng() * 45, hours_asleep: 4 + rng() * 5,
      }));
      const res = sb.personal_baseline(nights, i % 2 ? 6.5 : null);
      for (const t of ["resting_hr", "resting_hrv", "sleep_score"]) {
        if (!(res[t].lo80 < res[t].value && res[t].value < res[t].hi80)) orderFails++;
      }
    }
    check("personal_baseline", "lo80 < value < hi80 on 200 realistic histories", orderFails === 0, `${orderFails} failures`);

    // 6b. Widening with fewer nights: check k=0 vs k=1 vs k=5 vs k=20 under 3 variance regimes!
    // Regime A: low-variance person (own SD < pooled SD)
    const lowVarNights = Array.from({ length: 20 }, (_, i) => ({
      resting_hr: 55 + (i % 2 ? 0.5 : -0.5),          // SD ~ 0.5 < pooled 3.135
      resting_hrv: 70 + (i % 2 ? 2.0 : -2.0),         // SD ~ 2.0 < pooled 18.06
      sleep_score: 80 + (i % 2 ? 1.0 : -1.0),         // SD ~ 1.0 < pooled 7.125
      hours_asleep: 7.0,
    }));
    // Regime B: high-variance person (own SD > pooled SD)
    const highVarNights = Array.from({ length: 20 }, (_, i) => ({
      resting_hr: 55 + (i % 2 ? 8.0 : -8.0),          // SD ~ 8.2 > pooled 3.135
      resting_hrv: 70 + (i % 2 ? 30.0 : -30.0),       // SD ~ 30.8 > pooled 18.06
      sleep_score: 80 + (i % 2 ? 15.0 : -15.0),       // SD ~ 15.4 > pooled 7.125
      hours_asleep: 7.0,
    }));

    const width = (res, t) => res[t].hi80 - res[t].lo80;

    for (const [regime, nights] of [["low_own_SD", lowVarNights], ["high_own_SD", highVarNights]]) {
      const r0 = sb.personal_baseline([], 7.0);
      const r1 = sb.personal_baseline(nights.slice(0, 1), 7.0);
      const r5 = sb.personal_baseline(nights.slice(0, 5), 7.0);
      const r20 = sb.personal_baseline(nights.slice(0, 20), 7.0);

      for (const t of ["resting_hr", "resting_hrv", "sleep_score"]) {
        const w0 = width(r0, t), w1 = width(r1, t), w5 = width(r5, t), w20 = width(r20, t);
        const strictlyWidensWithFewer = (w0 > w1) && (w1 > w5) && (w5 > w20);
        const monoNonDecreasing = (w0 >= w1) && (w1 >= w5) && (w5 >= w20) && (w0 > w20 + 1e-3);
        check(
          "personal_baseline",
          `widens with fewer nights (${regime}, ${t})`,
          strictlyWidensWithFewer,
          `w(0)=${w0.toFixed(6)}, w(1)=${w1.toFixed(6)}, w(5)=${w5.toFixed(6)}, w(20)=${w20.toFixed(6)} (mono=${monoNonDecreasing})`
        );
      }
    }
  }

  return results;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const results = runInvariants();
  const failed = results.filter(r => !r.ok);
  console.log(`=== INVARIANT TESTS ===`);
  console.log(`Total checks: ${results.length}, Passed: ${results.length - failed.length}, Failed: ${failed.length}`);
  for (const f of failed) {
    console.log(`  FAIL [${f.suite}] ${f.name}: ${f.detail}`);
  }
  process.exit(failed.length ? 1 : 0);
}
