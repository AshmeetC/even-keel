// LAB CHAPTER: SIGNED RECEIPTS. Every result in the app has a signed evidence card (data/cards.json). This chapter checks
// every signature in this browser when it mounts (js/sb/cards.js, Ed25519 in WebCrypto, the team's key id pinned from
// state.thresholds.cards_key_id) and prints the outcome on each receipt. Then the pitch moment: "Edit this receipt"
// changes one digit of the result on screen, the card is checked again at once and voids itself; restoring the digit
// restores it. Nothing here is typed in: counts, values, key id and timings all come from the files or from this browser.
//
// Contract (js/screens/lab/ext.js):  render(section, cardsDoc, ctx) -> cleanup
// Stand-alone:                       mount(el, ctx) -> cleanup        (fetches data/cards.json itself)
// URL state: ?card=<card_id> (the card laid out in full)  ?tamper=1 (that receipt with one digit edited: voided)
//            ?verify=unsupported (rehearse a browser without Ed25519; shown as Simulated)
import { h } from "../../../ui/dom.js";
import { fmt } from "../../../ui/format.js";
import { reveal } from "../../../ui/reveal.js";
import { motion } from "../../../ui/motion.js";
import { plainMetric } from "../../../ui/receipt.js";
import { verify_all, verify_card, import_public_key, CANNOT_VERIFY } from "../../../sb/cards.js";

const asset = p => new URL(`../../../../${p}`, import.meta.url).href;
const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const SPLIT_ORDER = { final: 0, validation: 1, development: 2 };
const SPLIT_LABEL = { final: "Final test", validation: "Validation, the selection split", development: "Development data" };
const SPLIT_SHORT = { final: "Final", validation: "Selection split", development: "Development" };

/** Load the chapter stylesheet once (the Lab screen only loads css/screens/lab.css). */
export function ensureChapterCss() {
  const href = asset("css/screens/lab-chapters.css");
  if (![...document.styleSheets].some(s => s.href === href) && !document.querySelector(`link[data-lab-chapters]`)) {
    document.head.append(h("link", { rel: "stylesheet", href, dataset: { labChapters: "" } }));
  }
}

async function getJSON(p) {
  const r = await fetch(asset(p), { cache: "no-store" });
  if (!r.ok) throw new Error(`${p}: ${r.status}`);
  return r.json();
}

export function mount(el, ctx) {
  let stop = null, alive = true;
  getJSON("data/cards.json").then(doc => { if (alive) stop = render(el, doc, ctx); }).catch(err => {
    console.error(err);
    if (alive) el.replaceChildren(h("p", { class: "lc-none" }, "The signed cards could not be loaded, so nothing on this page is shown as verified."));
  });
  return () => { alive = false; if (stop) stop(); };
}

/* ---------------- helpers that read the cards ---------------- */
const registeredOf = card => (card.metrics || []).find(m => m.primary) || (card.metrics || [])[0] || null;
// the bench leads with the result the rest of the app leads with (Breathe uses 30 s windows; Breathe and the Lab wall lead with
// the slow-breathing error); the pre-registered primary stays on the slip, named as such, one line below
const HEADLINE = { "pacer-check": "sensitivity_w30", "breathing-rate-no-fitted-parameters": "mae_slow (breaths/min, reference <= 9)" };
const primaryOf = card => (card.metrics || []).find(m => m.label === HEADLINE[card.feature_id]) || registeredOf(card);
const decimalsFor = v => (Math.abs(v) >= 10 ? 1 : Math.abs(v) > 0 && Math.abs(v) < 0.01 ? 4 : 3);
const pretty = s => plainMetric(String(s || ""));          // the same plain names as every receipt (js/ui/receipt.js)

