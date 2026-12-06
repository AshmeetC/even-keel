// CARD CHECK: the signed-receipt check for every receipt in the app.
// The cards in data/cards.json are the same sealed results as the receipts (data/evidence.json), each signed with the
// team's Ed25519 key. This module checks the signatures once, in this browser, against the key id the app pins
// (state.thresholds.cards_key_id), and answers three questions for any receipt:
//   cardStateFor(key, split)   does this receipt have a card, and does its signature check out?
//   stampFor(cardState)        the small printed line that says so on the receipt (nothing when there is no card)
//   numbersAgree(entry, card)  does every number the receipt prints appear on its signed card?
//
//   import { loadCardCheck, cardStateFor, stampFor, numbersAgree } from "./cardcheck.js";
//   await loadCardCheck(state);                 // or loadCardCheck("00435a6f8c8f74bb"); never throws; cached
//   cardStateFor("pacer")                       // every card of the Pacer check, both splits
//   cardStateFor("pacer", "final")              // only its final-split card
//   cardStateFor("pacecheck-r1-sinusoid-15070ff1", "val")   // by candidate id (a card_id or feature_id also works)
//   receiptEl.append(stampFor(cardStateFor("pacer")) || "")
//
// MAPPING (receipt key -> cards). A card_id is <feature_id>__<candidate_id>__<val|final|dev>. The feature_id is the
// receipt's evidence name made into a slug ("Pacer check" -> "pacer-check"); within a feature the evidence row's
// `candidate` picks the card, and the split ("val", "final", "dev") picks val or final. RECEIPT_FEATURE below is that
// table for the receipt keys of js/ui/receipt.js. As of this build:
//   pacer               -> pacer-check (1 candidate, val + final: 2 cards)
//   breath              -> breathing-rate-no-fitted-parameters (val + final: 2 cards)
//   breath-learned      -> breathing-rate-learned-python-only (2 candidates, val + final: 4 cards)
//   arousal             -> arousal-step-score (2 candidates: 4 cards)
//   rhythm              -> irregular-rhythm-score (2 candidates: 4 cards)
//   baseline            -> personal-baseline (val only: 1 card; the final card is "pending" in the signed manifest)
//   neg-heart-whatif    -> nightly-what-if-for-heart-measures (3 candidates, val: 3 cards)
//   neg-night-breathing -> night-breathing-events-screen (dev split: 1 card; the result was never sealed)
//   bursts, neg-life-events, fingerprint -> NO CARD (listed in the signed manifest's `not_carded`, with the reason)
// Counts above are what the files hold today; the code reads them from the files and never assumes them.
//
// Statuses: "valid" | "invalid" | "unsupported" | "missing", plus "pending" before loadCardCheck() has finished
// (stampFor draws a pending stamp that redraws itself when the check ends). A card the verifier calls "malformed" is
// "invalid" here; a card the signed manifest says was replaced, added or duplicated is "invalid" too. "unsupported"
// is never shown as verified (crypto.subtle needs https or localhost).
// What a valid signature means, and only this: the card's content is what the team's key signed. It is not an
// outside audit, and it says nothing about whether a result is right (data/SCHEMA.md section 3).
import { h } from "./dom.js";
import { fmt } from "./format.js";
import { reveal } from "./reveal.js";
import { motion } from "./motion.js";
import { verify_all, BROWSER_SUPPORT } from "../sb/cards.js";

const CARDS_URL = new URL("../../data/cards.json", import.meta.url);
const KEY_URL = new URL("../../data/cards_public_key.json", import.meta.url);
const CSS_URL = new URL("../../css/cardcheck.css", import.meta.url);
const BADGE = "Signed by the team's key; matches the research registry record.";     // SCHEMA.md section 3, word for word

/** receipt key (js/ui/receipt.js) -> card feature_id, or {none: name in manifest.not_carded} */
export const RECEIPT_FEATURE = {
  "pacer": "pacer-check",
  "breath": "breathing-rate-no-fitted-parameters",
  "breath-learned": "breathing-rate-learned-python-only",
  "arousal": "arousal-step-score",
  "rhythm": "irregular-rhythm-score",
  "baseline": "personal-baseline",
  "neg-heart-whatif": "nightly-what-if-for-heart-measures",
  "neg-night-breathing": "night-breathing-events-screen",
  "bursts": { none: "Burst cutter" },
  "neg-life-events": { none: "Life events" },
  "fingerprint": { none: "Fingerprint" },
};
const slug = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const SPLIT = { val: "val", validation: "val", final: "final", dev: "dev", development: "dev" };
const normSplit = s => (s == null || s === "all" ? null : SPLIT[String(s).toLowerCase()] || String(s).toLowerCase());

