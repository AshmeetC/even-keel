// THE RECEIPT: any claim on screen opens to its evidence, printed as a till receipt.
// Built only from an evidence.json entry (a feature or a completed negative result) plus the grade table.
import { h } from "./dom.js";
import { fmt } from "./format.js";
import { openSheet } from "./sheet.js";
import { gradeFor, stamp } from "./grades.js";

let EVIDENCE = null, STATE = null;
const FEATURE_KEYS = [["pacer_score", "pacer"], ["breath_rate_learned", "breath-learned"], ["breath_rate", "breath"], ["arousal_step_scores", "arousal"],
  ["rhythm_score", "rhythm"], ["personal_baseline", "baseline"], ["cut_bursts", "bursts"]];
const NEGATIVE_KEYS = [[/heart measures/i, "neg-heart-whatif"], [/breathing-events/i, "neg-night-breathing"], [/life events/i, "neg-life-events"], [/fingerprint/i, "fingerprint"]];
const slug = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Call once after loading data (app.js does). */
export function initReceipts({ evidence, state }) { EVIDENCE = evidence; STATE = state; }

/** Every receipt the data can print: [{key, kind: "feature"|"negative", name, entry}] */
export function receiptEntries() {
  const out = [];
  for (const f of EVIDENCE?.features || []) {
    const py = String(f.py || "").split("/")[0].trim();
    const hit = FEATURE_KEYS.find(([p]) => py === p);
    out.push({ key: hit ? hit[1] : slug(f.name), kind: "feature", name: f.name, entry: f });
  }
  for (const n of EVIDENCE?.completed_negative_results || []) {
    const hit = NEGATIVE_KEYS.find(([re]) => re.test(n.name));
    out.push({ key: hit ? hit[1] : "neg-" + slug(n.name), kind: "negative", name: n.name, entry: n });
  }
  return out;
}
export function findReceipt(key) { return receiptEntries().find(e => e.key === key) || null; }

/** receiptTab("baseline") -> the small torn tab that opens the receipt. opts.label overrides the word "Receipt". */
export function receiptTab(key, { label = "Receipt", onOpen } = {}) {
  const rec = findReceipt(key), g = gradeFor(key);
  const btn = h("button", { class: "receipt-tab", type: "button", dataset: { receipt: key },
    "aria-label": `${label}: ${rec ? rec.name : key}. Grade: ${g.label}. Opens the evidence.` },
    h("span", {}, label),
    g.grade !== "none" && h("span", { class: "receipt-tab__grade", dataset: { grade: g.grade } }, g.label));
  btn.addEventListener("click", () => (onOpen ? onOpen(key) : openReceipt(key)));
  return btn;
}

const pretty = metric => String(metric).replace(/_/g, " ");
function resultCell(r, d = 3) {
  if (r === null || r === undefined) return "n/a";
  if (typeof r === "string") return r;
  return Array.isArray(r.ci95) ? fmt.interval(r.value, r.ci95[0], r.ci95[1], d) : fmt.num(r.value, d);
}
const headcount = r => (r && typeof r === "object" ? (r.n_subjects ?? r.n_people_split ?? null) : null);

function barcode(text) {
  const stops = []; let x = 0;
  for (const ch of String(text)) {
    const c = ch.charCodeAt(0), bar = (c % 3) + 1, gap = ((c >> 2) % 3) + 1;
    stops.push(`#000 ${x}px ${x + bar}px`, `#0000 ${x + bar}px ${x + bar + gap}px`);
    x += bar + gap;
  }
  const m = `linear-gradient(90deg, ${stops.join(", ")}) 0 0 / ${x}px 100% repeat-x`;
  return h("div", { class: "receipt__barcode", "aria-hidden": "true", style: `-webkit-mask:${m};mask:${m}` });
}

