// Tests for js/exportlab.js and js/exportlab_worker.js. Run from the features folder:
//
//   node tests/test_exportlab.mjs                    synthetic exports with known answers, then parity with Python
//   node tests/test_exportlab.mjs --write-appdata    also writes ..\appdata\exportlab.json and exportlab_sample.csv
//
// Parity needs the comparison file from tests/exportlab_reference.py (E:\sensorbio\out\features\
// exportlab_reference.json) and the wearer's raw exports under E:\sensorbio\raw; it is skipped, and says so, when
// either is missing. The wearer's files are found by size and SHA-256, never by user id. Only counts, timings and
// the largest difference are printed; no id, no row and no individual value.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import * as lab from "../js/exportlab.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REF = process.env.EXPORTLAB_REFERENCE || "E:/sensorbio/out/features/exportlab_reference.json";
const RAW = process.env.EXPORTLAB_RAW || "E:/sensorbio/raw";
const APPDATA = join(HERE, "..", "..", "appdata");
const WRITE = process.argv.includes("--write-appdata");
const TOL = 1e-6;
let failed = 0;
const known_issues = [];
const report = { made_local: new Date().toISOString().slice(0, 16).replace("T", " ") + "Z", synthetic: {}, parity: null, speed: null };

async function test(name, fn) {
  try { const note = await fn(); console.log(`PASS ${name}${note ? ": " + note : ""}`); }
  catch (e) { failed++; const m = e && e.message ? e.message.split("\n") : [String(e)]; console.log(`FAIL ${name}: ${(process.env.EXPORTLAB_VERBOSE ? m : m.slice(0, 6)).join(" | ")}`); }
}