/* ---------- load and verify, once ---------- */
let CACHE = null;      // {done, report, doc, key_id, pin, error, simulated}
let PROMISE = null;
const waiting = new Set();

/**
 * loadCardCheck(stateOrKeyId, {doc, key, crypto, simulated}) -> Promise<cache>. Never throws.
 * Fetches cards.json and cards_public_key.json once and runs verify_all with the pinned key id. Later calls return the
 * same promise. Passing doc / key / crypto (a stand-in, for a rehearsal of the invalid or unsupported state) runs the
 * check again on what was passed and replaces the cache; mark such a run with simulated: true so the screen says so.
 */
export function loadCardCheck(stateOrKeyId, opts = {}) {
  const override = "doc" in opts || "key" in opts || "crypto" in opts;
  if (PROMISE && !override) return PROMISE;
  const pin = typeof stateOrKeyId === "string" ? stateOrKeyId : stateOrKeyId?.thresholds?.cards_key_id ?? null;
  PROMISE = (async () => {
    const out = { done: true, report: null, doc: null, key_id: null, pin, error: null, simulated: !!opts.simulated };
    try {
      const get = async u => { const r = await fetch(u, { cache: "no-store" }); if (!r.ok) throw new Error(`${u.pathname.split("/").pop()} answered ${r.status}`); return r.json(); };
      const [doc, key] = await Promise.all([opts.doc ? opts.doc : get(CARDS_URL), opts.key ? opts.key : get(KEY_URL)]);
      out.doc = doc;
      if (!pin) out.error = "No key id was given to pin, so the key file cannot be trusted and no card is shown as checked.";
      const vopts = { expected_key_id: pin || "(no pinned key id)" };
      if ("crypto" in opts) vopts.crypto = opts.crypto;
      out.report = await verify_all(doc, key, vopts);
      out.key_id = out.report.key_id;
    } catch (e) {
      out.error = "The cards could not be read: " + (e && e.message ? e.message : String(e));
    }
    CACHE = out;
    for (const fn of [...waiting]) { try { fn(out); } catch (err) { console.error(err); } }
    waiting.clear();
    return out;
  })();
  return PROMISE;
}
/** The finished check, or null while it runs: {report, doc, key_id, pin, error, simulated} */
export function cardCheckReport() { return CACHE; }
function whenReady(fn) { if (CACHE) fn(CACHE); else waiting.add(fn); return () => waiting.delete(fn); }

/* ---------- which cards belong to a receipt ---------- */
function allCards() { return Array.isArray(CACHE?.doc?.cards) ? CACHE.doc.cards : []; }
function resolve(ref) {
  const r = String(ref ?? "");
  const mapped = RECEIPT_FEATURE[r];
  if (mapped && typeof mapped === "object") return { none: mapped.none, feature_id: slug(mapped.none) };
  if (mapped) return { feature_id: mapped };
  const cards = allCards();
  if (cards.some(c => c.card_id === r)) return { card_id: r };
  if (cards.some(c => c.candidate_id === r)) return { candidate_id: r };
  if (cards.some(c => c.feature_id === r)) return { feature_id: r };
  return { feature_id: slug(r) };           // an evidence name, or an id the cards do not carry
}
const matches = (q, split) => c => (q.card_id ? c.card_id === q.card_id : q.candidate_id ? c.candidate_id === q.candidate_id : c.feature_id === q.feature_id)
  && (!split || c.registry_split === split);

/** cardsFor("pacer", "final") -> the cards (objects from cards.json) for a receipt key, feature id, candidate id or card id */
export function cardsFor(ref, split) {
  if (!CACHE) return [];
  const q = resolve(ref);
  return q.none ? [] : allCards().filter(matches(q, normSplit(split)));
}
function manifestIds(q, split) {
  const listed = CACHE?.doc?.manifest?.cards && typeof CACHE.doc.manifest.cards === "object" ? Object.keys(CACHE.doc.manifest.cards) : [];
  return listed.filter(id => {
    const [feature_id, candidate_id, s] = id.split("__");
    return matches(q, split)({ card_id: id, feature_id, candidate_id, registry_split: s });
  });
}
function gapFor(q, split) {
  const m = CACHE?.doc?.manifest || {};
  const name = q.none || null;
  const nc = (m.not_carded || []).find(x => (name && x.name === name) || slug(x.name) === q.feature_id);
  if (nc) return `No card: ${nc.reason}.`;
  const pend = (m.pending || []).filter(p => (q.candidate_id ? p.candidate_id === q.candidate_id : slug(p.name) === q.feature_id || q.feature_id === undefined)
    && (!split || SPLIT[p.split] === split));
  if (pend.length) return pend.map(p => `${p.name}, ${p.split} split: ${p.reason}.`).join(" ");
  return null;
}

