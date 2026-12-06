// THE SIGNATURE: the wearer's hourly heart rate wound into one spiral. One turn is one day, midnight at the top,
// the oldest day at the center. The line swells outward when the heart is faster and takes its color from the app's
// one heat scale. Deterministic: the same data draws the same mark, every time, on any machine.
import { s } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";
import { heat } from "../../ui/heat.js";
import { quantile } from "../../ui/chart.js";

const ok = v => v !== null && v !== undefined && !Number.isNaN(v);

/** signatureMark(hr_grid) -> {el: SVGElement, hours: count of hourly values drawn, lo, hi} | null when there is nothing to draw */
export function signatureMark(grid, { size = 720 } = {}) {
  const dates = grid?.days || [];
  if (!dates.length) return null;
  const all = fmt.daysBetween(dates[0], dates[dates.length - 1]);           // every calendar day, so a day with no readings keeps its turn
  const byDay = new Map(dates.map((d, i) => [d, grid.bpm[i]]));
  const seq = [];                                                           // one value per hour from first day to last, null where the band was off
  for (const d of all) { const row = byDay.get(d); for (let hr = 0; hr < 24; hr++) seq.push(row && ok(row[hr]) ? row[hr] : null); }
  const vals = seq.filter(ok);
  if (vals.length < 2) return null;

  const C = size / 2, turns = all.length, r0 = size * 0.085, r1 = size * 0.425, pitch = (r1 - r0) / Math.max(1, turns);
  const mid = quantile(vals, 0.5), spread = Math.max(6, quantile(vals, 0.95) - quantile(vals, 0.05));
  const w = Math.max(3.2, pitch * 0.56);
  const at = (t, bpm) => {                                                  // t in hours since the first midnight
    const a = (t / 24) * Math.PI * 2 - Math.PI / 2;
    const swell = Math.max(-0.5, Math.min(0.62, (bpm - mid) / spread)) * pitch * 0.62;
    const r = r0 + (t / 24) * pitch + swell;
    return [C + Math.cos(a) * r, C + Math.sin(a) * r];
  };

  const svg = s("svg", { class: "lab-mark", viewBox: `0 0 ${size} ${size}`, "aria-hidden": "true" });
  const casing = s("g", { class: "lab-mark__case" }), color = s("g", { class: "lab-mark__heat" });
  const SUB = 4;
  let run = "";
  const flush = () => { if (run) casing.append(s("path", { d: run, "stroke-width": (w + 5).toFixed(1) })); run = ""; };
  for (let i = 0; i < seq.length; i++) {
    const v = seq[i];
    if (!ok(v)) { flush(); continue; }
    const next = seq[i + 1], t = i + 0.5;
    if (!ok(next)) {                                                        // a lone hour, or the end of a stretch: close the stroke with a dot
      const [x, y] = at(t, v);
      if (!run) { casing.append(s("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: ((w + 5) / 2).toFixed(1), stroke: "none", fill: "var(--ink)" })); color.append(s("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: (w / 2).toFixed(1), fill: heat(v) })); }
      flush();
      continue;
    }
    for (let k = 0; k < SUB; k++) {
      const f0 = k / SUB, f1 = (k + 1) / SUB, b0 = v + (next - v) * f0, b1 = v + (next - v) * f1;
      const [x0, y0] = at(t + f0, b0), [x1, y1] = at(t + f1, b1);
      run += `${run ? "L" : "M"}${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`;
      color.append(s("line", { x1: x0.toFixed(1), y1: y0.toFixed(1), x2: x1.toFixed(1), y2: y1.toFixed(1), stroke: heat((b0 + b1) / 2), "stroke-width": w.toFixed(1) }));
    }
  }
  flush();

  // the clock: four ticks outside the last turn
  const ticks = s("g", { class: "lab-mark__ticks" });
  const rim = r1 + pitch * 1.25;
  [[0, "12 AM"], [6, "6 AM"], [12, "noon"], [18, "6 PM"]].forEach(([hr, label]) => {
    const a = (hr / 24) * Math.PI * 2 - Math.PI / 2, cx = Math.cos(a), sy = Math.sin(a);
    ticks.append(
      s("line", { x1: (C + cx * rim).toFixed(1), y1: (C + sy * rim).toFixed(1), x2: (C + cx * (rim + 12)).toFixed(1), y2: (C + sy * (rim + 12)).toFixed(1) }),
      s("text", { x: (C + cx * (rim + 20)).toFixed(1), y: (C + sy * (rim + 20)).toFixed(1), "text-anchor": cx > 0.5 ? "start" : cx < -0.5 ? "end" : "middle", "dominant-baseline": sy > 0.5 ? "hanging" : sy < -0.5 ? "auto" : "middle" }, label));
  });
  svg.append(s("circle", { class: "lab-mark__rim", cx: C, cy: C, r: rim.toFixed(1) }), casing, color, ticks);
  return { el: svg, hours: vals.length, days: turns, lo: Math.min(...vals), hi: Math.max(...vals), first: all[0], last: all[all.length - 1] };
}
