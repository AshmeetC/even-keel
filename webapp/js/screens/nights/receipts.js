// NIGHTS receipts: the same printed till receipt as js/ui/receipt.js (classes .receipt, .receipt__*), built from
// data/nightly_evidence.json and data/longview.json, which the shared receipt module does not read.
// Every line is the file's own wording or one of its numbers.
import { h } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";
import { openSheet } from "../../ui/sheet.js";

const cut = () => h("hr", { class: "receipt__cut" });
const row = (k, v) => h("dd", { class: "receipt__row" }, h("span", {}, k), h("span", {}, v));
const sec = (title, ...kids) => h("section", { class: "nr-sec" }, h("h3", {}, title), kids);
const list = items => h("ul", { class: "nr-list" }, items.map(t => h("li", {}, t)));
const signed = v => (v > 0 ? "+" : "") + fmt.num(v, 2);
const ci = (a, d = 2) => (Array.isArray(a) ? `${signed(a[0]).replace("+", "+")} to ${signed(a[1])}` : "not available");
/** the evidence file's sentences, without the build's working notes: no repo paths, no shuffle p-values, plain split names */
const plain = str => String(str ?? "")
  .replace(/;\s*shuffle p [0-9.]+/g, "")
  .replace(/The sealed confirmation in features\/RESULTS\.md/g, "The earlier sealed study")
  .replace(/\b(\d+) open-half people\b/g, "$1 people from the development set")
  .replace(/\bopen-half\b/g, "development-set")
  // the screen calls it the fixed window; the evidence file's older name for the same window is "matched"
  .replace(/\bband minus matched\b/g, "band minus fixed window")
  .replace(/\bmatched-window\b/g, "fixed-window")
  .replace(/\ba matched window\b/g, "a fixed window")
  .replace(/\bmatched window\b/g, "fixed window")
  .replace(/\bon the open half only\b/g, "on the development set only")
  .replace(/\bopen half\b/g, "development set")
  .replace(/artefact/g, "artifact");

/** A rubber stamp with words of our own (not a grade). */
export function wordStamp(text, { xl = false, cls = "" } = {}) {
  return h("span", { class: `stamp ni-stamp${xl ? " stamp--xl" : ""} ${cls}`.trim(), dataset: { grade: "none" } }, text);
}

function paper({ key, title, stampEl, meta, body, foot }) {
  return h("article", { class: "receipt ni-receipt", dataset: { receiptKey: key } },
    h("header", { class: "receipt__grab", "data-sheet-grab": "" },
      h("span", { class: "receipt__brand" }, "Even Keel"),
      h("button", { class: "receipt__close", type: "button", "data-sheet-close": "" }, "Close")),
    h("div", { class: "receipt__roll", tabindex: "0", role: "document", "aria-label": `Receipt for ${title}` },
      h("div", { class: "receipt__print" },
        h("div", { class: "receipt__head" }, h("h2", {}, title), stampEl, h("p", { class: "receipt__meta" }, meta)),
        cut(), body,
        h("p", { class: "receipt__foot", style: "margin-top:14px" }, foot))));
}

/** Receipt for the fixed-window night heart rate: data/nightly_evidence.json. */
export function nightlyReceipt(ev, built) {
  const p = ev.primary || {}, b = p.band_resting_hr || {}, m = p.matched_window_hr || {}, d = p.difference_band_minus_matched || {};
  const sm = ev.sample || {}, rd = ev.reading || {}, fr = ev.off_usual_flag_rate || {};
  const body = [
    sec("What was asked", h("p", {}, plain(ev.title))),
    cut(),
    sec("Among the band wearers",
      h("dl", {},
        h("div", { class: "receipt__item" }, h("dt", {}, "people, nights of 4 h or more"),
          row("band wearers", fmt.int(b.people)), row("nights", fmt.int(b.nights))),
        h("div", { class: "receipt__item" }, h("dt", {}, "band's resting figure"), h("dd", { class: "who" }, "bpm change for each extra hour of sleep, within the same person"),
          row("change per extra hour", `${signed(b.slope_per_hour)} [${ci(b.ci95)}]`),
          row("people whose figure fell on longer nights", `${fmt.int(b.people_with_negative_slope)} of ${fmt.int(b.people)}`)),
        h("div", { class: "receipt__item" }, h("dt", {}, "fixed-window heart rate"), h("dd", { class: "who" }, "same nights, readings 0.5 to 4 h after the session begins"),
          row("change per extra hour", `${signed(m.slope_per_hour)} [${ci(m.ci95)}]`),
          row("people whose figure fell on longer nights", `${fmt.int(m.people_with_negative_slope)} of ${fmt.int(m.people)}`)),
        h("div", { class: "receipt__item" }, h("dt", {}, "difference, band minus fixed window"),
          row("bpm per hour", `${signed(d.value)} [${ci(d.ci95)}]`))),
      h("p", { class: "who", style: "margin-top:6px" }, "Value [95% interval, people resampled]. ", sm.night_length_h ? `Night lengths in the sample: median ${fmt.num(sm.night_length_h.median, 1)} h.` : "")),
    cut(),
    sec("What it shows", list((rd.shows || []).map(plain))),
    sec("What it does not show", list((rd.does_not_show || []).map(plain))),
    rd.off_usual && sec("The off-your-usual-range rule", h("p", {}, fr.flags !== undefined ? `It fired on ${fmt.int(fr.flags)} of ${fmt.int(fr.nights_judged)} judged nights among ${fmt.int(fr.people)} band wearers. ` : "", plain(fr.note || ""))),
    cut(),
    sec("Safe to say", h("p", { class: "receipt__quote" }, plain(rd.safe_wording))),
    (rd.do_not_claim || []).length > 0 && sec("We never claim", list(rd.do_not_claim)),
    cut(),
    sec("How it was run", h("p", {}, plain(ev.kind)), h("p", { class: "who" }, plain(ev.plan?.provenance || ""))),
  ];
  return paper({ key: "nightly", title: "Night heart rate, fixed window", stampEl: wordStamp("Descriptive"),
    meta: [`From ${fmt.int(b.people)} other band wearers (not your own nights). Printed ${ev.generated_local || ""}`, built ? h("span", {}, h("br"), `Your data built ${built}`) : null],
    body, foot: "A descriptive check, not a sealed test. The band is a wellness device." });
}

