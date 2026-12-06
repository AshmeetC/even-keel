// NIGHTS data model: joins state.nights with state.nightly.nights and works out local clock times.
// Everything here is read from state.json or computed from it; nothing is typed in.
import { median } from "../../ui/chart.js";
import { fmt } from "../../ui/format.js";

export const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const HOUR = 3600000, DAY = 86400000;

/** "2026-11-29" -> ms at UTC midnight of that date */
export const dateMs = str => { const [y, m, d] = String(str).split("-").map(Number); return Date.UTC(y, m - 1, d); };
/** hours (any real number) -> "06:05" on a 24 h clock */
export function clock(hours) {
  if (!has(hours)) return "not available";
  const m = Math.round((((hours % 24) + 24) % 24) * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
/** hours (any real number) -> "6:05 AM", the app's one clock style (fmt.clock); clock() above stays 24 h for <input type=time> */
export const clockAt = hours => (has(hours) ? fmt.clock(((((hours % 24) + 24) % 24) * 60)) : "not available");
/** hours -> "6 AM", "midnight", "10 PM" */
export function clockWord(hours) {
  const x = Math.round((((hours % 24) + 24) % 24) * 60) / 60;
  if (x === 0) return "midnight";
  if (x === 12) return "noon";
  const hh = Math.floor(x), mm = Math.round((x - hh) * 60);
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}${mm ? ":" + String(mm).padStart(2, "0") : ""} ${hh < 12 ? "AM" : "PM"}`;
}
/** "06:05" -> 6.0833 */
export const parseClock = str => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(str || "")); return m ? Number(m[1]) + Number(m[2]) / 60 : null; };

/**
 * One row per night in state.nights (oldest first), joined with the night metrics.
 * Local clock: the session's own time-zone offset is recovered from the published mid-sleep clock, so a start and an end
 * are given as hours after the local midnight that opens the night's date (6.4 = 06:24 on that date).
 */
export function buildNights(state) {
  const nm = new Map((state.nightly?.nights || []).map(n => [n.date, n]));
  return (state.nights || []).map(n => {
    const x = nm.get(n.date) || null;
    let start = null, end = null, offsetH = null;
    if (x && has(x.start_ms) && has(x.end_ms) && has(x.mid_sleep_h)) {
      const midUtcH = (((x.start_ms + x.end_ms) / 2) % DAY) / HOUR;
      offsetH = Math.round(((((x.mid_sleep_h - midUtcH) % 24) + 36) % 24 - 12) * 4) / 4;   // to the quarter hour, -12..12
      const base = dateMs(n.date) - offsetH * HOUR;                                           // local midnight of the date, in UTC ms
      start = (x.start_ms - base) / HOUR;
      end = (x.end_ms - base) / HOUR;
    } else if (has(n.bedtime_h)) {
      start = n.bedtime_h - 24;
    }
    return { date: n.date, n, x, start, end, offsetH, startMs: x ? x.start_ms : null,
      sessionH: x && has(x.session_h) ? x.session_h : null, hours: has(n.hours_asleep) ? n.hours_asleep : x ? x.hours_asleep : null };
  });
}

/** The night a screen shows: ?night=YYYY-MM-DD when it exists, else the newest. */
export function pickNight(rows, wanted) {
  return rows.find(r => r.date === wanted) || rows[rows.length - 1] || null;
}

/** median bedtime (hours after the local midnight of the night's date) across rows */
export function medianStart(rows) { return median(rows.map(r => r.start).filter(has)); }

/** the nights inside the 7-day debt window that ends with `last` (inclusive), by date */
export function debtWindow(rows, last, days = 7) {
  const end = dateMs(last.date), from = end - (days - 1) * DAY;
  return rows.filter(r => { const t = dateMs(r.date); return t >= from && t <= end; });
}

/** Channel names for the off-your-usual rule, in plain words, with the direction that counts as "off". */
export const CHANNELS = {
  hr_bpm: { name: "Heart rate", where: "fixed window", up: "higher", down: "lower", unit: "bpm", d: 1 },
  ln_rmssd: { name: "Beat-to-beat variation", where: "fixed window", up: "higher", down: "lower", unit: "ms", d: 0, exp: true },   // judged as ln(RMSSD); printed in ms
  breath_per_min: { name: "Breathing rate", where: "band's figure", up: "faster", down: "slower", unit: "/min", d: 1 },
  skin_temp_c: { name: "Skin temperature", where: "wrist", up: "warmer", down: "cooler", unit: "°C", d: 2 },
  spo2_pct: { name: "Blood oxygen", where: "band's figure", up: "higher", down: "lower", unit: "%", d: 1 },
};
