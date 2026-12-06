// Personal baseline (port of python/sbfeatures/baseline.py; frozen twin-r1-simplest-2b9e4c3b).
// Hardened against invalid input (gemini/tests/REPORT.md): on invalid input only, this browser code is stricter than
// the research code in python/sbfeatures (which is not changed); on valid input every value is the same as before.
// Not changed on purpose: REPORT #12 (ranges need not narrow as nights accumulate) is how the frozen model works.
export const PARAMS = {
  cap: 7.0,
  resting_hr: { group_mean: 51.75057962962962, k0: 3.0, pooled: 3.135127885916399, q: 1.2948534797879259, slope: 0.0 },
  resting_hrv: { group_mean: 66.10997592592591, k0: 3.0, pooled: 18.063062186851987, q: 1.2242535372448744, slope: 0.0 },
  sleep_score: { group_mean: 82.79629629629629, k0: 1000000000.0, pooled: 7.1250566805510624, q: 1.0457656416314391, slope: 15.304816918952325 },
};
export const SLEEP_SCORE_PER_HOUR = PARAMS.sleep_score.slope;
export const HOURS_CAP = PARAMS.cap;
const TARGETS = ["resting_hr", "resting_hrv", "sleep_score"];
// REPORT #10: NaN, +-Infinity, non-numeric strings and blank strings ("" became 0) used to count as values;
// they now count as missing, like null. Numbers and numeric strings are read as before.
const isNum = v => v !== null && v !== undefined && !(typeof v === "string" && v.trim() === "") && Number.isFinite(Number(v));

function fc(nights, hTonight, t) {
  const p = PARAMS[t], b = p.slope;
  const hc = h => (isNum(h) ? Math.min(Number(h), PARAMS.cap) : null);
  const use = b !== 0 && hc(hTonight) !== null;
  const ys = [];
  for (const m of nights) {
    const y = m[t];
    if (isNum(y) && (!use || hc(m.hours_asleep) !== null)) ys.push(y - (use ? b * hc(m.hours_asleep) : 0));
  }
  const k = ys.length;
  let mean = 0; if (k) { let s = 0; for (const y of ys) s += y; mean = s / k; }
  const pt = k ? mean + (use ? b * hc(hTonight) : 0) : p.group_mean;
  let v = p.pooled ** 2;
  if (k >= 2) { let s = 0; for (const y of ys) s += (y - mean) ** 2; v = s / (k - 1); }
  const km = Math.max(k - 1, 0);
  const s = Math.sqrt((p.k0 * p.pooled ** 2 + km * v) / (p.k0 + km));
  const lo80 = pt - p.q * s, hi80 = pt + p.q * s;
  // REPORT #11: finite values near 1e200 and beyond overflow the mean or variance to +-Infinity; give the
  // no-history answer (group prior) then. Left as a float64 limit: values near 1e17 give lo80 == value == hi80.
  if (k && !(Number.isFinite(lo80) && Number.isFinite(hi80))) return fc([], hTonight, t);
  return { value: pt, lo80, hi80 };
}

// nights: earlier nights, oldest first: {resting_hr, resting_hrv, sleep_score, hours_asleep} (missing = null)
export function personal_baseline(nights, hours_asleep_tonight = null) {
  const out = {};
  for (const t of TARGETS) out[t] = fc(nights, hours_asleep_tonight, t);
  return out;
}
