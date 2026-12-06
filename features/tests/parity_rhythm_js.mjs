// Parity of the JavaScript learned irregular-rhythm model with Python (numpy + lightgbm).
// Vectors: tests/vectors/rhythm_score_learned.json, written by tests/make_rhythm_vectors.py (public benchmark
// readings and synthetic edge cases; no band stream).
//
// Checks, all to within 1e-9 (absolute):
//   1. every one of the 59 feature values of every reading
//   2. the final score of every reading
//   3. the tree walk alone on synthetic feature vectors (values on split thresholds, NaN, infinities)
//   4. inputs Python refuses are refused here too; non-finite or non-positive intervals throw
//   5. threshold_from_unseen_wearers on synthetic score sets
// It also reports how many values are identical to the last bit, whether any split decision differs between the
// Python and the JavaScript feature values, and the speed in readings per second.
//
// Run from the features folder:  node tests/parity_rhythm_js.mjs [--report <file.json>] [--wide <file>] [--browser <file>]
//   --wide     also check the score of every public dev reading (file from make_rhythm_vectors.py --wide)
//   --report   write a JSON summary (the app's receipt: appdata/rhythm_learned_parity.json)
//   --browser  copy a browser run's result into that summary
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as sb from "../js/index.js";
import { rhythm_score_learned, rhythm_features_learned, rhythm_model_raw, threshold_from_unseen_wearers,
  RHYTHM_LEARNED_CANDIDATE } from "../js/rhythm_learned.js";
import { RHYTHM_MODEL as M } from "../js/models/rhythm_model.js";

const here = dirname(fileURLToPath(import.meta.url));
const V = JSON.parse(readFileSync(join(here, "vectors", "rhythm_score_learned.json"), "utf8"));
const TOL = 1e-9;
const problems = [];
const fail = msg => { problems.push(msg); if (problems.length <= 12) console.log("  FAIL " + msg); };

if (V.candidate !== RHYTHM_LEARNED_CANDIDATE || V.model_sha256 !== M.source_sha256) {
  fail("the vectors and js/models/rhythm_model.js were made from different model files: re-run tools/dump_rhythm_model.py and tests/make_rhythm_vectors.py");
}
if (sb.rhythm_score_learned !== rhythm_score_learned) fail("js/index.js does not export rhythm_score_learned");

// ---- 1 + 2: features and score of every reading -----------------------------------------------------------------
const NF = 59;
const worstFeat = new Float64Array(NF);
let featValues = 0, featIdentical = 0, featBad = 0, worstFeatAll = 0;
let scoreIdentical = 0, scoreBad = 0, worstScore = 0, scoreMin = Infinity, scoreMax = -Infinity;
const groups = {};
const jsFeatures = [];
for (let i = 0; i < V.cases.length; i++) {
  const c = V.cases[i], rr = c.args[0], before = rr.slice();
  const g = (groups[c.name === "benchmark" ? "benchmark" : "edge"] ??= { n: 0, worstFeat: 0, worstScore: 0 });
  const f = rhythm_features_learned(rr);
  jsFeatures.push(f);
  if (f.length !== NF || c.features.length !== NF) fail(`case ${i} (${c.name}): feature count`);
  for (let j = 0; j < NF; j++) {
    const d = Math.abs(f[j] - c.features[j]);
    featValues++;
    if (Object.is(f[j], c.features[j])) featIdentical++;
    if (!(d <= TOL)) { featBad++; fail(`case ${i} (${c.name}) feature ${j}: python ${c.features[j]} js ${f[j]}`); }
    else { if (d > worstFeat[j]) worstFeat[j] = d; if (d > worstFeatAll) worstFeatAll = d; if (d > g.worstFeat) g.worstFeat = d; }
  }
  const s = rhythm_score_learned(rr), ds = Math.abs(s - c.expected);
  if (s === c.expected) scoreIdentical++;
  if (!(ds <= TOL)) { scoreBad++; fail(`case ${i} (${c.name}) score: python ${c.expected} js ${s}`); }
  else { if (ds > worstScore) worstScore = ds; if (ds > g.worstScore) g.worstScore = ds; }
  if (s < scoreMin) scoreMin = s;
  if (s > scoreMax) scoreMax = s;
  g.n++;
  if (rr.length !== before.length || rr.some((v, k) => v !== before[k])) fail(`case ${i}: the input array was modified`);
  if (i % 37 === 0 && rhythm_score_learned(Float64Array.from(rr)) !== s) fail(`case ${i}: a typed array gives a different score`);
}

