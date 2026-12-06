// Run all fuzz, invariant, and timing suites against webapp/js/sb/*.js.
// Usage: node gemini/tests/run_all.mjs
import { runFuzzProperties } from "./fuzz_properties.mjs";
import { runInvariants } from "./invariants.mjs";
import { runTiming } from "./timing.mjs";

console.log("Running seeded fuzz & property tests...");
const fuzz = await runFuzzProperties();
console.log(`Fuzz/property checks: ${fuzz.totalChecks}, Failures: ${fuzz.failures.length}`);
const grouped = new Map();
for (const f of fuzz.failures) {
  const key = `${f.fn} | ${f.category} | ${f.detail}`;
  if (!grouped.has(key)) grouped.set(key, { count: 0, example: f });
  grouped.get(key).count++;
}
for (const [, { count, example }] of grouped) {
  console.log(`  [${count}x] ${example.fn} (${example.category}/${example.label}): ${example.detail}`);
}

console.log("\nRunning behavioral invariant tests...");
const inv = runInvariants();
const invFails = inv.filter(r => !r.ok);
console.log(`Invariant checks: ${inv.length}, Passed: ${inv.length - invFails.length}, Failed: ${invFails.length}`);
for (const f of invFails) {
  console.log(`  FAIL [${f.suite}] ${f.name}: ${f.detail}`);
}

console.log("\nRunning timing benchmarks...");
const timing = runTiming();
console.log("Function".padEnd(32) + "Input".padEnd(26) + "mean(ms)".padStart(10) + "p50(ms)".padStart(10) + "p95(ms)".padStart(10) + "max(ms)".padStart(10));
for (const r of timing) {
  console.log(
    r.name.padEnd(32) +
    r.inputDesc.padEnd(26) +
    r.meanMs.toFixed(3).padStart(10) +
    r.p50.toFixed(3).padStart(10) +
    r.p95.toFixed(3).padStart(10) +
    r.max.toFixed(3).padStart(10)
  );
}

const totalFails = fuzz.failures.length + invFails.length;
console.log(`\nDone. Total failures found: ${totalFails}`);
