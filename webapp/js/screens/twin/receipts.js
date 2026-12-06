// TWIN receipts: the same printed till receipt as js/ui/receipt.js (classes .receipt, .receipt__*), built from
// data/longview.json and the twin's results. Every line is the file's own wording or one of its numbers.
import { h } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";
import { openSheet } from "../../ui/sheet.js";
import { has, headcount, groupName, sayRatio, sayValue, isRef } from "./curves.js";

export const NOT_YOU = "From studies of other people. Association, not cause. Not a prediction for you.";
const cut = () => h("hr", { class: "receipt__cut" });
const row = (k, v) => h("dd", { class: "receipt__row" }, h("span", {}, k), h("span", {}, v));
const sec = (title, ...kids) => h("section", { class: "tw-rsec" }, h("h3", {}, title), kids);
const list = items => h("ul", { class: "tw-rlist" }, items.map(t => h("li", {}, t)));

export function wordStamp(text, { xl = false, cls = "" } = {}) {
  return h("span", { class: `stamp tw-stamp${xl ? " stamp--xl" : ""} ${cls}`.trim(), dataset: { grade: "none" } }, text);
}
/** the stamp every study figure carries */
export const notYouStamp = () => h("p", { class: "tw-notyou" }, NOT_YOU);

function paper({ key, title, stampEl, meta, body, foot }) {
  return h("article", { class: "receipt tw-receipt", dataset: { receiptKey: key } },
    h("header", { class: "receipt__grab", "data-sheet-grab": "" },
      h("span", { class: "receipt__brand" }, "Even Keel"),
      h("button", { class: "receipt__close", type: "button", "data-sheet-close": "" }, "Close")),
    h("div", { class: "receipt__roll", tabindex: "0", role: "document", "aria-label": `Receipt for ${title}` },
      h("div", { class: "receipt__print" },
        h("div", { class: "receipt__head" }, h("h2", {}, title), stampEl, h("p", { class: "receipt__meta" }, meta)),
        cut(), body,
        h("p", { class: "receipt__foot", style: "margin-top:14px" }, foot))));
}

/** The study lines every figure's receipt starts with: paper, who, how many, how long, the exact measure. */
export function studyLines(st) {
  return h("dl", {}, h("div", { class: "receipt__item" },
    row("paper", st.study ? st.study.replace(/(\d{4})$/, " $1").replace(/^\w/, c => c.toUpperCase()) : ""),
    row("people", headcount(st)),
    row("followed for", st.follow_up || "not stated"),
    row("outcome", st.outcome),
    row("measure", st.ratio_type),
    row("compared with", st.reference_level)));
}

/**
 * Receipt for one study figure. st: the longview curve. marks: [{word, value, group}] (the wearer's value and, on
 * WHAT IF, the slider's), habit: state.habits.habits[metric] or a computed stand-in.
 */
export function figureReceipt(st, marks, habit) {
  const pts = st.points || [];
  const iv = p => (isRef(p) ? `${fmt.num(p.ratio, 2)} (reference)` : `${fmt.num(p.ratio, 2)} [${has(p.lower) ? fmt.num(p.lower, 2) : "?"}, ${has(p.upper) ? fmt.num(p.upper, 2) : "withheld"}]`);
  const days = habit ? (habit.n_day_pairs ?? habit.n_nights ?? habit.n_days) : null;
  const body = [
    h("div", { class: "tw-receipt__notyou" }, wordStamp(NOT_YOU, { cls: "tw-stamp--long" })),
    cut(),
    sec("The study", h("p", {}, st.citation), h("p", { class: "who" }, st.population), studyLines(st)),
    cut(),
    sec("Published groups and points", h("dl", {}, pts.map(p => h("div", { class: "receipt__item" }, h("dt", {}, p.label || ""),
      has(p.exposure) ? row(st.exposure?.name || "exposure", fmt.num(p.exposure, p.exposure >= 100 ? 0 : 2)) : null,
      p.group_range ? row("group range", `${fmt.num(p.group_range.low, 2)} to ${fmt.num(p.group_range.high, 2)}`) : null,
      row("ratio [95% interval]", iv(p)),
      p.note ? h("dd", { class: "who" }, p.note) : null)))),
    st.other_reported && sec("Also reported", h("p", {}, st.other_reported)),
    cut(),
    marks.length > 0 && sec("Where the marks sit", h("dl", {}, marks.map(m => h("div", { class: "receipt__item" }, h("dt", {}, m.word),
      row("value", `${sayValue(st.wearer_metric, m.value, m.own ? habit : null)}${m.own && days !== null ? `, from ${days} ${habit.n_day_pairs !== undefined ? "pairs of days" : habit.n_nights !== undefined ? "nights" : "days"}, provisional` : ""}`),
      row("published group", m.group ? groupName(st, m.group) : "none holds this value"),
      m.group ? row("that group's ratio", sayRatio(m.group)) : null))),
      h("p", { class: "who" }, "Each ratio compares groups of people in the study with the reference group. None of them is about you, nothing is read between published points, and two groups are never divided into each other.")),
    sec("Strength of evidence", h("p", {}, st.strength_of_evidence)),
    sec("Can the band be compared?", h("p", {}, st.comparability)),
    sec("Caveats", list(st.caveats || [])),
    cut(),
    sec("Checked against the source", h("p", { class: "who" }, `${st.verification?.route || ""}. ${st.verification?.result || ""}`),
      h("p", { class: "who tw-url" }, st.verification?.source_url || st.url || "")),
  ];
  return paper({ key: `twin-${st.id}`, title: st.outcome, stampEl: wordStamp(st.status === "corrected" ? "Corrected" : "Published"),
    meta: [st.exposure?.name, h("br"), `doi ${st.doi}`], body, foot: "Observational: an association between groups, not the effect of changing a habit." });
}

