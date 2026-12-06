// Cut a stream of (time s, interval ms) pairs into bursts like engine.py: sort, drop duplicate pairs,
// new burst where consecutive beat times are more than gap_s (30 s) apart.
export const GAP_S = 30.0;

export function cut_bursts(times_s, rr_ms, gap_s = GAP_S) {
  const seen = new Set(), pairs = [];
  times_s.forEach((t, i) => {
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
