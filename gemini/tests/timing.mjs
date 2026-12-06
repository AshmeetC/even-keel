// Timing benchmark for each exported function in webapp/js/sb/*.js on typical (and 5000-element) inputs.
// Run with: node gemini/tests/timing.mjs
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import * as sb from "../../webapp/js/sb/index.js";
import { mulberry32, randomRealisticRR, synthBreathRR } from "./_helpers.mjs";

function bench(name, inputDesc, fn, iters = 500, warmup = 30) {
  for (let i = 0; i < warmup; i++) fn();
  const times = [];
  const tStartAll = performance.now();
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  const totalMs = performance.now() - tStartAll;
  times.sort((a, b) => a - b);
  const meanMs = totalMs / iters;
  const p50 = times[Math.floor(times.length * 0.50)];
  const p95 = times[Math.floor(times.length * 0.95)];
  const max = times[times.length - 1];
  return { name, inputDesc, iters, meanMs, p50, p95, max };
}

export function runTiming() {
  const rng = mulberry32(42);
  const rr30s = synthBreathRR({ breathBpm: 6, meanRrMs: 800, ampMs: 50, durationS: 30, noiseSdMs: 5, rng });
  const rr45s = randomRealisticRR(rng, { durationS: 45, artifactProb: 0.02 });
  const rr5000 = randomRealisticRR(rng, { durationS: 4200, artifactProb: 0.01 }).slice(0, 5000);
  const session6x30 = Array.from({ length: 6 }, () => randomRealisticRR(rng, { durationS: 30 }));
  const arousalTimes24 = Array.from({ length: 24 }, (_, i) => i * 600);
  const arousalBursts24 = Array.from({ length: 24 }, () => randomRealisticRR(rng, { durationS: 45 }));
  const arousalMoving24 = Array.from({ length: 24 }, (_, i) => i % 4 === 0);
  const nights30 = Array.from({ length: 30 }, (_, i) => ({
    resting_hr: 52 + (i % 5), resting_hrv: 60 + (i % 12),
    sleep_score: 78 + (i % 10), hours_asleep: 6 + (i % 3) * 0.6,
  }));
  const stream1000t = Array.from({ length: 1000 }, (_, i) => i * 0.8 + Math.floor(i / 60) * 300);
  const stream1000rr = Array.from({ length: 1000 }, () => 750 + rng() * 100);
  const stream5000t = Array.from({ length: 5000 }, (_, i) => i * 0.8 + Math.floor(i / 60) * 300);
  const stream5000rr = Array.from({ length: 5000 }, () => 750 + rng() * 100);

  const rows = [
    bench("pacer_score", `30s burst (${rr30s.length} beats)`, () => sb.pacer_score(rr30s, 6.0), 1000),
    bench("pacer_window_passes", `30s burst (${rr30s.length} beats)`, () => sb.pacer_window_passes(rr30s, 6.0, 30), 1000),
    bench("pacer_session", "6 x 30s windows", () => sb.pacer_session(session6x30, 6.0, 30, 3), 500),
    bench("breath_rate", `45s burst (${rr45s.length} beats)`, () => sb.breath_rate(rr45s), 200),
    bench("arousal_step_scores (temporal)", "24 bursts (~4h)", () => sb.arousal_step_scores(arousalTimes24, arousalBursts24, arousalMoving24, "temporal"), 1000),
    bench("arousal_step_scores (freeform)", "24 bursts (~4h)", () => sb.arousal_step_scores(arousalTimes24, arousalBursts24, arousalMoving24, "freeform"), 1000),
    bench("arousal_flags (freeform)", "24 bursts (~4h)", () => sb.arousal_flags(arousalTimes24, arousalBursts24, arousalMoving24, "freeform"), 1000),
    bench("rhythm_score", `45s burst (${rr45s.length} beats)`, () => sb.rhythm_score(rr45s), 2000),
    bench("personal_baseline", "30 nights history", () => sb.personal_baseline(nights30, 7.0), 2000),
    bench("cut_bursts", "1,000 beats (~16 bursts)", () => sb.cut_bursts(stream1000t, stream1000rr), 300),
    // Large-scale stress (5000 beats)
    bench("pacer_score [5000]", "5,000 beats", () => sb.pacer_score(rr5000, 6.0), 50, 5),
    bench("breath_rate [5000]", "5,000 beats", () => sb.breath_rate(rr5000), 10, 2),
    bench("rhythm_score [5000]", "5,000 beats", () => sb.rhythm_score(rr5000), 100, 10),
    bench("cut_bursts [5000]", "5,000 beats", () => sb.cut_bursts(stream5000t, stream5000rr), 50, 5),
  ];

  return rows;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const rows = runTiming();
  console.log(`=== TIMING BENCHMARKS (Node ${process.version}) ===`);
  console.log("Function".padEnd(32) + "Input".padEnd(26) + "mean(ms)".padStart(10) + "p50(ms)".padStart(10) + "p95(ms)".padStart(10) + "max(ms)".padStart(10));
  for (const r of rows) {
    console.log(
      r.name.padEnd(32) +
      r.inputDesc.padEnd(26) +
      r.meanMs.toFixed(3).padStart(10) +
      r.p50.toFixed(3).padStart(10) +
      r.p95.toFixed(3).padStart(10) +
      r.max.toFixed(3).padStart(10)
    );
  }
}
