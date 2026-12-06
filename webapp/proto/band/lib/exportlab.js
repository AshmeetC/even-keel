// Export Lab: run the app's features on any Sensor Bio raw export, in the browser, a Web Worker or Node.
// No dependencies; nothing is sent anywhere. Wellness features, not medical findings: every flag is a candidate
// episode (see ../RESULTS.md for what was tested and what may be said).
//
//   const parsed = parse_export(text)                       // raw_bbi_temperature\<user id>.csv
//   const out    = await run_export(parsed, { rates: [6, 10, 15] })
//   out.readings, out.days, out.recordings                  // same field names as the app's state.json
//
// Readings are prepared exactly as webapp/build_state.py prepares them: beats are sorted, duplicate pairs dropped,
// cut into bursts where beats are more than 30 s apart (bursts.js), and each burst gives one reading from one 45 s
// window that starts at the onset of its first interval (intervals 300..2000 ms, at least 20 of them).
// A raw export carries no sleep sessions and no step counts, so `asleep` and `moving` are null unless the caller
// supplies them, and arousal step scores then treat every worn reading as awake and still (stated in `assumptions`).
import { cut_bursts } from "./bursts.js";
import { breath_rate } from "./breath.js";
import { rhythm_score } from "./rhythm.js";
import { arousal_step_scores, THRESHOLD_5PCT_REST_DEV } from "./arousal.js";
import { pacer_session, THRESHOLD_5PCT_DEV } from "./pacer.js";
import { median } from "./_num.js";

export const WIN_S = 45.0, MIN_N = 20, REC_MIN_S = 150.0, REC_KEEP_S = 300.0;   // as webapp/build_state.py
export const RR_MIN_MS = 300, RR_MAX_MS = 2000;
// Intervals inside a 45 s window add up to about 45 s. A window whose intervals add up to more than twice that cannot
// come from correct time stamps (wrong unit, or stamps a spreadsheet rounded), so the burst is skipped and counted.
// On the wearer's own exports the largest window total was 45.5 s (2,680 windows), so real data is untouched.
export const WINDOW_MAX_TOTAL_MS = 2 * WIN_S * 1000;
// Every beat has its own time stamp (0 of the wearer's 125,462 beats share one). If more than a fifth of the beats share
// a stamp with a different interval, the stamps were rounded (a spreadsheet saves them as 1.79E+18) and cannot be used.
export const SHARED_STAMP_MAX_FRACTION = 0.2, SHARED_STAMP_MIN_BEATS = 40;
export const WORN_DEG_C = 28.0, TEMP_TOL_MS = 3 * 60_000, TEN_MIN_MS = 10 * 60_000;   // as engine.py
export const DEFAULT_RATES = [6, 10, 15];
// Learned rhythm threshold the app uses: the person-weighted 1-in-2000 level on band wearers the model never saw
// (sealed validation, tau_band). tests/test_exportlab.mjs checks it against the value build_state.py reads.
export const RHYTHM_LEARNED_TAU_VAL = 1.276114;
export const EXPECTED_COLUMNS = ["user_id", "date", "ts(ns)", "bbiVal", "temperature_degC"];

// ------------------------------------------------------------------ small helpers
/** Python's round(x, nd): correctly rounded on the exact binary value, exact ties to even. */
export function py_round(x, nd = 0) {
  if (!Number.isFinite(x)) return x;
  const y = x * 2 ** (nd + 1);                         // exact: a decimal tie needs x * 2^(nd+1) to be an odd integer
  if (Number.isInteger(y) && Math.abs(y) % 2 === 1) {
    const p = 10 ** nd, lo = Math.floor(Math.abs(x) * p);
    return (Math.sign(x) * (lo % 2 === 0 ? lo : lo + 1)) / p;
  }
  return Number(x.toFixed(nd));
}
const num = (x, nd) => (x !== null && x !== undefined && Number.isFinite(x) ? py_round(x, nd) : null);
const med = (xs, nd = 1) => { const v = xs.filter(x => x !== null && x !== undefined); return v.length ? py_round(median(v), nd) : null; };
const pad2 = n => (n < 10 ? "0" : "") + n;
const fmt_cache = new Map();

function local_parts(t_ms, tz) {                       // tz: undefined = this device, number = minutes east of UTC, string = IANA zone
  if (typeof tz === "number") { const d = new Date(t_ms + tz * 60_000); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours()]; }
  if (typeof tz === "string" && tz) {
    let f = fmt_cache.get(tz);
    if (!f) { f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit" }); fmt_cache.set(tz, f); }
    const p = {}; for (const { type, value } of f.formatToParts(new Date(t_ms))) p[type] = Number(value);
    return [p.year, p.month, p.day, p.hour % 24];
  }
  const d = new Date(t_ms); return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours()];
}
/** Local calendar day "YYYY-MM-DD" of a time in ms (as time.localtime in build_state.py when tz is omitted). */
export function local_day(t_ms, tz) { const [y, m, d] = local_parts(t_ms, tz); return `${y}-${pad2(m)}-${pad2(d)}`; }

