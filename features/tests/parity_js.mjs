// Check the JavaScript modules against the Python test vectors (tests/vectors/*.json) to within 1e-6.
// Run from the features folder: node tests/parity_js.mjs
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as sb from "../js/index.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "vectors");
const TOL = 1e-6;
let worst = 0, fails = 0;

function cmp(a, b, path) {
  if (a === null || b === null || typeof a !== "object") {
    if (typeof a === "number" && typeof b === "number") {
      const d = Math.abs(a - b);
      worst = Math.max(worst, d);
      if (!(d <= TOL)) { fails++; if (fails < 10) console.log(`  mismatch ${path}: py=${a} js=${b}`); }
    } else if (a !== b) { fails++; if (fails < 10) console.log(`  mismatch ${path}: py=${a} js=${b}`); }
    return;
  }
  for (const k of Object.keys(a)) cmp(a[k], b == null ? undefined : b[k], `${path}.${k}`);
}

let allOk = true;
for (const f of readdirSync(dir).filter(n => n.endsWith(".json")).sort()) {
  const v = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const before = fails; worst = 0;
  v.cases.forEach((c, i) => cmp(c.expected, sb[v.function](...c.args), `${v.function}[${i}]`));
  const ok = fails === before;
  allOk &&= ok;
  console.log(`${ok ? "PASS" : "FAIL"} ${v.function}: ${v.cases.length} cases, max|diff|=${worst.toExponential(2)}`);
}
console.log(allOk ? "ALL PASS" : "SOME FAILED");
process.exit(allOk ? 0 : 1);
