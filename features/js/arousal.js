// Arousal step score in bpm (port of python/sbfeatures/arousal.py; frozen arousal-r1-temporal-4a4f2a70 and
// arousal-r1-freeform-d6b6cfa9). Flags a candidate moment when heart rate stepped up; not a stress measurement.
// Hardened against invalid input (gemini/tests/REPORT.md): on invalid input only, this browser code is stricter than
// the research code in python/sbfeatures (which is not changed); on valid input every value is the same as before.
// On invalid input a burst gets score 0, the "no answer" value freeform already used for non-finite scores.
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
  const cmp = (a, b) => Number(times_s[a]) - Number(times_s[b]) || a - b;
  let order = [...Array(n).keys()].sort(cmp);
  // REPORT #8: a non-finite time makes the comparator inconsistent, so even the finite times can come out of order.
  // Sort the finite times on their own and put the non-finite ones last, where they get no score.
  const finiteT = i => Number.isFinite(Number(times_s[i]));
  if (!order.every(finiteT)) order = [...order.filter(finiteT).sort(cmp), ...order.filter(i => !finiteT(i)).sort((a, b) => a - b)];
  // REPORT #9: times_s longer than bursts_rr_ms threw on the missing bursts; a missing burst counts as empty
  const burst = i => bursts_rr_ms[i] ?? [];
  const out = new Array(n).fill(0);
  if (variant === "temporal") {
    let pt = null, ph = null;
    for (const i of order) {
      const t = Number(times_s[i]), hr = 60000 / median(burst(i));
      const s = pt !== null && t - pt >= 0 && t - pt <= MAX_GAP_S ? hr - ph : 0;
      out[i] = Number.isFinite(s) ? s : 0; // REPORT #7: an empty, zero or NaN burst made NaN or +-Infinity
      pt = t; ph = hr;
    }
    return out;
  }
  if (variant !== "freeform") throw new Error("variant must be 'temporal' or 'freeform'");
  const t = order.map(i => Number(times_s[i])), hr = order.map(i => hrFreeform(burst(i)));
  const still = [];
  order.forEach((i, k) => {
    // REPORT #8: a burst without a finite time gets no score and is not a reference for later bursts
    // (NaN > CHAIN_S is false, so it used to chain onto earlier bursts)
    if (!Number.isFinite(t[k])) return;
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
