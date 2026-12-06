// Calibration of the TRIALS engine (webapp/js/trials/engine.js): the engine's own receipt.
// Runs the real engine on simulated 14-night trials:
//   - with NO real effect, to count how often it wrongly stamps MOVED IT (must be near or below 5%);
//   - with a known effect of several sizes, to count how often it catches it.
// The no-effect cases are built to be hard on a trial: nights that follow each other (one bad night makes the next one
// bad), a slow drift across the fortnight, a step change halfway, a weekend effect, heavy tails and a 3-night illness,
// nights the band misses (at random and in runs), nights not followed (at random, and on purpose on bad days).
// Night-to-night spread is in units of the wearer's own standard deviation, so the screen can turn it into beats a
// minute for any wearer. Two shapes: a normal curve, and the presenter's own nights (centred, resampled). No raw night
// values are written out.
//
//   node features/tests/test_trials_engine.mjs            (prints the table)
//   node features/tests/test_trials_engine.mjs --write    (also writes webapp/data/trials_calibration.json)
// A second, independent check (different generator and code, same cases) was run by the tester; its numbers are in
// webapp/TRIALS_REPORT.md.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as E from "../../webapp/js/trials/engine.js";

const here = dirname(fileURLToPath(import.meta.url)), web = join(here, "..", "..", "webapp");
const WRITE = process.argv.includes("--write");
const r = E.rng(20261206);
const gauss = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const t3 = () => { const z = gauss(); let c = 0; for (let i = 0; i < 3; i++) c += gauss() ** 2; return z / Math.sqrt(c / 3) / Math.sqrt(3); };

// the presenter's nights, centred and scaled to unit spread, per measure (only the shape is kept)
const shapes = {};
const statePath = join(web, "data", "state.json");
if (existsSync(statePath)) {
  const state = JSON.parse(readFileSync(statePath, "utf8"));
  const rows = (state.nights || []).map(n => ({ date: n.date, n, hours: n.hours_asleep }));
  for (const m of Object.keys(E.MEASURES)) {
    const v = rows.map(x => E.MEASURES[m].read(x).value).filter(x => x !== null);
    const s = E.sd(v), mu = v.reduce((a, b) => a + b, 0) / v.length;
    if (v.length >= 5 && s > 0) shapes[m] = { z: v.map(x => (x - mu) / s), n: v.length };
  }
}

// The everyday case used for the catch rates and for "what this trial can see":
// one night leans on the last (0.5), a drift of 1 spread across the fortnight, Friday and Saturday nights half a spread
// worse, 1 night in 10 with no reading (the presenter's rate: the 4 h rule), 1 in 20 not followed.
const BASE = { phi: 0.5, drift: 1, weekend: 0.5, miss: 0.10, skip: 0.05 };