/** Receipt for one long-view curve (one study's outcome): its study, its numbers exactly as printed, its limits. */
export function curveReceipt(st, pos, habit) {
  const pts = st.points || [];
  const fmtExp = p => (p.exposure !== null && p.exposure !== undefined ? fmt.num(p.exposure, p.exposure >= 100 ? 0 : 2) : p.label);
  const iv = p => (has(p.lower) || has(p.upper) ? `${fmt.num(p.ratio, 2)} [${has(p.lower) ? fmt.num(p.lower, 2) : "?"}, ${has(p.upper) ? fmt.num(p.upper, 2) : "withheld"}]` : `${fmt.num(p.ratio, 2)} (reference)`);
  const days = habit ? (habit.n_day_pairs ?? habit.n_nights ?? habit.n_days) : null;
  const body = [
    sec("The study", h("p", {}, st.citation), h("p", { class: "who" }, st.population),
      h("dl", {}, h("div", { class: "receipt__item" },
        row("people", typeof st.n === "number" ? fmt.int(st.n) : String(st.n ?? "not stated")),
        row("follow-up", st.follow_up || "not stated"),
        row("outcome", st.outcome),
        row("measure", st.ratio_type)))),
    cut(),
    sec("Published points", h("p", { class: "who" }, `Reference: ${st.reference_level}`),
      h("dl", {}, pts.map(p => h("div", { class: "receipt__item" }, h("dt", {}, p.label || fmtExp(p)),
        p.exposure !== null && p.exposure !== undefined ? row(st.exposure?.name || "exposure", fmtExp(p)) : null,
        p.group_range ? row("group range", `${fmt.num(p.group_range.low, 2)} to ${fmt.num(p.group_range.high, 2)}`) : null,
        row("ratio [95% interval]", iv(p)),
        p.note ? h("dd", { class: "who" }, p.note) : null)))),
    st.other_reported && sec("Also reported", h("p", {}, st.other_reported)),
    cut(),
    pos && sec("Where your value sits", h("p", {}, `${fmt.num(pos.your_value, pos.your_value >= 100 ? 0 : 2)}, ${days !== null ? `from ${days} ${habit.n_day_pairs !== undefined ? "pairs of days" : "nights"}, ` : ""}provisional.`),
      h("p", { class: "who" }, "Each ratio compares groups of people in the study. None of them is about you, and none is read between points.")),
    sec("Strength of evidence", h("p", {}, st.strength_of_evidence)),
    sec("Can the band be compared?", h("p", {}, st.comparability)),
    sec("Caveats", list(st.caveats || [])),
    cut(),
    sec("Checked against the source", h("p", { class: "who" }, `${st.verification?.route || ""}. ${st.verification?.result || ""}`), h("p", { class: "nr-quote" }, st.verification?.evidence || ""),
      h("p", { class: "who nr-url" }, st.verification?.source_url || st.url || "")),
  ];
  return paper({ key: `curve-${st.id}`, title: st.outcome, stampEl: wordStamp(st.status === "corrected" ? "Corrected" : "Published"),
    meta: [st.exposure?.name, h("br"), `doi ${st.doi}`], body, foot: "Observational: an association between groups, not the effect of changing a habit." });
}
const has = v => v !== null && v !== undefined && !Number.isNaN(v);

/** open any of the receipts above in the shared sheet */
export function openPaper(el, label, onClose) { return openSheet(el, { label, onClose }); }
