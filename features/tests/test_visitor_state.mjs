// PARITY: the browser's visitor builder (webapp/js/visitor/build.js) against the Python build (webapp/build_state.py)
// on the same REST pull. Feeds the presenter's own merged pull through the JS builder and compares every key the
// visitor state carries with webapp/data/state.json, which the Python built from that pull.
//
//   node features/tests/test_visitor_state.mjs [PULL_DIR] [STATE_JSON]
//   default PULL_DIR: the one folder under E:/sensorbio/data/live/<id>/merged   default STATE_JSON: webapp/data/state.json
//
// Prints only key names, counts and differences: no ids, no readings. Exit code 1 when any key differs by more than
// TOL (numbers) or at all (text, flags). Run it on the same machine as the Python build: hr_grid uses local time.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildVisitorState } from "../../webapp/js/visitor/build.js";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..", "..");
const TOL = 1e-6;   // the screens print at most 2 decimals; agreement is asked for far below that
let pull = process.argv[2];
if (!pull) {
  const live = "E:/sensorbio/data/live";
  const ids = existsSync(live) ? readdirSync(live, { withFileTypes: true }).filter(d => d.isDirectory() && existsSync(join(live, d.name, "merged"))) : [];
  if (ids.length !== 1) { console.error(`expected one merged pull under ${live}, found ${ids.length}`); process.exit(2); }
  pull = join(live, ids[0].name, "merged");
}
const statePath = process.argv[3] || join(ROOT, "webapp", "data", "state.json");
const read = (p, d) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);
const py = read(statePath);
const js = buildVisitorState({ sleep: read(join(pull, "sleep.json"), {}), biometrics: read(join(pull, "biometrics.json"), []) });

const worst = new Map();   // key -> {n, max, bad}
function cmp(key, a, b) {
  const w = worst.get(key) || { n: 0, max: 0, bad: 0, example: null };
  worst.set(key, w);
  w.n++;
  if (typeof a === "number" && typeof b === "number") {
    const d = Math.abs(a - b);
    if (d > w.max) w.max = d;
    if (d > TOL) { w.bad++; w.example ||= `${a} vs ${b}`; }
  } else if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) {
    if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) { a.forEach((x, i) => cmp(key, x, b[i])); w.n--; return; }
    w.bad++; w.max = Infinity; w.example ||= `${JSON.stringify(a)?.slice(0, 80)} vs ${JSON.stringify(b)?.slice(0, 80)}`;
  }
}
function deep(prefix, a, b) {
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) deep(`${prefix}.${k}`, a[k], b[k]);
  } else cmp(prefix, a, b);
}

// 1. state.nights: every night, every figure the REST pull gives
cmp("nights.(dates)", js.nights.map(n => n.date), py.nights.map(n => n.date));
const pyN = new Map(py.nights.map(n => [n.date, n]));
const NIGHT_JOIN_REST = ["mid_sleep_clock", "weekend", "regularity_reason", "debt_7d_h", "debt_nights", "debt_reason"];
for (const n of js.nights) {
  const p = pyN.get(n.date); if (!p) continue;
  for (const k of ["hours_asleep", "bedtime_h", "resting_hr", "resting_hrv", "sleep_score", "night_breath_band"]) cmp(`nights.${k}`, n[k], p[k]);
  deep("nights.expected", n.expected, p.expected);
  for (const k of NIGHT_JOIN_REST) cmp(`nights.nightly.${k}`, n.nightly[k], p.nightly[k]);
}
// 2. state.nightly.nights: everything that does not need the beat-to-beat intervals
cmp("nightly.nights.(dates)", js.nightly.nights.map(n => n.date), py.nightly.nights.map(n => n.date));
const pyM = new Map(py.nightly.nights.map(n => [n.date, n]));
for (const n of js.nightly.nights) {
  const p = pyM.get(n.date); if (!p) continue;
  for (const k of ["start_ms", "end_ms", "session_h", "hours_asleep", "hours_asleep_reason", "mid_sleep_clock", "mid_sleep_h", "weekend", "regularity_reason", "debt_7d_h", "debt_nights", "debt_reason"]) cmp(`nightly.nights.${k}`, n[k], p[k]);
  deep("nightly.nights.band", n.band, p.band);
  for (const c of ["breath_per_min", "spo2_pct"]) for (const k of ["value", "usual", "deviation", "off", "n_earlier", "direction"])
    cmp(`nightly.nights.off_usual.channels.${c}.${k}`, n.off_usual.channels[c][k], p.off_usual.channels[c][k]);
}
// 3. summaries
deep("nightly.summary.regularity", js.nightly.summary.regularity, py.nightly.summary.regularity);
deep("nightly.summary.usual.band_resting_hr", js.nightly.summary.usual.band_resting_hr, py.nightly.summary.usual.band_resting_hr);
deep("usual_range", js.usual_range, py.usual_range);
cmp("sleep_score_points_per_hour", js.sleep_score_points_per_hour, py.sleep_score_points_per_hour);
cmp("sleep_hours_cap", js.sleep_hours_cap, py.sleep_hours_cap);
// 4. the 5-minute readings: heart rate by local day and hour, and the newest reading
cmp("hr_grid.days", js.hr_grid.days, py.hr_grid.days);
cmp("hr_grid.hours", js.hr_grid.hours, py.hr_grid.hours);
js.hr_grid.bpm.forEach((row, i) => cmp("hr_grid.bpm", row, (py.hr_grid.bpm || [])[i]));
deep("latest", js.latest, py.latest);
cmp("meta.last_rest_reading_ms", js.meta.last_rest_reading_ms, py.meta.last_rest_reading_ms);
cmp("meta.sources.rest_readings", js.meta.sources.rest_readings, py.meta.sources.rest_readings);

let failed = 0;
const rows = [...worst.entries()].map(([k, w]) => { if (w.bad) failed++; return `${w.bad ? "DIFF" : "ok  "}  ${k.padEnd(58)} compared ${String(w.n).padStart(4)}  largest difference ${w.max === Infinity ? "text/flag differs" : w.max.toExponential(1)}${w.example ? "  e.g. " + w.example : ""}`; });
console.log(rows.join("\n"));
console.log(`\nnights ${js.nights.length} (python ${py.nights.length}); nightly nights ${js.nightly.nights.length} (python ${py.nightly.nights.length}); grid days ${js.hr_grid.days.length}`);
console.log("left out on purpose (need the raw export):", js.meta.missing.join(", "));
console.log(failed ? `\nFAIL: ${failed} keys differ` : `\nPASS: ${worst.size} keys agree within ${TOL}`);
process.exit(failed ? 1 : 0);
