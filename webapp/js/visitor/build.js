// VISITOR STATE: turns a connected band's REST answers into the part of state.json that the Nights screen and the
// night card read. A port of webapp/build_state.py (nights, usual_range, hr_grid, latest), of
// research/benchmarks/twin/tools/twin_common.py nights_of() (on the data drive), of appdata/nightly_for_state.py
// night_metrics() and of features/python/sbfeatures/nightly.py sleep_regularity(), usual_of(), off_usual().
// Parity with the Python build is checked by features/tests/test_visitor_state.mjs on the presenter's own pull.
//
// What the REST API cannot give: the beat-to-beat intervals and skin temperature of the dashboard's raw export.
// So every figure built from them (the fixed-window heart rate and variation, the dip, skin temperature, the
// 45-second readings, recordings, exemplars, rhythm) is left out here, with RAW_REASON beside it, and meta.missing
// lists the keys. The off-your-usual check runs on the two measures the band itself reports for a night
// (breathing rate and blood oxygen); the other three say why they are missing.
//
// Pure functions only: no network, no storage, no DOM. Runs in the browser and in Node.
import { personal_baseline, SLEEP_SCORE_PER_HOUR, HOURS_CAP } from "../sb/baseline.js";

export const RAW_REASON = "needs the raw export (beat-to-beat intervals and skin temperature), which a connected band does not send";
export const MISSING = ["readings", "recordings", "exemplars", "days", "habits", "rhythm", "breathing check history",
  "fixed-window heart rate and variation", "heart-rate dip", "skin temperature"];

const isNum = v => typeof v === "number" && Number.isFinite(v);
const fnum = x => { const v = typeof x === "string" && x.trim() !== "" ? Number(x) : x; return isNum(v) ? v : null; };
/** Python round(x, nd) for finite numbers (decimal rounding of the binary value, ties to even) */
export function pyRound(x, nd) {
  if (!isNum(x)) return null;
  const back = Number(x.toFixed(nd));
  // an exact tie (the binary value itself ends in 5 at digit nd+1): toFixed rounds it away from zero, Python to even
  const exact = Math.abs(x).toFixed(Math.min(100, nd + 60)), dot = exact.indexOf("."), tail = exact.slice(dot + 1 + nd);
  if (/^50*$/.test(tail)) {
    const kept = exact.slice(0, dot + 1 + nd).replace(/\.$/, ""), last = Number(kept[kept.length - 1]);
    if (last % 2 === 0) return Math.sign(x) * Number(kept);
  }
  return back;
}
const r4 = x => (x === null || x === undefined ? null : pyRound(Number(x), 4));
const median = xs => { const a = [...xs].sort((p, q) => p - q), n = a.length; if (!n) return null; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };
const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length;
const pos = x => { const v = fnum(x); return v !== null && v > 0 ? v : null; };
const DAY_S = 86400, HOUR_MS = 3600000;

