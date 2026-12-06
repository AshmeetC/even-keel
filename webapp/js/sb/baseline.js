// Personal baseline (port of python/sbfeatures/baseline.py; frozen twin-r1-simplest-2b9e4c3b).
export const PARAMS = {
  cap: 7.0,
  resting_hr: { group_mean: 51.75057962962962, k0: 3.0, pooled: 3.135127885916399, q: 1.2948534797879259, slope: 0.0 },
  resting_hrv: { group_mean: 66.10997592592591, k0: 3.0, pooled: 18.063062186851987, q: 1.2242535372448744, slope: 0.0 },
  sleep_score: { group_mean: 82.79629629629629, k0: 1000000000.0, pooled: 7.1250566805510624, q: 1.0457656416314391, slope: 15.304816918952325 },
};
export const SLEEP_SCORE_PER_HOUR = PARAMS.sleep_score.slope;
export const HOURS_CAP = PARAMS.cap;
const TARGETS = ["resting_hr", "resting_hrv", "sleep_score"];
const isNum = v => v !== null && v !== undefined;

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
  return { value: pt, lo80: pt - p.q * s, hi80: pt + p.q * s };
}

// nights: earlier nights, oldest first: {resting_hr, resting_hrv, sleep_score, hours_asleep} (missing = null)
export function personal_baseline(nights, hours_asleep_tonight = null) {
  const out = {};
  for (const t of TARGETS) out[t] = fc(nights, hours_asleep_tonight, t);
  return out;
}
