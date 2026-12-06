// Cut a stream of (time s, interval ms) pairs into bursts like engine.py: sort, drop duplicate pairs,
// new burst where consecutive beat times are more than gap_s (30 s) apart.
// Hardened against invalid input (gemini/tests/REPORT.md): on invalid input only, this browser code is stricter than
// the research code in python/sbfeatures (which is not changed); on valid input every value is the same as before.
export const GAP_S = 30.0;

export function cut_bursts(times_s, rr_ms, gap_s = GAP_S) {
  // REPORT #13: a NaN gap_s made every comparison false, merging bursts across any gap; no answer then
  if (Number.isNaN(Number(gap_s))) return [];
  const seen = new Set(), pairs = [];
  times_s.forEach((t, i) => {
    // REPORT #13: a pair with a non-finite time or interval is dropped (a NaN time broke the sort and the gap test,
    // and leaked non-finite bounds). REPORT #14: this also drops the NaN beats invented when times_s is longer than
    // rr_ms, so mismatched lengths pair up like Python's zip (beats past the shorter list are left out).
    if (!Number.isFinite(Number(t)) || !Number.isFinite(Number(rr_ms[i]))) return;
    const key = `${Number(t)}|${Number(rr_ms[i])}`;
    if (!seen.has(key)) { seen.add(key); pairs.push([Number(t), Number(rr_ms[i])]); }
  });
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  let cur = null;
  for (let i = 0; i < pairs.length; i++) {
    if (cur === null || pairs[i][0] - pairs[i - 1][0] > gap_s) {
      cur = { t_start: pairs[i][0], t_end: pairs[i][0], rr_ms: [] };
      out.push(cur);
    }
    cur.rr_ms.push(pairs[i][1]);
    cur.t_end = pairs[i][0];
  }
  return out;
}
