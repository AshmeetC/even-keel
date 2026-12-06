// Dedicated investigation & minimal-reproducer verification script for every discovered failure.
// Run with: node gemini/tests/shrink_repro.mjs
import * as sb from "../../webapp/js/sb/index.js";
import { mulberry32, randInt, synthBreathRR, shuffle, fmtVal } from "./_helpers.mjs";
import { Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dir = dirname(fileURLToPath(import.meta.url));
const WORKER_PATH = join(__dir, "_hang_worker.mjs");

function callWithTimeout(fn, args, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const w = new Worker(WORKER_PATH);
    let done = false;
    const timer = setTimeout(async () => {
      if (!done) {
        done = true;
        try { await w.terminate(); } catch {}
        resolve({ ok: false, hang: true, error: `HANG (>${timeoutMs}ms)` });
      }
    }, timeoutMs);
    w.on("message", async (m) => {
      if (!done) { done = true; clearTimeout(timer); try { await w.terminate(); } catch {} resolve(m); }
    });
    w.on("error", async (e) => {
      if (!done) { done = true; clearTimeout(timer); try { await w.terminate(); } catch {} resolve({ ok: false, error: e.message }); }
    });
    w.postMessage({ id: 1, fn, args });
  });
}

function tryCall(fn, args) {
  try { return { ok: true, res: sb[fn](...args) }; }
  catch (e) { return { ok: false, error: `${e.name}: ${e.message}` }; }
}

console.log("=== 1. INVESTIGATE pacer_score OUT-OF-RANGE & STRING BUGS ===");
{
  // Reconstruct the exact seeded case or test minimal string/mixed arrays
  const s1 = tryCall("pacer_score", [["800", "850", "800", "750", "800", "850"], 6]);
  console.log("all numeric strings (len 6):", s1);
  const s2 = tryCall("pacer_score", [["800", 850, 800, 750, 800, 850], 6]);
  console.log("1 numeric string at [0] + 5 numbers:", s2);
  const s3 = tryCall("pacer_score", [[800, "850", 800, 750, 800, 850], 6]);
  console.log("1 numeric string at [1] + 5 numbers:", s3);
  const s4 = tryCall("pacer_score", [[800, 850, 800, 750, 800, "850"], 6]);
  console.log("1 numeric string at [5] + 5 numbers:", s4);
  const s5 = tryCall("pacer_score", [[800, 810, 820, 830, 840, 850], 0]);
  console.log("pacer_bpm = 0:", s5);
  const s6 = tryCall("pacer_score", [[800, 810, 820, 830, 840, 850], -6]);
  console.log("pacer_bpm = -6:", s6);
  const s7 = tryCall("pacer_score", [[1e155, 1e155 + 1e140, 1e155, 1e155 - 1e140, 1e155, 1e155 + 1e140], 6]);
  console.log("huge 1e155 (ss=Infinity):", s7);
  // Also test collinear X in lstsq (e.g. constant t or w*t = multiple of 2pi)
  const s8 = tryCall("pacer_score", [[1000, 1000, 1000, 1000, 1000, 1001], 60]);
  console.log("w*t multiple of 2pi (pacer_bpm=60, rr~1000):", s8);
}