/* ---------- the state of one receipt ---------- */
function cardStatus(card) {
  const rep = CACHE.report;
  if (!rep) return { status: "invalid", reason: CACHE.error || "the check did not run" };
  if (rep.status === "unsupported") return { status: "unsupported", reason: rep.reason };
  const r = rep.by_id[card.card_id] || { status: "invalid", reason: "the verifier returned no result for this card" };
  if (r.status === "unsupported") return { status: "unsupported", reason: r.reason };
  if (r.status !== "valid") return { status: "invalid", reason: r.reason };
  if (!CACHE.pin) return { status: "invalid", reason: CACHE.error };
  const man = rep.manifest || {};
  if (man.status !== "valid") {
    const named = ["replaced", "unexpected", "duplicated"].some(k => (man[k] || []).includes(card.card_id));
    const whole = !man.replaced && !man.unexpected && !man.duplicated;          // the manifest's own signature failed
    if (named || whole) return { status: "invalid", reason: "the signed manifest does not list this card as it is: " + (man.reason || "manifest not checked") };
  }
  return { status: "valid", reason: r.reason };
}

/**
 * cardStateFor(receiptKeyOrCandidateId, split?) -> {status, card_id, key_id, detail, card_ids, cards, ref, split, simulated}
 * split: "val" | "final" | "dev" (or "validation", "development"); omitted = every card of that receipt.
 */
export function cardStateFor(ref, split) {
  const sp = normSplit(split);
  const base = { ref, split: sp, card_id: null, card_ids: [], cards: [], key_id: CACHE?.key_id ?? null, simulated: !!CACHE?.simulated };
  if (!CACHE) return { ...base, status: "pending", detail: "The signature check is still running." };
  if (!CACHE.doc) return { ...base, status: "missing", detail: CACHE.error || "The cards could not be read." };
  const q = resolve(ref);
  const cards = q.none ? [] : allCards().filter(matches(q, sp));
  if (!cards.length) {
    const listed = q.none ? [] : manifestIds(q, sp);
    if (listed.length) return { ...base, status: "invalid", card_ids: listed, card_id: listed[0],
      detail: `The signed manifest lists ${fmt.plural(listed.length, "card")} for this result that cards.json does not carry.` };
    return { ...base, status: "missing", detail: gapFor(q, sp) || "No signed card carries this result." };
  }
  const per = cards.map(c => ({ card_id: c.card_id, split: c.registry_split, candidate_id: c.candidate_id, ...cardStatus(c) }));
  const bad = per.find(p => p.status === "invalid"), uns = per.find(p => p.status === "unsupported");
  const status = bad ? "invalid" : uns ? "unsupported" : "valid";
  const gap = gapFor(q, sp);
  const n = per.length, nv = per.filter(p => p.status === "valid").length;
  const detail = status === "valid"
    ? `${n === 1 ? "Its card matches" : `All ${fmt.int(n)} of its cards match`} the signature of key ${CACHE.key_id}.${gap ? " " + gap : ""}`
    : status === "invalid"
      ? `${fmt.int(n - nv)} of ${fmt.plural(n, "card")} fail: ${bad.reason}.`
      : `Not checked here: ${uns.reason}`;
  return { ...base, status, card_id: cards[0].card_id, card_ids: cards.map(c => c.card_id), cards: per, detail };
}

/* ---------- the stamp ---------- */
let cssAdded = false;
function ensureCSS() {
  if (cssAdded || typeof document === "undefined") return;
  cssAdded = true;
  if ([...document.styleSheets].some(s => s.href && s.href.endsWith("/css/cardcheck.css")) || document.querySelector('link[data-cardcheck]')) return;
  document.head.append(h("link", { rel: "stylesheet", href: CSS_URL.href, "data-cardcheck": "" }));
}
const SEAL = () => {
  const t = document.createElement("template");
  t.innerHTML = '<svg class="cardstamp__seal" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13"/><circle cx="16" cy="16" r="9"/><path d="M11.5 16.5l3 3 6-7"/></svg>';
  return t.content.firstChild;
};
const WORDS = { valid: "Signature checks out", invalid: "Signature does not match", unsupported: "Cannot check in this browser", pending: "Checking the signature" };