function simulate(spec, effectSd = 0) {
  const s = { ...spec };
  const direction = s.direction || (r() < 0.5 ? "lower" : "higher"), sign = direction === "lower" ? -1 : 1;
  const startDay = Math.floor(r() * 7);                                   // the weekday the trial starts
  const t = E.createTrial({ id: "sim", habit: "screens", measure: "fixed_hr", direction, start_date: E.addDays("2026-01-05", startDay), seed: Math.floor(r() * 2 ** 32) });
  const noise = s.draw || (s.tails ? t3 : gauss), phi = s.phi || 0, inn = Math.sqrt(1 - phi * phi);
  const sick = s.sick && r() < s.sick ? Math.floor(r() * 12) : -99, gap = s.gapRun && r() < s.gapRun ? Math.floor(r() * 12) : -99;
  const rows = [], skipped = [];
  let ar = noise();
  for (let k = 0; k < t.nights; k++) {
    if (k) ar = phi * ar + inn * noise();
    const dow = (startDay + k) % 7;                                        // evening weekday, 4 = Friday, 5 = Saturday
    let v = ar + (s.drift || 0) * (k / (t.nights - 1) - 0.5) + (s.step && k >= 7 ? s.step : 0)
      + (s.weekend && (dow === 4 || dow === 5) ? s.weekend : 0) + (k >= sick && k < sick + 3 ? 3 : 0);
    const on = t.order[k] === "ON";
    // not followed: at random, or (badDays) an ON night dropped when the night runs bad for the named direction
    if ((s.skip && r() < s.skip) || (s.badDays && on && -sign * v > 0.8 && r() < s.badDays)) skipped.push(k);
    if (on) v += sign * effectSd;
    if ((s.miss && r() < s.miss) || (k >= gap && k < gap + 3)) continue;   // the band has no reading
    rows.push({ date: E.bandDateOf(t, k), n: { nightly: { matched_hr_bpm: 55 + v } } });
  }
  t.skipped = skipped;
  return E.analyse(t, rows, { today: "2026-03-01" });
}
function run(n, spec, effectSd = 0) {
  const c = { moved: 0, none: 0, short: 0 };
  for (let i = 0; i < n; i++) c[simulate(spec, effectSd).verdict]++;
  const finished = n - c.short;
  return { trials: n, moved: c.moved / n, no_clear_change: c.none / n, not_enough: c.short / n, moved_when_enough: finished ? c.moved / finished : null };
}
const pct = x => (100 * x).toFixed(1) + "%";
const t0 = Date.now();

// 1. no real effect
const CASES = [
  ["Nights from a normal curve, all recorded, all followed", {}],
  ["Each night leans on the last (0.6)", { phi: 0.6 }],
  ["Leaning nights, plus a drift of 2 spreads across the fortnight and a weekend effect", { phi: 0.6, drift: 2, weekend: 0.8 }],
  ["The everyday case: leaning nights, drift, weekend, 1 night in 10 missing, 1 in 20 not followed", BASE],
  ["Everyday case, plus a 3-night gap in the band in 3 trials of 10", { ...BASE, gapRun: 0.3 }],
  ["Strongly leaning nights (0.8) and a step of 1.5 spreads halfway", { phi: 0.8, step: 1.5 }],
  ["Heavy tails, and a 3-night illness in 1 trial in 5", { phi: 0.4, tails: true, sick: 0.2 }],
  ["ON nights dropped on bad days (the worst kind of not following)", { phi: 0.6, drift: 2, weekend: 0.8, badDays: 1 }],
];
const nullRuns = CASES.map(([name, spec]) => ({ case: name, ...run(1500, spec) }));
for (const [m, s] of Object.entries(shapes)) {
  const draw = () => s.z[Math.floor(r() * s.z.length)];
  nullRuns.push({ case: `Nights resampled from the presenter's ${E.MEASURES[m].short.toLowerCase()} (${s.n} nights), everyday missing and not followed`, ...run(1000, { draw, miss: 0.1, skip: 0.05 }) });
}
const nullTotal = nullRuns.reduce((a, x) => a + x.trials, 0), nullMoved = nullRuns.reduce((a, x) => a + x.moved * x.trials, 0) / nullTotal;
const worst = nullRuns.reduce((a, x) => (x.moved > a.moved ? x : a), nullRuns[0]);

// 2. known effects, in units of the wearer's spread, in the everyday case
const sizes = [0.5, 1, 1.5, 2, 2.5, 3];
const power = sizes.map(s => ({ effect_in_sd: s, ...run(1500, BASE, s) }));
function at80(key) {
  for (let i = 1; i < power.length; i++) if (power[i - 1][key] < 0.8 && power[i][key] >= 0.8) {
    const a = power[i - 1], b = power[i]; return a.effect_in_sd + (0.8 - a[key]) / (b[key] - a[key]) * (b.effect_in_sd - a.effect_in_sd);
  }
  return power[0][key] >= 0.8 ? power[0].effect_in_sd : null;
}
const d80 = at80("moved"), d80enough = at80("moved_when_enough");   // the screen uses d80: short trials count as misses
const shortRate = power.reduce((a, x) => a + x.not_enough, 0) / power.length;