console.log("\n=== 2. MINIMAL REPROS FOR breath_rate ===");
{
  // 2a. TypeError from NaN in rr (span becomes NaN -> arange returns empty -> lstsq crashes on X[0].length)
  // Minimum needs >= 8 clean beats (280 < v < 2200) and at least 1 NaN before the last clean beat (actually anywhere <= last clean beat!)
  const minNaN9 = [NaN, 800, 800, 800, 800, 800, 800, 800, 800];
  console.log("2a. [NaN, 800x8] (len 9):", tryCall("breath_rate", [minNaN9]));
  const minNaN8 = [NaN, 800, 800, 800, 800, 800, 800, 800];
  console.log("2a check len 8 (7 clean -> null):", tryCall("breath_rate", [minNaN8]));
  // Also string "bad" or undefined produces NaN in Float64Array.from:
  console.log("2a with 'bad':", tryCall("breath_rate", [["bad", 800, 800, 800, 800, 800, 800, 800, 800]]));

  // 2b. RangeError: Invalid typed array length: Infinity (Infinity between clean beats -> span = Infinity)
  const minInf = [800, Infinity, 800, 800, 800, 800, 800, 800, 800];
  console.log("2b. [800, Infinity, 800x7] (len 9):", tryCall("breath_rate", [minInf]));
  const minInfStart = [Infinity, 800, 800, 800, 800, 800, 800, 800, 800];
  console.log("2b. [Infinity, 800x8] (span=Inf-Inf=NaN -> TypeError!):", tryCall("breath_rate", [minInfStart]));

  // 2c. RangeError / HANG from single huge finite beat between clean beats (e.g. 1e12 or 1e155)
  const minHugeOOM = [800, 1e16, 800, 800, 800, 800, 800, 800, 800];
  console.log("2c. [800, 1e16, 800x7] (len 9):", tryCall("breath_rate", [minHugeOOM]));
  const minHugeHang = [800, 1e10, 800, 800, 800, 800, 800, 800, 800];
  console.log("2c-hang. [800, 1e10, 800x7] (len 9):", await callWithTimeout("breath_rate", [minHugeHang], 1500));

  // 2d. Negative beat in middle -> non-monotonic time axis!
  const negMid = [...synthBreathRR({ breathBpm: 12, durationS: 25 }), -50000, ...synthBreathRR({ breathBpm: 12, durationS: 25 })];
  console.log("2d. negative -50000ms in middle (returns null because span < 20):", tryCall("breath_rate", [negMid]));
  const negMid2 = [...synthBreathRR({ breathBpm: 12, durationS: 25 }), -10000, ...synthBreathRR({ breathBpm: 12, durationS: 25 })];
  console.log("2d. negative -10000ms in middle (non-monotonic tg, span=40s, corrupted rate):", tryCall("breath_rate", [negMid2]));
  const cleanRef = synthBreathRR({ breathBpm: 12, durationS: 50 });
  console.log("2d. clean ref (50s, 12 bpm):", tryCall("breath_rate", [cleanRef]));

  // 2e. Check breath_rate at slow HR (40, 45, 48 bpm) for 6..20 breaths/min!
  console.log("2e. breath_rate at slow resting HRs (40-48 bpm):");
  for (const hr of [40, 44, 48]) {
    const meanRr = 60000 / hr;
    const bad = [];
    for (let br = 6; br <= 20; br++) {
      const rr = synthBreathRR({ breathBpm: br, meanRrMs: meanRr, ampMs: 45, durationS: 45, phase: 0.5 });
      const est = sb.breath_rate(rr);
      if (est === null || Math.abs(est - br) > 1.0) bad.push(`true=${br}->est=${est?.toFixed(2)}`);
    }
    console.log(`  HR=${hr} bpm (Nyquist=${(hr / 2).toFixed(1)} br/min): ${bad.length ? bad.join(", ") : "all within 1 bpm"}`);
  }

  // 2f. Check breath_rate on constant series + tiny float rounding (e.g., 300..2199)
  let nonNullConst = [];
  for (let v = 300; v <= 2100; v += 100) {
    const rr = new Array(60).fill(v);
    const est = sb.breath_rate(rr);
    if (est !== null) nonNullConst.push(`rr=${v}->est=${est.toFixed(2)}`);
  }
  console.log("2f. constant series returning non-null:", nonNullConst.length ? nonNullConst.join(", ") : "none (all null)");
}

console.log("\n=== 3. MINIMAL REPROS FOR arousal_step_scores & arousal_flags ===");
{
  console.log("3a. temporal empty burst:", tryCall("arousal_step_scores", [[0, 60], [[], [800]], null, "temporal"]));
  console.log("3b. temporal zero median first:", tryCall("arousal_step_scores", [[0, 60], [[0], [800]], null, "temporal"]));
  console.log("3c. temporal zero median second:", tryCall("arousal_step_scores", [[0, 60], [[800], [0]], null, "temporal"]));
  console.log("3d. temporal NaN in burst:", tryCall("arousal_step_scores", [[0, 60], [[NaN], [800]], null, "temporal"]));
  console.log("3e. freeform empty burst (sanitized to 0?):", tryCall("arousal_step_scores", [[0, 60], [[], [800]], null, "freeform"]));
  console.log("3f. freeform NaN time (chains across NaN!):", tryCall("arousal_step_scores", [[0, NaN], [[1000], [600]], null, "freeform"]));
  console.log("3g. temporal mismatched lengths:", tryCall("arousal_step_scores", [[0, 60], [[800]], null, "temporal"]));
  console.log("3h. freeform mismatched lengths:", tryCall("arousal_step_scores", [[0, 60], [[800]], null, "freeform"]));
  console.log("3i. arousal_flags invalid variant:", tryCall("arousal_flags", [[0], [[800]], null, "bad"]));
}

