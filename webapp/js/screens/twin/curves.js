// TWIN curves: which published group a value falls in, and the big WHAT IF chart.
// Rules (data/SCHEMA.md 2.10 and 6): only published groups and points are read. Nothing is read between two points,
// no ratio is ever computed, scaled, divided or combined, and no ratio is drawn for the wearer: the wearer and the
// slider are marks on the habit axis; the ratios belong to groups of people in the study.
import { s } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";
import { scaleLinear, niceTicks } from "../../ui/chart.js";

export const has = v => v !== null && v !== undefined && !Number.isNaN(v);
export const isWindred = st => /windred2024$/.test(st.id);

/** "6:05 AM" for hours counted from the evening's midnight (30.08 -> 6:05 AM) */
export function clockWord(hours) {
  const x = Math.round((((hours % 24) + 24) % 24) * 60) / 60;
  if (x === 0) return "midnight";
  if (x === 12) return "noon";
  const hh = Math.floor(x), mm = Math.round((x - hh) * 60);
  return `${hh % 12 === 0 ? 12 : hh % 12}${mm ? ":" + String(mm).padStart(2, "0") : ""} ${hh < 12 ? "AM" : "PM"}`;
}

/** The habits a slider can move, with the published curves that have groups for them. */
export const SLIDERS = {
  sleep_hours: { word: "Hours asleep", short: "Hours", min: 4, max: 10, step: 0.25, unit: "h",
    say: v => `${fmt.num(v, 2).replace(/0$/, "").replace(/\.0$/, "")} h`, tick: v => `${fmt.num(v, 0)} h`, tickEvery: 1 },
  sleep_onset_clock: { word: "Time you fall asleep", short: "Asleep at", min: 20, max: 31, step: 0.25, unit: "",
    say: v => clockWord(v), tick: v => clockWord(v).replace(":00", ""), tickEvery: 2 },
};

/** a value as words for a habit */
export function sayValue(metric, v, habit) {
  if (metric === "sleep_onset_clock") return habit?.clock && Math.abs(habit.value - v) < 1e-9 ? fmt.clock(habit.clock) : clockWord(v);
  if (metric === "sleep_hours") return `${fmt.num(v, 1)} h`;
  if (metric === "steps_per_day") return fmt.int(v);
  return fmt.num(v, 1);
}

/** the span of one published group on the habit axis: {lo, hi, loIn, hiIn} (null = open-ended) */
export function spanOf(p) {
  if (p.group_range) return { lo: p.group_range.low, hi: p.group_range.high, loIn: true, hiIn: false };
  if (p.category) return { lo: p.category.low, hi: p.category.high, loIn: p.category.low_inclusive !== false, hiIn: !!p.category.high_inclusive };
  return null;
}
/** the published group (fifth or category) that holds v, or null. A curve of bare points has no groups. */
export function groupFor(st, v) {
  if (!has(v)) return null;
  const pts = (st.points || []).filter(p => has(p.ratio) && spanOf(p));
  for (let i = 0; i < pts.length; i++) {
    const sp = spanOf(pts[i]), last = i === pts.length - 1;
    const aboveLo = !has(sp.lo) || (sp.loIn ? v >= sp.lo : v > sp.lo);
    const belowHi = !has(sp.hi) || (sp.hiIn || (last && pts[i].group_range) ? v <= sp.hi : v < sp.hi);
    if (aboveLo && belowHi) return pts[i];
  }
  return null;
}
export const isRef = p => p && p.ratio === 1 && !has(p.lower) && !has(p.upper);
/** "0.82 (95% interval 0.70 to 0.97)" exactly as published; the reference group says so */
export function sayRatio(p) {
  if (isRef(p)) return "1.00, the reference group";
  return `${fmt.num(p.ratio, 2)} (95% interval ${has(p.lower) ? fmt.num(p.lower, 2) : "not given"} to ${has(p.upper) ? fmt.num(p.upper, 2) : "withheld"})`;
}
export function sayInterval(p) {
  if (isRef(p)) return "the group the others are compared with";
  return `95% interval ${has(p.lower) ? fmt.num(p.lower, 2) : "not given"} to ${has(p.upper) ? fmt.num(p.upper, 2) : "withheld"}`;
}
/** the group's name in plain words: "Second fifth of sleepers, 6.02 to 6.59 h" / "Under 7 hours" */
export function groupName(st, p) {
  if (!p) return "";
  if (p.group_range) {
    const fifth = String(p.label || "").replace(/, median.*$/, "").replace(/\s*\(reference\)/, "");
    const unit = st.wearer_metric === "sleep_hours" ? " h" : "";
    return `${fifth[0].toUpperCase()}${fifth.slice(1)} of the study, ${fmt.num(p.group_range.low, 2)} to ${fmt.num(p.group_range.high, 2)}${unit}`;
  }
  const l = String(p.label || "").replace(/\s*\(reference\)/, "").replace(/, reference\)/, ")");
  return l[0].toUpperCase() + l.slice(1);
}
/** the 46,721 caveat wherever a Windred 2024 head count is shown (SCHEMA.md 6) */
export function headcount(st) {
  const n = typeof st.n === "number" ? fmt.int(st.n) : String(st.n ?? "not stated");
  if (!isWindred(st)) return n;
  const m = /models use ([\d,]+) people/.exec(st.population || "");
  return m ? `${n} studied; the ratios come from the ${m[1]} in the fully adjusted model` : n;
}

