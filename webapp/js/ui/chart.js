// Chart helpers: scales, ticks, paths, small statistics. No drawing opinions; components.css styles the marks.

/** scaleLinear([d0, d1], [r0, r1]) -> f(x); f.invert(y); f.clamp(x) */
export function scaleLinear(domain, range) {
  const [d0, d1] = domain, [r0, r1] = range, k = (r1 - r0) / ((d1 - d0) || 1);
  const f = x => r0 + (x - d0) * k;
  f.invert = y => d0 + (y - r0) / k;
  f.clamp = x => f(Math.min(Math.max(x, Math.min(d0, d1)), Math.max(d0, d1)));
  f.domain = domain; f.range = range;
  return f;
}
/** [min, max] of the non-null values (optionally through an accessor) */
export function extent(values, acc = v => v) {
  let lo = Infinity, hi = -Infinity;
  for (const raw of values) { const v = acc(raw); if (v === null || v === undefined || Number.isNaN(v)) continue; if (v < lo) lo = v; if (v > hi) hi = v; }
  return lo === Infinity ? [0, 1] : [lo, hi];
}
/** widen a [lo, hi] by a fraction on each side */
export function pad([lo, hi], frac = 0.08) { const p = (hi - lo || 1) * frac; return [lo - p, hi + p]; }
/** about `count` round tick values covering [lo, hi] */
export function niceTicks(lo, hi, count = 5) {
  const span = hi - lo || 1, raw = span / Math.max(1, count), mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(st => st >= raw) || raw;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.round(v / step) * step);
  return out;
}
/** [[x, y], ...] -> "M..L.." ; null y breaks the line */
export function linePath(points) {
  let d = "", pen = false;
  for (const [x, y] of points) { if (y === null || y === undefined) { pen = false; continue; } d += `${pen ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(2)}`; pen = true; }
  return d;
}
/** area between an upper and a lower polyline (same x order) */
export function areaPath(upper, lower) {
  return linePath(upper) + lower.slice().reverse().map(([x, y]) => `L${x.toFixed(2)} ${y.toFixed(2)}`).join("") + "Z";
}
export function quantile(values, q) {
  const v = values.filter(x => x !== null && x !== undefined && !Number.isNaN(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const pos = (v.length - 1) * q, i = Math.floor(pos), f = pos - i;
  return i + 1 < v.length ? v[i] + (v[i + 1] - v[i]) * f : v[i];
}
export const median = values => quantile(values, 0.5);
/** counts per bin: histogram(values, lo, hi, n) -> [{x0, x1, n}] */
export function histogram(values, lo, hi, bins) {
  const w = (hi - lo) / bins, out = Array.from({ length: bins }, (_, i) => ({ x0: lo + i * w, x1: lo + (i + 1) * w, n: 0 }));
  for (const v of values) { if (v === null || v === undefined || v < lo || v > hi) continue; out[Math.min(bins - 1, Math.floor((v - lo) / w))].n++; }
  return out;
}

/** Redraw at the container's real pixel width: autosize(el, width => node) -> stop(). Text stays at its true size. */
export function autosize(el, draw) {
  let last = -1;
  const run = () => {
    const w = Math.round(el.clientWidth);
    if (!w || w === last) return;
    last = w;
    const node = draw(w);
    if (node) el.replaceChildren(node);
  };
  // redraw on the next frame, not inside the observer: changing the height there fires "ResizeObserver loop" window errors
  let raf = 0;
  const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(run); });
  ro.observe(el);
  run();
  return () => { cancelAnimationFrame(raf); ro.disconnect(); };
}