/** Receipt for the day-ahead twin that was tried. tw: twin_final.json (or null); base: evidence.json's personal_baseline entry; neg: its negative result. */
export function twinReceipt(tw, base, neg) {
  const nums = base?.numbers || [];
  const valOf = m => nums.find(n => n.metric === m)?.val;
  const ivs = v => (v && Array.isArray(v.ci95) ? `${fmt.num(v.value, 3)} [${fmt.num(v.ci95[0], 3)}, ${fmt.num(v.ci95[1], 3)}]` : "not on file");
  const fin = what => (tw?.results || []).find(r => r.what.startsWith(what));
  const ivf = r => (r ? `${fmt.num(r.value, 3)} [${fmt.num(r.lo, 3)}, ${fmt.num(r.hi, 3)}]` : "not on file");
  const vh = valOf("skill_resting_hr"), vs = valOf("skill_sleep_score"), va = valOf("skill vs own average (all three)");
  const body = [
    sec("What was tried", h("p", {}, base?.does || "A personal model of tonight's resting heart rate, HRV and sleep score from the nights before."),
      tw?.rule ? h("p", { class: "who" }, tw.rule) : null),
    cut(),
    sec("Sealed validation", h("p", { class: "who" }, vh?.n_subjects ? `${fmt.int(vh.n_subjects)} people, ${fmt.int(vh.n_nights)} nights. Skill against their own plain average; 0 means no better.` : ""),
      h("dl", {}, h("div", { class: "receipt__item" },
        row("resting heart rate", ivs(vh)),
        row("sleep score", ivs(vs)),
        row("all three", ivs(va)))),
      neg && h("p", { class: "who" }, neg.result)),
    tw && sec("One-time final test", h("p", { class: "who" }, fin("skill on resting heart rate")?.n ? `${fin("skill on resting heart rate").n}, on nights that had not happened when the model was frozen.` : ""),
      h("dl", {}, h("div", { class: "receipt__item" },
        row("resting heart rate", ivf(fin("skill on resting heart rate"))),
        row("resting HRV", ivf(fin("skill on resting HRV"))),
        row("sleep score", ivf(fin("skill on sleep score"))),
        row("all three", ivf(fin("skill against your own plain average")))))),
    cut(),
    sec("How to read it", list((tw?.honest_reading?.length ? tw.honest_reading : [base?.caveat]).filter(Boolean))),
    tw?.must_not_claim && sec("We never claim", list(tw.must_not_claim)),
  ];
  return paper({ key: "twin-dayahead", title: "Day-ahead twin", stampEl: wordStamp("Did not beat the average", { cls: "tw-stamp--stopped" }),
    meta: [tw?.title || "Personal baseline", h("br"), "Research track: twin"], body,
    foot: "Locked on this screen until it beats your own plain average on nights it has not seen." });
}

export function openPaper(el, label, onClose) { return openSheet(el, { label, onClose }); }