/** buildReceipt("baseline") -> <article class="receipt"> or null if the key is unknown */
export function buildReceipt(key) {
  const rec = findReceipt(key);
  if (!rec) return null;
  const g = gradeFor(key), e = rec.entry, built = STATE?.meta?.generated_local;
  const cut = () => h("hr", { class: "receipt__cut" });
  const body = [];

  if (rec.kind === "feature") {
    const first = (e.numbers || [])[0];
    const nVal = first ? headcount(first.val) : null, nFinal = first ? headcount(first.final) : null;
    body.push(h("section", {}, h("h3", {}, "What it does"), h("p", {}, e.does)), cut());
    if ((e.numbers || []).length) {
      body.push(h("section", {},
        h("h3", {}, "Tested on people it had never seen"),
        (nVal !== null || nFinal !== null) && h("p", {},
          nVal !== null ? `Sealed validation: ${fmt.int(nVal)} people. ` : "",
          nFinal !== null ? `One-time final test: ${fmt.int(nFinal)} people.` : (typeof first.final === "string" ? `Final test: ${first.final.replace(/^final /, "")}.` : "")),
        h("dl", {}, e.numbers.map(n => h("div", { class: "receipt__item" },
          h("dt", {}, pretty(n.metric)),
          h("dd", { class: "who" }, n.people),
          h("dd", { class: "receipt__row" }, h("span", {}, "validation"), h("span", {}, resultCell(n.val))),
          h("dd", { class: "receipt__row" }, h("span", {}, "final test"), h("span", {}, resultCell(n.final)))))),
        h("p", { class: "who", style: "margin-top:6px" }, "Value [95% interval over people].")), cut());
    }
    body.push(h("section", {}, h("h3", {}, "What it cannot tell you"), h("p", {}, e.caveat)));
    if (e.do_not_claim && e.do_not_claim !== "-") body.push(h("section", { style: "margin-top:10px" }, h("h3", {}, "We never claim"), h("p", {}, e.do_not_claim)));
    if (e.slide && e.slide !== "-") body.push(cut(), h("section", {}, h("h3", {}, "Safe to say"), h("p", { class: "receipt__quote" }, e.slide)));
  } else {
    body.push(h("section", {}, h("h3", {}, "What we tested, and what came back"), h("p", {}, e.result)));
  }
  body.push(cut(), h("section", { class: "receipt__grade" }, stamp(g.grade, { small: true }), h("p", {}, g.why)));

  const code = rec.kind === "feature" ? e.candidate : `negative-result/${rec.key}`;
  return h("article", { class: "receipt", dataset: { receiptKey: key } },
    h("header", { class: "receipt__grab", "data-sheet-grab": "" },
      h("span", { class: "receipt__brand" }, "Even Keel"),
      h("button", { class: "receipt__close", type: "button", "data-sheet-close": "" }, "Close")),
    h("div", { class: "receipt__roll", tabindex: "0", role: "document", "aria-label": `Receipt for ${rec.name}` },
      h("div", { class: "receipt__print" },
        h("div", { class: "receipt__head" },
          h("h2", {}, rec.name), stamp(g.grade),
          h("p", { class: "receipt__meta" }, rec.kind === "feature" ? `Method ${e.candidate}` : "Completed result, written up whether it worked or not",
            built ? h("span", {}, h("br"), `Printed from data built ${built}`) : null)),
        cut(), body, barcode(code),
        h("p", { class: "receipt__foot" }, code),
        h("p", { class: "receipt__foot", style: "margin-top:8px" }, "The band is a wellness device. These features flag candidates. They never diagnose."))));
}

/** openReceipt("baseline", {onClose}) -> {close()} | null */
export function openReceipt(key, { onClose } = {}) {
  const el = buildReceipt(key);
  if (!el) return null;
  const rec = findReceipt(key);
  document.dispatchEvent(new CustomEvent("receipt:open", { detail: { key } }));
  return openSheet(el, { label: `Receipt: ${rec.name}`, onClose: () => { document.dispatchEvent(new CustomEvent("receipt:close", { detail: { key } })); if (onClose) onClose(); } });
}
