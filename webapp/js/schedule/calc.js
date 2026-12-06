// YOUR SLEEP WINDOW: pure calculations, no DOM. Every function says how many nights it rests on (n), so the screen can
// say how thin the evidence is. Clock times are hours after the local midnight that opens the night's date (the date is
// the morning the night ends): 6.4 = 06:24 that morning, -0.5 = 23:30 the evening before. Same frame as nights/model.js.
import { buildNights, has, dateMs } from "../screens/nights/model.js";
import { median } from "../ui/chart.js";
import { K, sleepFor, day } from "../../proto/alertness/model.js";

const HOUR = 3600000;
export const MIN_NIGHTS = 5;            // below this the screen shows what is missing instead of figures
export const MIN_PER_SIDE = 3;          // weekend and weekday nights each, before a weekday-weekend difference is printed
export const ROUND_MIN = 15;            // the proposal is printed to the quarter hour

/** sample standard deviation (n - 1), null under 2 values */
export function sd(xs) {
  const v = xs.filter(has);
  if (v.length < 2) return null;
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1));
}
const mean = xs => { const v = xs.filter(has); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const roundTo = (hours, min = ROUND_MIN) => Math.round((hours * 60) / min) * min / 60;
/** Saturday or Sunday morning: the night of a Friday or a Saturday */
const weekendByDate = date => { const d = new Date(dateMs(date)).getUTCDay(); return d === 0 || d === 6; };

/**
 * One row per night in state.nights, with its timing.
 * wakeFrom: "session" when the band's sleep session gives the end, "estimate" when only bedtime and hours asleep exist
 * (end = bedtime + hours asleep, which runs early because it leaves out time awake in bed), null when neither.
 */
export function nightRows(state) {
  return buildNights(state || {}).map(r => {
    let end = r.end, wakeFrom = has(r.end) ? "session" : null;
    if (!has(end) && has(r.start) && has(r.hours)) { end = r.start + r.hours; wakeFrom = "estimate"; }
    const weekend = r.x && typeof r.x.weekend === "boolean" ? r.x.weekend : weekendByDate(r.date);
    return { date: r.date, start: has(r.start) ? r.start : null, end: has(end) ? end : null, wakeFrom,
      mid: has(r.start) && has(end) ? (r.start + end) / 2 : null,
      hours: has(r.hours) ? r.hours : null, sessionH: has(r.sessionH) ? r.sessionH : (has(r.start) && has(end) ? end - r.start : null),
      weekend, offsetH: r.offsetH, startMs: r.startMs, endMs: r.x && has(r.x.end_ms) ? r.x.end_ms : null,
      rhr: has(r.n?.resting_hr) ? r.n.resting_hr : null, hrv: has(r.n?.resting_hrv) ? r.n.resting_hrv : null };
  });
}

const stat = xs => {
  const v = xs.filter(has);
  return { n: v.length, median: v.length ? median(v) : null, sd: sd(v), min: v.length ? Math.min(...v) : null, max: v.length ? Math.max(...v) : null };
};

/** Usual timing over the nights: bedtime, wake, mid-sleep, hours asleep, the share of the window asleep, weekday against weekend. */
export function timing(rows) {
  const timed = rows.filter(r => has(r.start));
  const ended = rows.filter(r => has(r.start) && has(r.end));
  const eff = ended.filter(r => has(r.hours) && r.wakeFrom === "session" && r.end > r.start).map(r => r.hours / (r.end - r.start));
  const wk = ended.filter(r => !r.weekend), we = ended.filter(r => r.weekend);
  const enough = wk.length >= MIN_PER_SIDE && we.length >= MIN_PER_SIDE;
  return {
    n: rows.length,
    bed: stat(timed.map(r => r.start)),
    wake: stat(ended.map(r => r.end)),
    mid: stat(ended.map(r => r.mid)),
    hours: stat(rows.map(r => r.hours)),
    window: stat(ended.map(r => r.end - r.start)),
    efficiency: { n: eff.length, median: eff.length ? median(eff) : null },
    estimatedWakes: rows.filter(r => r.wakeFrom === "estimate").length,
    // the difference of average mid-sleep, weekend nights minus weekday nights (often called social jetlag); means, as the night metrics do
    weekend: enough
      ? { ok: true, weekendN: we.length, weekdayN: wk.length, weekendMid: mean(we.map(r => r.mid)), weekdayMid: mean(wk.map(r => r.mid)),
          diffH: mean(we.map(r => r.mid)) - mean(wk.map(r => r.mid)) }
      : { ok: false, weekendN: we.length, weekdayN: wk.length,
          reason: `needs at least ${MIN_PER_SIDE} weekend nights and ${MIN_PER_SIDE} weekday nights; there are ${we.length} and ${wk.length}` },
  };
}

/** Words for a night-to-night spread in minutes. The rule is printed on the receipt. */
export const SPREAD_WORDS = [[30, "Steady"], [60, "Drifts"], [90, "Scattered"], [Infinity, "Very scattered"]];
export const spreadWord = min => (has(min) ? SPREAD_WORDS.find(([lim]) => min <= lim)[1] : "Not available");

/** Night-to-night spread of bedtime and wake time, in minutes (standard deviation), and the earliest-to-latest span. */
export function regularity(t) {
  const m = v => (has(v) ? v * 60 : null);
  return {
    n: t.bed.n, nWake: t.wake.n,
    bedSdMin: m(t.bed.sd), wakeSdMin: m(t.wake.sd),
    bedSpanH: has(t.bed.max) ? t.bed.max - t.bed.min : null, wakeSpanH: has(t.wake.max) ? t.wake.max - t.wake.min : null,
    bedWord: spreadWord(m(t.bed.sd)), wakeWord: spreadWord(m(t.wake.sd)),
  };
}

/** the middle value of each run of `k` readings in time order: one stray reading cannot make a low point */
function rollingMedian(vals, k = 5) {
  const half = Math.floor(k / 2), out = [];
  for (let i = 0; i < vals.length; i++) {
    const w = vals.slice(Math.max(0, i - half), Math.min(vals.length, i + half + 1));
    out.push(w.length >= Math.min(k, vals.length) ? median(w) : null);
  }
  return out;
}

/**
 * The clock time each night's heart rate read lowest, and how far into the sleep that was.
 * Source "readings": the 45-second readings inside the band's sleep session, smoothed as a running median of 5.
 * Source "hourly": the hourly median heart rate of the map (state.hr_grid), hours that sit inside the sleep.
 * Describes the band's readings only.
 */
export function lowPoints(state, rows) {
  const R = state?.readings, G = state?.hr_grid;
  const out = rows.map(r => {
    if (!has(r.start) || !has(r.end) || r.end <= r.start) return { date: r.date, source: null, reason: "no bedtime or wake time" };
    const len = r.end - r.start;
    const place = (at, bpm, source, n) => {
      const frac = (at - r.start) / len;
      return { date: r.date, at, bpm, frac, part: frac < 1 / 3 ? "early" : frac < 2 / 3 ? "middle" : "late", source, n };
    };
    // finer first: the 45-second readings, when the night has a session in UTC and enough worn readings
    if (R && Array.isArray(R.t_ms) && has(r.startMs) && has(r.endMs) && has(r.offsetH)) {
      const idx = [];
      for (let i = 0; i < R.t_ms.length; i++) if (R.t_ms[i] >= r.startMs && R.t_ms[i] <= r.endMs && (R.worn ? R.worn[i] : 1) && has(R.hr?.[i])) idx.push(i);
      if (idx.length >= 12) {
        idx.sort((a, b) => R.t_ms[a] - R.t_ms[b]);
        const sm = rollingMedian(idx.map(i => R.hr[i]));
        let best = -1;
        sm.forEach((v, j) => { if (has(v) && (best < 0 || v < sm[best])) best = j; });
        const base = dateMs(r.date) - r.offsetH * HOUR;
        if (best >= 0) return place((R.t_ms[idx[best]] - base) / HOUR, sm[best], "readings", idx.length);
      }
    }
    // coarser: hourly medians on the map
    if (G && Array.isArray(G.days) && Array.isArray(G.bpm)) {
      let bestAt = null, bestV = null, n = 0;
      G.days.forEach((d, di) => {
        const dayOff = (dateMs(d) - dateMs(r.date)) / HOUR;
        (G.bpm[di] || []).forEach((v, hi) => {
          const at = dayOff + (G.hours?.[hi] ?? hi) + 0.5;
          if (!has(v) || at < r.start || at > r.end) return;
          n++;
          if (bestV === null || v < bestV) { bestV = v; bestAt = at; }
        });
      });
      if (n >= 2) return place(bestAt, bestV, "hourly", n);
    }
    return { date: r.date, source: null, reason: "no heart rate inside this sleep" };
  });
  const got = out.filter(x => x.source);
  const count = p => got.filter(x => x.part === p).length;
  return { nights: out, n: got.length, early: count("early"), middle: count("middle"), late: count("late"),
    medianAt: got.length ? median(got.map(x => x.at)) : null, medianFrac: got.length ? median(got.map(x => x.frac)) : null,
    sources: { readings: got.filter(x => x.source === "readings").length, hourly: got.filter(x => x.source === "hourly").length } };
}

/**
 * The nights with the band's lowest resting heart rate, and with its highest HRV, against the rest: what their timing had in common.
 * k = a quarter of the nights, at least 2 and at most 5. Needs 6 nights with the measure.
 */
export function bestNights(rows) {
  const one = (key, dir) => {
    const ok = rows.filter(r => has(r[key]) && has(r.start));
    if (ok.length < 6) return { ok: false, n: ok.length, reason: `needs 6 nights with this figure; there are ${ok.length}` };
    const k = Math.max(2, Math.min(5, Math.round(ok.length / 4)));
    const sorted = [...ok].sort((a, b) => dir * (a[key] - b[key]));
    const top = sorted.slice(0, k), rest = sorted.slice(k);
    const sum = xs => ({ bed: median(xs.map(r => r.start)), wake: has(xs[0]?.end) ? median(xs.filter(r => has(r.end)).map(r => r.end)) : null,
      hours: median(xs.filter(r => has(r.hours)).map(r => r.hours)), value: median(xs.map(r => r[key])), weekend: xs.filter(r => r.weekend).length });
    return { ok: true, n: ok.length, k, top: top.map(r => ({ date: r.date, value: r[key], start: r.start, end: r.end, hours: r.hours })), topSum: sum(top), restSum: sum(rest), restN: rest.length };
  };
  return { hr: one("rhr", 1), hrv: one("hrv", -1) };
}

/** The rules, in the words printed on screen. */
export const RULES = [
  "Wake time: your own usual wake time, the middle of all your wake times. It stays where it is. Only the bedtime moves.",
  "Hours asleep: the number you pick on the slider, 6 to 9 hours.",
  "Time in bed: those hours divided by the share of your window you usually spend asleep, so the window allows for time awake in bed.",
  "Bedtime: the wake time minus the time in bed.",
  "Both times rounded to the nearest quarter hour, the same every night of the week.",
];

/** proposal(rows, timing, hoursWanted) -> the window, how it was made, and the numbers each rule used */
export function proposal(rows, t, hoursWanted) {
  const wakeRaw = t.wake.median;
  if (!has(wakeRaw)) return { ok: false, reason: "no wake times on file" };
  const effRaw = t.efficiency.median;
  const eff = has(effRaw) ? Math.min(1, Math.max(0.7, effRaw)) : 0.9;    // held between 70% and 100%; 90% when unknown
  const effNote = !has(effRaw) ? "no session times on file, so 90% is assumed" : eff !== effRaw ? `your ${Math.round(effRaw * 100)}% held to ${Math.round(eff * 100)}%` : null;
  const wake = roundTo(wakeRaw);
  const inBed = hoursWanted / eff;
  const bed = roundTo(wake - inBed);
  return { ok: true, wake, bed, wakeRaw, inBed: wake - bed, hoursWanted, eff, effRaw, effN: t.efficiency.n, effNote, n: t.wake.n, estimatedWakes: t.estimatedWakes,
    shiftBedMin: has(t.bed.median) ? Math.round((bed - t.bed.median) * 60) : null,
    shiftWakeMin: has(t.wake.median) ? Math.round((wake - t.wake.median) * 60) : null };
}

/**
 * The published three-process alertness model (proto/alertness/model.js, the Bench's), run to a steady state for the usual window
 * and for the proposed one. The body clock is set from the usual mid-sleep (the Bench's own assumption) and held the same for both:
 * the model is not told the body clock would move. Nothing is fitted to the wearer.
 * The two days are compared only over the clock hours both are awake: a shorter day would otherwise drop its own
 * late, low hours from the average and look better for that reason alone.
 */
export function alertness(t, p) {
  if (!p?.ok || !has(t.bed.median) || !has(t.wake.median) || !has(t.mid.median)) return null;
  const shift = t.mid.median - K.refMid;
  const run = (bed, wake) => {
    const len = wake - bed;
    if (!(len > 1 && len < 16)) return null;
    let S = K.S0, d = null;
    for (let i = 0; i < 8; i++) { S = sleepFor(S, len); d = day(S, wake, bed + 24, shift); S = d.S_end; }
    const pts = d.points.filter((_, i) => i % 3 === 0);      // every 15 minutes is enough to draw
    return { bed, wake, len, points: pts, all: d.points, S_wake: d.points[0].S };
  };
  const usual = run(t.bed.median, t.wake.median), proposed = run(p.bed, p.wake);
  if (!usual || !proposed) return null;
  // shared waking hours, on one clock: from the later wake to the earlier bedtime of the following night
  const from = Math.max(usual.wake, proposed.wake), to = Math.min(usual.bed, proposed.bed) + 24;
  const avg = pts => { const v = pts.filter(q => q.clock >= from - 1e-9 && q.clock <= to + 1e-9).map(q => q.A); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  usual.mean = avg(usual.all); proposed.mean = avg(proposed.all);
  if (!has(usual.mean) || !has(proposed.mean)) return null;
  return { shift, usual, proposed, diff: proposed.mean - usual.mean, from, to };
}

/** Published curves the Twin screen draws for sleep length and regularity, from state.habits.positions (none for a visitor without them). */
export function twinCurves(state) {
  const pos = state?.habits?.positions || [];
  return { sleepHours: pos.filter(p => p.habit === "sleep_hours").length, regularity: pos.filter(p => p.habit === "sleep_regularity_index").length,
    onset: pos.filter(p => p.habit === "sleep_onset_clock").length };
}

/** "HH:MM" on a 24 h clock, for the hand-off to Trials */
export const hhmm = hours => { const m = Math.round((((hours % 24) + 24) % 24) * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

/** Everything at once. ok false (with what is missing) under MIN_NIGHTS timed nights. */
export function readSchedule(state, hoursWanted = 7) {
  const rows = nightRows(state);
  const timed = rows.filter(r => has(r.start));
  const missing = [];
  if (rows.length < MIN_NIGHTS) missing.push(`${rows.length} ${rows.length === 1 ? "night" : "nights"} on file; this needs ${MIN_NIGHTS}`);
  else if (timed.length < MIN_NIGHTS) missing.push(`${timed.length} of ${rows.length} nights have a bedtime; this needs ${MIN_NIGHTS}`);
  if (missing.length) return { ok: false, rows, missing, n: rows.length };
  const t = timing(rows);
  const reg = regularity(t);
  const low = lowPoints(state, rows);
  const best = bestNights(rows);
  const p = proposal(rows, t, hoursWanted);
  const model = alertness(t, p);
  return { ok: true, rows, t, reg, low, best, p, model, twin: twinCurves(state), n: rows.length };
}
