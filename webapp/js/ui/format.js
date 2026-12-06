// Formatting. Every number shown in the app goes through here so rounding is consistent and honest.
const DAY = 86400000;

export const fmt = {
  /** fixed decimals, with a real minus sign */
  num(v, d = 0) { return v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toFixed(d).replace("-", "−"); },
  int(v) { return v === null || v === undefined || Number.isNaN(v) ? "—" : Math.round(v).toLocaleString("en-US"); },
  /** "0.863 [0.728, 0.987]" as printed on a receipt */
  interval(v, lo, hi, d = 3) { return `${fmt.num(v, d)} [${fmt.num(lo, d)}, ${fmt.num(hi, d)}]`; },
  /** "44 to 50" in plain words */
  range(lo, hi, d = 0) { return `${fmt.num(lo, d)} to ${fmt.num(hi, d)}`; },
  /** 6.75 -> "6 h 45 min" */
  hours(hrs) { const m = Math.round(hrs * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`; },
  /** hour of day 0..23 -> "2 PM" */
  hourOfDay(hr) { const x = ((hr % 24) + 24) % 24; return x === 0 ? "12 AM" : x === 12 ? "noon" : x < 12 ? `${x} AM` : `${x - 12} PM`; },
  /** "2026-11-25" (a wearer-local calendar date) -> Date at UTC midnight, so it never shifts with the viewer's time zone */
  ymd(str) { const [y, m, d] = str.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); },
  /** "2026-11-25" -> "Wed 25 Nov" */
  day(str, opts = { weekday: "short", day: "numeric", month: "short" }) { return fmt.ymd(str).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" }).replace(",", ""); },
  dayShort(str) { return fmt.day(str, { day: "numeric", month: "short" }); },
  /** epoch ms -> "Fri, Dec 4, 8:11 PM" in the viewer's time zone */
  stamp(ms) { return new Date(ms).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); },
  /** a clock time in one style everywhere: "06:04" | "22:39" | minutes after midnight (364) -> "6:04 AM" | "10:39 PM" */
  clock(v) {
    let m = typeof v === "number" ? Math.round(v) : (([hh, mm]) => Number(hh) * 60 + Number(mm))(String(v).split(":"));
    if (!Number.isFinite(m)) return String(v);
    m = ((m % 1440) + 1440) % 1440;
    const hr = Math.floor(m / 60), mi = m % 60;
    return `${hr % 12 || 12}:${String(mi).padStart(2, "0")} ${hr < 12 ? "AM" : "PM"}`;
  },
  dateOf(ms) { return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" }); },
  /** age in plain words: "2 days ago", "3 hours ago", "just now" */
  ago(ms, now = Date.now()) {
    const d = now - ms;
    if (d < 0) return "just now";
    if (d < 90 * 60000) { const m = Math.round(d / 60000); return m < 2 ? "just now" : `${m} minutes ago`; }
    if (d < 36 * 3600000) return `${Math.round(d / 3600000)} hours ago`;
    return `${Math.round(d / DAY)} days ago`;
  },
  /** every calendar day from a to b inclusive, as "YYYY-MM-DD" */
  daysBetween(a, b) { const out = []; for (let t = fmt.ymd(a).getTime(), end = fmt.ymd(b).getTime(); t <= end; t += DAY) out.push(new Date(t).toISOString().slice(0, 10)); return out; },
  plural(n, one, many = one + "s") { return `${fmt.int(n)} ${n === 1 ? one : many}`; },
};