/** stampFor(cardState) -> <div class="cardstamp" data-status> or null (missing: no card, so nothing is printed) */
export function stampFor(state) {
  if (!state || !WORDS[state.status]) return null;
  ensureCSS();
  const st = state.status;
  const key = st === "valid" ? `Key ${state.key_id}` : null;
  const note = st === "valid" ? BADGE
    : st === "invalid" ? state.detail
      : st === "unsupported" ? `Shown unverified. Needs ${BROWSER_SUPPORT.replace(/;.*$/, "")}, over https or localhost.`
        : "This line updates when the check ends.";
  const label = [WORDS[st] + ".", key && key + ".", note].filter(Boolean).join(" ");
  const el = h("div", { class: "cardstamp", dataset: { status: st, cards: String(state.card_ids?.length || 0) }, role: "note", "aria-label": label, title: st === "valid"
      ? `This card's numbers match the team's research record and carry the team's own signature (key ${state.key_id}); it is the team's receipt that nothing was edited after signing, not an outside audit.`
      : state.detail || "" },
    st === "valid" && SEAL(),
    h("span", { class: "cardstamp__word" }, WORDS[st]),
    key && h("span", { class: "cardstamp__key" }, key),
    h("span", { class: "cardstamp__note" }, note),
    state.simulated && h("span", { class: "chip chip--sim cardstamp__sim" }, "Simulated"));
  if (st === "pending") {
    el.setAttribute("aria-live", "polite");
    whenReady(() => { const next = stampFor(cardStateFor(state.ref, state.split)); if (el.isConnected || el.parentNode) el.replaceWith(next || ""); });
  }
  return el;
}

/* ---------- numbersAgree ---------- */
const pretty = metric => String(metric).replace(/_/g, " ");
const headcount = r => (r && typeof r === "object" ? (r.n_subjects ?? r.n_people_split ?? null) : null);  // as receipt.js reads it
const NUM_RE = /(?<![\w.\-])\d+(?:\.\d+)?(?![\w])/g;
const numsIn = text => (String(text ?? "").match(NUM_RE) || []);
const SPLIT_WORD = { val: "validation", final: "final test" };

/**
 * numbersAgree(receiptEntry, card?) -> {carded, agree, checked, same, differ, rows}
 * receiptEntry: an item of receiptEntries() ({key, kind, name, entry}) or a bare evidence.json entry.
 * card: one card, an array of cards, or omitted (then every card of that receipt, from the finished check).
 * Walks every number receipt.js prints from evidence.json for this entry (the head count line, each metric label,
 * the "who" line, the validation and final-test cells as printed to 3 decimals and at full precision, and every number
 * inside the text sections) and looks each one up on the signed card(s). rows[i]: {where, shown, card, status:
 * "same" | "differs" | "missing", note, find}. "missing" = the card does not carry that number at all; with no card,
 * every number is "missing". differ = every row that is not "same". agree = differ is empty and a card exists.
 */
