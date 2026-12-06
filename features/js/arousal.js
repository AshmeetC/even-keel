// Arousal step score in bpm (port of python/sbfeatures/arousal.py; frozen arousal-r1-temporal-4a4f2a70 and
// arousal-r1-freeform-d6b6cfa9). Flags a candidate moment when heart rate stepped up; not a stress measurement.
import { median, mean } from "./_num.js";

export const THRESHOLD_5PCT_REST_DEV = { temporal: 15.212474, freeform: 15.300573 };
const MAX_GAP_S = 1200.0, CHAIN_S = 720.0, REF_N = 2;

function hrFreeform(rr) {
  const med = median(rr);
  let good = rr.filter(v => Math.abs(v - med) < 0.2 * med);
  if (good.length < 5) good = rr;
  return 60000 / median(good);
}

export function arousal_step_scores(times_s, bursts_rr_ms, moving = null, variant = "temporal") {
  const n = times_s.length, mv = moving === null ? new Array(n).fill(false) : moving.map(Boolean);
  const order = [...Array(n).keys()].sort((a, b) => Number(times_s[a]) - Number(times_s[b]) || a - b);
  const out = new Array(n).fill(0);
  if (variant === "temporal") {
    let pt = null, ph = null;
    for (const i of order) {
      const t = Number(times_s[i]), hr = 60000 / median(bursts_rr_ms[i]);
      out[i] = pt !== null && t - pt >= 0 && t - pt <= MAX_GAP_S ? hr - ph : 0;
      pt = t; ph = hr;
    }
    return out;
  }
  if (variant !== "freeform") throw new Error("variant must be 'temporal' or 'freeform'");
  const t = order.map(i => Number(times_s[i])), hr = order.map(i => hrFreeform(bursts_rr_ms[i]));
  const still = [];
  order.forEach((i, k) => {
    const chain = []; let tc = t[k];
    for (let q = still.length - 1; q >= 0; q--) {
      const j = still[q];
      if (tc - t[j] > CHAIN_S || chain.length >= REF_N) break;
      chain.push(j); tc = t[j];
    }
    const s = chain.length ? hr[k] - mean(chain.map(j => hr[j])) : 0;
    out[i] = Number.isFinite(s) ? s : 0;
    if (!mv[i]) still.push(k);
  });
  return out;
}

export function arousal_flags(times_s, bursts_rr_ms, moving = null, variant = "temporal") {
  const th = THRESHOLD_5PCT_REST_DEV[variant];
  return arousal_step_scores(times_s, bursts_rr_ms, moving, variant).map(s => s > th);
}
