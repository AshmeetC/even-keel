// THE RECEIPT: any claim on screen opens to its evidence, printed as a till receipt.
// Built only from an evidence.json entry (a feature or a completed negative result) plus the grade table.
import { h } from "./dom.js";
import { fmt } from "./format.js";
import { openSheet } from "./sheet.js";
import { gradeFor, stamp, pendingTag } from "./grades.js";
import { loadCardCheck, cardStateFor, cardsFor, stampFor } from "./cardcheck.js";   // cardcheck.js imports this file only lazily: no cycle

let EVIDENCE = null, STATE = null, CARDS = null;
const FEATURE_KEYS = [["pacer_score", "pacer"], ["breath_rate_learned", "breath-learned"], ["breath_rate", "breath"], ["arousal_step_scores", "arousal"],
  ["rhythm_score", "rhythm"], ["personal_baseline", "baseline"], ["cut_bursts", "bursts"]];
const NEGATIVE_KEYS = [[/heart measures/i, "neg-heart-whatif"], [/breathing-events/i, "neg-night-breathing"], [/life events/i, "neg-life-events"], [/fingerprint/i, "fingerprint"]];
const slug = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Call once after loading data (app.js does). Starts the signature check of the signed cards (js/ui/cardcheck.js). */
export function initReceipts({ evidence, state }) { EVIDENCE = evidence; STATE = state; CARDS = loadCardCheck(state); }

/** Evidence text as the screen prints it: American spelling, and never the Life events clause that names a cause
 *  (data/SCHEMA.md section 10). Use it wherever an evidence.json sentence reaches the screen. */
// evidence.json sentences the screen must not print as written (SCHEMA.md sections 2.8 and 3): the pacer's slide quotes the
// validation level ("about 9 of 10", "about 5%"), and the breathing-rate caveat uses a banned word. The signed cards still carry
// the originals, and the card check compares those, untouched.
const RESAY = [
  [/On held-out data from one public study, a 30-second window recogni[sz]ed breathing at the pacer rate in about 9 of 10 cases while flagging about 5% of people who were breathing freely or 1\/min off the pacer\./,
    "On held-out data from one public study, a 30-second window recognized paced breathing 0.863 of the time on the final test (0.728 to 0.987, 8 people) and passed 0.027 of windows paced at least 1 a minute off the rate."],
  [/Accurate at slow rates but about 3\/min off overall; every estimator fails above 20\/min\./,
    "Within about 1 breath a minute at slow rates, but about 3 a minute off overall; every estimator fails above 20 a minute."],
];
export function sayEvidence(text) {
  let s = String(text ?? "");
  for (const [re, to] of RESAY) s = s.replace(re, to);
  return s
    .replace(/: an artefact of how the band computes it, not a change in the body\.?$/, ".")
    .replace(/recognis/g, "recogniz").replace(/Recognis/g, "Recogniz").replace(/artefact/g, "artifact");
}

/** The people behind a feature's first result, from its SIGNED card (n_people), never the whole-split size:
 *  {final, val} (numbers or null). Empty until the card check has finished. */
export function cardHeadcount(key, { widest = false } = {}) {
  const rec = findReceipt(key), first = rec && rec.kind === "feature" ? (rec.entry.numbers || [])[0] : null;
  const out = { final: null, val: null };
  if (!first) return out;
  for (const sp of ["final", "val"]) {
    const card = cardsFor(key, sp).find(c => c.candidate_id === first.candidate);
    // widest: the largest count on the same signed card (the whole group, where the first result covers a subgroup of it)
    const ns = card ? (card.metrics || []).filter(x => widest || x.label === first.metric).map(x => x.n_people).filter(Number.isFinite) : [];
    if (ns.length) out[sp] = Math.max(...ns);
  }
  return out;
}
/** The receipt's head-count sentence, from the signed card; null when no card carries the count. */
export function headcountSentence(key) {
  const n = cardHeadcount(key);
  if (n.final === null && n.val === null) return null;
  return [n.final !== null ? `One-time final test: ${fmt.plural(n.final, "person", "people")}.` : "",
    n.val !== null ? `Sealed validation, the selection split: ${fmt.plural(n.val, "person", "people")}.` : "",
    "Counted for the first result below; each result says who it was scored on."].filter(Boolean).join(" ");
}