export function numbersAgree(receiptEntry, card) {
  const rec = receiptEntry && receiptEntry.entry ? receiptEntry
    : { key: null, kind: receiptEntry && "result" in receiptEntry ? "negative" : "feature", name: receiptEntry?.name, entry: receiptEntry || {} };
  const e = rec.entry || {};
  const cards = card ? (Array.isArray(card) ? card : [card]) : cardsFor(rec.key || rec.name || "");
  const rows = [];
  const push = (where, shown, cardVal, status, note, find) => rows.push({ where, shown: String(shown), card: cardVal == null ? null : String(cardVal), status, note: note || "", find: find ?? String(shown) });
  const carded = cards.length > 0;

  // every number a card carries anywhere in its signed content, as text, for "is it on the card at all"
  const cardText = c => [c.what_it_does, c.caveat, c.safe_wording, c.statement, ...(c.do_not_claim || []), c.function,
    ...(c.metrics || []).flatMap(m => [m.label, m.definition])].filter(Boolean).join(" \n ");
  const cardNumbers = new Set();
  for (const c of cards) {
    for (const t of numsIn(cardText(c))) cardNumbers.add(Number(t));
    for (const m of c.metrics || []) {
      if (m.n_people != null) cardNumbers.add(Number(m.n_people));
      for (const v of Object.values(m.counts || {})) if (typeof v === "number") cardNumbers.add(v);
    }
  }
  const onCard = t => cardNumbers.has(Number(t));
  const cardOf = (candidate, split) => cards.find(c => c.candidate_id === candidate && c.registry_split === split) || null;
  const metricOf = (c, label) => (c?.metrics || []).find(m => m.label === label) || null;
  const textCheck = (where, text, cardField) => {
    if (!text || text === "-") return;
    const ns = numsIn(text);
    if (!ns.length) return;
    const same = carded && cards.some(c => {
      const f = cardField(c);
      return (Array.isArray(f) ? f.join("; ") : f) === text || (Array.isArray(f) && f.length === 1 && f[0] === text);
    });
    for (const t of ns) {
      if (!carded) push(where, t, null, "missing", "this receipt has no signed card", t);
      else if (same) push(where, t, t, "same", "the card carries this sentence word for word", t);
      else push(where, t, onCard(t) ? t : null, onCard(t) ? "same" : "missing", onCard(t) ? "the sentence differs from the card's, but the card carries this number" : "the card's text does not carry this number", t);
    }
  };

  if (rec.kind === "feature") {
    const nums = e.numbers || [];
    const first = nums[0];
    // the head count line: "Sealed validation: N people. One-time final test: N people."
    if (first) for (const sp of ["val", "final"]) {
      const n = headcount(first[sp]);
      const where = sp === "val" ? "Head count, sealed validation" : "Head count, one-time final test";
      if (n !== null) {
        const m = metricOf(cardOf(first.candidate, sp), first.metric);
        const shown = `${fmt.int(n)} people`;
        if (!carded) push(where, shown, null, "missing", "this receipt has no signed card", shown);
        else if (!m) push(where, shown, null, "missing", `no ${SPLIT_WORD[sp]} card carries "${first.metric}"`, shown);
        else if (m.n_people === n) push(where, shown, `${fmt.int(m.n_people)} people`, "same", `n_people of "${m.label}"`, shown);
        else push(where, shown, `${fmt.int(m.n_people)} people`, "differs",
          `the receipt counts ${first[sp].n_subjects != null ? "n_subjects" : "the whole split (n_people_split)"}; the card's n_people for "${m.label}" is ${fmt.int(m.n_people)}${onCard(n) ? `. ${fmt.int(n)} appears elsewhere on the card` : ""}`, shown);
      }
    }
    for (const n of nums) {
      const label = pretty(n.metric);
      // numbers inside the metric's name and its "who" line
      const anyM = cards.map(c => metricOf(c, n.metric)).find(Boolean);
      for (const t of numsIn(label)) push(`${label}: name`, t, anyM ? t : (onCard(t) ? t : null), anyM || onCard(t) ? "same" : "missing", anyM ? "the card's metric has this exact label" : "", t);
      for (const t of numsIn(n.people)) {
        const own = cards.flatMap(c => { const m = metricOf(c, n.metric); return m ? [m.n_people, ...Object.values(m.counts || {})] : []; });
        const hit = own.includes(Number(t));
        push(`${label}: who`, t, hit || onCard(t) ? t : null, hit ? "same" : onCard(t) ? "same" : "missing",
          hit ? "a head count or count on this metric's card" : onCard(t) ? "carried by another metric on the card" : "no card for this metric carries it", t);
      }
      // the result cells
      for (const sp of ["val", "final"]) {
        const r = n[sp], c = cardOf(n.candidate, sp), m = metricOf(c, n.metric);
        const where = `${label}: ${SPLIT_WORD[sp]}`;
        if (r === null || r === undefined) continue;
        if (typeof r === "string") {
          const notIn = (c?.metrics_not_in_this_split || []).some(x => x.label === n.metric || x.key === n.metric);
          const pend = (CACHE?.doc?.manifest?.pending || []).some(p => p.candidate_id === n.candidate && SPLIT[p.split] === sp);
          if (!carded) push(where, r, null, "missing", "this receipt has no signed card", r);
          else if (m) push(where, r, fmt.interval(m.value, m.ci95?.[0], m.ci95?.[1], 3), "differs", "the receipt says there is no value; the card carries one", r);
          else if (notIn || pend) push(where, r, notIn ? "not in this split" : "pending", "same", notIn ? "listed in the card's metrics_not_in_this_split" : "listed as pending in the signed manifest", r);
          else push(where, r, null, "missing", `no ${SPLIT_WORD[sp]} card says why there is no value`, r);
          continue;
        }
        const parts = [["value", r.value, m?.value], ["low end", r.ci95?.[0], m?.ci95?.[0]], ["high end", r.ci95?.[1], m?.ci95?.[1]]];
        for (const [what, ev, cv] of parts) {
          if (ev === undefined || ev === null) continue;
          const shown = fmt.num(ev, 3);
          if (!carded) { push(`${where}, ${what}`, shown, null, "missing", "this receipt has no signed card", shown); continue; }
          if (!m || cv === undefined || cv === null) { push(`${where}, ${what}`, shown, null, "missing", c ? `the ${SPLIT_WORD[sp]} card has no "${n.metric}"` : `no ${SPLIT_WORD[sp]} card for ${n.candidate}`, shown); continue; }
          const printed = fmt.num(cv, 3);
          if (printed !== shown) push(`${where}, ${what}`, shown, printed, "differs", "differs as printed", shown);
          else if (Math.abs(ev - cv) > 1e-12) push(`${where}, ${what}`, shown, printed, "differs", `same as printed, differs at full precision (${ev} vs ${cv})`, shown);
          else push(`${where}, ${what}`, shown, printed, "same", "", shown);
        }
      }
    }
    textCheck("What it does", e.does, c => c.what_it_does);
    textCheck("What it cannot tell you", e.caveat, c => c.caveat);
    textCheck("We never claim", e.do_not_claim, c => c.do_not_claim);
    textCheck("Safe to say", e.slide, c => c.safe_wording);
  } else {
    textCheck("What we tested, and what came back", e.result, c => c.statement);
  }
  const differ = rows.filter(r => r.status !== "same");
  return { carded, agree: carded && differ.length === 0, checked: rows.length, same: rows.length - differ.length, differ, rows };
}

