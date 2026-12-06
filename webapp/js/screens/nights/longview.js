// THE LONG VIEW: one published curve at a time, drawn to scale. Published points are ink dots with their 95% intervals;
// no line joins them, because nothing is read between points. The wearer is a mark on the exposure axis only (never a
// ratio), with the day count and the word PROVISIONAL beside it. For the Windred 2024 curves the published fifth that
// contains the value is shaded; for category curves the category that contains it is.
import { s } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";
import { scaleLinear, niceTicks } from "../../ui/chart.js";
import { has, clockWord } from "./model.js";

export const SLEEP_METRICS = ["sleep_hours", "sleep_regularity_index", "sleep_onset_clock"];
export const HABIT_WORD = { sleep_hours: "Sleep hours", sleep_regularity_index: "Sleep regularity", sleep_onset_clock: "Time of falling asleep" };
const isWindred = st => /windred2024$/.test(st.id);

/** exposure value -> printed label on the axis */
export function expLabel(metric, v, short = false) {
  if (metric === "sleep_onset_clock") return clockWord(v);
  if (metric === "sleep_hours") return `${fmt.num(v, Number.isInteger(v) ? 0 : 1)}${short ? "" : " h"}`;
  return fmt.num(v, Number.isInteger(v) ? 0 : 1);
}
/** the wearer's value as words: "5.6 h", "06:05", "56.1" */
export function youLabel(metric, v, clockStr) {
  if (metric === "sleep_onset_clock") return clockStr || clockWord(v);
  if (metric === "sleep_hours") return `${fmt.num(v, 1)} h`;
  return fmt.num(v, 1);
}