console.log(`TRIALS engine calibration (${E.ENGINE_VERSION}), ${((Date.now() - t0) / 1000).toFixed(1)} s`);
for (const x of nullRuns) console.log(`  ${x.case.slice(0, 100).padEnd(100)} wrongly MOVED IT ${pct(x.moved).padStart(6)}  (not enough nights ${pct(x.not_enough)}, n=${x.trials})`);
console.log(`  ALL NO-EFFECT TRIALS: wrongly MOVED IT ${pct(nullMoved)} of ${nullTotal}; worst case ${pct(worst.moved)}`);
for (const x of power) console.log(`  effect ${x.effect_in_sd} spreads: caught ${pct(x.moved)} of all, ${pct(x.moved_when_enough)} of trials with enough nights (not enough nights ${pct(x.not_enough)})`);
console.log(`  80% catch, counting short trials as misses: about ${d80 === null ? "beyond 3" : d80.toFixed(2)} spreads; among trials with enough nights: ${d80enough === null ? "beyond 3" : d80enough.toFixed(2)}`);
const ok = nullMoved <= 0.05 && worst.moved <= 0.055;
console.log(ok ? "PASS: false MOVED IT rate near or below 5% in every case" : "FAIL: false MOVED IT rate above 5%");

if (WRITE) {
  const r4 = x => Number(x.toFixed(4));
  const doc = {
    what: "Calibration of the Trials engine on simulated 14-night trials. SIMULATION: no real person did these trials.",
    engine: E.ENGINE_VERSION, made_local: new Date().toLocaleString("en-CA", { hour12: false }), script: "features/tests/test_trials_engine.mjs",
    design: { nights: E.NIGHTS, block: E.BLOCK, min_per_arm: E.MIN_PER_ARM, alpha: E.ALPHA, resamples: E.RESAMPLES, rule: E.RULES[0] },
    everyday_case: { leaning: BASE.phi, drift_in_sd: BASE.drift, weekend_in_sd: BASE.weekend, missing_night_rate: BASE.miss, not_followed_rate: BASE.skip,
      words: "each night leans on the last, a slow drift, a weekend effect, 1 night in 10 with no reading, 1 in 20 not followed" },
    false_moved: { rate: r4(nullMoved), worst_case: r4(worst.moved), worst_case_name: worst.case, trials: nullTotal,
      cases: nullRuns.map(x => ({ case: x.case, trials: x.trials, moved: r4(x.moved), no_clear_change: r4(x.no_clear_change), not_enough: r4(x.not_enough) })) },
    catch_rate: power.map(x => ({ effect_in_sd: x.effect_in_sd, moved: r4(x.moved), moved_when_enough: r4(x.moved_when_enough), not_enough: r4(x.not_enough), trials: x.trials })),
    not_enough_rate: r4(shortRate),
    detectable_80_in_sd: d80 === null ? null : Number(d80.toFixed(2)),
    detectable_80_basis: "the change stamped MOVED IT in 4 trials of 5 in the everyday case, counting trials that end NOT ENOUGH NIGHTS as misses",
    detectable_80_in_sd_when_enough: d80enough === null ? null : Number(d80enough.toFixed(2)),
    spread_source: "the presenter's own nights, used only for the shape of night-to-night variation; no values are stored here",
    not_checked: [
      "Habits whose effect lasts into the next night: an ON night can lift the OFF night after it, which hides a real effect, or cost the OFF night after it, which can make a habit look better than it is.",
      "A wearer who marks nights as not followed after seeing the band's numbers. The screen only lets tonight be marked.",
      "Real trials: none has finished yet.",
    ],
    passed: ok,
  };
  writeFileSync(join(web, "data", "trials_calibration.json"), JSON.stringify(doc, null, 2) + "\n");
  console.log("wrote webapp/data/trials_calibration.json");
}
process.exit(ok ? 0 : 1);