/* ---------- the review screen: #/cardcheck (not in the navigation, like #/kit) ---------- */
// Every receipt beside its card state and the result of numbersAgree, with any number that differs ringed in red on
// the receipt itself. URL: ?receipt-row=<key> scrolls to a row; ?all=1 opens every list of checks;
// ?tamper=<key> re-runs the check on a copy of cards.json with one signed digit of that receipt's first card changed
// (labelled Simulated); ?nocrypto=1 re-runs it as a browser without WebCrypto would (labelled Simulated).
export default {
  title: "Card check",
  css: "css/cardcheck.css",
  render(root, ctx) {
    ensureCSS();
    const q = ctx.query || {};
    const stops = [];
    let alive = true;
    root.classList.add("cc");
    root.append(h("p", { class: "cc-boot micro", role: "status" }, "Checking every card's signature in this browser."));
    (async () => {
      const R = await import("./receipt.js");
      let opts = {};
      if (q.tamper || q.nocrypto) {
        const live = CACHE?.doc && !CACHE.simulated ? CACHE.doc : await (await fetch(CARDS_URL, { cache: "no-store" })).json();
        const doc = JSON.parse(JSON.stringify(live));
        opts = { doc, simulated: true };
        if (q.tamper) {
          const fid = RECEIPT_FEATURE[q.tamper];
          const c = doc.cards.find(x => x.feature_id === fid || x.candidate_id === q.tamper);
          const m = c && (c.metrics || [])[0];
          if (m) m.value = Number((m.value + 0.001).toFixed(12));       // one digit changed after signing
        }
        if (q.nocrypto) opts.crypto = null;
      }
      const chk = await loadCardCheck(ctx.state, opts);
      if (!alive) return;
      const entries = R.receiptEntries();
      const rows = entries.map(en => ({ en, st: cardStateFor(en.key), na: numbersAgree(en) }));
      root.replaceChildren(...build(chk, rows, R, ctx, stops));
      if (q["receipt-row"]) { const t = root.querySelector(`#cc-${CSS.escape(q["receipt-row"])}`); if (t) t.scrollIntoView({ block: "start", behavior: "instant" }); }
    })().catch(err => { console.error(err); root.replaceChildren(h("div", { class: "empty" }, h("h2", {}, "The card check did not run"), h("p", {}, String(err.message || err)))); });
    return () => { alive = false; for (const s of stops) s(); if (q.tamper || q.nocrypto) { PROMISE = null; CACHE = null; } };
  },
};

function tone(st) { return st === "valid" ? "blue" : st === "invalid" ? "red" : st === "unsupported" ? "ink" : "ink"; }