// Would any split go a different way with JavaScript's feature values than with Python's? Walk both.
let decisions = 0, flipped = 0, closest = Infinity, differingDecisions = 0;
{
  let n0 = 0;
  const node0 = M.num_leaves.map(nl => { const v = n0; n0 += nl - 1; return v; });
  for (let i = 0; i < V.cases.length; i++) {
    const py = V.cases[i].features, js = jsFeatures[i];
    for (let t = 0; t < M.n_trees; t++) {
      let node = M.num_leaves[t] === 1 ? -1 : 0;
      while (node >= 0) {
        const k = node0[t] + node, j = M.split_feature[k], thr = M.threshold[k];
        const a = Math.abs(js[j]) > M.zero_threshold ? js[j] : 0, b = Math.abs(py[j]) > M.zero_threshold ? py[j] : 0;
        decisions++;
        if ((a <= thr) !== (b <= thr)) flipped++;
        if (!Object.is(js[j], py[j])) { differingDecisions++; closest = Math.min(closest, Math.abs(a - thr), Math.abs(b - thr)); }
        node = a <= thr ? M.left_child[k] : M.right_child[k];
      }
    }
  }
  if (flipped) fail(`${flipped} split decisions differ between Python's and JavaScript's feature values`);
}

// ---- 3: the tree walk alone --------------------------------------------------------------------------------------
const dec = v => (typeof v === "string" ? Number(v) : v);
let treeIdentical = 0, worstTree = 0;
for (let i = 0; i < V.tree_cases.length; i++) {
  const c = V.tree_cases[i], s = rhythm_model_raw(c.x.map(dec)), d = Math.abs(s - c.expected);
  if (s === c.expected) treeIdentical++;
  if (!(d <= TOL)) fail(`tree case ${i}: lightgbm ${c.expected} js ${s}`); else if (d > worstTree) worstTree = d;
}

// ---- 4: refused inputs -------------------------------------------------------------------------------------------
const throws = fn => { try { fn(); return false; } catch (e) { return e instanceof RangeError; } };
let refused = 0;
for (const c of V.raises) { if (throws(() => rhythm_score_learned(c.args[0]))) refused++; else fail(`'${c.name}' was not refused`); }
const ok = V.cases[0].args[0];
const bad = { "NaN": NaN, "zero": 0, "negative": -800, "Infinity": Infinity, "text": "800", "null": null, "missing": undefined };
let badRefused = 0;
for (const [name, v] of Object.entries(bad)) {
  const rr = ok.slice(); rr[3] = v;
  if (throws(() => rhythm_score_learned(rr))) badRefused++; else fail(`an interval that is ${name} was not refused`);
}

// ---- 5: threshold from unseen wearers ----------------------------------------------------------------------------
let thrChecks = 0, worstThr = 0, thrBad = 0;
for (const c of V.threshold_cases) {
  c.rates.forEach((rate, k) => {
    const got = threshold_from_unseen_wearers(c.scores_by_person, rate), d = Math.abs(got - c.expected[k]);
    thrChecks++;
    if (!(d <= 1e-12)) { thrBad++; fail(`threshold: python ${c.expected[k]} js ${got}`); } else if (d > worstThr) worstThr = d;
  });
}
if (!throws(() => threshold_from_unseen_wearers({ a: [] }))) { thrBad++; fail("threshold with no scores was not refused"); }

// ---- optional wide check: every public dev reading, score only (file from make_rhythm_vectors.py --wide) ----------
let wide = null;
{
  const w = process.argv.indexOf("--wide");
  if (w > 0 && process.argv[w + 1]) {
    const W = JSON.parse(readFileSync(process.argv[w + 1], "utf8"));
    if (W.model_sha256 !== M.source_sha256) fail("the wide file was made from a different model file");
    wide = { readings: W.readings.length, public_subjects: W.public_subjects, bit_identical: 0, over_tolerance: 0, max_abs_diff: 0 };
    for (let i = 0; i < W.readings.length; i++) {
      const s = rhythm_score_learned(W.readings[i]), d = Math.abs(s - W.scores[i]);
      if (s === W.scores[i]) wide.bit_identical++;
      if (!(d <= TOL)) { wide.over_tolerance++; fail(`wide reading ${i}: python ${W.scores[i]} js ${s}`); }
      else if (d > wide.max_abs_diff) wide.max_abs_diff = d;
    }
  }
}