/**
 * The WHAT IF chart: every published group of one curve drawn as a block on the habit axis, at the height of its
 * ratio, with its 95% interval as the block. Two marks on the axis: KEEP (the wearer's own value) and CHANGE (the slider).
 * drawWhatIf(W, st, cfg, keep, change, {phone}) -> svg.  padL/padR are exported so the slider can line up with the axis.
 */
export function chartPads(phone) { return { padL: phone ? 40 : 72, padR: phone ? 16 : 32 }; }
export function drawWhatIf(W, st, cfg, keep, change, { phone = false, keepLabel = null } = {}) {
  const { padL, padR } = chartPads(phone);
  const top = phone ? 112 : 132, plotH = phone ? 200 : 340, axisH = phone ? 40 : 52, H = top + plotH + axisH;
  const x = scaleLinear([cfg.min, cfg.max], [padL, W - padR]);
  const clampX = v => Math.max(padL, Math.min(W - padR, x(v)));
  const pts = (st.points || []).filter(p => has(p.ratio) && spanOf(p));
  const ys = [1];
  for (const p of pts) { ys.push(p.ratio); if (has(p.lower)) ys.push(p.lower); if (has(p.upper)) ys.push(p.upper); }
  let y0 = Math.min(...ys), y1 = Math.max(...ys); const sp = y1 - y0 || 0.2;
  y0 -= sp * 0.22; y1 += sp * 0.3;
  const y = scaleLinear([y0, y1], [top + plotH, top]);
  const svg = s("svg", { class: "tw-chart__svg", width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
  svg.append(s("rect", { x: padL + 6, y: top + 6, width: W - padL - padR, height: plotH, fill: "var(--ink)" }),
    s("rect", { class: "tw-plot", x: padL, y: top, width: W - padL - padR, height: plotH }));

  // ratio grid and the reference line
  for (const t of niceTicks(y0, y1, phone ? 4 : 5)) {
    if (Math.abs(t - 1) < 1e-9) continue;
    svg.append(s("line", { class: "chart__grid", x1: padL, x2: W - padR, y1: y(t), y2: y(t) }),
      s("text", { class: "chart__tick", x: padL - 8, y: y(t) + 4, "text-anchor": "end" }, fmt.num(t, 1)));
  }
  svg.append(s("line", { class: "tw-ref", x1: padL, x2: W - padR, y1: y(1), y2: y(1) }),
    s("text", { class: "tw-ref__label", x: padL - 8, y: y(1) + 5, "text-anchor": "end" }, "1"));

  // the groups
  const gk = groupFor(st, keep), gc = groupFor(st, change);
  let covered = [];
  const labels = [];   // ratio labels print last, over the marks' poles
  pts.forEach((p, i) => {
    const sp2 = spanOf(p), a = has(sp2.lo) ? clampX(sp2.lo) : padL, b = has(sp2.hi) ? clampX(sp2.hi) : W - padR;
    if (b - a < 1) return;
    covered.push([a, b]);
    const tone = p === gc ? "change" : p === gk ? "keep" : "";
    const g = s("g", { class: `tw-group${tone ? " is-" + tone : ""}${isRef(p) ? " is-ref" : ""}`, style: `--i:${i}` });
    const lo = has(p.lower) ? p.lower : p.ratio, hi = has(p.upper) ? p.upper : p.ratio;
    g.append(s("rect", { class: "tw-group__ci", x: a + 2, y: y(hi), width: Math.max(2, b - a - 4), height: Math.max(4, y(lo) - y(hi)) }),
      s("line", { class: "tw-group__mid", x1: a + 2, x2: b - 2, y1: y(p.ratio), y2: y(p.ratio) }));
    const label = isRef(p) ? "REF" : fmt.num(p.ratio, 2);
    if (b - a > (phone ? 26 : 34)) labels.push(s("text", { class: "tw-group__ratio", x: (a + b) / 2, y: y(hi) - 9, "text-anchor": "middle" }, label));
    if (has(p.lower) && !has(p.upper)) g.append(s("text", { class: "tw-group__note", x: (a + b) / 2, y: y(p.ratio) + 18, "text-anchor": "middle" }, "upper withheld"));
    svg.append(g);
    for (const v of [sp2.lo, sp2.hi]) if (has(v) && x(v) > padL && x(v) < W - padR) svg.append(s("line", { class: "tw-bound", x1: x(v), x2: x(v), y1: top, y2: top + plotH }));
  });
  // stretches of the axis with no published group stay bare paper, and say so
  covered.sort((p, q) => p[0] - q[0]);
  let at = padL;
  const bare = [];
  for (const [a, b] of covered) { if (a - at > 40) bare.push([at, a]); at = Math.max(at, b); }
  if (W - padR - at > 40) bare.push([at, W - padR]);
  for (const [a, b] of bare) svg.append(s("text", { class: "tw-bare", x: (a + b) / 2, y: top + plotH / 2, "text-anchor": "middle" }, b - a > 120 ? "no ratio published" : "none"));

  // axis
  svg.append(s("line", { class: "chart__axis", x1: padL, x2: W - padR, y1: top + plotH, y2: top + plotH }));
  for (let t = Math.ceil(cfg.min); t <= cfg.max + 1e-9; t += cfg.tickEvery) {
    if (phone && cfg.tickEvery === 1 && t % 2 && t !== cfg.min) continue;
    svg.append(s("line", { class: "tw-tick", x1: x(t), x2: x(t), y1: top + plotH, y2: top + plotH + 8 }),
      s("text", { class: "chart__tick", x: x(t), y: top + plotH + 26, "text-anchor": "middle" }, cfg.tick(t)));
  }

  // the two marks: KEEP (blue) and CHANGE (red). Tags sit above the plot, on two rows, so they never collide.
  const mark = (v, cls, word, row) => {
    if (!has(v)) return;
    const cx = clampX(v), ty = row ? top - 52 : top - (phone ? 104 : 124);
    const g = s("g", { class: `tw-mark tw-mark--${cls}` });
    g.append(s("line", { class: "tw-mark__pole", x1: cx, x2: cx, y1: ty + 40, y2: top + plotH }),
      s("path", { class: "tw-mark__pin", d: `M${cx - 11} ${top + plotH - 22} L${cx + 11} ${top + plotH - 22} L${cx} ${top + plotH - 3} Z` }));
    const text = `${word} ${cls === "keep" && keepLabel ? keepLabel : cfg.say(v)}`;
    const tw = text.length * (phone ? 10.2 : 12.4) + 22;
    const tx = Math.max(2, Math.min(W - tw - 2, cx - tw / 2));
    g.append(s("rect", { class: "tw-mark__tag", x: tx, y: ty, width: tw, height: phone ? 40 : 46 }),
      s("text", { class: "tw-mark__word", x: tx + tw / 2, y: ty + (phone ? 27 : 31), "text-anchor": "middle" }, text));
    svg.append(g);
  };
  mark(keep, "keep", "KEEP", 0);
  mark(change, "change", "CHANGE", 1);
  svg.append(...labels);
  return svg;
}