/* ---------- twin_common.nights_of: usable nights (main sleep >= 3 h with the band's resting heart rate) ---------- */
const hasStamps = s => s && typeof s === "object" && "start_timestamp" in s && "end_timestamp" in s;
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);
const utcMidnight = day => Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
function mainOf(sess) {
  let m = null;
  for (const s of sess) {
    if (!m) { m = s; continue; }
    const a = s.end_timestamp - s.start_timestamp, b = m.end_timestamp - m.start_timestamp;
    if (a > b || (a === b && s.start_timestamp > m.start_timestamp)) m = s;
  }
  return m;
}
export function nightsOf(sleep) {
  const out = [], seen = new Set();
  for (const k of Object.keys(sleep || {}).sort()) {
    const sess = (sleep[k] || []).filter(hasStamps);
    if (!sess.length) continue;
    const m = mainOf(sess), key = `${m.start_timestamp}|${m.end_timestamp}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const hours = (m.end_timestamp - m.start_timestamp) / 3.6e6, b = m.biometrics || {}, rhr = b.resting_bpm;
    if (hours < 3.0 || !rhr || rhr <= 0) continue;
    const tz = m.tz_offset || 0, evening = isoDay(utcMidnight(k) - 86400000);
    const asleep = ((m.light_sleep_mins || 0) + (m.deep_sleep_mins || 0) + (m.rem_sleep_mins || 0)) / 60;
    const hrv = b.resting_hrv, score = (m.score || {}).value;
    out.push({ date: k, hours_asleep: r4(asleep), bedtime_h: r4((m.start_timestamp + tz * 60000 - utcMidnight(evening)) / 3.6e6),
      resting_hr: r4(rhr), resting_hrv: hrv ? r4(hrv) : null, sleep_score: score !== null && score !== undefined ? r4(score) : null,
      night_breath_band: r4(b.brpm ?? null) });
  }
  return out;
}

/* ---------- sbfeatures.nightly.sleep_regularity ---------- */
const N = { MIN_MAIN_H: 3.0, MIN_DAY_PAIRS: 5, MIN_MID_NIGHTS: 3, MIN_WEEKEND: 2, MIN_WEEKDAY: 3, TARGET_H: 7.0, DEBT_DAYS: 7, MIN_DEBT: 5,
  MIN_EARLIER: 5, MAX_EARLIER: 14, OFF_DEV: 1.5, OFF_AGREE: 2, WIN: [0.5, 4.0], MIN_READINGS: 20, MIN_PER_HALF: 5 };
const block = s => Math.floor((s - 43200) / DAY_S);
const isoIndex = d => new Date(d * 86400000).toISOString().slice(0, 10);
const pyRoundInt = x => { const f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); };
const clockOf = h => { const hh = ((h % 24) + 24) % 24, m = ((pyRoundInt(hh * 60) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const cmpTuple = (x, y) => { for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1; return 0; };

export function sleepRegularity(sessions) {
  const uniq = new Map();
  for (const s of sessions || []) {
    const a = fnum(s.start_s), e = fnum(s.end_s), tz = fnum(s.tz_offset_min) || 0, h = fnum(s.asleep_h);
    if (a === null || e === null || e <= a) continue;
    const t = [a + tz * 60, e + tz * 60, h !== null && h >= 0 ? h : (e - a) / 3600, a];
    uniq.set(t.join("|"), t);
  }
  const S = [...uniq.values()].sort(cmpTuple);
  const res = {
    sri: { value: null, day_pairs: 0, minutes_compared: 0, reason: null },
    mid_sleep: { value_h: null, clock: null, nights: 0, reason: null },
    social_jet_lag: { value_h: null, abs_h: null, weekend_nights: 0, weekday_nights: 0, reason: null },
    sleep_debt: { value_h: null, nights: 0, mean_asleep_h: null, window_days: N.DEBT_DAYS, target_h: N.TARGET_H, reason: null },
    nights: [], sessions: S.length, days_with_sleep: 0,
  };
  if (!S.length) { for (const k of ["sri", "mid_sleep", "social_jet_lag", "sleep_debt"]) res[k].reason = "no sleep sessions recorded"; return res; }
  const maxEnd = Math.max(...S.map(s => s[1]));
  const b0 = block(S[0][0]), b1 = block(maxEnd - 1e-6), D = b1 - b0 + 1, base = b0 * DAY_S + 43200;
  const A = new Uint8Array(D * 1440), K = new Uint8Array(D * 1440);
  for (const [a, e] of S) { const i = Math.floor((a - base) / 60), j = Math.ceil((e - base) / 60); for (let x = Math.max(i, 0); x < Math.min(j, D * 1440); x++) A[x] = 1; }
  const first = Math.floor((S[0][0] - base) / 60), last = Math.min(Math.ceil((maxEnd - base) / 60), D * 1440);
  for (let x = Math.max(first, 0); x < last; x++) K[x] = 1;
  const has = []; for (let d = 0; d < D; d++) { let any = 0; for (let m = 0; m < 1440; m++) if (A[d * 1440 + m]) { any = 1; break; } has.push(any); }
  res.days_with_sleep = has.reduce((s, x) => s + x, 0);
  const pairs = []; for (let d = 0; d < D - 1; d++) if (has[d] && has[d + 1]) pairs.push(d);
  let compared = 0, agree = 0;
  for (const d of pairs) for (let m = 0; m < 1440; m++) {
    const p = d * 1440 + m, q = p + 1440;
    if (K[p] && K[q]) { compared++; if (A[p] === A[q]) agree++; }
  }
  res.sri.day_pairs = pairs.length; res.sri.minutes_compared = compared;
  if (pairs.length < N.MIN_DAY_PAIRS || compared === 0) res.sri.reason = `needs ${N.MIN_DAY_PAIRS} pairs of consecutive days with recorded sleep; has ${pairs.length}`;
  else res.sri.value = pyRound(-100 + 200 * agree / compared, 1);

  const byDay = new Map();
  for (const s of S) { const d = block(s[0]) - b0; if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(s); }
  const counted = [];
  for (const s of [...S].sort((x, y) => cmpTuple([x[0] - x[1], x[0]], [y[0] - y[1], y[0]])))
    if (counted.every(c => s[1] <= c[0] || s[0] >= c[1])) counted.push(s);
  const hours = new Map();
  for (const [a, , h] of counted) { const d = block(a) - b0; hours.set(d, (hours.get(d) || 0) + h); }
  const nights = [];
  for (const d of [...byDay.keys()].sort((x, y) => x - y)) {
    let best = null;
    for (const s of byDay.get(d)) if (!best || cmpTuple([s[1] - s[0], s[0]], [best[1] - best[0], best[0]]) > 0) best = s;
    const [a, e, , utc] = best;
    if ((e - a) / 3600 < N.MIN_MAIN_H || !hours.has(d)) continue;
    const mid = ((a + e) / 2 - (base + d * DAY_S + 43200)) / 3600, weekday = (((b0 + d + 3) % 7) + 7) % 7;
    nights.push({ d, start_s: utc, wake_date: isoIndex(b0 + d + 1), mid, weekend: weekday === 4 || weekday === 5, asleep_h: hours.get(d) });
  }
  const debt = d => {
    const win = []; for (let k = d - N.DEBT_DAYS + 1; k <= d; k++) if (hours.has(k)) win.push(hours.get(k));
    if (win.length < N.MIN_DEBT) return [null, win.length, null];
    return [Math.max(0, win.reduce((s, x) => s + (N.TARGET_H - x), 0)), win.length, mean(win)];
  };
  const debtWhy = k => `needs ${N.MIN_DEBT} recorded nights in the last ${N.DEBT_DAYS} days; has ${k}`;
  for (const n of nights) {
    const [v, k] = debt(n.d);
    res.nights.push({ start_s: n.start_s, wake_date: n.wake_date, mid_sleep_h: pyRound(n.mid, 2), mid_sleep_clock: clockOf(n.mid), weekend: n.weekend,
      asleep_h: pyRound(n.asleep_h, 2), debt_7d_h: v === null ? null : pyRound(v, 2), debt_nights: k, debt_reason: v !== null ? null : debtWhy(k) });
  }
  if (nights.length) {
    const [v, k, mh] = debt(nights[nights.length - 1].d);
    Object.assign(res.sleep_debt, { nights: k, value_h: v === null ? null : pyRound(v, 2), mean_asleep_h: mh === null ? null : pyRound(mh, 2) });
    if (v === null) res.sleep_debt.reason = debtWhy(k);
  } else res.sleep_debt.reason = `no main sleep of ${N.MIN_MAIN_H} h or more recorded`;
  const mids = nights.map(n => n.mid);
  res.mid_sleep.nights = nights.length;
  if (nights.length < N.MIN_MID_NIGHTS) res.mid_sleep.reason = `needs ${N.MIN_MID_NIGHTS} nights with a main sleep; has ${nights.length}`;
  else { const m = median(mids); Object.assign(res.mid_sleep, { value_h: pyRound(((m % 24) + 24) % 24, 2), clock: clockOf(m) }); }
  const we = nights.filter(n => n.weekend).map(n => n.mid), wd = nights.filter(n => !n.weekend).map(n => n.mid);
  Object.assign(res.social_jet_lag, { weekend_nights: we.length, weekday_nights: wd.length });
  if (we.length < N.MIN_WEEKEND || wd.length < N.MIN_WEEKDAY) res.social_jet_lag.reason = `needs ${N.MIN_WEEKEND} weekend nights and ${N.MIN_WEEKDAY} weekday nights; has ${we.length} and ${wd.length}`;
  else { const sjl = mean(we) - mean(wd); Object.assign(res.social_jet_lag, { value_h: pyRound(sjl, 2), abs_h: pyRound(Math.abs(sjl), 2) }); }
  return res;
}

/* ---------- sbfeatures.nightly.off_usual (the five measures; a connected band can fill two) ---------- */
const CHANNELS = { hr_bpm: [1, 1.0], ln_rmssd: [-1, 0.05], breath_per_min: [1, 0.3], skin_temp_c: [1, 0.15], spo2_pct: [-1, 0.5] };
const WORDS = { hr_bpm: "heart rate", ln_rmssd: "beat-to-beat variation", breath_per_min: "breathing rate", skin_temp_c: "skin temperature", spo2_pct: "blood oxygen" };
const RAW_CHANNELS = new Set(["hr_bpm", "ln_rmssd", "skin_temp_c"]);
const OFF = "off your usual range";
function usualOf(earlier) {
  const x = (earlier || []).map(fnum).filter(v => v !== null).slice(-N.MAX_EARLIER);
  if (!x.length) return [null, null, 0];
  const m = median(x);
  return [m, 1.4826 * median(x.map(v => Math.abs(v - m))), x.length];
}
export function offUsual(values, earlier) {
  const chans = {}, off = []; let avail = 0;
  for (const [name, [sign, floor]] of Object.entries(CHANNELS)) {
    const x = fnum((values || {})[name]);
    const [usual, spread, k] = usualOf((earlier || []).map(n => (n || {})[name]));
    const c = { value: x === null ? null : pyRound(x, 3), usual: usual === null ? null : pyRound(usual, 3), deviation: null, off: null, n_earlier: k, direction: sign > 0 ? "up" : "down", reason: null };
    if (x === null) c.reason = RAW_CHANNELS.has(name) ? "needs the raw export" : "no value for this night";
    else if (k < N.MIN_EARLIER) c.reason = `needs ${N.MIN_EARLIER} earlier nights; has ${k}`;
    else {
      const z = sign * (x - usual) / Math.max(spread, floor);
      c.deviation = pyRound(z, 2); c.off = z >= N.OFF_DEV; avail++;
      if (c.off) off.push(name);
    }
    chans[name] = c;
  }
  const out = { flag: null, text: null, n_available: avail, n_off: off.length, off_channels: off, channels: chans, deviations: N.OFF_DEV, min_agree: N.OFF_AGREE, reason: null };
  if (avail < N.OFF_AGREE) {
    out.reason = `needs ${N.OFF_AGREE} measures with ${N.MIN_EARLIER} earlier nights each; has ${avail}`;
    out.text = `Not enough earlier nights yet to say whether this night was ${OFF}.`;
    return out;
  }
  const words = off.map(c => WORDS[c]).join(", ");
  if (off.length >= N.OFF_AGREE) { out.flag = true; out.text = `${off.length} of ${avail} night measures were ${OFF} (${words}).`; }
  else { out.flag = false; out.text = `Not ${OFF}: ${off.length} of ${avail} night measures moved.${off.length ? ` Only ${words} moved; the flag needs ${N.OFF_AGREE} measures to agree.` : ""}`; }
  return out;
}

/* ---------- nightly_for_state.night_metrics, REST half ---------- */
function mainSessions(sleep) {
  const out = [], seen = new Set();
  for (const k of Object.keys(sleep || {}).sort()) {
    const sess = (sleep[k] || []).filter(s => s && typeof s === "object" && s.start_timestamp && s.end_timestamp);
    if (!sess.length) continue;
    const m = mainOf(sess), key = `${m.start_timestamp}|${m.end_timestamp}`;
    if (seen.has(key)) continue;
    seen.add(key); out.push([k, m]);
  }
  return out;
}
const hoursAsleep = s => { const m = (s.light_sleep_mins || 0) + (s.deep_sleep_mins || 0) + (s.rem_sleep_mins || 0); return m > 0 ? m / 60 : null; };
export function nightMetrics(sleep) {
  const every = Object.values(sleep || {}).flatMap(ss => ss || []).filter(s => s && typeof s === "object" && s.start_timestamp && s.end_timestamp);
  const reg = sleepRegularity(every.map(s => ({ start_s: s.start_timestamp / 1000, end_s: s.end_timestamp / 1000, tz_offset_min: s.tz_offset || 0, asleep_h: hoursAsleep(s) })));
  const regBy = new Map(reg.nights.map(n => [Math.round(n.start_s * 1000), n]));
  const nights = [], history = [];
  for (const [key, m] of mainSessions(sleep)) {
    const a = m.start_timestamp / 1000, e = m.end_timestamp / 1000, b = m.biometrics || {};
    const values = { hr_bpm: null, ln_rmssd: null, breath_per_min: pos(b.brpm), skin_temp_c: null, spo2_pct: pos(b.spo2) };
    const off = offUsual(values, history);
    const rn = regBy.get(Math.round(a * 1000)) || null;
    const band = { resting_hr: pos(b.resting_bpm), resting_hrv: pos(b.resting_hrv), breath_per_min: pos(b.brpm), spo2_pct: pos(b.spo2) };
    const noBand = Object.keys(band).filter(k => band[k] === null);
    band.reason = noBand.length ? "the band reported no value for: " + noBand.join(", ") : null;
    const ha = hoursAsleep(m);
    const regWhy = rn ? null : `not the main sleep of its day, or shorter than ${N.MIN_MAIN_H} h, so it has no mid-sleep time and no sleep debt`;
    nights.push({
      date: key, start_ms: Math.trunc(m.start_timestamp), end_ms: Math.trunc(m.end_timestamp),
      session_h: pyRound((e - a) / 3600, 2), hours_asleep: ha === null ? null : pyRound(ha, 2),
      hours_asleep_reason: ha !== null ? null : "the band reported no sleep-stage minutes for this session",
      band,
      matched: { hr_bpm: null, rmssd_ms: null, n_readings: null, window_h: null, reason: RAW_REASON, rmssd_reason: RAW_REASON },
      whole_session: { hr_bpm: null, n_readings: null, reason: RAW_REASON },
      waking: { hr_median: null, n_readings: null, reason: RAW_REASON },
      dip_percent: null, dip_reason: RAW_REASON,
      skin_temp: { median_c: null, n_readings: 0, n_under_30c: 0, delta_c: null, usual_c: null, n_earlier: 0, reason: RAW_REASON, delta_reason: RAW_REASON },
      off_usual: off,
      mid_sleep_clock: rn ? rn.mid_sleep_clock : null, mid_sleep_h: rn ? rn.mid_sleep_h : null, weekend: rn ? rn.weekend : null,
      regularity_reason: regWhy, debt_7d_h: rn ? rn.debt_7d_h : null, debt_nights: rn ? rn.debt_nights : null,
      debt_reason: rn ? rn.debt_reason : regWhy,
    });
    history.push(values);
  }
  const usual = (xs, nd = 1) => { const v = xs.filter(x => x !== null && x !== undefined); return { value: v.length ? pyRound(median(v), nd) : null, nights: v.length, reason: v.length ? null : "no night has this number yet" }; };
  const noRaw = () => ({ value: null, nights: 0, reason: RAW_REASON });
  const summary = {
    generated_local: localStamp(new Date()),
    counts: { readings: 0, sessions: every.length, nights: nights.length, matched_hr: 0, matched_rmssd: 0, dip: 0, skin_temp: 0, skin_temp_delta: 0,
      off_usual_judged: nights.filter(n => n.off_usual.flag !== null).length, off_usual_flags: nights.filter(n => n.off_usual.flag === true).length },
    matched_not_scored: { [RAW_REASON]: nights.length },
    usual: { matched_hr_bpm: noRaw(), matched_rmssd_ms: noRaw(), dip_percent: noRaw(), skin_temp_c: noRaw(), band_resting_hr: usual(nights.map(n => n.band.resting_hr)) },
    regularity: { sri: reg.sri, mid_sleep: reg.mid_sleep, social_jet_lag: reg.social_jet_lag, sleep_debt: reg.sleep_debt },
    definitions: {
      off_usual: "A measure is off when it sits 1.5 robust deviations or more from the person's own earlier nights (5 to 14 of them) in one fixed direction (breathing up, blood oxygen down); the flag needs two measures. It describes the night and never says why. On a connected band only the band's own breathing and blood-oxygen figures for the night can be judged: heart rate, beat-to-beat variation and skin temperature need the raw export.",
      regularity: "Days run local noon to noon using the session's own time-zone offset. Sleep Regularity Index: share of minutes in the same state 24 h apart, scaled to -100..100, where the state is 'inside a recorded sleep session or not'. Social jet lag: mean mid-sleep on Friday and Saturday nights minus mean mid-sleep on the other nights. Sleep debt: last 7 days against a 7 h reference line, recorded nights only; 7 h is not a personal sleep need.",
    },
    wording: { flag: OFF, never: ["detects", "diagnoses", "illness", "fever", "infection", "sleep apnea"] },
    not_checked: [
      "No number here has been compared with a reference device on the band.",
      "The off-your-usual-range flag has not been tested against any real illness or strain label.",
      "On a connected band the flag reads two measures, not five, so it is not the same check as on a full export.",
    ],
  };
  return { nights, summary, error: null };
}

/** build_state.night_join: the fields a night screen needs most, from one nightMetrics() night */
function nightJoin(nm) {
  if (!nm) {
    const r = "no main sleep with this date in the night metrics";
    return { matched_hr_bpm: null, matched_n_readings: 0, matched_window_h: null, matched_reason: r, matched_rmssd_ms: null, matched_rmssd_reason: r,
      whole_session_hr_bpm: null, whole_session_reason: r, dip_percent: null, dip_reason: r, skin_temp_c: null, skin_temp_delta_c: null, skin_temp_reason: r,
      off_usual_flag: null, off_usual_text: null, off_usual_reason: r, mid_sleep_clock: null, weekend: null, regularity_reason: r, debt_7d_h: null, debt_nights: null, debt_reason: r };
  }
  const m = nm.matched, st = nm.skin_temp, off = nm.off_usual, ws = nm.whole_session;
  return {
    matched_hr_bpm: m.hr_bpm, matched_n_readings: m.n_readings, matched_window_h: m.window_h, matched_reason: m.hr_bpm === null ? m.reason : null,
    matched_rmssd_ms: m.rmssd_ms, matched_rmssd_reason: m.rmssd_ms === null ? (m.rmssd_reason || m.reason) : null,
    whole_session_hr_bpm: ws.hr_bpm, whole_session_reason: ws.reason, dip_percent: nm.dip_percent, dip_reason: nm.dip_reason,
    skin_temp_c: st.median_c, skin_temp_delta_c: st.delta_c, skin_temp_reason: st.delta_c === null ? (st.delta_reason || st.reason) : null,
    off_usual_flag: off.flag, off_usual_text: off.text, off_usual_reason: off.flag === null ? off.reason : null,
    mid_sleep_clock: nm.mid_sleep_clock, weekend: nm.weekend, regularity_reason: nm.regularity_reason,
    debt_7d_h: nm.debt_7d_h, debt_nights: nm.debt_nights, debt_reason: nm.debt_7d_h === null ? nm.debt_reason : null,
  };
}

/* ---------- build_state: hr_grid and latest from the 5-minute readings (local time of this browser) ---------- */
const pad = n => String(n).padStart(2, "0");
const localDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localStamp = d => `${localDay(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const cmpNull = (x, y) => (x === y ? 0 : x === null || x === undefined ? -1 : y === null || y === undefined ? 1 : x < y ? -1 : 1);
export function gridAndLatest(biometrics) {
  const bio = (biometrics || []).filter(r => r && typeof r === "object" && "timestamp" in r && r.bpm)
    .map(r => [r.timestamp, r.bpm, r.hrv ?? null, r.brpm ?? null])
    .sort((x, y) => cmpNull(x[0], y[0]) || cmpNull(x[1], y[1]) || cmpNull(x[2], y[2]) || cmpNull(x[3], y[3]));
  const grid = new Map();
  for (const [t, bpm] of bio) {
    const d = new Date(t), day = localDay(d);
    if (!grid.has(day)) grid.set(day, new Map());
    const g = grid.get(day); if (!g.has(d.getHours())) g.set(d.getHours(), []); g.get(d.getHours()).push(bpm);
  }
  const days = [...grid.keys()].sort();
  const med1 = xs => (xs && xs.length ? pyRound(median(xs), 1) : null);
  const hr_grid = { days, hours: Array.from({ length: 24 }, (_, i) => i), bpm: days.map(d => Array.from({ length: 24 }, (_, h) => med1(grid.get(d).get(h)))) };
  const full = bio.filter(b => b[2] || b[3]), last = (full.length ? full : bio)[(full.length ? full : bio).length - 1] || null;
  const latest = last ? { t_ms: last[0], bpm: last[1], hrv: last[2], brpm: last[3], partial: !(last[2] || last[3]) } : null;
  return { hr_grid, latest, n: bio.length };
}

/**
 * The visitor state. rest = { sleep: {date: [sessions]}, biometrics: [rows], steps: [rows] } in the shapes the
 * REST API returns (sleep is /v1/sleep's data list kept under the date asked for). Returns a state object with
 * meta.visitor = true and meta.missing naming what a connected band cannot supply.
 */
export function buildVisitorState(rest, { now = new Date(), days = null } = {}) {
  const sleep = rest.sleep || {};
  const nights = nightsOf(sleep);
  nights.forEach((n, i) => { n.expected = i >= 3 ? personal_baseline(nights.slice(0, i), n.hours_asleep) : null; });
  const nightly = nightMetrics(sleep);
  const byDate = new Map(nightly.nights.map(n => [n.date, n]));
  for (const n of nights) n.nightly = nightJoin(byDate.get(n.date));
  const { hr_grid, latest, n: restReadings } = gridAndLatest(rest.biometrics);
  return {
    meta: {
      visitor: true, missing: MISSING, missing_reason: RAW_REASON,
      generated_local: localStamp(now), generated_ms: now.getTime(),
      sources: { computed: "Sensor Bio REST API (/v1/sleep, /v1/biometrics), read from this browser", raw_exports: 0, rest_readings: restReadings, days_asked: days },
      first_reading_ms: null, last_reading_ms: null, last_rest_reading_ms: latest ? latest.t_ms : null,
      counts: { readings: 0, asleep: 0, not_worn: 0, days: 0, nights: nights.length, recordings: 0, rhythm_flags: 0, arousal_flags: 0, breath_ppg: 0,
        nightly_nights: nightly.nights.length, nights_joined: nights.filter(n => byDate.has(n.date)).length, habit_positions: 0, rest_readings: restReadings },
      problems: [],
    },
    thresholds: null,
    usual_range: nights.length ? personal_baseline(nights) : null,
    sleep_score_points_per_hour: SLEEP_SCORE_PER_HOUR, sleep_hours_cap: HOURS_CAP,
    nights, days: [], hr_grid, latest,
    nightly,
    habits: { schema: "evenkeel.longview_you.v1", evidence_generated: null, habits: {}, positions: [], not_placed: [], how_to_read: [], error: "Not built for a connected band yet." },
  };
}
