// RUN YOUR OWN TEST: a self-experiment written down before any result exists, kept in this browser only
// (localStorage "evenkeel.experiments.v1"), scored night by night from state.nights after each sync.
// The rule's numbers (nights needed, the difference that counts) are this app's own rules of thumb, printed on the
// receipt as such. The EXAMPLE is an illustration: its nights are made up, labelled ILLUSTRATION, and never mixed with
// the wearer's nights.
import { median } from "../../ui/chart.js";
import { has, clockAt as clock, medianStart } from "./model.js";

export const KEY = "evenkeel.experiments.v1";
export const MIN_EACH = 5;          // nights needed on each side before any verdict

/** The habits the data can tell apart night by night. param is fixed when the rule is written down. */
export const HABITS = {
  bed_by: { label: "In bed by a chosen time", short: "in bed by", needsTime: true,
    rule: p => `Your recorded sleep starts by ${clock(p.at)}.`,
    kept: (row, p) => (has(row.start) ? row.start <= p.atRel : null) },
  up_by: { label: "Up by a chosen time", short: "up by", needsTime: true,
    rule: p => `Your recorded sleep ends by ${clock(p.at)}.`,
    kept: (row, p) => (has(row.end) ? row.end <= p.atRel : null) },
  steady: { label: "Same bedtime as usual", short: "bedtime within 45 min of", needsTime: false,
    rule: p => `Your recorded sleep starts within 45 minutes of ${clock(p.at)}, your usual bedtime when this test was written down.`,
    kept: (row, p) => (has(row.start) ? Math.abs(row.start - p.atRel) <= 0.75 : null) },
};
/** The outcomes, each with the smallest difference this app will call a difference. */
export const OUTCOMES = {
  sleep_score: { label: "Sleep score", unit: "points", d: 0, diff: 5, read: row => row.n.sleep_score, src: "the band's own sleep score" },
  hours: { label: "Hours asleep", unit: "h", d: 1, diff: 0.5, read: row => row.hours, src: "the band's hours asleep (light + deep + REM)" },
  fixed_hr: { label: "Fixed-window heart rate", unit: "bpm", d: 1, diff: 2, read: row => row.n.nightly?.matched_hr_bpm, src: "median heart rate 0.5 to 4 h after falling asleep (nights of 4 h or more only)" },
};

/** a clock time ("05:30") as hours after the local midnight of the night's date, the way model.js keeps starts and ends */
export function relHours(at, kind) {
  // bedtimes after noon belong to the evening before the night's date; wake times are always on the date
  return kind === "up_by" ? at : at >= 12 ? at - 24 : at;
}

/* ---------- storage: one JSON document under its own key ---------- */
const mem = { v: null };
let persistent = true;
export function load() {
  try { const raw = localStorage.getItem(KEY); const doc = raw ? JSON.parse(raw) : null; return doc && doc.v === 1 && Array.isArray(doc.experiments) ? doc : { v: 1, experiments: [] }; }
  catch { persistent = false; return mem.v || { v: 1, experiments: [] }; }
}
export function save(doc) {
  try { localStorage.setItem(KEY, JSON.stringify(doc)); persistent = true; return true; }
  catch { persistent = false; mem.v = doc; return false; }
}
export const isPersistent = () => persistent;
export function current() { const list = load().experiments.filter(e => !e.ended_ms); return list[list.length - 1] || null; }
export function create({ habit, outcome, at }, rows) {
  const now = Date.now(), usual = medianStart(rows);
  const p = HABITS[habit].needsTime ? { at } : { at: ((usual % 24) + 24) % 24 };
  p.atRel = habit === "steady" ? usual : relHours(p.at, habit);
  const exp = { id: `x${now.toString(36)}`, created_ms: now, created_local: new Date(now).toLocaleDateString("en-CA"),
    habit, param: p, outcome, min_each: MIN_EACH, diff: OUTCOMES[outcome].diff, rule_version: 1 };
  const doc = load();
  doc.experiments.push(exp);
  return save(doc) ? exp : (mem.v = doc, exp);
}
export function end(id) { const doc = load(); for (const e of doc.experiments) if (e.id === id) e.ended_ms = Date.now(); save(doc); }

/** Which nights count, and what they say so far. rows: model rows (or illustration rows). */
export function score(exp, rows) {
  const H = HABITS[exp.habit], O = OUTCOMES[exp.outcome];
  const counted = [], skipped = [];
  for (const row of rows) {
    const began = has(row.startMs) ? row.startMs : null;
    if (began === null ? row.date <= exp.created_local : began <= exp.created_ms) continue;   // only nights that begin after the rule was written
    const kept = H.kept(row, exp.param), v = O.read(row);
    if (kept === null || !has(v)) { skipped.push({ row, why: kept === null ? "no session times" : `no ${O.label.toLowerCase()} that night` }); continue; }
    counted.push({ row, kept, v });
  }
  const yes = counted.filter(c => c.kept), no = counted.filter(c => !c.kept);
  const need = { yes: Math.max(0, exp.min_each - yes.length), no: Math.max(0, exp.min_each - no.length) };
  let verdict = "wait", diff = null;
  if (!need.yes && !need.no) {
    diff = median(yes.map(c => c.v)) - median(no.map(c => c.v));
    verdict = diff >= exp.diff ? "higher" : diff <= -exp.diff ? "lower" : "same";
  }
  return { counted, skipped, yes, no, need, verdict, diff, medYes: yes.length ? median(yes.map(c => c.v)) : null, medNo: no.length ? median(no.map(c => c.v)) : null };
}

export const VERDICT = {
  wait: "Too early to tell",
  higher: "Higher on habit nights",
  lower: "Lower on habit nights",
  same: "No clear difference so far",
};

/* ---------- the EXAMPLE: made-up nights, for showing the finished state. Labelled ILLUSTRATION everywhere. ---------- */
export function illustration() {
  // a fixed pseudo-random sequence, so the example looks the same every time it is opened
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const created = Date.UTC(2026, 0, 4, 12);
  const rows = [];
  for (let i = 0; i < 14; i++) {
    const kept = [1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1][i] === 1;
    const start = kept ? 22.6 + rnd() * 0.8 - 24 : 23.7 + rnd() * 1.6 - 24;
    const score = Math.round(kept ? 78 + rnd() * 12 : 69 + rnd() * 12);
    const t = created + (i + 1) * 86400000;
    rows.push({ date: new Date(t).toISOString().slice(0, 10), startMs: t + 3600000 * 10, start, end: start + 7.5, hours: 6.5 + rnd(), n: { sleep_score: score, nightly: {} } });
  }
  const exp = { id: "example", example: true, created_ms: created, created_local: new Date(created).toISOString().slice(0, 10),
    habit: "bed_by", param: { at: 23.5, atRel: -0.5 }, outcome: "sleep_score", min_each: MIN_EACH, diff: OUTCOMES.sleep_score.diff, rule_version: 1 };
  return { exp, rows };
}
