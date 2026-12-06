// INTERVAL STRIPS: a sealed result drawn to scale. The bar is the 95% interval over people, the dot is the value.
// Every strip of the same kind shares one axis, so a wide interval looks wide next to a narrow one.
// Plain HTML and CSS (percent positions), so it stays sharp at any width and needs no resize code.
import { h } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";

export const has = v => v !== null && v !== undefined && !Number.isNaN(v);
/** a sealed result with a number in it ({value, ci95, n_...}); strings such as "final pending" are not */
export const isResult = r => !!r && typeof r === "object" && has(r.value);
export const headcount = r => (isResult(r) ? (r.n_subjects ?? r.n_people_split ?? null) : null);
// plain names for the wall's metric keys; an unknown key prints as itself (underscores as spaces)
const PLAIN = {
  "sensitivity_w30": "paced breathing recognized, 30 s windows",
  "sensitivity_w20": "paced breathing recognized, 20 s windows",
  "wrong_rate_flag_fraction_w30": "wrong pace taken for the right one",
  "slow_rhythm_flag_fraction_w30": "natural slow rhythm taken for pacing",
  "mae_slow (breaths/min, reference <= 9)": "error at slow breathing, 9 a minute or slower",
  "mae_all (breaths/min)": "error at every breathing rate",
  "temporal AUROC stress vs rest": "stressful stretch told from rest (AUROC)",
  "learned: AF bursts flagged at 1-in-2000 band budget": "AF-like bursts flagged, at the 1-in-2,000 budget",
  "learned: normal-rhythm bursts flagged": "steady-rhythm bursts flagged by mistake",
  "skill vs own average (all three)": "skill over the person's own average",
  "skill_sleep_score": "skill on sleep score",
};
export const pretty = metric => PLAIN[metric] || String(metric).replace(/_/g, " ");

/** What kind of number a metric is, read from its name. Unknown names get a plain 0 to 1 axis and no hints. */
export function metricInfo(metric) {
  const m = String(metric);
  if (/mae/i.test(m)) return { unit: "breaths", better: "lower", chance: null, target: null };
  if (/auroc/i.test(m)) return { unit: "fraction", better: "higher", chance: 0.5, target: null };
  if (/inside the 80%/i.test(m)) return { unit: "fraction", better: null, chance: null, target: 0.8 };
  if (/wrong_rate|slow_rhythm_flag|normal-rhythm/i.test(m)) return { unit: "fraction", better: "lower", chance: null, target: null };
  if (/sensitivity|flagged|skill/i.test(m)) return { unit: "fraction", better: "higher", chance: null, target: null };
  return { unit: "fraction", better: null, chance: null, target: null };
}

/** One shared axis per unit across the whole evidence file: {fraction: [0, 1], breaths: [0, ceil(largest upper bound)]} */
export function domains(evidence) {
  let top = 0;
  for (const f of evidence?.features || []) for (const n of f.numbers || []) {
    if (metricInfo(n.metric).unit !== "breaths") continue;
    for (const r of [n.val, n.final]) if (isResult(r)) top = Math.max(top, r.value, ...(Array.isArray(r.ci95) ? r.ci95 : []));
  }
  return { fraction: [0, 1], breaths: [0, Math.max(1, Math.ceil(top))] };
}

const pct = (v, [d0, d1]) => `${(Math.min(1, Math.max(0, (v - d0) / ((d1 - d0) || 1))) * 100).toFixed(2)}%`;

/** One strip: intervalRow({kind: "val"|"final", label, result, domain, marks: [{x, label}], decimals}) -> div.iv */
export function intervalRow({ kind, label, result, domain, marks = [], decimals = 3 }) {
  const row = h("div", { class: `iv iv--${kind}` });
  if (!isResult(result)) {
    const words = typeof result === "string" ? result.replace(/^final\s+/i, "") : "not run";
    row.classList.add("is-empty");
    row.append(h("div", { class: "iv__line" }, h("span", { class: "iv__k" }, label), h("span", { class: "iv__v" }, words)),
      h("div", { class: "iv__track", "aria-hidden": "true" }));
    return row;
  }
  const ci = Array.isArray(result.ci95) ? result.ci95 : null;
  const track = h("div", { class: "iv__track", "aria-hidden": "true" },
    marks.filter(mk => has(mk.x)).map(mk => h("i", { class: "iv__mark", style: { "--x": pct(mk.x, domain) } })));
  if (ci) {
    const span = ci[1] - ci[0];
    track.append(h("i", { class: "iv__bar", style: { "--lo": pct(ci[0], domain), "--hi": pct(ci[1], domain), "--o": span > 0 ? `${(((result.value - ci[0]) / span) * 100).toFixed(1)}%` : "50%" } }));
  }
  track.append(h("i", { class: "iv__dot", style: { "--v": pct(result.value, domain) } }));
  row.append(
    h("div", { class: "iv__line" },
      h("span", { class: "iv__k" }, label),
      h("span", { class: "iv__v" }, h("b", {}, fmt.num(result.value, decimals)), ci ? ` [${fmt.num(ci[0], decimals)}, ${fmt.num(ci[1], decimals)}]` : "")),
    track);
  return row;
}

/** The axis printed under a pair of strips: 0, the far end, and any named mark between them. */
export function intervalAxis({ domain, unit, marks = [] }) {
  const near0 = marks.some(mk => has(mk.x) && mk.label && (mk.x - domain[0]) / ((domain[1] - domain[0]) || 1) < 0.18);   // the 0 would print over the mark's label
  return h("div", { class: "iv__axis", "aria-hidden": "true" },
    near0 ? null : h("span", { style: { left: "0%" } }, fmt.num(domain[0])),
    marks.filter(mk => has(mk.x) && mk.label).map(mk => h("span", { class: "is-mark", style: { left: pct(mk.x, domain) } }, mk.label)),
    h("span", { class: "is-end", style: { left: "100%" } }, unit === "breaths" ? `${fmt.num(domain[1])} breaths/min` : fmt.num(domain[1])));
}

/** A whole metric as it hangs on the wall: name, who it was tested on, validation above final on one axis. */
export function metricBlock(n, doms, { showWho = true, showAxis = true } = {}) {
  const info = metricInfo(n.metric), domain = doms[info.unit];
  const marks = [info.chance !== null ? { x: info.chance, label: "coin flip" } : null, info.target !== null ? { x: info.target, label: `aim ${fmt.num(info.target, 1)}` } : null].filter(Boolean);
  const say = r => (isResult(r) ? (Array.isArray(r.ci95) ? `${fmt.num(r.value, 3)}, 95% interval ${fmt.num(r.ci95[0], 3)} to ${fmt.num(r.ci95[1], 3)}` : fmt.num(r.value, 3)) : (typeof r === "string" ? r : "not run"));
  return h("div", { class: "lab-metric", role: "group", "aria-label": `${pretty(n.metric)}. Validation ${say(n.val)}. Final test ${say(n.final)}.` },
    h("dt", {}, pretty(n.metric), info.better && h("span", { class: "lab-metric__dir" }, info.better === "lower" ? "lower is better" : "higher is better")),
    showWho && h("dd", { class: "lab-metric__who" }, n.people),
    h("dd", { class: "lab-metric__plot" },
      intervalRow({ kind: "val", label: "validation", result: n.val, domain, marks }),
      intervalRow({ kind: "final", label: "final test", result: n.final, domain, marks }),
      (showAxis || marks.length > 0) && intervalAxis({ domain, unit: info.unit, marks })));
}