/** candidates that a protocol amendment added as finalists, read from the cards' own provenance notes */
function amendedFinalists(cards) {
  const out = new Set();
  for (const c of cards) {
    const m = JSON.stringify(c.provenance || {}).match(/Finalists: add[^()]*\(([^)]*)\)/);
    if (m) for (const t of m[1].split(/,\s*/)) if (t.trim()) out.add(t.trim());
  }
  return out;
}
function noteFor(card, amended) {
  if (card.kind === "negative_result") return card.statement || null;
  if (card.split === "final" && card.track === "rhythm") return "Fewer than 5 wearers set the threshold.";
  if (card.split === "final" && card.track === "breath" && [...amended].some(t => card.candidate_id.endsWith(t))) return "Added as a finalist by an amendment made after validation, before any final run.";
  if (card.split === "validation") return "Selection split: this method was picked here from several tried, so results on new people are usually lower. Read the final test first.";
  return null;
}
/** feature groups in file order; inside each, one block per method with its final card first */
function grouped(cards) {
  const feats = new Map();
  for (const c of cards) {
    if (!feats.has(c.feature_id)) feats.set(c.feature_id, { name: c.feature, kind: c.kind, methods: new Map() });
    const g = feats.get(c.feature_id);
    if (!g.methods.has(c.candidate_id)) g.methods.set(c.candidate_id, []);
    g.methods.get(c.candidate_id).push(c);
  }
  for (const g of feats.values()) for (const list of g.methods.values()) list.sort((a, b) => (SPLIT_ORDER[a.split] ?? 9) - (SPLIT_ORDER[b.split] ?? 9));
  return [...feats.values()];
}