/** draw(W) -> <svg> for one curve. pos: habits.positions entry or null; habit: habits.habits[metric] */
export function drawCurve(W, st, pos, habit, { phone = false } = {}) {
  const metric = st.wearer_metric, pts = (st.points || []).filter(p => has(p.ratio));
  const cats = pts.some(p => p.category);
  const you = pos && has(pos.your_value) && habit && habit.enough !== false ? pos.your_value : null;

  // exposure domain: the published points (or category bounds), the shaded fifth, and the wearer's value, padded
  const xs = [];
  for (const p of pts) {
    if (has(p.exposure)) xs.push(p.exposure);
    if (p.category) { if (has(p.category.low)) xs.push(p.category.low); if (has(p.category.high)) xs.push(p.category.high); }
  }
  const fifth = pos && isWindred(st) ? pos.group_containing_value : null;
  if (has(you)) xs.push(you);
  let x0 = Math.min(...xs), x1 = Math.max(...xs);
  const span = x1 - x0 || 1;
  x0 -= span * (cats ? 0.16 : 0.1); x1 += span * (cats ? 0.16 : 0.1);
  if (metric === "sleep_onset_clock") { x0 = Math.floor(x0); x1 = Math.ceil(x1); }

  const ys = [1];
  for (const p of pts) { ys.push(p.ratio); if (has(p.lower)) ys.push(p.lower); if (has(p.upper)) ys.push(p.upper); }
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const ysp = y1 - y0 || 0.2; y0 -= ysp * 0.18; y1 += ysp * 0.12;

  const padL = phone ? 44 : 64, padR = phone ? 14 : 24, top = phone ? 96 : 104, plotH = phone ? 250 : 300, axisH = phone ? 44 : 52;
  const H = top + plotH + axisH;
  const x = scaleLinear([x0, x1], [padL, W - padR]), y = scaleLinear([y0, y1], [top + plotH, top]);
  const svg = s("svg", { class: "lv-svg", width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });

  // the plot: one printed block of paper on the pink poster
  svg.append(s("rect", { x: padL + 6, y: top + 6, width: W - padL - padR, height: plotH, fill: "var(--ink)" }),
    s("rect", { class: "lv-plot", x: padL, y: top, width: W - padL - padR, height: plotH }));

  // shading: the published fifth (Windred) or the category that holds the value
  const labels = [];
  const shade = (a, b, l1, l2) => {
    const xa = Math.max(padL, x(a)), xb = Math.min(W - padR, x(b));
    if (xb <= xa) return;
    svg.append(s("rect", { class: "lv-fifth", x: xa, y: top, width: xb - xa, height: plotH }));
    const g = s("g", { class: "lv-fifth__label" });
    g.append(s("text", { x: xa + 10, y: top + plotH - 30 }, l1), s("text", { x: xa + 10, y: top + plotH - 13 }, l2));
    labels.push(g);
  };
  const unitW = metric === "sleep_hours" ? " h" : "";
  if (fifth?.group_range) shade(fifth.group_range.low, fifth.group_range.high, "Your value's published fifth",
    `${fmt.num(fifth.group_range.low, 2)} to ${fmt.num(fifth.group_range.high, 2)}${unitW}${x(fifth.group_range.low) < padL ? ", runs off the left" : ""}`);
  const inCat = pos?.category_containing_value?.category;
  if (inCat) shade(has(inCat.low) ? inCat.low : x0, has(inCat.high) ? inCat.high : x1, "Your value's category", pos.category_containing_value.label || "");

  // ratio grid: the reference line at 1 is solid ink; a few dotted lines
  for (const t of niceTicks(y0, y1, phone ? 4 : 5)) {
    if (Math.abs(t - 1) < 1e-9) continue;
    svg.append(s("line", { class: "chart__grid", x1: padL, x2: W - padR, y1: y(t), y2: y(t) }),
      s("text", { class: "chart__tick", x: padL - 8, y: y(t) + 4, "text-anchor": "end" }, fmt.num(t, 2)));
  }
  svg.append(s("line", { class: "lv-ref", x1: padL, x2: W - padR, y1: y(1), y2: y(1) }),
    s("text", { class: "lv-ref__label", x: padL - 8, y: y(1) + 5, "text-anchor": "end" }, "1"),
    s("text", { class: "lv-ref__word", x: W - padR - 8, y: y(1) - 9, "text-anchor": "end" }, "Reference group = 1"));

  // the published points
  const marks = s("g", { class: "lv-marks" });
  pts.forEach((p, i) => {
    const g = s("g", { class: "lv-point", style: `--i:${i}` });
    if (p.category) {
      const a = has(p.category.low) ? x(p.category.low) : padL, b = has(p.category.high) ? x(p.category.high) : W - padR;
      const lo = has(p.lower) ? p.lower : p.ratio, hi = has(p.upper) ? p.upper : p.ratio;
      const yTop = y(hi), yBot = y(lo);
      if (has(p.lower) || has(p.upper)) g.append(s("rect", { class: "lv-cat", x: a + 3, y: yTop, width: Math.max(2, b - a - 6), height: Math.max(3, yBot - yTop) }));
      g.append(s("line", { class: "lv-cat__mid", x1: a + 3, x2: b - 3, y1: y(p.ratio), y2: y(p.ratio) }));
      if (has(p.lower) && !has(p.upper)) g.append(s("text", { class: "lv-cat__note", x: (a + b) / 2, y: y(p.ratio) - 10, "text-anchor": "middle" }, "upper bound withheld"));
      if ((has(p.lower) || has(p.upper) || p.ratio !== 1) && (!phone || b - a > 70)) g.append(s("text", { class: "lv-cat__ratio", x: (a + b) / 2, y: Math.min(yTop, y(p.ratio)) - (has(p.lower) && !has(p.upper) ? 26 : 10), "text-anchor": "middle" }, fmt.num(p.ratio, 2)));
      // category bounds on the axis
      for (const v of [p.category.low, p.category.high]) if (has(v)) svg.append(s("line", { class: "lv-bound", x1: x(v), x2: x(v), y1: top, y2: top + plotH }));
    } else {
      const cx = x(p.exposure);
      if (has(p.lower) && has(p.upper)) g.append(s("rect", { class: "lv-ci", x: cx - (phone ? 7 : 10), y: y(p.upper), width: phone ? 14 : 20, height: Math.max(3, y(p.lower) - y(p.upper)) }));
      g.append(s("circle", { class: "lv-dot", cx, cy: y(p.ratio), r: phone ? 7 : 9 }));
      if (has(p.lower) || has(p.upper) || p.ratio !== 1) g.append(s("text", { class: "lv-dot__ratio", x: cx + (phone ? 12 : 16), y: y(p.ratio) + 8, "text-anchor": "start" }, fmt.num(p.ratio, 2)));
      svg.append(s("line", { class: "lv-tick", x1: cx, x2: cx, y1: top + plotH, y2: top + plotH + 8 }),
        s("text", { class: "chart__tick", x: cx, y: top + plotH + 24, "text-anchor": "middle" }, expLabel(metric, p.exposure, phone)));
    }
    marks.append(g);
  });
  svg.append(marks);

  // category axis labels: bound values
  if (cats) {
    const seen = new Set();
    for (const p of pts) for (const v of [p.category?.low, p.category?.high]) if (has(v) && !seen.has(v)) {
      seen.add(v);
      svg.append(s("line", { class: "lv-tick", x1: x(v), x2: x(v), y1: top + plotH, y2: top + plotH + 8 }),
        s("text", { class: "chart__tick", x: x(v), y: top + plotH + 24, "text-anchor": "middle" }, expLabel(metric, v, phone)));
    }
  }
  if (cats && metric === "sleep_onset_clock") {
    const bounds = pts.flatMap(p => [p.category?.low, p.category?.high]).filter(has);
    for (let t = Math.ceil(x0); t <= x1; t += phone ? 4 : 2) if (bounds.every(b => Math.abs(b - t) > (phone ? 2.5 : 1.2))) svg.append(
      s("line", { class: "lv-tick", x1: x(t), x2: x(t), y1: top + plotH, y2: top + plotH + 8 }),
      s("text", { class: "chart__tick", x: x(t), y: top + plotH + 24, "text-anchor": "middle" }, expLabel(metric, t, phone)));
  }
  svg.append(s("line", { class: "chart__axis", x1: padL, x2: W - padR, y1: top + plotH, y2: top + plotH }));

  // the wearer: a mark on the exposure axis only, never a ratio
  if (has(you)) {
    const cx = Math.max(padL + 2, Math.min(W - padR - 2, x(you)));
    const g = s("g", { class: "lv-you" });
    g.append(s("line", { class: "lv-you__pole", x1: cx, x2: cx, y1: top - 62, y2: top + plotH + 12 }),
      s("path", { class: "lv-you__pin", d: `M${cx - 11} ${top + plotH + 22} L${cx + 11} ${top + plotH + 22} L${cx} ${top + plotH + 6} Z` }));
    const days = habit.n_day_pairs ?? habit.n_nights ?? habit.n_days;
    const unit = habit.n_day_pairs !== undefined ? "day pairs" : "nights";
    const line1 = `YOU ${youLabel(metric, you, habit.clock)}`, line2 = `${days} ${unit}. PROVISIONAL`;
    const tw = Math.max(line1.length * (phone ? 10.5 : 12.5), line2.length * (phone ? 7.6 : 8.6)) + 22;
    const right = cx + tw > W - 4;
    const tx = right ? cx - tw : cx;
    g.append(s("rect", { class: "lv-you__tag", x: tx, y: top - 64, width: tw, height: phone ? 48 : 54 }),
      s("text", { class: "lv-you__big", x: tx + 11, y: top - 64 + (phone ? 21 : 24) }, line1),
      s("text", { class: "lv-you__small", x: tx + 11, y: top - 64 + (phone ? 39 : 44) }, line2));
    svg.append(g);
  }
  svg.append(...labels);
  return svg;
}

/** a text alternative for the chart */
export function describeCurve(st, pos, habit) {
  const pts = (st.points || []).filter(p => has(p.ratio));
  const parts = pts.map(p => `${p.label || expLabel(st.wearer_metric, p.exposure)}: ratio ${fmt.num(p.ratio, 2)}${has(p.lower) ? `, 95% interval ${fmt.num(p.lower, 2)} to ${has(p.upper) ? fmt.num(p.upper, 2) : "withheld"}` : ""}`);
  const you = pos && habit ? ` Your value, provisional: ${youLabel(st.wearer_metric, pos.your_value, habit.clock)}.` : "";
  return `${st.outcome}, ${st.study}. Published points: ${parts.join("; ")}.${you}`;
}
