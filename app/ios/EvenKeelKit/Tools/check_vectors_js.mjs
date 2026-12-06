// Checks every feature vector in ../Tests/EvenKeelKitTests/Vectors against the JavaScript port in features/js,
// within 1e-6 absolute (null must match null, booleans and integers exactly). The two engine files
// (breathe_session, rhythm_session) are not feature calls and are skipped. Exit code 1 on any mismatch.
// Run from anywhere: node app/ios/EvenKeelKit/Tools/check_vectors_js.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as sb from "../../../../features/js/index.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const VECTORS = join(HERE, "..", "Tests", "EvenKeelKitTests", "Vectors");
const TOL = 1e-6;

// file name -> [minimum case count, call with the positional Python arguments]
const FILES = {
  pacer_score: [60, (a) => sb.pacer_score(a[0], a[1])],
  pacer_session: [10, (a) => sb.pacer_session(a[0], a[1], a[2], a[3])],
  breath_rate: [40, (a) => sb.breath_rate(a[0])],
  rhythm_score: [40, (a) => sb.rhythm_score(a[0])],
  arousal_step_scores: [12, (a) => sb.arousal_step_scores(a[0], a[1], a[2], a[3])],
  personal_baseline: [12, (a) => sb.personal_baseline(a[0], a[1])],
  cut_bursts: [3, (a) => sb.cut_bursts(a[0], a[1], a[2])],
};

// Returns the largest absolute numeric difference, or Infinity on a structural mismatch.
function diff(got, want, path, problems) {
  if (want === null || want === undefined) {
    if (got === null || got === undefined) return 0;
    problems.push(`${path}: got ${JSON.stringify(got)}, expected null`);
    return Infinity;
  }
  if (typeof want === "boolean") {
    if (got === want) return 0;
    problems.push(`${path}: got ${got}, expected ${want}`);
    return Infinity;
  }
  if (typeof want === "number") {
    if (typeof got !== "number" || !Number.isFinite(got)) {
      problems.push(`${path}: got ${got}, expected ${want}`);
      return Infinity;
    }
    const e = Math.abs(got - want);
    if (e > TOL) problems.push(`${path}: got ${got}, expected ${want} (error ${e})`);
    return e;
  }
  if (Array.isArray(want)) {
    const g = got === null || got === undefined ? null : Array.from(got);
    if (!g || g.length !== want.length) {
      problems.push(`${path}: length ${g ? g.length : "none"}, expected ${want.length}`);
      return Infinity;
    }
    let m = 0;
    for (let i = 0; i < want.length; i++) m = Math.max(m, diff(g[i], want[i], `${path}[${i}]`, problems));
    return m;
  }
  if (typeof want === "object") {
    if (got === null || typeof got !== "object") {
      problems.push(`${path}: got ${JSON.stringify(got)}, expected an object`);
      return Infinity;
    }
    const keys = new Set([...Object.keys(want), ...Object.keys(got)]);
    let m = 0;
    for (const k of keys) {
      if (!(k in want) || !(k in got)) {
        problems.push(`${path}.${k}: key missing on one side`);
        m = Infinity;
        continue;
      }
      m = Math.max(m, diff(got[k], want[k], `${path}.${k}`, problems));
    }
    return m;
  }
  problems.push(`${path}: unexpected expected value ${JSON.stringify(want)}`);
  return Infinity;
}

let failed = false;
for (const [name, [minimum, call]] of Object.entries(FILES)) {
  const file = JSON.parse(readFileSync(join(VECTORS, `${name}.json`), "utf8"));
  const cases = file.cases;
  let maxErr = 0;
  const problems = [];
  for (const c of cases) {
    let got;
    try {
      got = call(c.args);
    } catch (err) {
      problems.push(`${c.name}: threw ${err.message}`);
      maxErr = Infinity;
      continue;
    }
    maxErr = Math.max(maxErr, diff(got, c.expected, c.name, problems));
  }
  if (cases.length < minimum) problems.push(`${cases.length} cases, need at least ${minimum}`);
  console.log(`${name}: ${cases.length} cases, max abs error ${maxErr}`);
  if (problems.length) {
    failed = true;
    for (const p of problems.slice(0, 20)) console.log(`  FAIL ${p}`);
  }
}
console.log(failed ? "FAILED" : "OK: every feature vector matches features/js within 1e-6");
process.exit(failed ? 1 : 0);