console.log("\n=== 4. MINIMAL REPROS FOR rhythm_score ===");
{
  console.log("4a. empty []:", tryCall("rhythm_score", [[]]));
  console.log("4b. single [800]:", tryCall("rhythm_score", [[800]]));
  console.log("4c. zero median [0, 0]:", tryCall("rhythm_score", [[0, 0]]));
  console.log("4d. zero median [-800, 800, -800, 800]:", tryCall("rhythm_score", [[-800, 800, -800, 800]]));
  console.log("4e. overflow in median [1e308, 1e308, 5e307, 1e308]:", tryCall("rhythm_score", [[1e308, 1e308, 5e307, 1e308]]));
  console.log("4e-ref. same scaled down [10, 10, 5, 10]:", tryCall("rhythm_score", [[10, 10, 5, 10]]));
  console.log("4f. NaN breaks normalization (sum(h) < 1) [800, 1000, NaN, 800]:", tryCall("rhythm_score", [[800, 1000, NaN, 800]]));
  // Minimal shuffled <= steady example:
  const steadyMin = [800, 810, 800, 810, 800]; // diffs +0.0125, -0.0125, +0.0125, -0.0125 => 2 bins equal => ln(2) = 0.6931
  const shufMin   = [800, 800, 800, 810, 810]; // diffs 0, 0, +0.0125, 0 => 1 bin ([0, 0.1)) => entropy = 0!
  console.log("4g. minimal steady vs shuffled (coarse 10% bin):", {
    steady: steadyMin, sSteady: sb.rhythm_score(steadyMin),
    shuf: shufMin, sShuf: sb.rhythm_score(shufMin),
  });
}

console.log("\n=== 5. MINIMAL REPROS FOR personal_baseline ===");
{
  console.log("5a. NaN metric:", tryCall("personal_baseline", [[{ resting_hr: NaN }]]));
  console.log("5b. Infinity metric:", tryCall("personal_baseline", [[{ resting_hr: Infinity }]]));
  console.log("5c. string 'bad' metric:", tryCall("personal_baseline", [[{ resting_hr: "bad" }]]));
  console.log("5d. string '' metric (coerces to 0!):", tryCall("personal_baseline", [[{ resting_hr: "" }]]));
  console.log("5e. huge 1e200 variance overflow:", tryCall("personal_baseline", [[{ resting_hr: 1e200 }, { resting_hr: 2e200 }]]));
  console.log("5f. huge 1e17 ULP collapse (lo==val==hi):", tryCall("personal_baseline", [[{ resting_hr: 1e17 }]]));
  console.log("5g. hours_asleep_tonight = NaN:", tryCall("personal_baseline", [[{ sleep_score: 80, hours_asleep: 7 }], NaN]));
  console.log("5h. hours_asleep_tonight = -Infinity:", tryCall("personal_baseline", [[{ sleep_score: 80, hours_asleep: 7 }], -Infinity]));
  console.log("5i. hours_asleep_tonight = 'bad':", tryCall("personal_baseline", [[{ sleep_score: 80, hours_asleep: 7 }], "bad"]));
  // Widening invariant minimal repros:
  const b0 = sb.personal_baseline([], 7);
  const b1 = sb.personal_baseline([{ resting_hr: 50, resting_hrv: 60, sleep_score: 80, hours_asleep: 7 }], 7);
  const b2hi = sb.personal_baseline([
    { resting_hr: 40, resting_hrv: 30, sleep_score: 60, hours_asleep: 7 },
    { resting_hr: 60, resting_hrv: 90, sleep_score: 95, hours_asleep: 7 },
  ], 7);
  const w = (b, t) => +(b[t].hi80 - b[t].lo80).toFixed(6);
  console.log("5j. width(0) vs width(1) vs width(2 high-var):", {
    hr: [w(b0, "resting_hr"), w(b1, "resting_hr"), w(b2hi, "resting_hr")],
    hrv: [w(b0, "resting_hrv"), w(b1, "resting_hrv"), w(b2hi, "resting_hrv")],
    sleep: [w(b0, "sleep_score"), w(b1, "sleep_score"), w(b2hi, "sleep_score")],
  });
}

console.log("\n=== 6. MINIMAL REPROS FOR cut_bursts ===");
{
  console.log("6a. NaN time merges bursts 1000s apart:", tryCall("cut_bursts", [[0, NaN, 1000], [800, 810, 820]]));
  console.log("6b. Infinity time:", tryCall("cut_bursts", [[0, Infinity], [800, 810]]));
  console.log("6c. NaN rr:", tryCall("cut_bursts", [[0], [NaN]]));
  console.log("6d. bad string times/rr:", tryCall("cut_bursts", [["a"], ["b"]]));
  console.log("6e. times longer than rr (invents NaN):", tryCall("cut_bursts", [[0, 1], [800]]));
  console.log("6f. rr longer than times (drops beat):", tryCall("cut_bursts", [[0], [800, 810]]));
  console.log("6g. gap_s = NaN (never splits):", tryCall("cut_bursts", [[0, 1000], [800, 810], NaN]));
}

console.log("\n=== 7. CHECK pacer_window_passes & pacer_session WITH INVALID window_s ===");
{
  const rr = synthBreathRR({ breathBpm: 6, durationS: 30 });
  console.log("7a. window_s=25 (silent false):", sb.pacer_window_passes(rr, 6, 25), "score=", sb.pacer_score(rr, 6));
  console.log("7b. window_s='30' (JS object coercion -> true):", sb.pacer_window_passes(rr, 6, "30"));
  console.log("7c. pacer_session window_s=25:", sb.pacer_session([rr, rr, rr], 6, 25, 1));
}