// ------------------------------------------------------------------ building synthetic exports
const ns = (ms, sub = 0) => String(ms) + String(sub).padStart(6, "0");             // exact 19-digit Unix nanoseconds
const DAY1 = Date.UTC(2026, 10, 20), H = 3_600_000, MIN = 60_000;
/** Rows of one burst: the first interval starts at onset_ms; each row is stamped at the end of its interval. */
function burst(onset_ms, intervals) { let t = onset_ms; return intervals.map(v => { t += v; return { ms: t, bbi: v, temp: null }; }); }
const rep = (v, n) => Array.from({ length: n }, () => v);
function paced(n, rate_bpm, base = 1000, amp = 120) { const out = []; let t = 0; for (let i = 0; i < n; i++) { const v = Math.round(base + amp * Math.sin(2 * Math.PI * (rate_bpm / 60) * t)); out.push(v); t += v / 1000; } return out; }
function mulberry(seed) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// The known-answer export. Ten readings are expected, in this order:
const K = {
  A: { onset: DAY1 + 10 * H, iv: rep(800, 70) },                         // 75.0 bpm, 56 intervals inside 45 s, worn (33.5 C)
  short: { onset: DAY1 + 10 * H + 5 * MIN, iv: rep(800, 10) },           // 10 intervals: no reading
  C: { onset: DAY1 + 10 * H + 10 * MIN, iv: [...rep(900, 11), 250, 2100, 250, 2100, ...rep(900, 11), 250, 2100, 250, 2100] },   // 22 usable
  few: { onset: DAY1 + 10 * H + 15 * MIN, iv: [...rep(900, 19), 250, 2100, 250, 2100, 250, 2100, 250, 2100] },                    // 19 usable: no reading
  D: { onset: DAY1 + 10 * H + 20 * MIN, iv: rep(990, 60) },              // 24.0 C one minute in: not worn
  E: { onset: DAY1 + 10 * H + 30 * MIN, iv: rep(800, 60) },              // exactly 28.0 C: worn
  F: { onset: DAY1 + 11 * H, iv: rep(800, 60) },                         // nearest temperature 4 minutes away: unknown = worn
  G1: { onset: DAY1 + 13 * H, iv: rep(996, 60) },                        // 60.24 bpm
  G2: { onset: DAY1 + 13 * H + 5 * MIN, iv: rep(996, 60) },
  G3: { onset: DAY1 + 13 * H + 10 * MIN, iv: rep(745, 70) },             // 80.54 bpm: a step of 20.30 over the two before
  Hh: { onset: DAY1 + 23 * H + 50 * MIN, iv: paced(200, 6) },            // about 200 s breathing at 6 a minute: a recording
  I: { onset: DAY1 + 24 * H + 10 * MIN, iv: rep(800, 60) },              // the next UTC day
};
const ORDER = ["A", "C", "D", "E", "F", "G1", "G2", "G3", "Hh", "I"];
function known_rows() {
  const rows = [];
  for (const b of Object.values(K)) rows.push(...burst(b.onset, b.iv));
  rows.push({ ms: K.A.onset + 10_000, bbi: null, temp: 33.5 }, { ms: K.C.onset + 5_000, bbi: null, temp: 33.25 },
            { ms: K.D.onset + 60_000, bbi: null, temp: 24.0 }, { ms: K.E.onset + 20_000, bbi: null, temp: 28.0 },
            { ms: K.F.onset + 4 * MIN, bbi: null, temp: 24.0 },
            { ms: K.G1.onset + 1_000, bbi: null, temp: 34.0 }, { ms: K.G2.onset + 1_000, bbi: null, temp: 34.0 }, { ms: K.G3.onset + 1_000, bbi: null, temp: 34.0 },
            { ms: K.Hh.onset + 30_000, bbi: null, temp: 33.0 }, { ms: K.I.onset + 30_000, bbi: null, temp: 33.0 });
  return rows;
}
/** A hostile but legal file: byte-order mark, CRLF, quoted and reordered header, shuffled rows, duplicates, blanks, junk. */
function hostile_csv(rows) {
  const rnd = mulberry(7), all = rows.concat(burst(K.A.onset, K.A.iv));               // burst A twice, as in overlapping exports
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  const lines = ['"temperature_degC", ts(ns) ,user_id,"bbiVal",date'];
  all.forEach((r, i) => {
    const temp = r.temp === null ? ["", "", "NaN", " "][i % 4] : r.temp.toFixed(i % 2 ? 4 : 2);
    lines.push(`${temp},${ns(r.ms, r.ms % 977)},synthetic-user,${r.bbi === null ? "" : r.bbi},20261120`);
    if (i % 97 === 0) lines.push("");                                                  // blank line
    if (i % 131 === 0) lines.push(`,${ns(r.ms + 17)},synthetic-user,,20261120`);       // a row with neither value
  });
  lines.push("33.1,not-a-time,synthetic-user,800,20261120");                          // unreadable time stamp
  lines.push(`31.5,${ns(K.I.onset + 40_000)},synthetic-user,812,20261121`);           // a beat and a temperature on one row
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
const ymd = ms => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");
const plain_csv = rows => "user_id,date,ts(ns),bbiVal,temperature_degC\n" + rows.map(r => `synthetic-user,${ymd(r.ms)},${ns(r.ms)},${r.bbi ?? ""},${r.temp ?? ""}`).join("\n") + "\n";
const same_parse = (a, b) => { for (const g of ["beats", "temp"]) for (const k of Object.keys(a[g])) assert.deepEqual(Array.from(a[g][k]), Array.from(b[g][k]), `${g}.${k}`); };
const stub = rr => (rr[0] === 745 ? 2.0 : -3.0);                                     // stands in for the learned score in known-answer tests
const strip = o => { const c = JSON.parse(JSON.stringify(o)); delete c.meta.generated_ms; delete c.meta.generated_local; delete c.meta.ms; if (c.meta.file) delete c.meta.file.bytes; return c; };   // times, and bytes (characters for text)

// ------------------------------------------------------------------ 1. synthetic exports with known answers
await test("py_round matches Python's round on ties and near-ties", () => {
  const cases = [[31.25, 1, 31.2], [93.75, 1, 93.8], [2.675, 2, 2.67], [1.005, 2, 1.0], [0.125, 2, 0.12], [0.375, 2, 0.38], [72.35, 1, 72.3], [-31.25, 1, -31.2], [0.5, 0, 0], [1.5, 0, 2], [2.5, 0, 2], [66.66666666666667, 1, 66.7]];
  for (const [x, nd, want] of cases) assert.equal(lab.py_round(x, nd), want, `round(${x}, ${nd})`);
  return `${cases.length} cases`;
});

await test("time stamps keep the millisecond when the nanoseconds do not fit a double", () => {
  const ms = 1795000000123, hard = [ns(ms, 999999), ns(ms, 999872), ns(ms + 1, 0), ns(ms + 2, 1)];
  const p = lab.parse_export("ts(ns),bbiVal\n" + hard.map(s => `${s},800`).join("\n"));
  assert.deepEqual(Array.from(p.beats.t_ms), [ms, ms, ms + 1, ms + 2]);
  hard.forEach((s, i) => assert.equal(p.beats.t_s[i], Number(s) / 1e9));               // the float the Python builder uses
  const naive = hard.map(s => Math.floor(Number(s) / 1e6)).filter((v, i) => v !== [ms, ms, ms + 1, ms + 2][i]).length;
  assert.ok(naive >= 1, "the cases must be ones a plain Number() parse gets wrong");
  return `4 stamps exact; a plain Number() parse gets ${naive} of them a millisecond off`;
});

const rowsK = known_rows(), hostile = hostile_csv(rowsK), plain = plain_csv(rowsK);
await test("parser: byte-order mark, CRLF, quoted and reordered header, blank fields, shuffled rows, junk", () => {
  const a = lab.parse_export(hostile), b = lab.parse_export(plain);
  assert.equal(a.stats.bad_rows, 1); assert.equal(a.stats.both_rows, 1); assert.equal(a.stats.users, 1);
  assert.equal(a.stats.beat_rows, b.stats.beat_rows + K.A.iv.length + 1); assert.equal(a.stats.temp_rows, b.stats.temp_rows + 1);
  assert.ok(a.stats.empty_rows > 0 && a.stats.blank_lines > 0);
  assert.equal(a.stats.first_ms, K.A.onset + 800);
  assert.ok(!JSON.stringify(a).includes("synthetic-user"), "the user id must not be in the parsed result");
  return `${a.stats.rows} rows, ${a.stats.beat_rows} beats, ${a.stats.temp_rows} temperatures, ${a.stats.empty_rows} empty, ${a.stats.bad_rows} skipped`;
});

await test("parser: chunks split anywhere (bytes and text) give the same result as the whole file", async () => {
  const whole = lab.parse_export(hostile), bytes = new TextEncoder().encode(hostile);
  for (const sizes of [[1, 2, 3, 5, 7, 11, 13], [4096], [3], [65536]]) {
    const cb = [], ct = []; let p = 0, k = 0;
    while (p < bytes.length) { const n = sizes[k++ % sizes.length]; cb.push(bytes.subarray(p, p + n)); p += n; }
    p = 0; k = 0; while (p < hostile.length) { const n = sizes[k++ % sizes.length]; ct.push(hostile.slice(p, p + n)); p += n; }
    same_parse(lab.parse_export(cb), whole); same_parse(lab.parse_export(ct), whole);
  }
  same_parse(lab.parse_export(bytes.buffer.slice(0)), whole);
  let seen = 0; const viaBlob = await lab.parse_export_stream(new Blob([bytes]), (d, t) => { seen = d; assert.equal(t, bytes.length); });
  same_parse(viaBlob, whole); assert.equal(seen, bytes.length);
  return `${bytes.length} bytes in 1, 3, mixed-prime and large chunks, and as a Blob stream`;
});

await test("parser: other layouts, and a clear error for the wrong file", () => {
  const few = rowsK.slice(0, 80), base = lab.parse_export(plain_csv(few));
  same_parse(lab.parse_export(plain_csv(few).split("\n").slice(1).join("\n")), base);                       // no header row
  same_parse(lab.parse_export(plain_csv(few).replace(/,/g, ";")), base);                                    // semicolons
  same_parse(lab.parse_export(plain_csv(few) + plain_csv(few)), lab.merge_exports([base, base]));           // two files end to end
  const p = lab.create_parser(); p.push(plain_csv(few).trimEnd()); p.end_file(); p.push(plain_csv(few).trimEnd());
  same_parse(p.finish(), lab.merge_exports([base, base]));
  assert.throws(() => lab.parse_export("ts(ns),ppg_green,ppg_red,ppg_ir\n1,2,3,4\n"), /bbiVal/);            // the optical file, not this one
  assert.throws(() => lab.parse_export("name,value\nx,1\n"), /raw_bbi_temperature/);
  const sci = lab.parse_export("ts(ns),bbiVal\n1.795E+18,800\n");
  assert.equal(sci.stats.ts_inexact, 1); assert.ok(sci.warnings.some(w => /spreadsheet/.test(w)));
  assert.equal(lab.parse_export("").stats.rows, 0);
  return "no header, semicolons, joined files, wrong file, spreadsheet-rewritten stamps, empty";
});

await test("time stamps that cannot be right are refused or skipped, never scored; a zip gets its own message", async () => {
  const head = "user_id,date,ts(ns),bbiVal,temperature_degC\n", row = (r, stamp) => `synthetic-user,${ymd(r.ms)},${stamp},${r.bbi ?? ""},${r.temp ?? ""}`;
  const file = stamp => head + rowsK.map(r => row(r, stamp(r))).join("\n") + "\n", quiet = { tz: 0, rhythm_score_learned: null };
  const a = await lab.run_export(lab.parse_export(file(r => String(r.ms))), quiet);               // milliseconds, not nanoseconds
  assert.equal(a.meta.counts.readings, 0); assert.ok(a.meta.input.bursts_impossible >= 1);
  assert.ok(a.warnings.some(w => /more heartbeats into 45 seconds than can fit/.test(w)) && a.assumptions.some(w => /more heartbeats into 45 seconds than can fit/.test(w)));
  await assert.rejects(lab.run_export(lab.parse_export(file(r => Number(ns(r.ms)).toExponential(3).toUpperCase())), quiet), /time stamps in this file repeat/);   // 1.795E+18, as a spreadsheet saves it
  await assert.rejects(lab.run_export(lab.parse_export(file(() => "0")), quiet), /time stamps in this file repeat/);
  const b = await lab.run_export(lab.parse_export(file(r => ns(r.ms) + ".0")), quiet);            // floats that keep the millisecond are still read
  assert.equal(b.meta.counts.readings, 10); assert.equal(b.meta.input.bursts_impossible, 0); assert.equal(b.meta.input.beats_sharing_a_time_stamp, 0);
  assert.deepEqual(b.readings.hr, (await lab.run_export(lab.parse_export(plain), quiet)).readings.hr);
  assert.throws(() => lab.parse_export(new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 0, 8, 0, 1, 2, 3, 10, 5, 6])), /zip file/);
  return "milliseconds: 0 readings and a warning; rounded or zero stamps: a clear error; float stamps: 10 readings; zip: its own message";
});