/* ---------------- the chapter ---------------- */
export function render(section, doc, ctx) {
  ensureChapterCss();
  const off = [];
  const cards = Array.isArray(doc && doc.cards) ? doc.cards : [];
  const q = ctx.query || {};
  const pinned = ctx.state && ctx.state.thresholds ? ctx.state.thresholds.cards_key_id : null;
  const simulateNoCrypto = q.verify === "unsupported";
  const opts = { expected_key_id: pinned, ...(simulateNoCrypto ? { crypto: null } : {}) };
  const amended = amendedFinalists(cards);
  section.classList.add("lc-cards");

  if (!cards.length) {
    section.replaceChildren(h("h2", {}, "Signed receipts"), h("p", { class: "section__lede" }, "No signed cards are on file, so no result is shown as verified."));
    return () => {};
  }

  // the card laid out in full: ?card=<id>, else the first final result of a feature
  const pick = id => cards.find(c => c.card_id === id);
  let bench = pick(q.card) || cards.find(c => c.split === "final" && c.kind === "feature") || cards[0];

  const st = { report: null, key: null, phase: "checking", voided: false, editMs: null, edited: null, digits: null };

  /* ----- head: the count ----- */
  const countN = h("span", { class: "num lc-count__n" }, "0");
  const countOf = h("span", { class: "lc-count__of" }, `of ${fmt.int(cards.length)}`);
  const countSay = h("p", { class: "lc-count__say" }, "Checking every signature in this browser");
  const countKey = h("p", { class: "lc-count__key" }, pinned ? `Key ${pinned}, pinned` : "No key id pinned");
  const simChip = simulateNoCrypto ? h("span", { class: "chip chip--sim" }, "Simulated: no Ed25519 here") : null;
  const count = h("div", { class: "lc-count", "aria-live": "polite" }, h("p", { class: "lc-count__line" }, countN, countOf), countSay, h("div", { class: "lc-count__meta" }, countKey, simChip));
  const proves = h("p", { class: "lc-proves" },
    h("b", {}, "What a signature proves: "),
    `that a card's numbers are exactly what the team's key${pinned ? ` (${pinned})` : ""} signed from the research record. It is the team's own receipt that nothing was edited after signing, not an outside audit, and it does not show that a result is right.`);

  /* ----- the bench: one receipt at poster scale ----- */
  const benchHost = h("div", { class: "lc-bench__host" });
  const editBtn = h("button", { class: "btn lc-edit", type: "button" }, "Edit this receipt");
  const outcome = h("p", { class: "lc-outcome", role: "status", "aria-live": "polite" });
  const bench_ = h("div", { class: "lc-bench" }, benchHost);
  const hint = h("p", { class: "lc-bench__hint" }, "Or tap any digit of the result. The card is checked again on every change.");
  const ctl = h("div", { class: "lc-bench__ctl" }, editBtn, hint);

  /* ----- the roll: every card, its split, its stamp ----- */
  const rows = new Map();
  let rowIndex = 0;
  const roll = h("div", { class: "lc-roll" }, h("div", { class: "lc-roll__paper" },
    h("p", { class: "lc-roll__head" }, h("b", {}, "Even Keel"), h("span", {}, "signed cards")),
    h("p", { class: "lc-roll__meta" }, doc.manifest && doc.manifest.minted_at ? `Signed ${String(doc.manifest.minted_at).slice(0, 16).replace("T", " ")} UTC. Checked here, now.` : "Checked here, now."),
    grouped(cards).map(g => h("section", { class: "lc-roll__feat", dataset: { kind: g.kind } },
      h("h3", {}, g.name, g.kind === "negative_result" ? h("span", { class: "lc-roll__neg" }, "stopped") : null),
      [...g.methods.values()].map(list => h("ul", { class: "lc-roll__method", "aria-label": `Method ${list[0].candidate_id}` }, g.methods.size > 1 ? h("li", { class: "lc-roll__mid", "aria-hidden": "true" }, list[0].candidate_id.replace(/^[a-z]+-r\d+-/, "")) : null, list.map(c => {
        const m = primaryOf(c);
        const mark = h("span", { class: "lc-mini", dataset: { state: "checking" }, style: { "--i": rowIndex++ } }, "Checking");
        const btn = h("button", { class: "lc-roll__row", type: "button", dataset: { split: c.split }, "aria-pressed": "false",
          onclick: () => { setBench(c); if (window.matchMedia("(max-width: 1023px)").matches) bench_.scrollIntoView({ block: "start", behavior: motion.reduced ? "instant" : "smooth" }); } },
          h("span", { class: "lc-roll__split" }, SPLIT_SHORT[c.split] || c.split),
          h("span", { class: "lc-roll__val" }, m ? fmt.num(m.value, decimalsFor(m.value)) : "—"),
          mark);
        rows.set(c.card_id, { btn, mark });
        return h("li", {}, btn);
      }))))),
    gaps(doc.manifest),
    h("p", { class: "lc-roll__manifest" }),
    h("p", { class: "lc-roll__foot" }, "Tap a line to lay that card out in full.")));
  const manifestLine = roll.querySelector(".lc-roll__manifest");

  const head = h("div", { class: "lc-head" },
    h("h2", {}, "Signed receipts"),
    h("div", { class: "lc-head__side" }, proves));

  section.replaceChildren(head, h("div", { class: "lc-cards__grid" }, bench_, h("div", { class: "lc-side" }, count, ctl, outcome, roll)));
  off.push(reveal(head, { threshold: 0.3 }));
  off.push(reveal(roll, { threshold: 0.05 }));

  /* ----- draw the bench receipt ----- */
  function stampFor(state) {
    if (state === "valid") return h("span", { class: "lc-check", dataset: { state } }, h("b", {}, "Signature checks out"), h("small", {}, `key ${st.report.key_id}`));
    if (state === "unsupported") return h("span", { class: "lc-check", dataset: { state } }, h("b", {}, "Cannot verify in this browser"), h("small", {}, window.isSecureContext ? "shown as unverified" : "needs https or localhost; shown as unverified"));
    if (state === "checking") return h("span", { class: "lc-check", dataset: { state } }, h("b", {}, "Checking signature"));
    return h("span", { class: "lc-check", dataset: { state: "invalid" } }, h("b", {}, "Signature does not match"), h("small", {}, st.report && st.report.key_id ? `key ${st.report.key_id}` : ""));
  }

  function drawBench() {
    const c = bench, m = primaryOf(c);
    const r = st.report ? st.report.by_id[c.card_id] : null;
    const base = st.phase === "checking" ? "checking" : r ? r.status : "invalid";
    const shown = st.edited ? primaryOf(st.edited).value : m ? m.value : null;
    const d = m ? decimalsFor(m.value) : 3;
    // the numeral, one button per digit
    const text = has(shown) ? fmt.num(shown, d) : "—";
    const orig = m ? fmt.num(m.value, d) : "";
    const canEdit = base === "valid" && m;
    const digitEls = [...text].map((ch, i) => {
      if (!/\d/.test(ch) || !canEdit) return h("span", { class: "lc-digit is-fixed" }, ch);
      const changed = orig[i] !== ch;
      return h("button", { class: "lc-digit" + (changed ? " is-changed" : ""), type: "button", dataset: { i: String(i) },
        "aria-label": `Digit ${i + 1} of the result, now ${ch}${changed ? `, edited from ${orig[i]}` : ""}. Press to change it.`,
        onclick: () => bump(i, 1), onkeydown: e => { if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); bump(i, e.key === "ArrowUp" ? 1 : -1); } } }, ch);
    });
    const others = (c.metrics || []).filter(x => x !== m);
    const note = noteFor(c, amended);
    const sig = c.signature && c.signature.value ? String(c.signature.value) : "";
    const slip = h("article", { class: "lc-slip", dataset: { state: st.voided ? "void" : base, split: c.split }, "aria-label": `Signed card: ${c.feature}, ${SPLIT_LABEL[c.split] || c.split}` },
      h("div", { class: "lc-slip__paper" },
        h("header", { class: "lc-slip__top" }, h("b", {}, "Even Keel"), h("span", {}, "signed card")),
        h("p", { class: "lc-slip__split", dataset: { split: c.split } }, SPLIT_LABEL[c.split] || c.split),
        h("h3", {}, c.feature),
        h("p", { class: "lc-slip__meta" }, `Method ${c.candidate_id}`, h("br"), `Scored ${String(c.evaluated_at || "").slice(0, 16).replace("T", " ")} UTC`),
        h("hr", { class: "lc-slip__cut" }),
        m ? h("div", { class: "lc-result" },
          h("p", { class: "lc-result__k" }, pretty(m.label)),
          h("p", { class: "num lc-result__v", role: "group", "aria-label": `Result ${text}` }, digitEls),
          // the whole trick in one line, readable from the back of the room
          st.voided && orig !== text ? h("p", { class: "lc-tamper" },
            h("span", {}, "Signed ", h("s", {}, orig)), h("span", { "aria-hidden": "true" }, " · "),
            h("span", {}, "You made it ", h("b", {}, text)), h("span", { "aria-hidden": "true" }, " · "),
            h("span", {}, "Signature fails")) : null,
          h("p", { class: "lc-result__iv" }, `95% interval ${fmt.num(m.ci95[0], d)} to ${fmt.num(m.ci95[1], d)}`, h("br"), `${fmt.plural(m.n_people, "person", "people")}${m.direction ? `, ${m.direction === "max" ? "higher" : "lower"} is better` : ""}`)) : null,
        others.length ? h("dl", { class: "lc-slip__rows" }, others.map(x => h("div", {}, h("dt", {}, pretty(x.label), x === registeredOf(c) && x !== m ? " (pre-registered primary)" : ""), h("dd", {}, fmt.interval(x.value, x.ci95[0], x.ci95[1], decimalsFor(x.value)))))) : null,
        note ? h("p", { class: "lc-slip__note" }, note) : null,
        h("hr", { class: "lc-slip__cut" }),
        h("p", { class: "lc-slip__sig" }, `Ed25519 ${sig.slice(0, 22)}…`),
        h("div", { class: "lc-slip__stamp" }, stampFor(st.voided ? "invalid" : base)),
        h("p", { class: "lc-slip__badge" }, base === "valid" && !st.voided ? "Signed by the team's key; matches the research registry record." : base === "unsupported" ? CANNOT_VERIFY + "." : ""),
        // inside the paper (the paper's mask makes it its own layer): the stamp multiplies over the digits, and the
        // tamper strip can sit above it
        h("span", { class: "lc-void", "aria-hidden": "true" }, "Void")));
    benchHost.replaceChildren(slip);
    for (const [id, row] of rows) row.btn.setAttribute("aria-pressed", String(id === c.card_id));
    editBtn.hidden = !m;
    editBtn.disabled = base !== "valid";
    hint.hidden = base !== "valid";
    editBtn.textContent = st.voided ? "Restore the digit" : "Edit this receipt";
    editBtn.classList.toggle("is-restore", st.voided);
    return slip;
  }

  function drawOutcome() {
    const r = st.report;
    if (st.phase === "checking") { outcome.textContent = "Checking the signature in this browser."; return; }
    if (r.status === "unsupported") { outcome.textContent = `${r.reason}`; return; }
    const ms = st.editMs !== null ? ` Checked again in ${fmt.num(st.editMs, st.editMs < 10 ? 1 : 0)} ms.` : "";
    if (st.voided) outcome.textContent = `Void. Changing even one digit breaks the signature, so the card shows it was altered after signing. Tap "Restore the digit" to put it back.${ms}`;
    else if (r.by_id[bench.card_id] && r.by_id[bench.card_id].status === "valid") outcome.textContent = `Signature checks out against key ${r.key_id}.${ms}`;
    else outcome.textContent = r.by_id[bench.card_id] ? r.by_id[bench.card_id].reason : "This card was not checked.";
  }

  function drawCount() {
    const r = st.report;
    if (!r) return;
    for (const [id, row] of rows) {
      const res = r.by_id[id];
      let state = res ? res.status : "invalid";
      if (id === bench.card_id && st.voided) state = "void";
      row.mark.dataset.state = state;
      row.mark.textContent = state === "valid" ? "Signature checks out" : state === "unsupported" ? "Cannot verify here" : state === "void" ? "Void" : "Does not match";
      row.mark.title = state === "valid" ? `Signed by the team's key ${r.key_id}; matches the research registry record.` : res ? res.reason : "";
      row.btn.setAttribute("aria-label", `${bench === null ? "" : ""}${row.btn.querySelector(".lc-roll__split").textContent}, ${row.btn.querySelector(".lc-roll__val").textContent}: ${row.mark.textContent}. Lays this card out in full.`);
    }
    section.dataset.state = r.status === "unsupported" ? "unsupported" : st.voided ? "void" : r.status;
    if (r.status === "unsupported") {
      countN.textContent = "0";
      countSay.textContent = window.isSecureContext ? "Cannot verify in this browser, so no receipt is shown as verified" : "Cannot verify over plain http from another device: the check needs https or localhost. This is the connection, not a bad signature; nothing is shown as verified";
      manifestLine.textContent = `Manifest: ${CANNOT_VERIFY}.`;
      return;
    }
    const n = r.valid - (st.voided && r.by_id[bench.card_id] && r.by_id[bench.card_id].ok ? 1 : 0);
    countN.textContent = fmt.int(n);
    countSay.textContent = n === cards.length ? "signatures check out in this browser" : n === 1 ? "signature checks out in this browser" : "signatures check out in this browser";
    countKey.textContent = `Key ${r.key_id || "unknown"}, pinned${pinned && r.key_id === pinned ? " and matched" : ""}`;
    manifestLine.textContent = r.manifest && r.manifest.status === "valid" ? `Manifest signed and matched: ${r.manifest.reason}.` : `Manifest: ${r.manifest ? r.manifest.reason : "not checked"}.`;
  }

  /* ----- the edit ----- */
  async function recheck(edited) {
    const t0 = performance.now();
    const res = await verify_card(edited, st.key || {}, opts);
    st.editMs = performance.now() - t0;
    return res;
  }
  async function applyValue(newValue) {
    const m = primaryOf(bench);
    if (!m || st.phase !== "ready") return;
    const restoring = newValue === m.value;
    let res;
    if (restoring) {
      st.edited = null;
      res = await recheck(bench);
    } else {
      const ed = structuredClone(bench);
      primaryOf(ed).value = newValue;
      st.edited = ed;
      res = await recheck(ed);
    }
    const was = st.voided;
    st.voided = res.status === "invalid";
    ctx.setQuery && ctx.setQuery({ tamper: st.edited ? "1" : null });
    const slip = drawBench(); drawCount(); drawOutcome();
    if (st.voided && !was) slip.classList.add("is-landing");
    if (!st.voided && was) slip.classList.add("is-restoring");
    const focusDigit = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains("lc-digit");
    return focusDigit;
  }
  function placeOf(text, i) {
    const dot = text.indexOf(".");
    const intEnd = dot < 0 ? text.length : dot;
    return i < intEnd ? 10 ** (intEnd - 1 - i) : 10 ** -(i - dot);
  }
  async function bump(i, dir) {
    const m = primaryOf(bench); if (!m) return;
    const d = decimalsFor(m.value);
    const cur = st.edited ? primaryOf(st.edited).value : m.value;
    const text = fmt.num(cur, d), od = Number(text[i]);
    const nd = (od + dir + 10) % 10;
    const origText = fmt.num(m.value, d);
    // back to the signed digit everywhere: restore the exact signed value, not a float that merely rounds the same
    let next = cur + (nd - od) * placeOf(text, i);
    if (fmt.num(next, d) === origText) next = m.value;
    await applyValue(next);
    const again = benchHost.querySelector(`.lc-digit[data-i="${i}"]`);
    if (again) again.focus({ preventScroll: true });
  }
  function defaultEdit() {
    const m = primaryOf(bench); if (!m) return;
    const d = decimalsFor(m.value), text = fmt.num(m.value, d);
    return bump(text.length - 1, 1);
  }
  editBtn.addEventListener("click", () => { if (st.voided || st.edited) applyValue(primaryOf(bench).value); else defaultEdit(); });

  function setBench(c) {
    bench = c; st.edited = null; st.voided = false; st.editMs = null;
    ctx.setQuery && ctx.setQuery({ card: c.card_id, tamper: null });
    drawBench(); drawCount(); drawOutcome();
  }

  drawBench(); drawOutcome();

  /* ----- verify everything, now ----- */
  let alive = true;
  (async () => {
    let keyFile = null;
    try { keyFile = await getJSON("data/cards_public_key.json"); } catch (err) { console.error(err); }
    const t0 = performance.now();
    const [report, key] = await Promise.all([verify_all(doc, keyFile, opts), import_public_key(keyFile, opts)]);
    const took = performance.now() - t0;
    if (!alive) return;
    st.report = report; st.key = key.status === "ok" ? key : null; st.phase = "ready";
    if (report.status === "unsupported") st.phase = "unsupported";
    drawBench(); drawCount(); drawOutcome();
    if (report.status !== "unsupported") outcome.textContent += ` All ${fmt.int(report.total)} checked in ${fmt.num(took, took < 10 ? 1 : 0)} ms.`;
    roll.classList.add("is-checked");
    if (q.tamper === "1" && st.phase === "ready" && report.by_id[bench.card_id] && report.by_id[bench.card_id].ok) await defaultEdit();
  })().catch(err => console.error(err));

  off.push(() => { alive = false; });
  return () => off.forEach(fn => { try { fn(); } catch (err) { console.error(err); } });
}

function gaps(manifest) {
  if (!manifest) return null;
  const pend = manifest.pending || [], none = manifest.not_carded || [];
  if (!pend.length && !none.length) return null;
  return h("section", { class: "lc-roll__gaps" },
    h("h3", {}, "Not signed"),
    h("ul", {}, [
      ...pend.map(p => h("li", {}, h("b", {}, `${p.name}, ${SPLIT_SHORT[p.split] || p.split}`), h("span", {}, `As signed: ${p.reason}.`))),
      ...none.map(p => h("li", {}, h("b", {}, p.name), h("span", {}, p.reason))),
    ]));
}
