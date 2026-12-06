// THE SIGNAL PATH: from the wrist to this screen, as one bold diagram. Real HTML (an ordered list of stages), so the
// diagram is its own text equivalent. Every count comes from state.meta, program.json or the feature module itself.
import { h, s } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";
import * as sb from "../../sb/index.js";
import { loadLog, counts } from "../breathe/log.js";

const has = v => v !== null && v !== undefined && !Number.isNaN(v);
// A phone counts as seen only if this browser's Breathe log holds a finished session breathed live through the phone app
// (breathe/log.js counts(): not simulated, not a replay, not a test sender). A bare "seen" flag in storage is not trusted.
const phoneSeen = () => loadLog().some(counts);
// the frozen functions, said as the features the rest of the app names (a function not listed here is only counted)
const FEATURE_OF = [[/^pacer/, "Pacer check"], [/^breath_rate/, "Breathing rate"], [/^rhythm|^threshold_from_unseen/, "Irregular rhythm"],
  [/^arousal/, "Arousal step"], [/^personal_baseline/, "Personal baseline"], [/^cut_bursts/, "Burst cutter"]];

function bandGlyph() {
  return s("svg", { class: "lab-node__glyph", viewBox: "0 0 120 120", "aria-hidden": "true" },
    s("path", { d: "M60 10c30 0 46 20 46 50s-16 50-46 50S14 90 14 60s16-50 46-50z", fill: "none", stroke: "var(--ink)", "stroke-width": 9 }),
    s("path", { d: "M60 27c20 0 30 13 30 33s-10 33-30 33-30-13-30-33 10-33 30-33z", fill: "var(--paper)", stroke: "var(--ink)", "stroke-width": 4 }),
    s("rect", { x: 42, y: 2, width: 36, height: 24, fill: "var(--ink)" }),
    s("rect", { x: 50, y: 20, width: 8, height: 8, fill: "var(--heat-red)" }),
    s("rect", { x: 62, y: 20, width: 8, height: 8, fill: "var(--heat-yellow)" }));
}

const figure = (value, words) => has(value) && h("p", { class: "lab-node__fig" }, h("span", { class: "num" }, typeof value === "number" ? fmt.int(value) : value), h("span", {}, words));

/** signalPath(ctx) -> <div class="lab-path">: four stages (band, three ways out of it, the features, this app) */
export function signalPath(ctx) {
  const { state, program, fresh } = ctx, m = state.meta || {}, src = m.sources || {}, c = m.counts || {};
  const endpoints = String(src.computed || "").match(/\/v\d+\/[\w-]+/g) || [];
  const rawWhat = (String(src.raw_intervals || "").match(/\(([^)]+)\)/) || [])[1] || null;
  const fns = Object.keys(sb).filter(k => typeof sb[k] === "function");
  const seen = phoneSeen();
  const built = has(m.generated_ms) ? fmt.stamp(m.generated_ms) : m.generated_local || null;

  const node = (cls, title, ...kids) => h("div", { class: `lab-node ${cls}` }, h("div", { class: "lab-node__box" }, h("h3", {}, title), kids));
  const stage = (label, ...nodes) => h("div", { class: "lab-stage", role: "group", "aria-label": label }, nodes);

  return h("div", { class: "lab-path" },
    stage("Stage 1: the band", node("lab-node--band", "The band",
      h("p", {}, "A Sensor Bio band on one wrist. Its optical sensor times heartbeats in 45-second readings, and misses some."),
      has(program.bands_in_org) && h("p", { class: "lab-node__note" }, `One of ${fmt.int(program.bands_in_org)} bands in the organization. This app reads your data and nobody else's.`),
      bandGlyph())),

    stage("Stage 2: three ways out of the band", node("lab-node--rest has-in", "Sensor Bio REST API",
      figure(src.rest_readings, "five-minute readings pulled"),
      endpoints.length ? h("ul", { class: "lab-node__codes", "aria-label": "Endpoints used" }, endpoints.map(e => h("li", {}, e))) : h("p", {}, src.computed || "The band's computed measures."),
      h("p", { class: "lab-node__note" }, "The band's own heart rate, sleep and scores. Sync pulls the newest.")),

    node("lab-node--raw has-in", "Raw data export",
      figure(src.raw_exports, src.raw_exports === 1 ? "export file read" : "export files read"),
      h("p", {}, rawWhat ? `The dashboard's raw export: ${rawWhat}.` : src.raw_intervals || "The dashboard's raw export."),
      has(program.raw_export_gb_approx) && h("p", { class: "lab-node__note" }, `About ${fmt.int(program.raw_export_gb_approx)} GB of raw export went through the research.`)),

    node("lab-node--sdk has-in is-dashed", "Sensor Bio SDK",
      h("p", {}, seen ? "Streams live beats to our phone app during a recording. A real session has reached this laptop." : "Documented to stream live beats to a phone app during a recording. Not yet run by us."),
      h("p", {}, h("span", { class: "chip" }, seen ? "Live only on Breathe" : "Not live on this screen")))),

    stage("Stage 3: the tested features", node("lab-node--features has-in", "The tested features",
      h("i", { class: "lab-node__wire2", "aria-hidden": "true" }),
      figure(c.readings, "45-second readings cut from the beat stream"),
      h("ul", { class: "lab-node__codes", "aria-label": "The tested features" }, [...new Set(fns.map(f => (FEATURE_OF.find(([re]) => re.test(f)) || [])[1]).filter(Boolean))].map(f => h("li", {}, f))),
      h("p", { class: "lab-node__note" }, `${fmt.plural(fns.length, "scoring step")}, frozen before the sealed tests. The Python originals build the snapshot, and the same steps run in this page: the personal baseline on Now, the pacer check and breathing rate on Breathe, and the export engine on Your band, which scores a dropped file in the browser.`)),

    node("lab-node--phone has-in is-dashed", "Phone app",
      h("p", {}, "Written against the SDK to feed live beats to the same features."),
      h("p", { class: "lab-node__note" }, seen
        ? "Has streamed a Breathe session to this laptop. Only the live route on Breathe uses it; every tested result here comes from the recorded data."
        : "Never compiled or run yet, so nothing on these screens comes from it. The live route on Breathe needs it."))),

    stage("Stage 4: this app", node("lab-node--app has-in", "This app",
      h("i", { class: "lab-node__wire2 is-dashed", "aria-hidden": "true" }),
      h("dl", { class: "lab-node__counts" },
        [[c.nights, "nights"], [c.days, "days"], [c.recordings, "recordings"]].filter(([v]) => has(v)).map(([v, k]) => h("div", {}, h("dd", { class: "num" }, fmt.int(v)), h("dt", {}, k)))),
      h("p", { class: "lab-node__sync" },
        fresh.heardLabel ? [h("b", {}, "Newest reading "), `${fresh.heardShort || fresh.heardLabel}.`] : h("b", {}, "No readings yet."),
        built ? ` Snapshot built ${built}.` : ""),
      h("p", { class: "lab-node__note" }, "Nights move on the next sync. Days and recordings move when a new raw export is loaded."))));
}