function build(chk, rows, R, ctx, stops) {
  const rep = chk.report || { status: "invalid", total: 0, valid: 0 };
  const total = rep.total || 0, valid = rep.valid || 0;
  const carded = rows.filter(r => r.na.carded), uncarded = rows.filter(r => !r.na.carded);
  const findings = carded.flatMap(r => r.na.differ.map(d => ({ ...d, name: r.en.name, key: r.en.key })));
  const checked = carded.reduce((a, r) => a + r.na.checked, 0);
  const loose = uncarded.reduce((a, r) => a + r.na.checked, 0);
  const sim = chk.simulated ? h("span", { class: "chip chip--sim" }, "Simulated") : null;
  const out = [];

  // HEAD: the one number is how many signed cards check out in this browser
  const statWord = rep.status === "unsupported" ? "cards could not be checked in this browser"
    : rep.status === "valid" ? "signed cards check out in this browser" : "signed cards check out; the rest do not match";
  out.push(h("header", { class: "screen__head screen__head--poster cc-head" },
    h("h1", { tabindex: "-1" }, "Signed?"),
    h("p", { class: "screen__kicker" }, chk.key_id ? `Pinned key ${chk.pin}` : `Pinned key ${chk.pin || "none"}`),
    h("div", { class: "screen__side" },
      h("div", { class: "screen__stat", dataset: { tone: tone(rep.status) } },
        h("span", { class: "num" }, fmt.int(valid), h("span", { class: "unit" }, `of ${fmt.int(total)}`)),
        h("p", {}, statWord), sim),
      h("p", { class: "screen__lede" }, "Every receipt in the app laid beside the card the team signed for it. Each number a receipt prints is looked up on that card."))));

  // THE FINDING: numbers the receipts print that their cards do not carry, as one red block
  const fx = findings.length;
  out.push(h("section", { class: "section cc-find", dataset: { clean: String(fx === 0) } },
    h("div", { class: "cc-find__block" },
      h("span", { class: "num" }, fmt.int(fx)),
      h("p", { class: "cc-find__label" }, fx === 1 ? "number a receipt prints that its card does not carry" : "numbers the receipts print that their cards do not carry"),
      h("p", { class: "cc-find__of" }, `${fmt.int(checked)} numbers checked on ${fmt.plural(carded.length, "receipt")} with a card`)),
    h("div", { class: "cc-find__words" },
      h("h2", {}, fx ? "Printed, not signed" : "Every number agrees"),
      fx ? h("ol", { class: "cc-tape" }, groupFindings(findings).map(g => h("li", {},
        h("button", { class: "cc-tape__name", type: "button", "aria-label": `${g.name}: go to its receipt`, onclick: () => {
          const t = document.getElementById(`cc-${g.key}`);
          if (t) { t.scrollIntoView({ block: "start", behavior: motion.reduced ? "instant" : "smooth" }); ctx.setQuery?.({ "receipt-row": g.key }); }
        } }, g.name),
        h("ul", {}, g.items.map(d => h("li", { class: "cc-tape__row" },
          h("span", { class: "cc-tape__where" }, d.where),
          h("span", { class: "cc-tape__vals" }, h("s", {}, d.shown), " ", h("b", {}, d.card ?? "not on card")),
          d.note && h("span", { class: "cc-tape__note" }, d.note)))))))
        : h("p", {}, "Every number the carded receipts print is on its signed card."))));

  // THE GAPS: receipts with no card, said plainly
  const man = chk.doc?.manifest || {};
  out.push(h("section", { class: "cc-gap" },
    h("div", { class: "cc-gap__num" }, h("span", { class: "num" }, fmt.int(uncarded.length)), h("span", { class: "cc-gap__unit" }, uncarded.length === 1 ? "receipt has no card" : "receipts have no card")),
    h("div", { class: "cc-gap__words" },
      h("h2", {}, "No card, no stamp"),
      h("p", {}, `These receipts print ${fmt.plural(loose, "number")} that no signed card carries. Their receipts show no signature line at all.`),
      h("ul", { class: "cc-gap__list" },
        uncarded.map(r => { const nc = (man.not_carded || []).find(x => x.name === r.en.name || slug(x.name) === slug(r.en.name));
          return h("li", {}, h("b", {}, r.en.name), " ", h("span", {}, nc ? nc.reason : r.st.detail)); }),
        (man.pending || []).map(p => h("li", {}, h("b", {}, `${p.name}, ${p.split} test`), " ", h("span", {}, `pending: ${p.reason}`)))))));

  // THE RECEIPTS, one by one
  const wall = h("section", { class: "section cc-wall" },
    h("div", { class: "cc-wall__head" }, h("h2", {}, "Receipt by receipt"),
      h("p", { class: "section__lede" }, "The receipt exactly as the app prints it, with its signature line where it will sit. A number ringed in red is one its card does not carry.")));
  for (const r of rows) { const el = row(r, R, ctx); wall.append(el); stops.push(reveal(el, { threshold: 0.01 })); }
  out.push(wall);
  out.push(h("p", { class: "cc-colophon micro" }, `Verified with key ${chk.key_id || "none"} (pinned ${chk.pin || "none"}). ${rep.reason || chk.error || ""} Manifest: ${rep.manifest?.reason || rep.manifest?.status || "not checked"}. A signature shows a card was not edited after the team signed it; it is not an outside audit and does not show a result is right.`));
  return out;
}

function groupFindings(list) {
  const out = [];
  for (const d of list) { let g = out.find(x => x.key === d.key); if (!g) out.push(g = { key: d.key, name: d.name, items: [] }); g.items.push(d); }
  return out;
}