class Buf {                                            // growable Float64 column
  constructor(n = 1 << 14) { this.a = new Float64Array(n); this.n = 0; }
  push(v) { if (this.n === this.a.length) { const b = new Float64Array(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; }
  done() { return this.a.slice(0, this.n); }
}

// ------------------------------------------------------------------ parsing
const DIGITS = /^\d+$/, NA_WORDS = new Set(["", "nan", "null", "none", "na", "n/a", "#n/a", "-", "--"]);
const NAMES = {
  ts: ["ts(ns)", "ts (ns)", "ts_ns", "ts[ns]", "timestamp(ns)", "timestamp_ns", "ts"],
  bbi: ["bbival", "bbi_val", "bbi", "bbi(ms)", "bbi_ms"],
  temp: ["temperature_degc", "temperature_deg_c", "temperature(degc)", "temperature", "temp_degc"],
  user: ["user_id", "userid", "user"],
  date: ["date"],
};
const clean = s => { let t = s.trim(); if (t.length >= 2 && t[0] === '"' && t[t.length - 1] === '"') t = t.slice(1, -1).trim(); return t; };

/**
 * Incremental parser for one or more raw_bbi_temperature exports.
 *   const p = create_parser(); p.push(chunk) ...; p.end_file(); ... ; const parsed = p.finish()
 * A chunk is a string, a Uint8Array or an ArrayBuffer; lines and UTF-8 characters may be split across chunks.
 */
export function create_parser() {
  const bt = new Buf(), bms = new Buf(), bv = new Buf(), tms = new Buf(), tsub = new Buf(), tv = new Buf();
  const st = { files: 0, lines: 0, rows: 0, beat_rows: 0, temp_rows: 0, both_rows: 0, empty_rows: 0, bad_rows: 0, bad_fields: 0,
               blank_lines: 0, header_lines: 0, ts_inexact: 0, bytes: 0, users: 0, first_ms: null, last_ms: null };
  const users = new Set(), warnings = new Set(), columns = {};
  let carry = "", decoder = null, cols = null, started = false, any = false;

  function value(s, comma) {                           // blank / NA word -> NaN; anything else that is not a number counts as bad
    if (s === undefined || s === "") return NaN;
    const c = s.charCodeAt(0);
    if ((c >= 48 && c <= 57) || c === 45 || c === 46) { const v = +s; if (v === v) return v; }
    let t = clean(s);
    if (NA_WORDS.has(t.toLowerCase())) return NaN;
    if (comma && t.indexOf(",") >= 0 && t.indexOf(".") < 0) t = t.replace(",", ".");
    const v = +t;
    if (v !== v || t === "") { st.bad_fields++; return NaN; }
    return v;
  }

  function header(line) {                              // -> true if the line was a header
    const stripped = line.charCodeAt(0) === 0xfeff ? line.slice(1) : line;
    if (stripped.startsWith("PK\u0003\u0004")) throw new Error("This is a zip file. Unzip the export first, then choose raw_bbi_temperature\\<user id>.csv from inside it.");
    let delim = ",", best = -1;
    for (const d of [",", ";", "\t"]) { const k = stripped.split(d).length; if (k > best) { best = k; delim = d; } }
    const names = stripped.split(delim).map(s => clean(s).toLowerCase());
    const find = key => { for (const want of NAMES[key]) { const i = names.indexOf(want); if (i >= 0) return i; } return -1; };
    const c = { ts: find("ts"), bbi: find("bbi"), temp: find("temp"), user: find("user"), date: find("date"), delim, comma: delim !== "," };
    if (c.ts < 0) {
      const f = names;                                  // no header: accept the documented column order if the row looks like data
      if (f.length >= 4 && DIGITS.test(f[2]) && f[2].length >= 16) {
        cols = { ts: 2, bbi: 3, temp: 4, user: 0, date: 1, delim, comma: delim !== "," };
        warnings.add("No header row: assumed the columns are user_id, date, ts(ns), bbiVal, temperature_degC.");
        Object.assign(columns, { assumed: true, order: EXPECTED_COLUMNS.slice() });
        return false;
      }
      throw new Error("This does not look like a Sensor Bio raw export: no ts(ns) column. Expected raw_bbi_temperature\\<user id>.csv with columns " + EXPECTED_COLUMNS.join(", ") + ".");
    }
    if (c.bbi < 0 && c.temp < 0) throw new Error("No bbiVal or temperature_degC column in this file. Expected columns " + EXPECTED_COLUMNS.join(", ") + ".");
    if (c.bbi < 0) warnings.add("No bbiVal column: the file has no beat intervals, so there are no readings.");
    if (c.temp < 0) warnings.add("No temperature_degC column: every reading counts as worn (unknown).");
    cols = c; st.header_lines++;
    Object.assign(columns, { assumed: false, order: names, delimiter: delim === "\t" ? "tab" : delim });
    return true;
  }

  function row(line) {
    st.lines++;
    if (line.charCodeAt(line.length - 1) === 13) line = line.slice(0, -1);
    if (line.length === 0 || (line.length < 8 && line.trim() === "")) { st.blank_lines++; return; }
    if (cols === null) { if (header(line)) return; }
    const f = line.split(cols.delim);
    let s = f[cols.ts];
    if (s === undefined) { st.bad_rows++; return; }
    if (!DIGITS.test(s)) {
      s = clean(s);
      if (s !== "" && !/^[\d.+-]/.test(s)) {            // a header again (files joined end to end), or junk
        const low = s.toLowerCase();
        if (NAMES.ts.includes(low)) { cols = null; header(line); return; }
        st.bad_rows++; return;
      }
    }
    let t_s, ms, sub;
    if (DIGITS.test(s)) {                               // the usual case: 19 digits, too large for a double to hold exactly
      const L = s.length;
      t_s = +s / 1e9;                                   // nearest double of the integer, then /1e9: what numpy does to int64 / 1e9
      if (L > 6) { ms = +s.slice(0, L - 6); sub = +s.slice(L - 6); } else { ms = 0; sub = +s; }   // exact whole milliseconds
    } else {
      const x = +s;                                     // e.g. 1.76498E+18 after a spreadsheet rewrote the column
      if (!Number.isFinite(x) || s === "") { st.bad_rows++; return; }
      t_s = x / 1e9; ms = Math.floor(x / 1e6); sub = 0; st.ts_inexact++;
    }
    const bbi = cols.bbi >= 0 ? value(f[cols.bbi], cols.comma) : NaN, temp = cols.temp >= 0 ? value(f[cols.temp], cols.comma) : NaN;
    const hb = bbi === bbi, ht = temp === temp;
    st.rows++;
    if (!hb && !ht) { st.empty_rows++; return; }
    if (hb) { bt.push(t_s); bms.push(ms); bv.push(bbi); st.beat_rows++; }
    if (ht) { tms.push(ms); tsub.push(sub); tv.push(temp); st.temp_rows++; }
    if (hb && ht) st.both_rows++;
    if (st.first_ms === null || ms < st.first_ms) st.first_ms = ms;
    if (st.last_ms === null || ms > st.last_ms) st.last_ms = ms;
    if (cols.user >= 0 && users.size < 64) { const u = f[cols.user]; if (u !== undefined && u !== "") users.add(u); }
  }

  function text(s) {
    if (!started) { started = true; if (s.charCodeAt(0) === 0xfeff) s = s.slice(1); }
    let pos = 0, nl;
    if (carry !== "") { s = carry + s; carry = ""; }
    while ((nl = s.indexOf("\n", pos)) >= 0) { row(s.slice(pos, nl)); pos = nl + 1; }
    carry = pos < s.length ? s.slice(pos) : "";
  }

  const api = {
    push(chunk) {
      if (chunk === null || chunk === undefined) return api;
      any = true;
      if (typeof chunk === "string") { st.bytes += chunk.length; text(chunk); return api; }
      const bytes = chunk instanceof ArrayBuffer ? new Uint8Array(chunk) : ArrayBuffer.isView(chunk) ? new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength) : null;
      if (bytes === null) throw new TypeError("parse_export takes text, bytes, or a list of text or byte chunks");
      if (decoder === null) decoder = new TextDecoder("utf-8");
      st.bytes += bytes.byteLength;
      const s = decoder.decode(bytes, { stream: true });
      if (s !== "") text(s);
      return api;
    },
    /** Call between files when several exports are fed into one parser. */
    end_file() {
      if (decoder !== null) { const s = decoder.decode(); decoder = null; if (s !== "") text(s); }
      if (carry !== "") { const last = carry; carry = ""; row(last); }
      if (any) st.files++;
      cols = null; started = false; any = false;
      return api;
    },
    finish() {
      api.end_file();
      st.users = users.size;
      if (users.size > 1) warnings.add(`This file holds ${users.size} user ids. The features expect one wearer per file; the rows were read as one person.`);
      if (st.ts_inexact) warnings.add(`${st.ts_inexact} time stamps were not plain integers (a spreadsheet may have rewritten them); their times are rounded.`);
      if (st.bad_rows) warnings.add(`${st.bad_rows} rows had no readable time stamp and were skipped.`);
      if (st.bad_fields) warnings.add(`${st.bad_fields} values were not numbers and were treated as blank.`);
      if (st.first_ms !== null && (st.last_ms < 946684800000 || st.first_ms > 4102444800000)) warnings.add("The time stamps do not look like Unix nanoseconds (they fall outside the years 2000 to 2100).");
      if (st.rows === 0) warnings.add("No data rows were found.");
      return { beats: { t_s: bt.done(), t_ms: bms.done(), rr_ms: bv.done() }, temp: { t_ms: tms.done(), sub_ns: tsub.done(), deg_c: tv.done() },
               stats: st, columns, warnings: [...warnings] };
    },
  };
  return api;
}

const is_chunk = x => typeof x === "string" || x instanceof ArrayBuffer || ArrayBuffer.isView(x);

/**
 * Parse one raw export. `textOrChunks`: the file's text, its bytes, or an array / iterable of consecutive chunks of it.
 * Tolerates any column order, a byte-order mark, CRLF, blank fields, quoted fields, ';' or tab separators and a
 * repeated header. Returns
 *   { beats: {t_s, t_ms, rr_ms}, temp: {t_ms, sub_ns, deg_c}, stats, columns, warnings }
 * beats.t_s is the time stamp as float seconds (the nanosecond integer's nearest double / 1e9, what the Python
 * builder computes); t_ms is the exact whole millisecond taken from the digits, never through a double.
 * The user id column is only counted, never returned.
 */
export function parse_export(textOrChunks) {
  const p = create_parser();
  if (is_chunk(textOrChunks)) p.push(textOrChunks);
  else if (textOrChunks && typeof textOrChunks[Symbol.iterator] === "function") for (const c of textOrChunks) p.push(c);
  else throw new TypeError("parse_export takes text, bytes, or a list of text or byte chunks");
  return p.finish();
}

/**
 * Parse from a File / Blob (read as a stream, so a large file is never held twice), a ReadableStream, an async
 * iterable of chunks, or anything parse_export takes. on_progress(bytes_done, bytes_total_or_null) is optional.
 */
export async function parse_export_stream(source, on_progress = null, parser = null) {
  const p = parser || create_parser(), total = source && typeof source.size === "number" ? source.size : null;
  let done = 0;
  const tick = n => { done += n; if (on_progress) on_progress(done, total); };
  const size = c => (typeof c === "string" ? c.length : c.byteLength);
  if (is_chunk(source)) { p.push(source); tick(size(source)); }
  else {
    const stream = source && typeof source.stream === "function" ? source.stream() : source;
    if (stream && typeof stream.getReader === "function") {
      const reader = stream.getReader();
      for (;;) { const { done: end, value } = await reader.read(); if (end) break; p.push(value); tick(size(value)); }
    } else if (stream && typeof stream[Symbol.asyncIterator] === "function") { for await (const c of stream) { p.push(c); tick(size(c)); } }
    else if (stream && typeof stream[Symbol.iterator] === "function") { for (const c of stream) { p.push(c); tick(size(c)); } }
    else if (source && typeof source.text === "function") { const s = await source.text(); p.push(s); tick(s.length); }
    else throw new TypeError("parse_export_stream takes a File, a Blob, a stream, text or bytes");
  }
  return parser ? p.end_file() : p.finish();
}

/** Join several parsed exports of the same wearer (overlapping exports are fine: duplicates are dropped later). */
export function merge_exports(list) {
  if (!Array.isArray(list)) return list;
  if (list.length === 1) return list[0];
  const cat = (get) => { const n = list.reduce((s, p) => s + get(p).length, 0), o = new Float64Array(n); let k = 0; for (const p of list) { o.set(get(p), k); k += get(p).length; } return o; };
  const stats = {};
  for (const p of list) for (const [k, v] of Object.entries(p.stats)) {
    if (k === "first_ms") stats[k] = v === null ? stats[k] ?? null : stats[k] == null ? v : Math.min(stats[k], v);
    else if (k === "last_ms") stats[k] = v === null ? stats[k] ?? null : stats[k] == null ? v : Math.max(stats[k], v);
    else if (k === "users") stats[k] = Math.max(stats[k] || 0, v);
    else stats[k] = (stats[k] || 0) + v;
  }
  return { beats: { t_s: cat(p => p.beats.t_s), t_ms: cat(p => p.beats.t_ms), rr_ms: cat(p => p.beats.rr_ms) },
           temp: { t_ms: cat(p => p.temp.t_ms), sub_ns: cat(p => p.temp.sub_ns), deg_c: cat(p => p.temp.deg_c) },
           stats, columns: list[0].columns, warnings: [...new Set(list.flatMap(p => p.warnings))] };
}

// ------------------------------------------------------------------ the learned rhythm score (optional module)
let learned_promise = null;
const PROBE_RR = Array.from({ length: 48 }, (_, i) => 820 + 35 * Math.sin(i / 2.3) + ((i * 37) % 11));
/**
 * Load rhythm_score_learned from ./rhythm_learned.js if that module is present. Never throws:
 * resolves to { score: function | null, is_async, threshold, reason }.
 */
export function load_learned() {
  if (learned_promise === null) learned_promise = (async () => {
    let mod;
    try { mod = await import("./rhythm_learned.js"); }
    catch (e) { return { score: null, is_async: false, threshold: null, reason: "rhythm_learned.js is not in this build" }; }
    try {
      for (const k of ["ready", "init", "load_model", "load"]) {
        if (typeof mod[k] === "function") { await mod[k](); break; }
        if (mod[k] && typeof mod[k].then === "function") { await mod[k]; break; }
      }
      const f = typeof mod.rhythm_score_learned === "function" ? mod.rhythm_score_learned
        : mod.default && typeof mod.default.rhythm_score_learned === "function" ? mod.default.rhythm_score_learned : null;
      if (f === null) return { score: null, is_async: false, threshold: null, reason: "rhythm_learned.js has no rhythm_score_learned" };
      const first = f(PROBE_RR), is_async = !!first && typeof first.then === "function", v = await first;
      if (typeof v !== "number" || !Number.isFinite(v)) return { score: null, is_async, threshold: null, reason: "rhythm_score_learned did not return a number" };
      return { score: f, is_async, threshold: null, reason: null };
    } catch (e) { return { score: null, is_async: false, threshold: null, reason: "rhythm_learned.js failed to start: " + (e && e.message ? e.message : e) }; }
  })();
  return learned_promise;
}

// ------------------------------------------------------------------ preparing readings
function sort_dedupe(times_s, rr_ms) {                  // sorted(set(zip(t, v))) as in build_state.py
  const n0 = Math.min(times_s.length, rr_ms.length), ix0 = new Uint32Array(n0);
  let n = 0, sorted = true, pt = -Infinity, pv = -Infinity;
  for (let i = 0; i < n0; i++) {
    const t = +times_s[i], v = +rr_ms[i];
    if (!Number.isFinite(t) || !Number.isFinite(v)) continue;
    if (t < pt || (t === pt && v < pv)) sorted = false;
    pt = t; pv = v; ix0[n++] = i;
  }
  const ix = ix0.subarray(0, n);
  if (!sorted) ix.sort((a, b) => (times_s[a] - times_s[b]) || (rr_ms[a] - rr_ms[b]));
  const T = new Float64Array(n), V = new Float64Array(n);
  let m = 0;
  for (let k = 0; k < n; k++) {
    const t = +times_s[ix[k]], v = +rr_ms[ix[k]];
    if (m > 0 && T[m - 1] === t && V[m - 1] === v) continue;
    T[m] = t; V[m] = v; m++;
  }
  return { T: T.subarray(0, m), V: V.subarray(0, m), n_in: n0 };
}

function window_rr(T, V, a, e, start, length) {         // intervals whose beat falls in [start, start + length), 300..2000 ms
  const end = start + length, out = [];
  for (let i = a; i < e; i++) { const t = T[i], v = V[i]; if (t >= start && t < end && v >= RR_MIN_MS && v <= RR_MAX_MS) out.push(v); }
  return out;
}

function lower_bound(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; }
function upper_bound(a, x) { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo; }

function nearest(et, ev, at, tol) {                     // engine.nearest: the sample closest in time, NaN if further than tol
  const n = et.length;
  if (n === 0) return NaN;
  let j = 0;
  if (n > 1) { const i = Math.min(Math.max(lower_bound(et, at), 1), n - 1); j = Math.abs(et[i - 1] - at) <= Math.abs(et[i] - at) ? i - 1 : i; }
  return Math.abs(et[j] - at) > tol ? NaN : ev[j];
}

function sorted_temp(temp) {                            // by exact time; identical (time, value) rows dropped
  if (!temp || !temp.t_ms || temp.t_ms.length === 0) return { t: new Float64Array(0), v: new Float64Array(0) };
  const n = temp.t_ms.length, sub = temp.sub_ns || new Float64Array(n), ix = new Uint32Array(n);
  for (let i = 0; i < n; i++) ix[i] = i;
  ix.sort((a, b) => (temp.t_ms[a] - temp.t_ms[b]) || (sub[a] - sub[b]) || (a - b));
  const t = new Float64Array(n), v = new Float64Array(n);
  let m = 0, ps = -1;
  for (let k = 0; k < n; k++) {
    const i = ix[k];
    if (m > 0 && t[m - 1] === temp.t_ms[i] && ps === sub[i] && v[m - 1] === temp.deg_c[i]) continue;
    t[m] = temp.t_ms[i]; v[m] = temp.deg_c[i]; ps = sub[i]; m++;
  }
  return { t: t.subarray(0, m), v: v.subarray(0, m) };
}

function guard(fn, errors, key) {                       // a feature that throws on one reading gives null there, and is counted
  try { return fn(); } catch (e) { errors[key] = (errors[key] || 0) + 1; return null; }
}

const rate_key = r => String(Number(Number(r).toPrecision(6)));    // "6", "10", "5.5" like Python's f"{r:g}"

/**
 * Six consecutive 30 s windows of a recording (from the app or from here), rebuilt from its beat_s / rr_ms.
 * beat_s is rounded to the millisecond, so a beat exactly on a window edge can land one window over.
 */
export function recording_windows(rec, window_s = 30, n_windows = 6) {
  const w = Array.from({ length: n_windows }, () => []);
  for (let i = 0; i < rec.beat_s.length; i++) { const k = Math.floor(rec.beat_s[i] / window_s); if (k >= 0 && k < n_windows) w[k].push(rec.rr_ms[i]); }
  return w;
}
/** The pacer session of a recording at any rate (breaths a minute): {scores, passed, n_pass, following}. */
export function pacer_for(rec, rate_bpm, min_pass = 3) { return pacer_session(recording_windows(rec), Number(rate_bpm), 30, min_pass); }

/**
 * Prepare and score readings from beat times (s) and intervals (ms). Returns a Promise of an object shaped like the
 * app's state.json: { meta, thresholds, assumptions, readings, days, recordings, exemplars, hr_grid, latest, ... }.
 * options:
 *   temp        { t_ms, deg_c, sub_ns? } skin temperature samples (parse_export(...).temp); worn = at least 28 C or unknown
 *   rates       pacer rates in breaths a minute tested on every continuous recording (default 6, 10, 15)
 *   thresholds  { arousal_step_bpm, rhythm_learned } to override the app's values
 *   tz          local days: omit for this device's zone, a number for minutes east of UTC, or an IANA zone name
 *   sleep       [[start_ms, end_ms], ...] sleep sessions if known (a raw export has none: asleep is then null)
 *   steps       [[t_ms, steps], ...] step counts if known (a raw export has none: moving is then null, taken as still)
 *   rhythm_score_learned   a function to use instead of ./rhythm_learned.js, or null to leave the learned score out
 *   on_progress (stage, done, total) called while working;  debug: true adds unrounded scores under _raw
 */
export async function readings_from_beats(times_s, rr_ms, options = {}) {
  const t0 = Date.now(), tz = options.tz, prog = options.on_progress || null;
  const rates = (options.rates && options.rates.length ? options.rates : DEFAULT_RATES).map(Number).filter(r => Number.isFinite(r) && r > 0);
  const th_ar = options.thresholds && Number.isFinite(options.thresholds.arousal_step_bpm) ? options.thresholds.arousal_step_bpm : THRESHOLD_5PCT_REST_DEV.freeform;
  const tau = options.thresholds && Number.isFinite(options.thresholds.rhythm_learned) ? options.thresholds.rhythm_learned : RHYTHM_LEARNED_TAU_VAL;

  let learned;
  if (typeof options.rhythm_score_learned === "function") learned = { score: options.rhythm_score_learned, is_async: false, reason: null };
  else if (options.rhythm_score_learned === null) learned = { score: null, is_async: false, reason: "left out by the caller" };
  else learned = await load_learned();

  // bursts -> one 45 s reading each, and recordings of 2.5 minutes or more
  if (prog) prog("prepare", 0, 1);
  const { T, V, n_in } = sort_dedupe(times_s, rr_ms);
  let shared = 0; for (let i = 1; i < T.length; i++) if (T[i] === T[i - 1]) shared++;
  if (T.length >= SHARED_STAMP_MIN_BEATS && shared > SHARED_STAMP_MAX_FRACTION * T.length) {
    throw new Error("The time stamps in this file repeat, so the heartbeats cannot be placed in time. A spreadsheet may have rounded them when it saved the file (for example to 1.79E+18). Use the CSV exactly as it came out of the export.");
  }
  const bursts = cut_bursts(T, V), rows = [], recs = [], errors = {};
  let a = 0, too_short = 0, impossible = 0;
  for (const b of bursts) {
    const e = a + b.rr_ms.length;
    if (T[a] !== b.t_start || T[e - 1] !== b.t_end) throw new Error("exportlab: burst boundaries do not line up with the beat stream");
    const onset = T[a] - V[a] / 1000.0, rr = window_rr(T, V, a, e, onset, WIN_S);
    let total_ms = 0; for (let i = 0; i < rr.length; i++) total_ms += rr[i];
    if (rr.length >= MIN_N && total_ms > WINDOW_MAX_TOTAL_MS) impossible++;   // more beats than fit in 45 s: the time stamps are wrong
    else if (rr.length >= MIN_N) {
      const t_ms = Math.trunc(b.t_start * 1000);
      rows.push({ t_ms, rr });
      const dur = b.t_end - b.t_start;
      if (dur >= REC_MIN_S) {
        const beat_s = [], rec_rr = [];
        for (let i = a; i < e; i++) if (V[i] >= RR_MIN_MS && V[i] <= RR_MAX_MS && T[i] - onset < REC_KEEP_S) { beat_s.push(py_round(T[i] - onset, 3)); rec_rr.push(Math.trunc(V[i])); }
        const w30 = [], w45 = [], lim = Math.min(dur, REC_KEEP_S), n45 = Math.round((lim - (lim % 45)) / 45);
        for (let k = 0; k < 6; k++) w30.push(window_rr(T, V, a, e, onset + 30 * k, 30));
        for (let k = 0; k < n45; k++) w45.push(window_rr(T, V, a, e, onset + 45 * k, 45));
        const pacer = {};
        for (const r of rates) pacer[rate_key(r)] = pacer_session(w30, r, 30, 3);
        recs.push({ t_ms, dur_s: py_round(dur, 1), paced_bpm: null, beat_s, rr_ms: rec_rr,
                    breath_per_45s: w45.map(w => (w.length >= MIN_N ? num(guard(() => breath_rate(w), errors, "breath"), 2) : null)), pacer });
      }
    } else too_short++;
    a = e;
  }
  const t1 = Date.now(), n = rows.length;

  // context: worn from skin temperature; asleep and moving only if the caller knows them
  const temp = sorted_temp(options.temp), at = rows.map(r => r.t_ms);
  const skin = at.map(t => nearest(temp.t, temp.v, t, TEMP_TOL_MS)), worn = skin.map(s => Number.isNaN(s) || s >= WORN_DEG_C);
  const know_sleep = Array.isArray(options.sleep), know_steps = Array.isArray(options.steps);
  const asleep = at.map(t => (know_sleep ? options.sleep.some(([s, e]) => t >= s && t <= e) : false));
  let steps10 = at.map(() => 0);
  if (know_steps && options.steps.length) {               // engine.prev_window_sum: steps in (t - 10 min, t]
    const s = options.steps.map(p => [Number(p[0]), Number(p[1]) || 0]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    const st = Float64Array.from(s, p => p[0]), cs = new Float64Array(s.length + 1);
    for (let i = 0; i < s.length; i++) cs[i + 1] = cs[i] + s[i][1];
    steps10 = at.map(t => cs[upper_bound(st, t)] - cs[upper_bound(st, t - TEN_MIN_MS)]);
  }

  // arousal step score over worn readings that are not asleep (every worn reading when sleep is unknown)
  const aw = []; for (let i = 0; i < n; i++) if (worn[i] && !asleep[i]) aw.push(i);
  const ar_scores = arousal_step_scores(aw.map(i => rows[i].t_ms / 1000.0), aw.map(i => rows[i].rr), aw.map(i => steps10[i] > 0), "freeform");
  const ar = new Map(aw.map((i, k) => [i, ar_scores[k]]));

  const R = { t_ms: [], asleep: [], worn: [], moving: [], n: [], hr: [], breath: [], rhythm: [], rhythm_learned: [], rhythm_flag: [], arousal: [], arousal_flag: [] };
  const raw = { hr: [], breath: [], rhythm: [], rhythm_learned: [], arousal: [], skin };
  for (let i = 0; i < n; i++) {
    const rr = rows[i].rr, hr = 60000.0 / median(rr);
    const br = worn[i] ? guard(() => breath_rate(rr), errors, "breath") : null, rh = worn[i] ? guard(() => rhythm_score(rr), errors, "rhythm") : null;
    let rl = null;
    if (worn[i] && learned.score) {
      try { rl = learned.score(rr); if (rl && typeof rl.then === "function") rl = await rl; rl = Number.isFinite(Number(rl)) ? Number(rl) : null; }
      catch (e) { errors.rhythm_learned = (errors.rhythm_learned || 0) + 1; rl = null; }
    }
    const as = ar.has(i) ? ar.get(i) : null;
    R.t_ms.push(rows[i].t_ms); R.asleep.push(know_sleep ? Number(asleep[i]) : null); R.worn.push(Number(worn[i]));
    R.moving.push(know_steps ? Number(steps10[i] > 0) : null); R.n.push(rr.length); R.hr.push(py_round(hr, 1));
    R.breath.push(num(br, 2)); R.rhythm.push(num(rh, 4)); R.rhythm_learned.push(num(rl, 4));
    R.rhythm_flag.push(Number(rl !== null && rl > tau)); R.arousal.push(num(as, 2));
    R.arousal_flag.push(Number(as !== null && steps10[i] <= 0 && as > th_ar));
    raw.hr.push(hr); raw.breath.push(br); raw.rhythm.push(rh); raw.rhythm_learned.push(rl); raw.arousal.push(as);
    if (prog && (i & 63) === 0) prog("score", i, n);
  }
  if (prog) prog("score", n, n);

  // a few readings with their intervals for beat-to-beat pictures, chosen by score rank (as the app does)
  const key = learned.score ? "rhythm_learned" : "rhythm";
  const scored = []; R[key].forEach((x, i) => { if (x !== null) scored.push([x, i]); });
  scored.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const ex = i => ({ t_ms: R.t_ms[i], asleep: R.asleep[i], hr: R.hr[i], rhythm: R.rhythm[i], rhythm_learned: R.rhythm_learned[i], rhythm_flag: R.rhythm_flag[i], rr_ms: rows[i].rr.map(Math.trunc) });
  const exemplars = scored.length ? { ranked_by: key, typical: [ex(scored[scored.length >> 1][1])], highest: scored.slice(-3).reverse().map(p => ex(p[1])) }
    : { ranked_by: key, typical: [], highest: [] };

  // per local day; without sleep sessions the awake / asleep split is unknown, so hr_median covers all worn readings
  const by_day = new Map(), grid = new Map();
  for (let i = 0; i < n; i++) {
    const [y, mo, d, hh] = local_parts(R.t_ms[i], tz), day = `${y}-${pad2(mo)}-${pad2(d)}`;
    if (!by_day.has(day)) by_day.set(day, []);
    by_day.get(day).push(i);
    if (R.worn[i]) { if (!grid.has(day)) grid.set(day, new Map()); const g = grid.get(day); if (!g.has(hh)) g.set(hh, []); g.get(hh).push(R.hr[i]); }
  }
  const sum = (ix, col) => ix.reduce((s, i) => s + R[col][i], 0);
  const days = [...by_day.keys()].sort().map(d => {
    const ix = by_day.get(d), w = ix.filter(i => R.worn[i]);
    return { local_date: d, readings: ix.length,
             hr_awake_median: know_sleep ? med(w.filter(i => !asleep[i]).map(i => R.hr[i])) : null,
             hr_asleep_median: know_sleep ? med(w.filter(i => asleep[i]).map(i => R.hr[i])) : null,
             breath_asleep_median: know_sleep ? med(ix.filter(i => asleep[i]).map(i => R.breath[i])) : null,
             arousal_flags: sum(ix, "arousal_flag"), rhythm_flags: sum(ix, "rhythm_flag"),
             worn_readings: w.length, hr_median: med(w.map(i => R.hr[i])), breath_median: med(w.map(i => R.breath[i])) };
  });
  const gdays = [...grid.keys()].sort(), hours = Array.from({ length: 24 }, (_, h) => h);
  const hr_grid = { days: gdays, hours, bpm: gdays.map(d => hours.map(h => med(grid.get(d).get(h) || [], 1))), source: "readings from the raw export (the app's own grid uses the band's 5-minute readings)" };

  const counts = summarize(R, { tz });
  const tz_label = typeof tz === "number" ? `UTC${tz < 0 ? "-" : "+"}${pad2(Math.floor(Math.abs(tz) / 60))}:${pad2(Math.abs(tz) % 60)}` : typeof tz === "string" && tz ? tz : "this device's time zone";
  const assumptions = [
    "One reading per burst: beats more than 30 s apart start a new burst, and the reading is the first 45 s from the onset of its first interval (intervals of 300 to 2000 ms, at least 20 of them). A continuous recording gives one reading; its first 5 minutes are kept as a recording.",
    "Worn means skin temperature of at least 28 C within 3 minutes of the reading, or no temperature sample at all (unknown counts as worn). Scores are left empty for readings that were not worn.",
    know_sleep ? "Sleep sessions were supplied by the caller." : "A raw export does not say when the person slept, so asleep is null and the per-day awake and asleep medians are empty; hr_median and breath_median cover all worn readings.",
    know_steps ? "Step counts were supplied by the caller." : "A raw export has no step counts, so moving is null.",
    know_sleep && know_steps ? "Arousal step scores use the supplied sleep sessions and step counts, as the app does."
      : "Arousal step scores treat every worn reading as awake and still. The app, which has sleep sessions and step counts, leaves asleep readings out and does not flag moving ones, so flags here can fall in sleep or movement.",
    `Days are local days in ${tz_label}.`,
    learned.score ? `The learned rhythm score is flagged above ${tau}, the level that flagged 1 reading in 2000 on band wearers the model never saw. One flagged reading is a candidate, not a finding, and a low score is not reassurance.`
      : `The learned rhythm score is not available (${learned.reason}), so rhythm_learned is empty and rhythm_flag is 0 for every reading: not computed, which is not the same as clear.`,
    "Breathing rate from heartbeat timing was tested on public recordings at slow rates only, and never against a reference on the band.",
    "Every flag is a candidate episode on a wellness device. Nothing here detects, diagnoses or rules out a condition.",
  ];
  const n_err = Object.values(errors).reduce((s, v) => s + v, 0);
  if (n_err) assumptions.push(`${n_err} score${n_err === 1 ? "" : "s"} could not be computed (${Object.entries(errors).map(([k, v]) => `${k} ${v}`).join(", ")}) and ${n_err === 1 ? "is" : "are"} left empty.`);
  if (impossible) assumptions.push(`${impossible} burst${impossible === 1 ? " was" : "s were"} skipped because ${impossible === 1 ? "its" : "their"} time stamps put more heartbeats into 45 seconds than can fit. The time stamps in this file are probably not Unix nanoseconds, or were rounded.`);
  const t2 = Date.now();
  const out = {
    meta: { generated_local: (() => { const d = new Date(t2); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; })(),
            generated_ms: t2, source: "raw export, computed on this device",
            sources: { raw_intervals: "Sensor Bio dashboard raw export (beat-to-beat intervals, skin temperature), read on this device", computed: null, raw_exports: 1, rest_readings: 0 },
            first_reading_ms: n ? R.t_ms[0] : null, last_reading_ms: n ? R.t_ms[n - 1] : null, last_rest_reading_ms: null,
            counts: { readings: n, asleep: counts.asleep, not_worn: counts.not_worn, days: days.length, nights: 0, recordings: recs.length, rhythm_flags: counts.rhythm_flags, arousal_flags: counts.arousal_flags },
            input: { beat_rows: n_in, beats: T.length, duplicate_beats: n_in - T.length, bursts: bursts.length, bursts_too_short: too_short, bursts_impossible: impossible, beats_sharing_a_time_stamp: shared, temperature_samples: temp.t.length, score_errors: errors },
            rhythm_learned: { available: !!learned.score, reason: learned.reason }, sleep_known: know_sleep, steps_known: know_steps, time_zone: tz_label, rates,
            ms: { prepare: t1 - t0, score: t2 - t1 } },
    thresholds: { arousal_step_bpm: th_ar, rhythm_learned: tau, rhythm_budget: "1 reading in 2000", pacer_window_s: 30, pacer_window_score: THRESHOLD_5PCT_DEV[30], pacer_windows: 6, pacer_min_pass: 4 },
    assumptions, usual_range: null, nights: [], days, hr_grid,
    latest: n ? { t_ms: R.t_ms[n - 1], bpm: R.hr[n - 1], hrv: null, brpm: null, source: "last reading in the export" } : null,
    readings: R, recordings: recs, exemplars,
  };
  if (options.debug) out._raw = raw;
  return out;
}

/**
 * Counts for a readings table (column arrays, as in state.json or from readings_from_beats). No values, only counts.
 * asleep / awake / moving are null when the table does not know them.
 */
export function summarize(readings, options = {}) {
  const R = readings && readings.readings ? readings.readings : readings, n = R && R.t_ms ? R.t_ms.length : 0;
  const count = (col, f) => { let k = 0; const c = R[col] || []; for (let i = 0; i < n; i++) if (f(c[i])) k++; return k; };
  const known = col => n > 0 && (R[col] || []).some(v => v !== null && v !== undefined);
  const yes = v => !!v, has = v => v !== null && v !== undefined;
  const days = new Set(); for (let i = 0; i < n; i++) days.add(local_day(R.t_ms[i], options.tz));
  let first = null, last = null; for (let i = 0; i < n; i++) { const t = R.t_ms[i]; if (first === null || t < first) first = t; if (last === null || t > last) last = t; }
  const worn = count("worn", yes);
  return { readings: n, worn, not_worn: n - worn, asleep: known("asleep") ? count("asleep", yes) : null, awake: known("asleep") ? n - count("asleep", yes) : null,
           moving: known("moving") ? count("moving", yes) : null, with_breath: count("breath", has), with_rhythm: count("rhythm", has),
           with_rhythm_learned: count("rhythm_learned", has), with_arousal: count("arousal", has),
           rhythm_flags: count("rhythm_flag", yes), arousal_flags: count("arousal_flag", yes), days: days.size, first_ms: first, last_ms: last };
}

/**
 * Everything in one call: a parsed export (or a list of them for one wearer) -> the state-shaped object.
 * `parsed` may also be raw text or bytes. options as for readings_from_beats.
 */
export async function run_export(parsed, options = {}) {
  const t0 = Date.now();
  let list = Array.isArray(parsed) ? parsed : [parsed];
  list = list.map(p => (is_chunk(p) ? parse_export(p) : p));
  const one = merge_exports(list), t1 = Date.now();
  const out = await readings_from_beats(one.beats.t_s, one.beats.rr_ms, { ...options, temp: options.temp || one.temp });
  out.meta.sources.raw_exports = one.stats.files || list.length;
  out.meta.file = { files: one.stats.files || list.length, bytes: one.stats.bytes, lines: one.stats.lines, rows: one.stats.rows, beat_rows: one.stats.beat_rows, temperature_rows: one.stats.temp_rows,
                    rows_skipped: one.stats.bad_rows, rows_empty: one.stats.empty_rows, user_ids: one.stats.users, first_sample_ms: one.stats.first_ms, last_sample_ms: one.stats.last_ms, columns: one.columns };
  out.meta.ms.parse_merge = t1 - t0;
  out.warnings = one.warnings.slice();
  if (out.meta.input.bursts_impossible) out.warnings.push(`${out.meta.input.bursts_impossible} burst${out.meta.input.bursts_impossible === 1 ? " was" : "s were"} skipped: the time stamps put more heartbeats into 45 seconds than can fit, so they are probably not Unix nanoseconds, or were rounded.`);
  if (out.meta.counts.readings === 0) out.warnings.push("No reading could be made: a reading needs at least 20 beat intervals of 300 to 2000 ms within 45 seconds.");
  return out;
}