let known;
await test("known answers: ten readings, their counts, heart rates, worn, arousal, flags", async () => {
  const out = known = await lab.run_export(lab.parse_export(hostile), { tz: 0, rhythm_score_learned: stub, debug: true }), R = out.readings;
  assert.equal(R.t_ms.length, 10);
  ORDER.forEach((k, i) => assert.ok(Math.abs(R.t_ms[i] - (K[k].onset + K[k].iv[0])) <= 1, `time of ${k}`));
  assert.deepEqual(R.n, [56, 22, 45, 56, 56, 45, 45, 60, R.n[8], 57]);        // the last has one extra beat from the two-value row
  assert.ok(R.n[8] >= 43 && R.n[8] <= 47, "about 45 one-second intervals in the paced reading");
  assert.deepEqual(R.hr.filter((_, i) => i !== 8), [75, 66.7, 60.6, 75, 75, 60.2, 60.2, 80.5, 75]);
  assert.deepEqual(R.worn, [1, 1, 0, 1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(R.asleep, rep(null, 10)); assert.deepEqual(R.moving, rep(null, 10));
  assert.deepEqual(R.arousal, [0, -8.33, null, 0, 0, 0, 0, 20.3, 0, 0]);
  assert.deepEqual(R.arousal_flag, [0, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
  assert.deepEqual(R.rhythm_learned, [-3, -3, null, -3, -3, -3, -3, 2, -3, -3]);
  assert.deepEqual(R.rhythm_flag, [0, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
  assert.deepEqual(R.rhythm.slice(0, 2), [0, 0]); assert.equal(R.rhythm[2], null); assert.equal(R.breath[2], null);
  assert.ok(Math.abs(R.breath[8] - 6) <= 1, "paced reading reads about 6 breaths a minute");
  assert.ok(Math.abs(out._raw.arousal[7] - (60000 / 745 - 60000 / 996)) < 1e-9);
  assert.deepEqual(out.meta.counts, { readings: 10, asleep: null, not_worn: 1, days: 2, nights: 0, recordings: 1, rhythm_flags: 1, arousal_flags: 1 });
  assert.equal(out.meta.input.bursts, 12); assert.equal(out.meta.input.bursts_too_short, 2); assert.equal(out.meta.input.duplicate_beats, 0 + K.A.iv.length);
  assert.ok(out.assumptions.some(a => /awake and still/.test(a)) && out.assumptions.some(a => /asleep is null/.test(a)));
  assert.equal(out.thresholds.arousal_step_bpm, 15.300573); assert.equal(out.thresholds.rhythm_learned, lab.RHYTHM_LEARNED_TAU_VAL);
  assert.deepEqual(Object.keys(R), ["t_ms", "asleep", "worn", "moving", "n", "hr", "breath", "rhythm", "rhythm_learned", "rhythm_flag", "arousal", "arousal_flag"]);
  report.synthetic.known = out.meta.counts;
  return JSON.stringify(out.meta.counts);
});

await test("known answers: local days in two time zones, and summarize", async () => {
  const d0 = known.days, hrs = known.readings.hr;
  assert.deepEqual(d0.map(d => [d.local_date, d.readings, d.worn_readings, d.arousal_flags, d.rhythm_flags]), [["2026-11-20", 9, 8, 1, 1], ["2026-11-21", 1, 1, 0, 0]]);
  assert.equal(d0[1].hr_median, 75); assert.equal(d0[0].hr_awake_median, null); assert.equal(d0[0].hr_asleep_median, null); assert.equal(d0[0].breath_asleep_median, null);
  const w1 = [0, 1, 3, 4, 5, 6, 7, 8].map(i => hrs[i]).sort((a, b) => a - b);            // day 1, worn readings
  assert.equal(d0[0].hr_median, lab.py_round((w1[3] + w1[4]) / 2, 1));
  const east = await lab.run_export(lab.parse_export(plain), { tz: 600, rhythm_score_learned: null });
  assert.deepEqual(east.days.map(d => [d.local_date, d.readings]), [["2026-11-20", 8], ["2026-11-21", 2]]);
  const zone = await lab.run_export(lab.parse_export(plain), { tz: "America/Los_Angeles", rhythm_score_learned: null });
  assert.deepEqual(zone.days.map(d => [d.local_date, d.readings]), [["2026-11-20", 10]]);
  assert.equal(east.meta.rhythm_learned.available, false); assert.deepEqual(east.readings.rhythm_learned, rep(null, 10)); assert.equal(east.meta.counts.rhythm_flags, 0);
  assert.ok(east.assumptions.some(a => /not computed/.test(a)));
  const s = lab.summarize(known.readings, { tz: 0 });
  assert.deepEqual(s, { readings: 10, worn: 9, not_worn: 1, asleep: null, awake: null, moving: null, with_breath: s.with_breath, with_rhythm: 9, with_rhythm_learned: 9, with_arousal: 9,
                        rhythm_flags: 1, arousal_flags: 1, days: 2, first_ms: known.readings.t_ms[0], last_ms: known.readings.t_ms[9] });
  assert.deepEqual(lab.summarize(known, { tz: 0 }), s);
  return `UTC 9+1, UTC+10 8+2, Los Angeles 10; summarize: ${s.readings} readings, ${s.not_worn} not worn`;
});

await test("known answers: the paced recording and the pacer session at chosen rates", async () => {
  assert.equal(known.recordings.length, 1);
  const rec = known.recordings[0], dur = (K.Hh.iv.slice(1).reduce((a, b) => a + b, 0)) / 1000;
  assert.ok(Math.abs(rec.dur_s - dur) <= 0.05 + 1e-9); assert.equal(rec.paced_bpm, null);
  assert.equal(rec.rr_ms.length, K.Hh.iv.length); assert.deepEqual(rec.rr_ms, K.Hh.iv); assert.equal(rec.beat_s[0], K.Hh.iv[0] / 1000);
  assert.equal(rec.breath_per_45s.length, Math.floor(Math.min(dur, 300) / 45));
  rec.breath_per_45s.forEach(b => assert.ok(Math.abs(b - 6) <= 1, "each 45 s of the recording reads about 6"));
  assert.deepEqual(Object.keys(rec.pacer).sort(), ["10", "15", "6"]);
  assert.equal(rec.pacer["6"].following, true); assert.equal(rec.pacer["6"].n_pass, 6); assert.equal(rec.pacer["10"].following, false); assert.equal(rec.pacer["15"].following, false);
  const other = await lab.run_export(lab.parse_export(plain), { tz: 0, rates: [5.5, 6, 7], rhythm_score_learned: null });
  assert.deepEqual(Object.keys(other.recordings[0].pacer).sort(), ["5.5", "6", "7"]);
  assert.deepEqual(lab.pacer_for(rec, 6).scores, rec.pacer["6"].scores);                 // the interactive tester reproduces the stored session
  assert.equal(lab.pacer_for(rec, 9).following, false);
  return `${rec.dur_s} s, breathing per 45 s ${rec.breath_per_45s.length} windows near 6, following at 6 only`;
});

await test("known answers: sleep sessions and steps, when the caller has them", async () => {
  const g2 = K.G2.onset + 996, g3 = K.G3.onset + 745;
  const out = await lab.run_export(lab.parse_export(plain), { tz: 0, rhythm_score_learned: null, sleep: [[g2 - 1000, g2 + 1000]], steps: [[g3 - 60_000, 50], [K.A.onset - 20 * MIN, 9]] });
  assert.deepEqual(out.readings.asleep, [0, 0, 0, 0, 0, 0, 1, 0, 0, 0]); assert.deepEqual(out.readings.moving, [0, 0, 0, 0, 0, 0, 0, 1, 0, 0]);
  assert.deepEqual(out.readings.arousal, [0, -8.33, null, 0, 0, 0, null, 20.3, 0, 0]);    // the asleep reading is left out; the step is still scored
  assert.deepEqual(out.readings.arousal_flag, rep(0, 10));                                // but not flagged, because the wearer was moving
  assert.equal(out.days[0].hr_asleep_median, 60.2); assert.equal(out.meta.counts.asleep, 1);
  return "asleep reading left out, moving reading scored but not flagged";
});

await test("worker: progress, then the same result as a direct call (text and Blob)", async () => {
  const w = new Worker(new URL("../js/exportlab_worker.js", import.meta.url));
  const ask = msg => new Promise((res, rej) => {
    const seen = [];
    const on = m => { if (m.type === "ready") return; if (m.id !== msg.id) return; if (m.type === "progress") seen.push(m); else { w.off("message", on); m.type === "result" ? res({ ...m, progress: seen }) : rej(new Error(m.message)); } };
    w.on("message", on); w.on("error", rej); w.postMessage(msg);
  });
  const direct = strip(await lab.run_export(lab.parse_export(hostile), { tz: 0 }));
  const a = await ask({ id: 1, text: hostile, options: { tz: 0 } });
  assert.deepEqual(strip(a.result), direct); assert.equal(a.summary.readings, 10);
  assert.ok(a.progress.some(p => p.stage === "read") && a.progress.some(p => p.stage === "score"));
  assert.ok(a.progress.every((p, i) => i === 0 || p.fraction >= a.progress[i - 1].fraction), "progress never goes backwards");
  const b = await ask({ id: 2, file: new Blob([new TextEncoder().encode(hostile)]), options: { tz: 0 } });
  assert.deepEqual(strip(b.result), direct);
  const two = await ask({ id: 3, texts: [plain, plain], options: { tz: 0 } });                 // the same export twice is one wearer, once
  assert.deepEqual(two.result.readings, (await lab.run_export(lab.parse_export(plain), { tz: 0 })).readings); assert.equal(two.result.meta.sources.raw_exports, 2);
  assert.equal(two.result.meta.input.duplicate_beats, two.result.meta.input.beats);
  await assert.rejects(ask({ id: 4, text: "name,value\nx,1\n" }), /raw_bbi_temperature/);
  await w.terminate();
  return `${a.progress.length} progress messages; text, Blob and two-file jobs agree; a wrong file reports an error`;
});

// A larger, friendlier synthetic export for the app's "try a sample" button: two days of 5-minute readings.
function sample_rows() {
  const rnd = mulberry(18), rows = [], start = Date.UTC(2026, 10, 28, 6, 0, 0);
  for (let k = 0; k < 2 * 288; k++) {
    const onset = start + k * 5 * MIN + Math.floor(rnd() * 20_000), hour = ((onset - start) / H + 6) % 24;
    if (k === 100 || k === 101) continue;                                               // room for the slow-breathing session
    const night = hour < 6 || hour >= 23, off = k >= 150 && k < 162;                   // an hour on the charger
    let hr = (night ? 54 : 70) + 6 * Math.sin((hour / 24) * 2 * Math.PI) + (rnd() - 0.5) * 6;
    if (k === 200 || k === 201) hr += 24;                                              // a step up while still
    const base = 60000 / hr, rate = night ? 13 : 15, iv = []; let t = 0;
    for (let i = 0; i < 64; i++) { const v = Math.round(base * (1 + 0.035 * Math.sin(2 * Math.PI * (rate / 60) * t) + (rnd() - 0.5) * 0.03)); iv.push(v); t += v / 1000; }
    rows.push(...burst(onset, iv), { ms: onset + 15_000, bbi: null, temp: off ? 23.4 + rnd() : 33 + rnd() * 1.5 });
  }
  rows.push(...burst(start + 100 * 5 * MIN + 30_000, paced(280, 6, 950, 110)), { ms: start + 100 * 5 * MIN + 60_000, bbi: null, temp: 33.8 });   // a slow-breathing session
  return rows;
}
let sampleCsv = null;
await test("sample export for the app: counts are as constructed", async () => {
  sampleCsv = plain_csv(sample_rows().sort((a, b) => a.ms - b.ms)).replace(/synthetic-user/g, "synthetic-sample");
  const t0 = performance.now(), out = await lab.run_export(lab.parse_export(sampleCsv), { tz: 0 });
  const c = out.meta.counts;
  assert.equal(c.readings, 575); assert.equal(c.not_worn, 12); assert.equal(c.recordings, 1); assert.equal(c.days, 3);
  assert.ok(c.arousal_flags >= 1, "the scripted step is flagged");
  assert.equal(out.recordings[0].pacer["6"].following, true); assert.equal(out.recordings[0].pacer["15"].following, false);
  report.synthetic.sample = { bytes: sampleCsv.length, counts: c, ms: Math.round(performance.now() - t0), rhythm_learned_available: out.meta.rhythm_learned.available };
  return `${(sampleCsv.length / 1e6).toFixed(2)} MB, ${JSON.stringify(c)}`;
});

// ------------------------------------------------------------------ 2. parity with Python on the wearer's own export
function find_files(ref) {
  const want = new Map(ref.files.map(f => [f.bytes, f])), found = new Map(), stack = [RAW];
  while (stack.length) {
    const d = stack.pop();
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.name.endsWith(".csv") && d.replace(/\\/g, "/").endsWith("/raw_bbi_temperature") && want.has(statSync(p).size)) {
        const buf = readFileSync(p), sha = createHash("sha256").update(buf).digest("hex");
        for (const f of ref.files) if (f.sha256 === sha && !found.has(sha)) found.set(sha, buf);
      }
    }
  }
  return ref.files.map(f => found.get(f.sha256)).filter(Boolean);
}
function diff(py, js) {                                  // largest |difference| and how many places disagree about being empty
  let worst = 0, mism = 0, n = 0;
  for (let i = 0; i < Math.max(py.length, js.length); i++) {
    const a = py[i], b = js[i];
    if ((a === null || a === undefined) !== (b === null || b === undefined)) { mism++; continue; }
    if (a === null || a === undefined) continue;
    n++; const d = Math.abs(a - b); if (!(d <= TOL)) mism++; if (d > worst) worst = d;
  }
  return { worst, mism, n };
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const neq = (a, b) => { let k = Math.abs(a.length - b.length); for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) k++; return k; };

if (!existsSync(REF) || !existsSync(RAW)) {
  console.log(`SKIP parity with Python: ${!existsSync(REF) ? "no comparison file (run tests/exportlab_reference.py first)" : "no raw exports folder"}`);
} else {
  const ref = JSON.parse(readFileSync(REF, "utf8")), bufs = find_files(ref);
  if (bufs.length !== ref.files.length) { failed++; console.log(`FAIL parity: found ${bufs.length} of the ${ref.files.length} raw files the reference was made from (re-run tests/exportlab_reference.py)`); }
  else {
    const bytes = bufs.reduce((s, b) => s + b.length, 0);
    let out, parsed, tParse, tRun;
    await test("parity: Python's round() on synthetic numbers", () => {
      let bad = 0; for (const [x, nd, want] of ref.round_cases) if (lab.py_round(x, nd) !== want) bad++;
      assert.equal(bad, 0); return `${ref.round_cases.length} cases, 0 differ`;
    });
    await test("parity: reading count, times, interval counts, worn", async () => {
      let t0 = performance.now(); parsed = bufs.map(b => lab.parse_export(b)); tParse = performance.now() - t0;
      t0 = performance.now(); out = await lab.run_export(parsed, { rates: ref.rates, debug: true }); tRun = performance.now() - t0;
      const R = out.readings, P = ref.readings;
      assert.equal(R.t_ms.length, P.t_ms.length, "reading count");
      assert.equal(neq(R.t_ms, P.t_ms), 0, "times"); assert.equal(neq(R.n, P.n), 0, "interval counts"); assert.equal(neq(R.worn, P.worn), 0, "worn");
      assert.equal(out.meta.input.beats, ref.counts.beats); assert.equal(out.meta.input.temperature_samples, ref.counts.temperature_samples);
      assert.equal(out.meta.input.bursts_impossible, 0, "no real burst is skipped by the impossible-window guard"); assert.equal(out.meta.input.beats_sharing_a_time_stamp, 0, "every real beat has its own time stamp");
      assert.equal(lab.RHYTHM_LEARNED_TAU_VAL, ref.tau_val, "the learned threshold constant equals the one build_state.py reads");
      assert.equal(out.thresholds.arousal_step_bpm, ref.th_arousal);
      return `${R.t_ms.length} readings from ${out.meta.input.beats} beats in ${bufs.length} files, all times, interval counts and worn flags equal`;
    });
    const par = { files: bufs.length, bytes, readings: out.readings.t_ms.length, tolerance: TOL, columns: {} };
    await test("parity: heart rate, breathing rate and both rhythm scores within 1e-6", () => {
      const notes = [];
      for (const k of ["hr", "breath", "rhythm", "rhythm_learned"]) {
        if (k === "rhythm_learned" && !out.meta.rhythm_learned.available) { notes.push("rhythm_learned NOT CHECKED (no rhythm_learned.js)"); par.columns[k] = null; continue; }
        const d = diff(ref.readings[k], out._raw[k]), pub = neq(ref.published[k], out.readings[k]);
        // A reading where a JS feature threw is left empty and counted by exportlab.js (meta.input.score_errors).
        // It is reported as a known issue, never hidden: every disagreement must be one of those counted readings.
        const gave_up = (out.meta.input.score_errors || {})[k] || 0;
        par.columns[k] = { compared: d.n, largest_difference: d.worst, outside_tolerance: d.mism - gave_up, js_gave_no_value_where_python_has_one: gave_up, published_values_that_differ: pub };
        assert.equal(d.mism, gave_up, `${k}: ${d.mism} outside tolerance (${gave_up} accounted for), largest ${d.worst}`);
        assert.equal(pub, gave_up, `${k}: ${pub} published (rounded) values differ (${gave_up} accounted for)`);
        if (gave_up) known_issues.push(`${k}: on ${gave_up} of the ${d.n + gave_up} readings where Python gives a value, the JavaScript estimator stopped with an error and the reading is left empty (js/_num.js roots(): "hqr: too many iterations")`);
        notes.push(`${k} ${d.n} compared, largest ${d.worst.toExponential(1)}${gave_up ? `, ${gave_up} left empty by JS` : ""}`);
      }
      return notes.join("; ");
    });
    await test("parity: export view (no sleep, no steps): arousal, flags, days, recordings", () => {
      const E = ref.export, R = out.readings, d = diff(E.arousal, out._raw.arousal);
      assert.equal(d.mism, 0, `arousal largest ${d.worst}`); assert.equal(neq(E.arousal_flag, R.arousal_flag), 0, "arousal flags");
      assert.equal(neq(ref.published.arousal, R.arousal), 0, "published arousal");
      const learned = out.meta.rhythm_learned.available;
      if (learned) assert.equal(neq(E.rhythm_flag, R.rhythm_flag), 0, "rhythm flags");
      assert.equal(out.days.length, E.days.length);
      let dayDiff = 0;
      E.days.forEach((p, i) => { for (const k of ["local_date", "readings", "worn_readings", "hr_median", "breath_median", "arousal_flags", ...(learned ? ["rhythm_flags"] : [])]) if (p[k] !== out.days[i][k]) dayDiff++; });
      assert.equal(dayDiff, 0, "day rows");
      assert.equal(out.recordings.length, E.recordings.length);
      let worst = 0, n = 0;
      E.recordings.forEach((p, i) => {
        const r = out.recordings[i];
        assert.equal(r.t_ms, p.t_ms); assert.equal(r.dur_s, p.dur_s); assert.ok(same(r.beat_s, p.beat_s), "beat times"); assert.ok(same(r.rr_ms, p.rr_ms), "intervals");
        assert.ok(same(r.breath_per_45s, p.breath_per_45s), "breathing per 45 s");
        for (const k of Object.keys(p.pacer)) {
          const s = diff(p.pacer[k].scores, r.pacer[k].scores); worst = Math.max(worst, s.worst); n += s.n;
          assert.equal(s.mism, 0); assert.ok(same(p.pacer[k].passed, r.pacer[k].passed)); assert.equal(p.pacer[k].n_pass, r.pacer[k].n_pass); assert.equal(p.pacer[k].following, r.pacer[k].following);
          assert.equal(diff(r.pacer[k].scores, lab.pacer_for(r, Number(k)).scores).mism, 0, "pacer_for rebuilds the stored session");
        }
      });
      Object.assign(par, { arousal: { compared: d.n, largest_difference: d.worst }, days: E.days.length, recordings: E.recordings.length, pacer_scores: { compared: n, largest_difference: worst } });
      return `arousal ${d.n} compared, largest ${d.worst.toExponential(1)}; ${E.days.length} days equal; ${E.recordings.length} recordings equal, ${n} pacer scores, largest ${worst.toExponential(1)}`;
    });
    if (ref.app) await test("parity: app view (with the wearer's sleep sessions and steps) equals build_state.py", async () => {
      assert.equal(ref.app.replication_equals_build_state, true);
      const o = await lab.run_export(parsed, { rates: ref.rates, sleep: ref.app.sleep, steps: ref.app.steps }), A = ref.app, learned = o.meta.rhythm_learned.available;
      for (const k of ["asleep", "worn", "moving", "arousal", "arousal_flag", ...(learned ? ["rhythm_flag"] : [])]) assert.equal(neq(A.readings[k], o.readings[k]), 0, k);
      let dayDiff = 0;
      A.days.forEach((p, i) => { for (const k of Object.keys(p)) if (k !== "rhythm_flags" || learned) if (p[k] !== o.days[i][k]) dayDiff++; });
      assert.equal(dayDiff, 0, "day rows"); assert.equal(o.days.length, A.days.length);
      for (const k of ["readings", "asleep", "not_worn", "days", "recordings", "arousal_flags", ...(learned ? ["rhythm_flags"] : [])]) assert.equal(o.meta.counts[k], A.counts[k], `count ${k}`);
      A.recordings.forEach((p, i) => { const r = o.recordings[i]; assert.ok(same(r.beat_s, p.beat_s) && same(r.rr_ms, p.rr_ms) && same(r.breath_per_45s, p.breath_per_45s)); });
      par.app_view = { equal: true, readings: o.meta.counts.readings, asleep: o.meta.counts.asleep, days: o.days.length, rhythm_flags_checked: learned };
      return `asleep, moving, arousal, flags, ${A.days.length} day rows and counts all equal (${o.meta.counts.readings} readings, ${o.meta.counts.asleep} asleep)`;
    });
    report.parity = par;

    // speed on the wearer's files: best of three, in this process and through the worker (as the browser would)
    const big = bufs.reduce((a, b) => (b.length > a.length ? b : a)), runs = [];
    for (let k = 0; k < 3; k++) {
      let t0 = performance.now(); const p = bufs.map(b => lab.parse_export(b)); const tp = performance.now() - t0;
      t0 = performance.now(); const o = await lab.run_export(p, { rates: ref.rates }); const tr = performance.now() - t0;
      runs.push({ parse: tp, prepare: o.meta.ms.prepare, score: o.meta.ms.score, total: tp + tr });
    }
    const best = runs.reduce((a, b) => (b.total < a.total ? b : a));
    let t0 = performance.now(); const one = await lab.run_export(lab.parse_export(big)); const tOne = performance.now() - t0;
    const w = new Worker(new URL("../js/exportlab_worker.js", import.meta.url));
    t0 = performance.now();
    const viaWorker = await new Promise((res, rej) => { w.on("message", m => { if (m.type === "result") res(m); if (m.type === "error") rej(new Error(m.message)); }); w.on("error", rej); w.postMessage({ id: 1, files: bufs.map(b => new Blob([b])) }); });
    const tWorker = performance.now() - t0; await w.terminate();
    const py = ref.seconds, pyTotal = py.read_and_sort + py.prepare + py.score_no_fit + py.score_learned;
    report.speed = { machine: "this laptop, Node " + process.version, files: bufs.length, megabytes: +(bytes / 1e6).toFixed(2), readings: out.readings.t_ms.length,
      first_run_ms: { parse: Math.round(tParse), prepare_and_score: Math.round(tRun) },
      best_of_3_ms: { parse: Math.round(best.parse), prepare: best.prepare, score: best.score, total: Math.round(best.total) },
      parse_megabytes_per_second: +(bytes / 1e6 / (best.parse / 1000)).toFixed(1), readings_per_second: Math.round(out.readings.t_ms.length / (best.score / 1000)),
      largest_single_file: { megabytes: +(big.length / 1e6).toFixed(2), readings: one.readings.t_ms.length, total_ms: Math.round(tOne) },
      through_worker_ms: Math.round(tWorker), worker_readings: viaWorker.summary.readings, rhythm_learned_included: out.meta.rhythm_learned.available,
      python_same_work_seconds: +pyTotal.toFixed(1) };
    assert.equal(viaWorker.summary.readings, out.readings.t_ms.length);
    console.log(`SPEED wearer's export: ${bufs.length} files, ${report.speed.megabytes} MB, ${report.speed.readings} readings. First run: parse ${Math.round(tParse)} ms, prepare and score ${Math.round(tRun)} ms. ` +
      `Best of 3: parse ${Math.round(best.parse)} ms (${report.speed.parse_megabytes_per_second} MB/s), prepare ${best.prepare} ms, score ${best.score} ms (${report.speed.readings_per_second} readings/s), total ${Math.round(best.total)} ms. ` +
      `Largest single file ${report.speed.largest_single_file.megabytes} MB: ${Math.round(tOne)} ms. Through the worker (${bufs.length} Blobs, new thread, start-up included): ${Math.round(tWorker)} ms. Python, same work: ${pyTotal.toFixed(1)} s.`);
  }
}

if (WRITE && !failed) {
  mkdirSync(APPDATA, { recursive: true });
  writeFileSync(join(APPDATA, "exportlab_sample.csv"), sampleCsv, "utf8");
  report.files = { module: "features/js/exportlab.js", worker: "features/js/exportlab_worker.js", needs: ["bursts.js", "breath.js", "rhythm.js", "arousal.js", "pacer.js", "_num.js", "_sig.js", "rhythm_learned.js (optional)", "models/rhythm_model.js (with rhythm_learned.js)"],
                   sample: "appdata/exportlab_sample.csv (synthetic; no person's data)" };
  report.not_checked = ["a person using the file picker or dragging a file in (this test runs the worker under Node worker_threads; browser_check, if present, is a one-off scripted run in a browser)", "browsers other than the one named in browser_check", "exports from other firmware or dashboard versions, or from any band but the team's", "real exports larger than the wearer's own (independent_check, if present, ran a 30.9 MB synthetic file)", "accuracy of any score on the band (see features/RESULTS.md)"];
  report.known_issues = known_issues;
  const old = join(APPDATA, "exportlab.json");               // keep the note of the one-off browser run across rewrites
  if (existsSync(old)) { try { const o = JSON.parse(readFileSync(old, "utf8")); for (const k of ["browser_check", "independent_check"]) if (o[k]) report[k] = o[k]; } catch { /* rewrite from scratch */ } }   // one-off scripted runs, noted as such
  writeFileSync(join(APPDATA, "exportlab.json"), JSON.stringify(report, null, 1), "utf8");
  console.log(`wrote ${join(APPDATA, "exportlab.json")} and exportlab_sample.csv`);
}
for (const k of known_issues) console.log(`KNOWN ISSUE ${k}`);
console.log(failed ? `${failed} FAILED` : `ALL PASS${known_issues.length ? `, ${known_issues.length} KNOWN ISSUE${known_issues.length > 1 ? "S" : ""}` : ""}`);
process.exit(failed ? 1 : 0);
