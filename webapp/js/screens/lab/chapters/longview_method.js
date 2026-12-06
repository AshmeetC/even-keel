// LAB CHAPTER: HOW THE LONG VIEW WAS CHECKED. Even the borrowed numbers have a receipt: every paper behind the long view
// was re-read in its source, and this chapter prints the tally (checked, kept as written, corrected, dropped) and two
// corrections with the figure before and after, all read from data/longview.json at runtime.
// Wording: "checked against the source"; never "audited", "certified" or "independently verified" (data/SCHEMA.md).
// The pre-correction figures are only ever shown struck through, as the wrong numbers they were.
//
// Contract (js/screens/lab/ext.js):  render(section, longviewDoc, ctx) -> cleanup
// Stand-alone:                       mount(el, ctx) -> cleanup
import { h } from "../../../ui/dom.js";
import { fmt } from "../../../ui/format.js";
import { reveal } from "../../../ui/reveal.js";
import { ensureChapterCss } from "./cards.js";

const asset = p => new URL(`../../../../${p}`, import.meta.url).href;
async function getJSON(p) { const r = await fetch(asset(p), { cache: "no-store" }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); }
const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const r2 = v => (has(v) ? Number(v).toFixed(2) : "n/a");

export function mount(el, ctx) {
  let stop = null, alive = true;
  getJSON("data/longview.json").then(doc => { if (alive) stop = render(el, doc, ctx); }).catch(err => {
    console.error(err);
    if (alive) el.replaceChildren(h("p", { class: "lc-none" }, "The long view could not be loaded."));
  });
  return () => { alive = false; if (stop) stop(); };
}

/** "Ramakrishnan R, Doherty A, ... 2021;..." -> "Ramakrishnan 2021" */
function shortCite(c) {
  const name = (String(c || "").match(/^([^\s,]+)/) || [])[1] || "";
  const year = (String(c || "").match(/\b(19|20)\d{2}\b/) || [])[0] || "";
  return `${name} ${year}`.trim();
}
const firstSentence = t => { const m = String(t || "").match(/^.*?[.;](\s|$)/); return (m ? m[0] : String(t || "")).trim().replace(/;$/, "."); };

/** papers, not curves: the tally counts each paper once */
function tally(doc) {
  const papers = new Map();
  for (const s of doc.studies || []) {
    const p = papers.get(s.study) || { id: s.study, status: "kept", abstractOnly: false, cite: s.citation, curves: 0 };
    if (s.status === "corrected") p.status = "corrected";
    const route = (s.verification || {}).route || "";
    if (/full text not open/i.test(route) && !/PMC full text|PMC page/i.test(route)) p.abstractOnly = true;
    p.curves++;
    papers.set(s.study, p);
  }
  const list = [...papers.values()];
  const ratios = (doc.studies || []).reduce((n, s) => n + (s.points || []).filter(p => has(p.lower) || has(p.upper)).length + (s.per_increment || []).length, 0);
  const dropped = (doc.dropped || []).length;
  return {
    checked: list.length + dropped, kept: list.filter(p => p.status === "kept").length, corrected: list.filter(p => p.status === "corrected"),
    dropped, abstractOnly: list.filter(p => p.abstractOnly).length, curves: (doc.studies || []).length, ratios,
  };
}

// brackets that carry a number go, innermost first, so nested citations like "(Lancet 2025;10(9):e731)" go whole
const noFigures = t => { let prev; do { prev = t; t = t.replace(/\s*\([^()]*\d[^()]*\)/g, ""); } while (t !== prev); return t; };
/** the corrections, as before -> after pairs read from each curve's verification and points */
function corrections(doc) {
  const out = [];
  const seen = new Set();
  for (const s of doc.studies || []) {
    if (s.status !== "corrected") continue;
    const v = s.verification || {};
    // a corrected ratio list: "(moderate 0.71, 0.59, 0.46; vigorous ...)" in verification.result, the new ones in points
    const kind = (String(s.id).match(/_(moderate|vigorous)_/) || [])[1];
    if (kind) {
      const m = String(v.result || "").match(new RegExp(`${kind} ([0-9.]+(?:, [0-9.]+)*)`));
      const after = (s.points || []).filter(p => !(p.ratio === 1 && !has(p.lower) && !has(p.upper)));
      if (m && after.length) {
        if (seen.has(s.study)) continue;                                   // one exhibit per paper
        seen.add(s.study);
        const before = m[1].split(/,\s*/).map(Number);
        out.push({ s, v, kind: "ratios", title: `${shortCite(s.citation)}: ${String(s.outcome || `${kind}-intensity activity`).replace(/^./, ch => ch.toLowerCase())}`,
          rows: after.map((p, i) => ({ label: p.label, was: has(before[i]) ? r2(before[i]) : null, now: r2(p.ratio), iv: has(p.lower) && has(p.upper) ? `${r2(p.lower)} to ${r2(p.upper)}` : null })),
          why: (q => (q ? `The correction notice: “${q}”` : firstSentence(v.result)))((String(v.evidence || "").match(/"([^"]*?)\s*\.\.\./) || [])[1]) });
        continue;
      }
    }
    // a withheld bound: points[].upper_as_printed with upper null
    const bad = (s.points || []).find(p => has(p.upper_as_printed) && !has(p.upper));
    if (bad && !seen.has(s.study)) {
      seen.add(s.study);
      out.push({ s, v, kind: "bound", title: `${shortCite(s.citation)}: ${bad.label}`,
        rows: [{ label: "ratio", was: null, now: r2(bad.ratio), iv: null }, { label: "upper end of its 95% interval", was: r2(bad.upper_as_printed), now: "withheld", iv: null }],
        why: bad.note || firstSentence(v.result) });
    }
  }
  return out;
}