/** Every receipt the data can print: [{key, kind: "feature"|"negative", name, entry}] */
export function receiptEntries() {
  const out = [];
  for (const f of EVIDENCE?.features || []) {
    const py = String(f.py || "").split("/")[0].trim();
    const hit = FEATURE_KEYS.find(([p]) => py === p);
    out.push({ key: hit ? hit[1] : slug(f.name), kind: "feature", name: String(f.name).replace(/\(Python only\)/, "(not in this app)"), entry: f });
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
    g.grade !== "none" && h("span", { class: "receipt-tab__grade", dataset: { grade: g.grade } }, g.label, g.pending ? ", final pending" : ""));
  btn.addEventListener("click", () => (onOpen ? onOpen(key) : openReceipt(key)));
  return btn;
}

// plain names for the research metric keys, shared by every receipt, the Lab wall and the signed cards; an unknown key prints as itself
const PLAIN = {
  "sensitivity_w30": "paced breathing recognized, 30 s windows",
  "sensitivity_w20": "paced breathing recognized, 20 s windows",
  "wrong_rate_flag_fraction_w30": "passed when paced at least 1 a minute off the pacer rate",
  "slow_rhythm_flag_fraction_w30": "passed on a natural slow rhythm",
  "mae_slow (breaths/min, reference <= 9)": "error at slow breathing, 9 a minute or slower",
  "mae_all (breaths/min)": "error at every breathing rate",
  "mae_slow, optical route": "error at slow breathing, optical route only",
  "spectral_harmonic mae_all": "spectral method: error at every breathing rate",
  "spectral_harmonic mae_slow": "spectral method: error at slow breathing",
  "ppg_fusion mae_all": "optical fusion: error at every breathing rate",
  "ppg_fusion mae_slow": "optical fusion: error at slow breathing",
  "temporal AUROC stress vs rest": "stressful stretch told from rest (0.5 is a coin flip)",
  "temporal stress flagged at 5% rest": "stressful stretches flagged when 5% of rest is flagged",
  "temporal AUROC, unseen dataset": "stressful stretch told from rest, on a dataset it never saw",
  "freeform AUROC stress vs rest": "second method: stressful stretch told from rest",
  "freeform AUROC, unseen dataset": "second method: on a dataset it never saw",
  "learned: AF bursts flagged at 1-in-2000 band budget": "irregular-rhythm bursts flagged, at the 1-in-2,000 budget",
  "learned: normal-rhythm bursts flagged": "steady-rhythm bursts flagged by mistake",
  "no-fit: AF bursts flagged": "rule with no fitting: irregular-rhythm bursts flagged",
  "skill vs own average (all three)": "skill over the person's own average",
  "skill_sleep_score": "skill on sleep score",
  "skill_resting_hr": "skill on resting heart rate",
  "share inside the 80% range": "share of nights inside the 80% range",
};
/** plainMetric("sensitivity_w30") -> "paced breathing recognized, 30 s windows" */
export const plainMetric = metric => PLAIN[metric] || PLAIN[String(metric).trim()] || String(metric).replace(/_/g, " ");
const pretty = plainMetric;
function resultCell(r, d = 3) {
  if (r === null || r === undefined) return "not available";
  if (typeof r === "string") return r.replace(/^final /, "");
  return Array.isArray(r.ci95) ? fmt.interval(r.value, r.ci95[0], r.ci95[1], d) : fmt.num(r.value, d);
}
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
    body.push(h("section", {}, h("h3", {}, "What it does"), h("p", {}, sayEvidence(e.does))), cut());
    if ((e.numbers || []).length) {
      // the head count comes from the signed card (n_people), so the receipt never prints a count its card does not carry;
      // it fills in when the signature check ends, and stays empty if no card carries it
      const heads = h("p", { class: "receipt__heads" });
      const fill = () => { const s = headcountSentence(key); if (s) heads.textContent = s; else heads.remove(); };
      if (cardHeadcount(key).final !== null || cardHeadcount(key).val !== null) fill(); else if (CARDS) CARDS.then(fill); else heads.remove();
      body.push(h("section", {},
        h("h3", {}, "Tested on people it had never seen"),
        heads,
        typeof first.final === "string" ? h("p", {}, `Final test: ${first.final.replace(/^final /, "")}.`) : null,
        h("dl", {}, e.numbers.map(n => h("div", { class: "receipt__item" },
          h("dt", {}, pretty(n.metric)),
          h("dd", { class: "who" }, n.people),
          h("dd", { class: "receipt__row" }, h("span", {}, "final test"), h("span", {}, resultCell(n.final))),
          h("dd", { class: "receipt__row" }, h("span", {}, "validation"), h("span", {}, resultCell(n.val)))))),
        h("p", { class: "who", style: "margin-top:6px" }, "Value [95% range across people; a wider range means less is known]. Validation was the selection split: the method was picked there from several, so read the final test first.")), cut());
    }
    body.push(h("section", {}, h("h3", {}, "What it cannot tell you"), h("p", {}, sayEvidence(e.caveat))));
    if (e.do_not_claim && e.do_not_claim !== "-") body.push(h("section", { style: "margin-top:10px" }, h("h3", {}, "We never claim"), h("p", {}, sayEvidence(e.do_not_claim))));
    if (e.slide && e.slide !== "-") body.push(cut(), h("section", {}, h("h3", {}, "Safe to say"), h("p", { class: "receipt__quote" }, sayEvidence(e.slide))));
  } else {
    body.push(h("section", {}, h("h3", {}, "What we tested, and what came back"), h("p", {}, sayEvidence(e.result))));
  }
  body.push(cut(), h("section", { class: "receipt__grade" }, stamp(g.grade, { small: true }), h("p", {}, g.why)));
  body.push(stampFor(cardStateFor(key)));                         // the signature line; nothing for a receipt with no card

  const code = rec.kind === "feature" ? e.candidate : `negative-result/${rec.key}`;
  return h("article", { class: "receipt", dataset: { receiptKey: key } },
    h("header", { class: "receipt__grab", "data-sheet-grab": "" },
      h("span", { class: "receipt__brand" }, "Even Keel"),
      h("button", { class: "receipt__close", type: "button", "data-sheet-close": "" }, "Close")),
    h("div", { class: "receipt__roll", tabindex: "0", role: "document", "aria-label": `Receipt for ${rec.name}` },
      h("div", { class: "receipt__print" },
        h("div", { class: "receipt__head" },
          h("h2", {}, rec.name), stamp(g.grade), pendingTag(key),
          h("p", { class: "receipt__meta" }, rec.kind === "feature" ? `Method ${e.candidate}` : "Tested idea, written up whether it held up or not",
            built ? h("span", {}, h("br"), `Printed from data built ${built}`) : null)),
        cut(), body, barcode(code),
        h("p", { class: "receipt__foot" }, code),
        h("p", { class: "receipt__foot", style: "margin-top:8px" }, "This band is a wellness device, not a medical one. These checks can point to moments worth a second look. They never diagnose."))));
}

/** openReceipt("baseline", {onClose}) -> {close()} | null */
export function openReceipt(key, { onClose } = {}) {
  const el = buildReceipt(key);
  if (!el) return null;
  const rec = findReceipt(key);
  document.dispatchEvent(new CustomEvent("receipt:open", { detail: { key } }));
  return openSheet(el, { label: `Receipt: ${rec.name}`, onClose: () => { document.dispatchEvent(new CustomEvent("receipt:close", { detail: { key } })); if (onClose) onClose(); } });
}
