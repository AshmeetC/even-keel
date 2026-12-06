// Irregular-rhythm score, no fitted parameters (port of python/sbfeatures/rhythm.py, frozen
// rhythm-r1-learned-band-negatives-68d96958). Screen for candidate irregular-rhythm episodes, not a diagnosis.
import { median } from "./_num.js";

export const THRESHOLD_1IN2000_DEV_BAND = 2.26353; // brittle; see RESULTS.md

export function rhythm_score(rr_ms) {
  const med = median(rr_ms), x = rr_ms.map(v => v / med), nb = 12, lo = -0.6, hi = 0.6;
  const edges = []; for (let i = 0; i <= nb; i++) edges.push(i === nb ? hi : lo + i * ((hi - lo) / nb));
  const cnt = new Array(nb).fill(0);
  for (let i = 0; i < x.length - 1; i++) {
    const d = Math.min(hi, Math.max(lo, x[i + 1] - x[i]));
    let k = Math.floor(((d - lo) / (hi - lo)) * nb); // numpy's uniform-bin rule with edge corrections
    if (k === nb) k -= 1;
    if (d < edges[k]) k -= 1;
    else if (d >= edges[k + 1] && k !== nb - 1) k += 1;
    cnt[k] += 1;
  }
  const n = x.length - 1; let e = 0;
  for (const c of cnt) if (c > 0) { const h = c / n; e -= h * Math.log(h); }
  return e;
}