// ---- speed -------------------------------------------------------------------------------------------------------
const bench = V.cases.filter(c => c.name === "benchmark").map(c => c.args[0]);
function rate(fn, items, seconds) {
  let n = 0, sink = 0;
  const t0 = performance.now();
  let t = t0;
  while (t - t0 < seconds * 1000) { for (const it of items) sink += fn(it); n += items.length; t = performance.now(); }
  return { perSecond: n / ((t - t0) / 1000), n, sink };
}
rate(rhythm_score_learned, bench, 0.5);                                   // warm up
const runs = [0, 1, 2, 3, 4].map(() => rate(rhythm_score_learned, bench, 0.6).perSecond).sort((a, b) => a - b);
const speed = runs[2];
const featSpeed = rate(rr => rhythm_features_learned(rr)[0], bench, 0.6).perSecond;
const benchFeats = bench.map(rr => rhythm_features_learned(rr));
const treeSpeed = rate(rhythm_model_raw, benchFeats, 0.6).perSecond;
const meanLen = bench.reduce((s, r) => s + r.length, 0) / bench.length;

// ---- report ------------------------------------------------------------------------------------------------------
const e = v => v.toExponential(2);
const passed = problems.length === 0;
console.log(`model ${RHYTHM_LEARNED_CANDIDATE}, ${M.n_trees} trees; vectors made with numpy ${V.made_with.numpy}, lightgbm ${V.made_with.lightgbm}`);
console.log(`readings: ${V.cases.length} (${groups.benchmark.n} benchmark from ${V.counts.public_subjects} public subjects, ${groups.edge.n} edge cases; ${V.counts.intervals_per_reading_min}..${V.counts.intervals_per_reading_max} intervals)`);
console.log(`${featBad ? "FAIL" : "PASS"} features: ${featValues} values, max |python - js| = ${e(worstFeatAll)} (benchmark ${e(groups.benchmark.worstFeat)}, edge ${e(groups.edge.worstFeat)}); identical to the last bit: ${featIdentical} (${(100 * featIdentical / featValues).toFixed(2)}%)`);
console.log(`${scoreBad ? "FAIL" : "PASS"} score:    ${V.cases.length} readings, max |python - js| = ${e(worstScore)}; identical to the last bit: ${scoreIdentical}; scores span ${scoreMin.toFixed(2)} .. ${scoreMax.toFixed(2)}`);
console.log(`${flipped ? "FAIL" : "PASS"} splits:   ${decisions} split decisions, ${flipped} differ between Python's and JavaScript's feature values` +
  (differingDecisions ? `; of the ${differingDecisions} taken on a value that differs in its last bits, the closest to its threshold is ${e(closest)} away` : ""));
console.log(`${treeIdentical === V.tree_cases.length ? "PASS" : "FAIL"} trees:    ${V.tree_cases.length} synthetic feature vectors, ${treeIdentical} identical to lightgbm, max |diff| = ${e(worstTree)}`);
console.log(`${refused === V.raises.length && badRefused === Object.keys(bad).length ? "PASS" : "FAIL"} refusals: ${refused}/${V.raises.length} inputs Python refuses (fewer than 5 intervals), ${badRefused}/${Object.keys(bad).length} bad interval values`);
console.log(`${thrBad ? "FAIL" : "PASS"} threshold_from_unseen_wearers: ${thrChecks} synthetic checks, max |diff| = ${e(worstThr)}`);
if (wide) console.log(`${wide.over_tolerance ? "FAIL" : "PASS"} wide:     ${wide.readings} readings (every public dev reading, ${wide.public_subjects} subjects), score max |python - js| = ${e(wide.max_abs_diff)}; identical to the last bit: ${wide.bit_identical}`);
console.log(`speed: ${Math.round(speed)} readings per second (median of 5 runs, one thread, Node ${process.versions.node}; mean ${meanLen.toFixed(0)} intervals per reading); features alone ${Math.round(featSpeed)}/s, trees alone ${Math.round(treeSpeed)}/s`);
console.log(passed ? "ALL PASS" : `FAILED: ${problems.length} problem(s)`);