export function render(section, doc, ctx) {
  ensureChapterCss();
  const off = [];
  section.classList.add("lc-lv");
  if (!doc || !Array.isArray(doc.studies)) {
    section.replaceChildren(h("h2", {}, "How the long view was checked"), h("p", { class: "section__lede" }, "The long view is not on file yet."));
    return () => {};
  }
  const t = tally(doc), ic = doc.independent_check || {}, fixes = corrections(doc).slice(0, 2);
  const keptAsWritten = t.kept;

  /* ----- the tally receipt, at poster scale ----- */
  const line = (k, v, cls = "") => h("div", { class: `lc-tally__row ${cls}` }, h("dt", {}, k), h("dd", {}, fmt.int(v)));
  const receipt = h("article", { class: "lc-tally", "aria-label": "The checking tally" }, h("div", { class: "lc-tally__paper" },
    h("p", { class: "lc-tally__head" }, h("b", {}, "Even Keel"), h("span", {}, "source check")),
    h("p", { class: "lc-tally__meta" }, `Re-read ${ic.date || doc.generated || ""}`),
    h("dl", {},
      line("Papers looked up", t.checked, "is-total"),
      line("Kept as written", keptAsWritten),
      line("Corrected", t.corrected.length, "is-fix"),
      line("Dropped: could not be checked", t.dropped, "is-drop")),
    h("hr", { class: "lc-tally__cut" }),
    h("dl", {},
      line("Study curves shown", t.curves),
      line("Ratios found in the source as written", t.ratios),
      line("Papers read from the abstract only", t.abstractOnly)),
    h("div", { class: "lc-tally__stamp" }, h("span", { class: "stamp stamp--xl", dataset: { grade: "held" } }, "Checked")),
    h("p", { class: "lc-tally__foot" }, ic.result || "")));
  off.push(reveal(receipt, { threshold: 0.15 }));

  /* ----- two corrections ----- */
  const exhibit = (f, i) => {
    const el = h("article", { class: "lc-fix", style: { "--i": i } },
      h("p", { class: "lc-fix__k" }, f.kind === "ratios" ? "Corrected after a published correction" : "Corrected: a misprint withheld"),
      h("h3", {}, f.title),
      h("table", { class: "lc-fix__t" },
        h("thead", {}, h("tr", {}, h("th", { scope: "col" }, ""), h("th", { scope: "col" }, "Was"), h("th", { scope: "col" }, "Now"))),
        h("tbody", {}, f.rows.map(r => h("tr", {},
          h("th", { scope: "row" }, r.label),
          h("td", { class: "lc-fix__was" }, r.was ? h("s", {}, h("span", { class: "sr-only" }, "wrong, replaced: "), r.was) : h("span", { class: "lc-fix__same" }, "same")),
          h("td", { class: "lc-fix__now" }, h("b", {}, r.now), r.iv ? h("small", {}, r.iv) : null))))),
      h("p", { class: "lc-fix__why" }, f.why),
      f.v.source_url ? h("a", { class: "lc-fix__src", href: f.v.source_url, target: "_blank", rel: "noopener noreferrer" }, "Read the source") : null);
    off.push(reveal(el, { threshold: 0.2 }));
    return el;
  };

  const dropped = (doc.dropped || []).length ? h("div", { class: "lc-dropped" },
    h("h3", {}, "Dropped"),
    // SCHEMA.md 6: no figure from a dropped paper is shown, so every bracket that carries a number comes out of the reason
    h("ul", {}, doc.dropped.map(d => h("li", {}, h("b", {}, shortCite(d.citation)), h("span", {}, noFigures(firstSentence(d.reason))))))) : null;
  const notChecked = (ic.still_not_checked || doc.not_checked || []).length ? h("div", { class: "lc-dropped" },
    h("h3", {}, "Still not checked"),
    h("ul", {}, (ic.still_not_checked || doc.not_checked).map(x => h("li", {}, h("span", {}, x))))) : null;

  const head = h("div", { class: "lc-head lc-lv__head" },
    h("h2", {}, "How the long view was checked"),
    h("div", { class: "lc-head__side" },
      h("p", { class: "section__lede" }, `The long view places your habits beside published studies. Those numbers are borrowed, so each one was re-read in its source before the app would show it: ${fmt.int(t.ratios)} ratios found as written, ${fmt.int(t.corrected.length)} ${t.corrected.length === 1 ? "paper" : "papers"} corrected, ${fmt.int(t.dropped)} dropped.`)));
  off.push(reveal(head, { threshold: 0.3 }));

  section.replaceChildren(head,
    h("div", { class: "lc-lv__grid" },
      receipt,
      h("div", { class: "lc-lv__fixes" }, fixes.map(exhibit))),
    h("div", { class: "lc-lv__foot" }, dropped, notChecked));
  return () => off.forEach(fn => { try { fn(); } catch (err) { console.error(err); } });
}