function row({ en, st, na }, R, ctx) {
  const rc = R.buildReceipt(en.key);
  const state = !na.carded ? "none" : na.agree ? "agree" : "differ";
  if (rc) {
    rc.classList.add("cc-receipt");
    rc.querySelector(".receipt__close")?.remove();
    const roll = rc.querySelector(".receipt__roll");
    if (roll) roll.setAttribute("aria-label", `Receipt for ${en.name}, as printed in the app`);
    // where the integrator's line in receipt.js puts it: after the grade section
    if (!rc.querySelector(".cardstamp")) { const g = rc.querySelector(".receipt__grade"); const sg = stampFor(st); if (g && sg) g.after(sg); }
    ring(rc, na.differ);
  }
  const shown = st.status === "missing" ? "No card" : { valid: "Checks out", invalid: "Does not match", unsupported: "Not checked", pending: "Checking" }[st.status];
  const all = h("details", { class: "cc-checks", open: ctx.query?.all ? true : null },
    h("summary", {}, `All ${fmt.int(na.checked)} checks`),
    h("ol", {}, na.rows.map(x => h("li", { dataset: { status: x.status } },
      h("span", { class: "cc-checks__where" }, x.where),
      h("span", { class: "cc-checks__shown" }, x.shown),
      h("span", { class: "cc-checks__card" }, x.status === "same" ? "on card" : x.card ? `card ${x.card}` : "not on card")))));
  return h("article", { class: "cc-row", id: `cc-${en.key}`, dataset: { state, status: st.status } },
    h("div", { class: "cc-row__side" },
      h("h3", { class: "cc-row__name" }, en.name),
      h("div", { class: "cc-row__block" },
        h("span", { class: "num" }, fmt.int(na.same), h("span", { class: "unit" }, `of ${fmt.int(na.checked)}`)),
        h("p", {}, !na.carded ? "numbers printed with no card behind them" : na.agree ? "numbers on its card" : "numbers on its card; the rest are ringed")),
      h("dl", { class: "cc-row__facts" },
        h("div", {}, h("dt", {}, "Signature"), h("dd", {}, shown)),
        h("div", {}, h("dt", {}, "Cards"), h("dd", {}, st.card_ids.length ? fmt.int(st.card_ids.length) : "none")),
        h("div", { class: "cc-row__detail" }, h("dt", {}, "Detail"), h("dd", {}, st.detail))),
      na.differ.length ? h("ul", { class: "cc-row__diffs" }, na.differ.slice(0, 6).map(d => h("li", {}, h("span", {}, d.where), h("span", {}, h("s", {}, d.shown), " ", h("b", {}, d.card ?? "not on card"))))) : null,
      na.differ.length > 6 ? h("p", { class: "micro" }, `${fmt.int(na.differ.length - 6)} more in the list of checks.`) : null,
      h("ol", { class: "cc-ticks", "aria-label": `Every number this receipt prints, ${fmt.int(na.same)} of ${fmt.int(na.checked)} on its card` },
        na.rows.map((x, i) => h("li", { dataset: { status: x.status }, style: { "--i": String(Math.min(i, 60)) }, title: `${x.where}${x.note ? ": " + x.note : ""}` },
          h("span", { class: "cc-ticks__n", "aria-hidden": "true" }, x.shown),
          h("span", { class: "sr-only" }, `${x.where}, ${x.shown}: ${x.status === "same" ? "on its card" : x.card ? `the card says ${x.card}` : "not on its card"}`)))),
      all),
    h("div", { class: "cc-row__paper" }, rc || h("p", {}, "This receipt key prints nothing.")));
}

// Ring every differing number in red on the receipt, in document order, once per finding.
function ring(rc, differ) {
  if (!differ.length) return;
  const used = new WeakMap();
  const walker = document.createTreeWalker(rc.querySelector(".receipt__print") || rc, NodeFilter.SHOW_TEXT);
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const d of differ) {
    const needle = d.find;
    const re = new RegExp(`(?<![\\w.])${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w]|\\.\\d)`);
    for (const node of nodes) {
      if (!node.parentNode || node.parentNode.closest?.(".cc-pen")) continue;
      const from = used.get(node) || 0;
      const m = re.exec(node.data.slice(from));
      if (!m) continue;
      const at = from + m.index;
      const mid = node.splitText(at); const rest = mid.splitText(needle.length);
      const pen = h("mark", { class: "cc-pen", title: `${d.where}: card ${d.card ?? "does not carry it"}` });
      mid.replaceWith(pen); pen.append(mid);
      nodes.splice(nodes.indexOf(node) + 1, 0, rest);
      break;
    }
  }
}