const k = process.argv.indexOf("--report");
if (k > 0 && process.argv[k + 1]) {
  const file = rel => { const b = readFileSync(join(here, "..", rel)); return { path: "features/" + rel, bytes: b.length, sha256: createHash("sha256").update(b).digest("hex") }; };
  const res = JSON.parse(readFileSync(join(here, "..", "results.json"), "utf8")).features.find(x => x.numbers.some(n => n.candidate === RHYTHM_LEARNED_CANDIDATE));
  // --browser <file>: result of running the same readings in a real browser (a scratch page that imports
  // js/rhythm_learned.js and compares with the vectors; not part of this folder). Copied in as it was measured.
  const bi = process.argv.indexOf("--browser");
  const browser = bi > 0 && process.argv[bi + 1] ? { ...JSON.parse(readFileSync(process.argv[bi + 1], "utf8")),
    how: "one-off: a scratch page served on localhost imported js/rhythm_learned.js and compared every reading of the vectors file" } : null;
  const worstFeatures = Array.from(worstFeat).map((d, j) => ({ feature: j, max_abs_diff: d })).sort((a, b) => b.max_abs_diff - a.max_abs_diff).slice(0, 5);
  writeFileSync(process.argv[k + 1], JSON.stringify({
    what: "Parity of the browser (JavaScript) learned irregular-rhythm model with the Python original",
    passed, tolerance: TOL, candidate: RHYTHM_LEARNED_CANDIDATE, model_sha256: M.source_sha256,
    files_to_copy_into_the_app: [file("js/rhythm_learned.js"), file("js/models/rhythm_model.js")],
    use: { import: 'import { rhythm_score_learned } from "./rhythm_learned.js";  // keep models/rhythm_model.js beside it',
      call: "rhythm_score_learned(rr_ms) -> number, synchronous; rr_ms = the beat intervals (ms) of one reading, at least 5, all finite and above 0, else it throws RangeError",
      meaning: "Higher = the beat timing of that reading looks more like atrial fibrillation. A raw model output on an arbitrary scale, not a probability. It flags candidate irregular-rhythm episodes; it never detects or diagnoses, and a low score is not reassurance.",
      threshold: "There is no default threshold in this module. One is set by scoring readings of band wearers the model never saw and taking the person-weighted 1-in-2000 level (threshold_from_unseen_wearers); refit as wearers grow, report its spread, require persistence before any alert. Never reuse the development value 0.38." },
    sealed_results_from_results_json: { numbers: res.numbers.filter(n => n.candidate === RHYTHM_LEARNED_CANDIDATE), caveat: res.caveat, safe_wording: res.slide, do_not_claim: res.do_not_claim,
      note: "These are the Python model's sealed results. This test adds only that the JavaScript gives the same score; it did not re-run any sealed test." },
    python: V.made_with, node: process.versions.node,
    readings: { total: V.cases.length, benchmark: groups.benchmark.n, public_subjects: V.counts.public_subjects,
      subjects_by_public_dataset: V.counts.subjects_by_public_dataset, edge_cases: groups.edge.n,
      intervals_min: V.counts.intervals_per_reading_min, intervals_max: V.counts.intervals_per_reading_max,
      source: "rhythm benchmark v1, open dev inputs, public subjects only; no band stream" },
    features: { values_checked: featValues, max_abs_diff: worstFeatAll, bit_identical: featIdentical, over_tolerance: featBad, largest_differences: worstFeatures },
    score: { readings_checked: V.cases.length, max_abs_diff: worstScore, bit_identical: scoreIdentical, over_tolerance: scoreBad, min: scoreMin, max: scoreMax },
    split_decisions: { total: decisions, differing: flipped, on_values_differing_in_last_bits: differingDecisions, closest_distance_to_threshold: differingDecisions ? closest : null },
    tree_walk: { synthetic_vectors: V.tree_cases.length, identical_to_lightgbm: treeIdentical, max_abs_diff: worstTree },
    refusals: { fewer_than_5_intervals: refused, of: V.raises.length, bad_values: badRefused, of_bad_values: Object.keys(bad).length },
    threshold_function: { checks: thrChecks, max_abs_diff: worstThr },
    wide_check: wide ? { ...wide, source: "every reading of every public subject in the rhythm v1 open dev inputs, score only" } : null,
    speed: { readings_per_second: Math.round(speed), runs: runs.map(Math.round), features_only_per_second: Math.round(featSpeed), trees_only_per_second: Math.round(treeSpeed), mean_intervals_per_reading: meanLen, note: "one thread, Node; a phone browser will be slower" },
    browser_check: browser,
    not_checked: [browser ? "Firefox and Safari (other JavaScript engines: their Math.log and Math.pow may differ in the last bits)" : "any real browser (this run is Node only)",
      "a phone", "readings from the band (none are used in this test)", "what threshold to use: there is no default"],
    problems: problems.slice(0, 20),
  }, null, 1));
  console.log(`report written to ${process.argv[k + 1]}`);
}
process.exit(passed ? 0 : 1);
