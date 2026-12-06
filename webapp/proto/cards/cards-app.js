// Signed Evidence Cards wall & self-voiding tamper workbench.
// Verifies all 21 cards + signed manifest in the browser via ./lib/cards.js with pinned key id.
import {
  verify_all,
  verify_card,
  import_public_key,
  canonical,
  CANNOT_VERIFY,
  BROWSER_SUPPORT,
} from "./lib/cards.js";
import {
  slamVoidStamp,
  liftVoidStamp,
  nudgeSingleDigit,
  findHighlightDigitRange,
  isMotionReduced,
} from "./void-motion.js";

// Key id published by the team and pinned in code so a swapped key + re-signed cards file fails.
export const PINNED_KEY_ID = "00435a6f8c8f74bb";

const LEAD_PITCH_CARD_ID = "pacer-check__pacecheck-r1-sinusoid-15070ff1__final";

// Editorial grades from webapp/js/ui/grades.js mapped by card.feature_id
const FEATURE_GRADE = {
  "pacer-check": { grade: "held", label: "Held up" },
  "breathing-rate-no-fitted-parameters": { grade: "held", label: "Held up" },
  "breathing-rate-learned-python-only": { grade: "held", label: "Held up" },
  "arousal-step-score": { grade: "weak", label: "Weak" },
  "irregular-rhythm-score": { grade: "held", label: "Held up" },
  "personal-baseline": { grade: "held", label: "Held up" },
  "nightly-what-if-for-heart-measures": { grade: "stopped", label: "Stopped" },
  "night-breathing-events-screen": { grade: "stopped", label: "Stopped" },
};

// Short aliases matching webapp/js/ui/receipt.js keys -> lead card_id (final leads where present)
const CARD_ALIASES = {
  "pacer": "pacer-check__pacecheck-r1-sinusoid-15070ff1__final",
  "pacer-check": "pacer-check__pacecheck-r1-sinusoid-15070ff1__final",
  "breath": "breathing-rate-no-fitted-parameters__breath-r1-ar-counting-7b825e28__final",
  "breathing-rate-no-fitted-parameters": "breathing-rate-no-fitted-parameters__breath-r1-ar-counting-7b825e28__final",
  "breath-learned": "breathing-rate-learned-python-only__breath-r1-ppg-fusion-bb9fb86f__final",
  "breathing-rate-learned-python-only": "breathing-rate-learned-python-only__breath-r1-ppg-fusion-bb9fb86f__final",
  "arousal": "arousal-step-score__arousal-r1-temporal-4a4f2a70__final",
  "arousal-step-score": "arousal-step-score__arousal-r1-temporal-4a4f2a70__final",
  "rhythm": "irregular-rhythm-score__rhythm-r1-learned-band-negatives-6f545131__final",
  "irregular-rhythm-score": "irregular-rhythm-score__rhythm-r1-learned-band-negatives-6f545131__final",
  "baseline": "personal-baseline__twin-r1-simplest-2b9e4c3b__val",
  "personal-baseline": "personal-baseline__twin-r1-simplest-2b9e4c3b__val",
  "neg-heart-whatif": "nightly-what-if-for-heart-measures__twin-r1-simplest-2b9e4c3b__val",
  "neg-night-breathing": "night-breathing-events-screen__nightbreath-baseline-simple-a1b809f4__dev",
};

// Number of candidates scored per track on validation (from _feature_layer_report.json)
const TRACK_VAL_CANDIDATES = {
  pacecheck: 6,
  twin: 7,
  arousal: 10,
  rhythm: 12,
  breath: 14,
};

// DOM helper
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, String(v));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const fmt3 = v => (typeof v === "number" && Number.isFinite(v) ? v.toFixed(3).replace("-", "\u2212") : String(v));
const fmtInterval = m =>
  Array.isArray(m.ci95) ? `${fmt3(m.value)} [${fmt3(m.ci95[0])}, ${fmt3(m.ci95[1])}]` : fmt3(m.value);
const shortHash = s => (s ? String(s).slice(0, 12) : "n/a");
const deepClone = obj => JSON.parse(JSON.stringify(obj));

function prettyMetric(label) {
  return String(label || "").replace(/_/g, " ");
}

function barcodeEl(seed) {
  const stops = [];
  let x = 0;
  for (const ch of String(seed || "evenkeel")) {
    const c = ch.charCodeAt(0);
    const bar = (c % 3) + 1;
    const gap = ((c >> 2) % 3) + 1;
    stops.push(`#000 ${x}px ${x + bar}px`, `#0000 ${x + bar}px ${x + bar + gap}px`);
    x += bar + gap;
  }
  const m = `linear-gradient(90deg, ${stops.join(", ")}) 0 0 / ${x}px 100% repeat-x`;
  return h("div", {
    class: "slip__barcode",
    "aria-hidden": "true",
    style: `-webkit-mask:${m};mask:${m}`,
  });
}

function splitLabel(split) {
  if (split === "final") return { text: "Final test", cls: "split-tag--final" };
  if (split === "validation") return { text: "Validation \u00b7 selection split", cls: "split-tag--validation" };
  return { text: "Open development split", cls: "split-tag--development" };
}

function peopleLine(m) {
  const parts = [];
  if (typeof m.n_people === "number") {
    parts.push(`${m.n_people} unseen ${m.n_people === 1 ? "person" : "people"}`);
  }
  const c = m.counts || {};
  if (typeof c.n_nights === "number") parts.push(`${c.n_nights} nights`);
  else if (typeof c.n_bursts === "number") parts.push(`${c.n_bursts.toLocaleString("en-US")} bursts`);
  else if (typeof c.n_bursts_slow === "number") parts.push(`${c.n_bursts_slow.toLocaleString("en-US")} bursts`);
  else if (typeof c.trials === "number") parts.push(`${c.trials} trials`);
  else if (typeof c.n_severe === "number" && typeof c.n_clear === "number") {
    parts.push(`${c.n_severe} severe vs ${c.n_clear} clear`);
  }
  return parts.join(", ");
}

// Per-card honesty notes required by _feature_layer_report.json ("cards" independent check)
function honestyNotesForCard(card) {
  const notes = [];
  if (card.split === "validation" && card.kind === "feature") {
    const nCand = TRACK_VAL_CANDIDATES[card.track];
    if (card.feature_id === "personal-baseline") {
      notes.push("Validation (selection split) only. Final test is pending in the signed manifest.");
    } else if (nCand) {
      notes.push(`Selection split: ${nCand} candidates were scored on validation in this track, so validation numbers flatter. See the final test receipt for held-out performance.`);
    }
  }
  if (card.card_id === "pacer-check__pacecheck-r1-sinusoid-15070ff1__final") {
    notes.push("The safe wording below quotes the validation level (~9 of 10, ~5%). This final card's own numbers are 0.863 [0.728, 0.987] sensitivity (30 s) and 0.027 [0.010, 0.066] wrong-rate flags on 8 unseen people.");
  }
  if (
    card.split === "final"
    && (card.candidate_id === "breath-r1-ar-counting-7b825e28"
      || card.candidate_id === "breath-r1-spectral-harmonic-a9df5da9")
  ) {
    notes.push("Added as a finalist by a protocol amendment made after validation, before any final run.");
  }
  if (card.split === "final" && card.track === "rhythm") {
    const hasUnder5 = (card.metrics || []).some(m => m.counts && m.counts.n_band_people < 5);
    if (hasUnder5) {
      notes.push("Fewer than 5 band wearers set the final-split threshold; no real band AF case has been seen.");
    }
  }
  if (card.feature_id === "night-breathing-events-screen") {
    notes.push("Stopped by the 0.65 go/no-go rule on 30 people (0.577 [0.350, 0.806]); this is not proof the screen cannot work. The ledger has no protocol freeze event for this track.");
  }
  if (card.split === "validation" && card.provenance?.protocol?.matches_file_now === false && card.provenance.protocol.note) {
    notes.push(card.provenance.protocol.note);
  }
  return notes;
}

// Application state
const S = {
  doc: null,
  pubKey: null,
  importedKey: null,
  cryptoOpts: {},
  simUnsupported: false,
  report: null,
  initialVerifyMs: 0,
  originalCards: [],
  workingCards: [],
  cardReports: new Map(),      // card_id -> verify_card() result
  cardVerifyMs: new Map(),     // card_id -> last verification duration in ms
  cardRawEdits: new Map(),     // card_id -> Map("mIdx:field" -> raw string typed)
  filter: "all",               // "all" | "final" | "validation" | "stopped"
  openCardId: null,
  editMode: false,
  wallNodes: new Map(),        // card_id -> { wrap, slip }
};

function findCardIndex(idOrAlias) {
  if (!idOrAlias) return -1;
  const resolved = CARD_ALIASES[idOrAlias] || idOrAlias;
  let idx = S.originalCards.findIndex(c => c.card_id === resolved);
  if (idx >= 0) return idx;
  // Also allow matching by feature_id -> prefer final over validation
  const matches = S.originalCards
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.feature_id === idOrAlias);
  if (matches.length) {
    const fin = matches.find(m => m.c.split === "final");
    return (fin || matches[0]).i;
  }
  return -1;
}

function findPairedSplitCard(card) {
  if (!card) return null;
  const want = card.split === "final" ? "validation" : card.split === "validation" ? "final" : null;
  if (!want) return null;
  return S.originalCards.find(
    c => c.feature_id === card.feature_id && c.candidate_id === card.candidate_id && c.split === want
  ) || null;
}

function isCardModified(cardId) {
  const idx = findCardIndex(cardId);
  if (idx < 0) return false;
  return canonical(S.workingCards[idx]) !== canonical(S.originalCards[idx]);
}

function primaryMetricIndex(card) {
  const idx = (card.metrics || []).findIndex(m => m.primary);
  return idx >= 0 ? idx : 0;
}

// Re-verify one working card with real WebCrypto Ed25519 via lib/cards.js and measure latency
async function reverifyCard(cardId) {
  const idx = findCardIndex(cardId);
  if (idx < 0) return null;
  const keyArg = S.importedKey && S.importedKey.status === "ok" ? S.importedKey : S.pubKey;
  const t0 = performance.now();
  const res = await verify_card(S.workingCards[idx], keyArg, {
    expected_key_id: PINNED_KEY_ID,
    ...S.cryptoOpts,
  });
  const dt = performance.now() - t0;
  S.cardReports.set(cardId, res);
  S.cardVerifyMs.set(cardId, dt);
  return { res, dt };
}

function verifyCounts() {
  let valid = 0, invalid = 0, unsupported = 0;
  for (const c of S.originalCards) {
    const st = S.cardReports.get(c.card_id)?.status;
    if (st === "valid") valid++;
    else if (st === "unsupported") unsupported++;
    else invalid++;
  }
  return { total: S.originalCards.length, valid, invalid, unsupported };
}

// ---- Verification seal element ----
function buildSigSeal(status, keyId, reason) {
  if (status === "valid") {
    return h("div", { class: "sig-seal", dataset: { verify: "valid", sigSeal: "" } },
      h("span", {}, "Signature checks out"),
      h("span", { class: "sig-seal__key" }, `key ${keyId}`));
  }
  if (status === "unsupported") {
    return h("div", { class: "sig-seal", dataset: { verify: "unsupported", sigSeal: "" } },
      h("span", {}, CANNOT_VERIFY),
      h("span", { class: "sig-seal__key" }, "unverified"));
  }
  return h("div", { class: "sig-seal", dataset: { verify: "invalid", sigSeal: "" }, title: reason || "" },
    h("span", {}, "Signature failed"),
    h("span", { class: "sig-seal__key" }, keyId ? `not key ${keyId}` : "void"));
}

function buildVoidOverlay(small = false) {
  const cls = small ? "void-stamp void-stamp--sm" : "void-stamp";
  return h("div", { class: "void-overlay", "aria-hidden": "true" },
    h("div", { class: "void-stack" },
      h("div", { class: `${cls} void-stamp--smear`, dataset: { voidSmear: "" } },
        h("span", { class: "void-stamp__word" }, "VOID"),
        h("span", { class: "void-stamp__sub" }, "Signature failed")),
      h("div", { class: cls, dataset: { voidStamp: "" } },
        h("span", { class: "void-stamp__word" }, "VOID"),
        h("span", { class: "void-stamp__sub" }, "Signature failed"))));
}

// ---- Render a single wall till receipt ----
function buildWallSlip(cardIdx) {
  const orig = S.originalCards[cardIdx];
  const card = S.workingCards[cardIdx];
  const rep = S.cardReports.get(orig.card_id) || { status: "unsupported", reason: CANNOT_VERIFY };
  const keyId = S.report?.key_id || null;
  const grade = FEATURE_GRADE[card.feature_id] || { grade: "none", label: "Not graded" };
  const sp = splitLabel(card.split);
  const canEdit = rep.status !== "unsupported";

  const metricsEl = h("dl", { class: "slip__metrics" },
    (card.metrics || []).map((m, mi) => {
      const om = orig.metrics[mi];
      const changed = m.value !== om.value || JSON.stringify(m.ci95) !== JSON.stringify(om.ci95);
      return h("div", { class: "metric-row" },
        h("div", { class: "metric-row__head" },
          h("dt", { class: "metric-row__name" }, prettyMetric(m.label)),
          m.primary && h("span", { class: "metric-row__pri" }, "Primary")),
        h("dd", { class: "metric-row__line" },
          h("span", { class: "metric-row__who" }, peopleLine(m)),
          h("span", { class: "metric-row__val" + (changed ? " is-tampered" : "") }, fmtInterval(m))),
        changed && h("dd", { class: "metric-row__signed-orig" }, `Signed value: ${om.value}`));
    }));

  const shortNote = card.kind === "negative_result"
    ? card.statement
    : card.split === "final" && card.track === "rhythm"
      ? "Fewer than 5 band wearers set the final-split threshold. Never shown on a real band AF case."
      : card.feature_id === "personal-baseline"
        ? "Validation (selection split) only; final test pending. Resting HR and HRV skill is 0.000."
        : card.caveat;

  const slip = h("article", {
    class: "slip" + (rep.status === "invalid" || rep.status === "malformed" ? " is-void-settled" : ""),
    dataset: { cardId: card.card_id, verify: rep.status, receiptPaper: "" },
    "aria-label": `${card.feature} (${sp.text}) receipt`,
  },
    h("div", { class: "slip__top" },
      h("span", { class: "slip__brand" }, "Even Keel"),
      h("span", { class: `split-tag ${sp.cls}` }, sp.text)),
    h("div", { class: "slip__head" },
      h("h3", {}, card.feature),
      h("span", { class: "stamp", dataset: { grade: grade.grade } }, grade.label),
      h("p", { class: "slip__cand" }, card.candidate_id)),
    buildSigSeal(rep.status, keyId, rep.reason),
    h("hr", { class: "slip__cut" }),
    h("div", { class: "slip__body-dim" },
      metricsEl,
      shortNote && h("p", { class: "slip__note" }, shortNote),
      barcodeEl(card.code_sha256)),
    h("div", { class: "slip__foot" },
      h("span", { class: "slip__hash" }, `code ${shortHash(card.code_sha256)}`),
      h("div", { class: "slip__btns" },
        h("button", {
          type: "button",
          class: "btn btn--quiet btn--sm",
          onclick: () => openCard(card.card_id, { edit: false }),
        }, "Open"),
        h("button", {
          type: "button",
          class: "btn btn--sm" + (rep.status === "invalid" ? " btn--red" : ""),
          disabled: !canEdit,
          onclick: () => openCard(card.card_id, { edit: canEdit }),
        }, !canEdit ? "Unverified" : rep.status === "invalid" ? "Voided · fix" : "Edit this receipt"))),
    buildVoidOverlay(true));

  const wrap = h("div", { class: "slip-wrap", id: `card-${card.card_id}` }, slip);
  S.wallNodes.set(card.card_id, { wrap, slip });
  return wrap;
}

function refreshWallCard(cardId, { animateVoid = false } = {}) {
  const idx = findCardIndex(cardId);
  const existing = S.wallNodes.get(cardId);
  if (idx < 0 || !existing) return;
  const freshWrap = buildWallSlip(idx);
  existing.wrap.replaceWith(freshWrap);
  if (animateVoid) {
    const rep = S.cardReports.get(cardId);
    if (rep && (rep.status === "invalid" || rep.status === "malformed")) {
      slamVoidStamp(freshWrap.querySelector(".slip"), { restTiltDeg: 0 });
    }
  }
}

// ---- Update top poster tally & banners ----
function updateHeaderStatus() {
  const { total, valid, invalid, unsupported } = verifyCounts();
  const keyId = S.report?.key_id;
  const manifestStatus = S.report?.manifest?.status;
  const block = document.getElementById("verifyBlock");
  const numEl = document.getElementById("verifyNum");
  const statusEl = document.getElementById("verifyStatus");
  const metaEl = document.getElementById("verifyMeta");
  const barKey = document.getElementById("barKey");
  const notice = document.getElementById("wallNotice");
  const filterNote = document.getElementById("filterNote");
  const heroLede = document.getElementById("heroLede");
  const heroActions = document.getElementById("heroActions");

  if (unsupported > 0 || S.report?.status === "unsupported") {
    block.dataset.state = "unsupported";
    numEl.textContent = `0 / ${total}`;
    statusEl.textContent = CANNOT_VERIFY;
    metaEl.replaceChildren(
      h("span", {}, "Needs WebCrypto Ed25519 (https or localhost)"),
      S.simUnsupported ? h("span", { class: "chip chip--sim" }, "Simulated") : null);
    barKey.replaceChildren("Pinned key ", h("b", {}, PINNED_KEY_ID), " · unverified");
    if (filterNote) filterNote.textContent = "Unverified in this browser · WebCrypto Ed25519 required";
    if (heroLede) {
      heroLede.replaceChildren(
        "Every tested result has a signed till receipt, and ",
        h("b", {}, "final-split results lead"),
        " wherever a feature has them. This browser cannot run WebCrypto Ed25519 verification, so all 21 receipts are shown unverified.");
    }
    if (heroActions) heroActions.hidden = true;
    notice.hidden = false;
    notice.dataset.tone = "unsupported";
    notice.replaceChildren(
      h("div", { class: "wall-notice__copy" },
        S.simUnsupported && h("span", { class: "chip chip--sim" }, "Simulated"),
        h("b", {}, CANNOT_VERIFY + "."),
        h("span", {}, S.report?.reason || BROWSER_SUPPORT)),
      S.simUnsupported && h("button", {
        type: "button",
        class: "btn btn--sm",
        onclick: () => {
          const u = new URL(location.href);
          u.searchParams.delete("sim");
          location.href = u.toString();
        },
      }, "Run real verification"));
    return;
  }

  if (heroActions) heroActions.hidden = false;

  if (invalid > 0 || manifestStatus !== "valid") {
    block.dataset.state = "invalid";
    numEl.textContent = `${valid} / ${total}`;
    statusEl.textContent = `${invalid} receipt${invalid === 1 ? "" : "s"} voided`;
    metaEl.replaceChildren("Pinned key ", h("b", {}, keyId || PINNED_KEY_ID), " · Ed25519 failed on edited card");
    barKey.replaceChildren("Key ", h("b", {}, keyId || PINNED_KEY_ID));
    if (filterNote) filterNote.textContent = `${invalid} edited receipt failed verification · key ${keyId || PINNED_KEY_ID}`;
    notice.hidden = false;
    notice.dataset.tone = "void";
    notice.replaceChildren(
      h("div", { class: "wall-notice__copy" },
        h("b", {}, `${invalid} receipt${invalid === 1 ? "" : "s"} failed signature verification.`),
        h("span", {}, "Edited in memory after signing. Restore the original digits to re-verify.")),
      h("button", {
        type: "button",
        class: "btn btn--yellow btn--sm",
        onclick: () => restoreAllCards(),
      }, "Restore all receipts"));
    return;
  }

  block.dataset.state = "valid";
  numEl.textContent = `${valid} / ${total}`;
  statusEl.textContent = "All signatures check out";
  const msStr = `${S.initialVerifyMs.toFixed(0)}\u00a0ms`;
  metaEl.replaceChildren(
    h("span", {}, "Key ", h("b", {}, keyId)),
    h("span", {}, `Manifest checked in ${msStr}`));
  barKey.replaceChildren("Verified key ", h("b", {}, keyId));
  if (filterNote) filterNote.textContent = `WebCrypto Ed25519, key ${keyId}`;
  notice.hidden = true;
}

async function restoreAllCards() {
  for (let i = 0; i < S.originalCards.length; i++) {
    const id = S.originalCards[i].card_id;
    S.workingCards[i] = deepClone(S.originalCards[i]);
    S.cardRawEdits.delete(id);
    await reverifyCard(id);
    refreshWallCard(id);
  }
  updateHeaderStatus();
  if (S.openCardId) renderBench(S.openCardId);
}

// ---- Render the wall sections (Final leads, then Stopped, then Validation selection split) ----
function renderWall() {
  const host = document.getElementById("wallHost");
  host.replaceChildren();
  S.wallNodes.clear();

  const finalIdx = [];
  const stoppedIdx = [];
  const valIdx = [];

  S.originalCards.forEach((c, i) => {
    if (c.kind === "negative_result") stoppedIdx.push(i);
    else if (c.split === "final") finalIdx.push(i);
    else valIdx.push(i);
  });

  // Put Personal baseline (validation-only, final pending) first in the validation band
  valIdx.sort((a, b) => {
    const aPend = S.originalCards[a].feature_id === "personal-baseline" ? 0 : 1;
    const bPend = S.originalCards[b].feature_id === "personal-baseline" ? 0 : 1;
    return aPend - bPend || a - b;
  });

  const showFinal = S.filter === "all" || S.filter === "final";
  const showStopped = S.filter === "all" || S.filter === "stopped";
  const showVal = S.filter === "all" || S.filter === "validation";

  if (showFinal) {
    host.append(h("section", { class: "wall-section", id: "sec-final" },
      h("div", { class: "wall-section__head" },
        h("h2", {}, "One-time final test"),
        h("p", { class: "wall-section__lede" },
          "Final-split results lead wherever a feature has them. Each receipt was scored once on held-out unseen people, after candidate selection closed.")),
      h("div", { class: "receipt-wall" }, finalIdx.map(buildWallSlip))));
  }

  if (showStopped) {
    host.append(h("section", { class: "wall-section wall-section--refusal", id: "sec-stopped" },
      h("div", { class: "wall-section__head" },
        h("h2", {}, "Stopped before shipping"),
        h("p", { class: "wall-section__lede" },
          "Signed receipts for ideas that failed testing or hit their stop rule. Keeping the negative results signed is how Even Keel proves what it chose not to ship.")),
      h("div", { class: "receipt-wall" }, stoppedIdx.map(buildWallSlip))));
  }

  if (showVal) {
    host.append(h("section", { class: "wall-section wall-section--selection", id: "sec-validation" },
      h("div", { class: "wall-section__head" },
        h("h2", {}, "Validation (selection split)"),
        h("p", { class: "wall-section__lede" },
          "Six to fourteen candidates per track were compared on validation, so these numbers flatter. Personal baseline appears here alone because its final test is still pending.")),
      h("div", { class: "receipt-wall" }, valIdx.map(buildWallSlip))));
  }
}

// ---- Render signed manifest gaps (pending + not_carded) ----
function renderManifestGaps() {
  const host = document.getElementById("gapsList");
  const manifest = S.doc?.manifest;
  if (!manifest) return;

  const items = [];
  for (const p of manifest.pending || []) {
    items.push(h("div", { class: "gap-item" },
      h("div", { class: "gap-item__head" },
        h("b", {}, `${p.name} (${p.split})`),
        h("span", { class: "split-tag split-tag--validation" }, "Final pending")),
      h("p", {}, `Candidate ${p.candidate_id}: ${p.reason}.`)));
  }
  for (const nc of manifest.not_carded || []) {
    items.push(h("div", { class: "gap-item" },
      h("div", { class: "gap-item__head" },
        h("b", {}, nc.name),
        h("span", { class: "split-tag split-tag--development" }, "Not carded")),
      h("p", {}, nc.reason)));
  }
  host.replaceChildren(...items);

  const minted = document.getElementById("manifestMeta");
  if (minted) {
    minted.textContent = `Signed manifest: ${manifest.card_count} cards · minted ${manifest.minted_at} (local machine clock, not a trusted clock) · ${manifest.intended_use}`;
  }
}

// ---- Focused Receipt & Live Tamper Workbench ----
const dialog = document.getElementById("benchDialog");

function syncUrl(cardId, tampered = false) {
  const u = new URL(location.href);
  if (cardId) u.searchParams.set("card", cardId);
  else u.searchParams.delete("card");
  if (tampered) u.searchParams.set("tamper", "1");
  else u.searchParams.delete("tamper");
  history.replaceState(null, "", u.toString());
}

async function openCard(cardId, { edit = false, tamperFirst = false, focusDigit = true } = {}) {
  const idx = findCardIndex(cardId);
  if (idx < 0) return;
  const realId = S.originalCards[idx].card_id;
  S.openCardId = realId;
  const st = S.cardReports.get(realId)?.status;
  S.editMode = st === "unsupported" ? false : (edit || tamperFirst || isCardModified(realId));

  if (tamperFirst && st !== "unsupported") {
    const mi = primaryMetricIndex(S.originalCards[idx]);
    const origVal = S.originalCards[idx].metrics[mi].value;
    const nudged = nudgeSingleDigit(origVal);
    S.workingCards[idx].metrics[mi].value = nudged.num;
    if (!S.cardRawEdits.has(realId)) S.cardRawEdits.set(realId, new Map());
    S.cardRawEdits.get(realId).set(`${mi}:value`, nudged.raw);
    await reverifyCard(realId);
    refreshWallCard(realId);
    updateHeaderStatus();
  }

  renderBench(realId, { animateVoid: tamperFirst });
  if (!dialog.open) dialog.showModal();
  syncUrl(realId, isCardModified(realId));

  if (S.editMode && focusDigit && !tamperFirst) {
    queueMicrotask(() => focusPrimaryDigitInput());
  }
}

function closeBench() {
  S.openCardId = null;
  S.editMode = false;
  if (dialog.open) dialog.close();
  syncUrl(null, false);
}

function focusPrimaryDigitInput() {
  const input = dialog.querySelector('[data-primary-digit="true"]');
  if (!input) return;
  input.focus({ preventScroll: false });
  const [s, e] = findHighlightDigitRange(input.value);
  try { input.setSelectionRange(s, e); } catch {}
}

function getDiffSummary(orig, working) {
  const diffs = [];
  (orig.metrics || []).forEach((om, i) => {
    const wm = working.metrics[i];
    if (wm.value !== om.value) {
      diffs.push({ label: prettyMetric(om.label), field: "value", signed: String(om.value), current: String(wm.value) });
    }
    if (Array.isArray(om.ci95) && Array.isArray(wm.ci95)) {
      if (wm.ci95[0] !== om.ci95[0]) {
        diffs.push({ label: `${prettyMetric(om.label)} (95% lo)`, field: "ci0", signed: String(om.ci95[0]), current: String(wm.ci95[0]) });
      }
      if (wm.ci95[1] !== om.ci95[1]) {
        diffs.push({ label: `${prettyMetric(om.label)} (95% hi)`, field: "ci1", signed: String(om.ci95[1]), current: String(wm.ci95[1]) });
      }
    }
  });
  return diffs;
}

// Build a focused snippet of RFC 8785 canonical JSON highlighting the first changed character span
function buildCanonicalSnippet(orig, working) {
  const cOrig = canonical(orig);
  const cWork = canonical(working);
  if (cOrig === cWork) {
    const mIdx = cWork.indexOf('"metrics":');
    const slice = mIdx >= 0 ? cWork.slice(mIdx, mIdx + 170) : cWork.slice(0, 170);
    return h("div", { class: "canon-snip" }, `RFC 8785 signed bytes: ...${slice}...`);
  }
  let diffAt = 0;
  while (diffAt < cOrig.length && diffAt < cWork.length && cOrig[diffAt] === cWork[diffAt]) diffAt++;
  let endWork = cWork.length;
  let endOrig = cOrig.length;
  while (endWork > diffAt && endOrig > diffAt && cWork[endWork - 1] === cOrig[endOrig - 1]) {
    endWork--; endOrig--;
  }
  const winStart = Math.max(0, diffAt - 44);
  const winEnd = Math.min(cWork.length, endWork + 44);
  const before = cWork.slice(winStart, diffAt);
  const changed = cWork.slice(diffAt, Math.max(diffAt + 1, endWork));
  const after = cWork.slice(Math.max(diffAt + 1, endWork), winEnd);
  return h("div", { class: "canon-snip" },
    "RFC 8785 mismatch: ...",
    before,
    h("mark", {}, changed),
    after,
    "...");
}

function renderBench(cardId, { animateVoid = false } = {}) {
  const idx = findCardIndex(cardId);
  if (idx < 0) return;
  const orig = S.originalCards[idx];
  const card = S.workingCards[idx];
  const rep = S.cardReports.get(cardId) || { status: "unsupported", reason: CANNOT_VERIFY };
  const verifyMs = S.cardVerifyMs.get(cardId);
  const keyId = S.report?.key_id || PINNED_KEY_ID;
  const grade = FEATURE_GRADE[card.feature_id] || { grade: "none", label: "Not graded" };
  const sp = splitLabel(card.split);
  const paired = findPairedSplitCard(card);
  const rawMap = S.cardRawEdits.get(cardId) || new Map();
  const modified = isCardModified(cardId);
  const priIdx = primaryMetricIndex(card);
  const notes = honestyNotesForCard(card);
  const canVerify = rep.status !== "unsupported";

  document.getElementById("benchTitle").textContent = `${card.feature} · ${sp.text}`;

  const stage = document.getElementById("benchStage");
  const panel = document.getElementById("benchPanel");

  // --- LEFT: Full Till Receipt ---
  const metricNodes = (card.metrics || []).map((m, mi) => {
    const om = orig.metrics[mi];
    if (!S.editMode) {
      const changed = m.value !== om.value || JSON.stringify(m.ci95) !== JSON.stringify(om.ci95);
      return h("div", { class: "metric-row" },
        h("div", { class: "metric-row__head" },
          h("dt", { class: "metric-row__name" }, prettyMetric(m.label)),
          m.primary && h("span", { class: "metric-row__pri" }, "Primary")),
        h("dd", { class: "metric-row__line" },
          h("span", { class: "metric-row__who" }, peopleLine(m)),
          h("span", { class: "metric-row__val" + (changed ? " is-tampered" : "") }, fmtInterval(m))),
        changed && h("dd", { class: "metric-row__signed-orig" }, `Signed: ${om.value}`));
    }

    // Editable receipt row: exact signed IEEE-754 value in a crisp monospace input
    const rawVal = rawMap.has(`${mi}:value`) ? rawMap.get(`${mi}:value`) : String(m.value);
    const valChanged = m.value !== om.value;
    const sameFloatDiffText = !valChanged && rawVal !== String(om.value);
    const valInputId = `edit-val-${mi}`;

    const valInput = h("input", {
      id: valInputId,
      type: "text",
      inputmode: "decimal",
      spellcheck: "false",
      autocomplete: "off",
      class: "digit-input" + (valChanged ? " is-mutated" : ""),
      value: rawVal,
      dataset: {
        metricIdx: String(mi),
        field: "value",
        primaryDigit: mi === priIdx ? "true" : "false",
      },
      "aria-label": `Edit signed value for ${prettyMetric(m.label)}`,
      oninput: e => handleDigitInput(cardId, mi, "value", e.target),
    });

    const ciAnyChanged = Array.isArray(om.ci95)
      && (m.ci95[0] !== om.ci95[0] || m.ci95[1] !== om.ci95[1]);

    const ciRow = Array.isArray(om.ci95) ? h("details", { class: "edit-ci-details", open: ciAnyChanged },
      h("summary", {}, `95% interval [${fmt3(m.ci95[0])}, ${fmt3(m.ci95[1])}] · edit bounds`),
      h("div", { class: "edit-ci-grid" },
        [0, 1].map(ciPos => {
          const key = `ci${ciPos}`;
          const rawCi = rawMap.has(`${mi}:${key}`) ? rawMap.get(`${mi}:${key}`) : String(m.ci95[ciPos]);
          const ciChanged = m.ci95[ciPos] !== om.ci95[ciPos];
          const ciId = `edit-ci-${mi}-${ciPos}`;
          return h("div", { class: "edit-ci-field" },
            h("label", { for: ciId }, ciPos === 0 ? "95% low" : "95% high"),
            h("input", {
              id: ciId,
              type: "text",
              inputmode: "decimal",
              spellcheck: "false",
              autocomplete: "off",
              class: "digit-input" + (ciChanged ? " is-mutated" : ""),
              value: rawCi,
              dataset: { metricIdx: String(mi), field: key },
              oninput: e => handleDigitInput(cardId, mi, key, e.target),
            }));
        }))) : null;

    return h("div", { class: "edit-row" + (valChanged || ciAnyChanged ? " is-changed" : ""), dataset: { editRow: String(mi) } },
      h("div", { class: "edit-row__top" },
        h("label", { class: "metric-row__name", for: valInputId }, prettyMetric(m.label)),
        m.primary && h("span", { class: "metric-row__pri" }, "Primary")),
      h("div", { class: "edit-row__inputs" },
        valInput,
        h("span", { class: "edit-row__ci-read" }, peopleLine(m))),
      h("div", { class: "edit-delta", dataset: { deltaFor: `${mi}:value` }, hidden: !valChanged },
        valChanged ? `Signed: ${om.value}  ->  Edited: ${m.value}` : ""),
      h("div", { class: "edit-same-float", dataset: { sameFloatFor: `${mi}:value` }, hidden: !sameFloatDiffText },
        sameFloatDiffText ? "Same floating-point number (RFC 8785 signs parsed values, not trailing zeros). Change a digit that changes the number." : ""),
      ciRow);
  });

  const prov = card.provenance || {};
  const provSection = h("details", { class: "prov-details" },
    h("summary", {}, "Signed provenance hashes & ledger record"),
    h("div", { class: "prov-table" },
      h("div", {}, h("b", {}, "card_id: "), card.card_id),
      h("div", {}, h("b", {}, "code_sha256: "), card.code_sha256),
      h("div", {}, h("b", {}, "protocol_sha256: "), card.protocol_sha256),
      h("div", {}, h("b", {}, "evaluated_at: "), `${card.evaluated_at} (local ledger clock, not a trusted timestamp)`),
      prov.result_file && h("div", {}, h("b", {}, "result_file: "), prov.result_file.path),
      prov.evaluation && h("div", {}, h("b", {}, "ledger: "), `evaluation #${prov.evaluation.id}, line ${prov.evaluation.ledger_line}`),
      Array.isArray(prov.code?.files) && h("div", {},
        h("b", {}, `frozen files (${prov.code.files.length}): `),
        prov.code.files.map(f => `${f.path} (${shortHash(f.sha256)})`).join(", "))));

  const receiptEl = h("article", {
    id: "benchReceipt",
    class: "slip bench-receipt"
      + (S.editMode ? " is-editing" : "")
      + (rep.status === "invalid" || rep.status === "malformed" ? " is-void-settled" : ""),
    dataset: { cardId: card.card_id, verify: rep.status, receiptPaper: "" },
  },
    h("div", { class: "slip__top" },
      h("span", { class: "slip__brand" }, "Even Keel"),
      h("span", { class: `split-tag ${sp.cls}` }, sp.text)),
    h("div", { class: "slip__head" },
      h("h2", {}, card.feature),
      h("span", { class: "stamp", dataset: { grade: grade.grade } }, grade.label),
      h("p", { class: "slip__cand" }, card.candidate_id)),
    buildSigSeal(rep.status, S.report?.key_id, rep.reason),
    h("hr", { class: "slip__cut" }),
    h("section", {},
      h("h3", {}, S.editMode ? "Signed numbers (change any digit)" : "Tested on unseen people"),
      h("dl", { class: "slip__metrics" }, metricNodes)),
    notes.length > 0 && h("div", { style: "display:grid;gap:6px;margin-top:8px" },
      notes.map(n => h("p", { class: "slip__note slip__note--warn" }, n))),
    h("hr", { class: "slip__cut" }),
    h("div", { class: "slip__body-dim" },
      card.kind === "negative_result"
        ? h("section", {}, h("h3", {}, "What we tested"), h("p", {}, card.statement))
        : [
            h("section", {}, h("h3", {}, "What it does"), h("p", {}, card.what_it_does)),
            h("hr", { class: "slip__cut" }),
            h("section", {}, h("h3", {}, "What it cannot tell you"), h("p", {}, card.caveat)),
            (card.do_not_claim || []).length > 0 && h("section", { style: "margin-top:10px" },
              h("h3", {}, "We never claim"),
              h("ul", { class: "receipt-dont" }, card.do_not_claim.map(item => h("li", {}, item)))),
            card.safe_wording && h("section", { style: "margin-top:10px" },
              h("h3", {}, "Safe wording"),
              h("p", { class: "receipt-quote" }, card.safe_wording)),
          ],
      provSection,
      barcodeEl(card.code_sha256),
      h("p", { class: "slip__note", style: "text-align:center;margin-top:4px" },
        `${card.intended_use}. Flags candidates; never diagnoses.`)),
    buildVoidOverlay(false));

  stage.replaceChildren(h("div", { class: "bench-receipt-wrap" }, receiptEl));

  // --- RIGHT: Live Verification & Tamper Workbench ---
  const diffs = getDiffSummary(orig, card);
  const statusSlab = buildStatusSlab(rep, keyId, verifyMs);

  const controlsBox = h("div", { class: "bench-controls" },
    h("div", { class: "bench-controls__row" },
      canVerify && h("button", {
        type: "button",
        class: "btn" + (S.editMode ? " btn--quiet" : ""),
        id: "toggleEditBtn",
        onclick: () => {
          S.editMode = !S.editMode;
          renderBench(cardId);
          if (S.editMode) queueMicrotask(() => focusPrimaryDigitInput());
        },
      }, S.editMode ? "Done editing" : "Edit this receipt"),
      canVerify && h("button", {
        type: "button",
        class: "btn btn--red",
        id: "nudgeDigitBtn",
        onclick: () => triggerOneDigitTamper(cardId),
      }, "Change one digit"),
      canVerify && h("button", {
        type: "button",
        class: "btn btn--yellow",
        id: "restoreCardBtn",
        disabled: !modified && !S.cardRawEdits.has(cardId),
        onclick: () => restoreOneCard(cardId),
      }, "Restore original"),
      paired && h("button", {
        type: "button",
        class: "btn btn--quiet",
        onclick: () => openCard(paired.card_id, { edit: false }),
      }, paired.split === "final" ? "Open final test" : "Compare validation split")),
    h("p", { class: "bench-controls__hint" },
      canVerify
        ? "Change any digit on the receipt, or press Change one digit, to re-run Ed25519 verification in this browser."
        : "Tamper verification requires WebCrypto Ed25519 in a secure context (https or localhost). This browser cannot verify signatures."));

  const diffBox = buildDiffBox(orig, card, diffs, canVerify);

  const limitBox = h("div", { class: "bench-limit" },
    h("b", {}, "What this signature proves and does not prove. "),
    "A valid mark proves every field on this receipt matches what key ",
    h("b", {}, PINNED_KEY_ID),
    " signed from the team's research registry. It is not an outside audit: the same team ran the tests, keeps the registry, and holds the key. It never proves a result is right or that a feature works on the band.");

  panel.replaceChildren(statusSlab, controlsBox, diffBox, limitBox);

  if (animateVoid && (rep.status === "invalid" || rep.status === "malformed")) {
    slamVoidStamp(receiptEl, { restTiltDeg: -0.8 });
  }
}

function buildStatusSlab(rep, keyId, verifyMs) {
  const hasSingle = typeof verifyMs === "number";
  const singleText = hasSingle
    ? `${verifyMs < 1 ? verifyMs.toFixed(2) : verifyMs.toFixed(1)}\u00a0ms`
    : null;
  const batchText = `${S.initialVerifyMs.toFixed(0)}\u00a0ms`;

  if (rep.status === "valid") {
    return h("section", { class: "status-slab", id: "benchStatusSlab", dataset: { verify: "valid" }, "aria-live": "polite" },
      h("div", { class: "status-slab__headline" }, "Signature checks out"),
      h("p", { class: "status-slab__reason" },
        `Every field on this card matches the Ed25519 signature of pinned key ${keyId}.`),
      h("div", { class: "status-slab__stats" },
        h("span", {}, `Key ${keyId}`),
        h("span", {}, hasSingle ? `Re-verified in ${singleText}` : `All 21 verified in ${batchText}`),
        h("span", {}, "WebCrypto Ed25519")));
  }

  if (rep.status === "unsupported") {
    return h("section", { class: "status-slab", id: "benchStatusSlab", dataset: { verify: "unsupported" }, "aria-live": "polite" },
      h("div", { class: "status-slab__headline" }, CANNOT_VERIFY),
      h("p", { class: "status-slab__reason" }, rep.reason || BROWSER_SUPPORT),
      h("div", { class: "status-slab__stats" },
        h("span", {}, "Status: unverified"),
        S.simUnsupported && h("span", { class: "chip chip--sim" }, "Simulated")));
  }

  return h("section", { class: "status-slab", id: "benchStatusSlab", dataset: { verify: "invalid" }, "aria-live": "polite" },
    h("div", { class: "status-slab__headline" }, "Receipt voided"),
    h("p", { class: "status-slab__reason" }, rep.reason || "The card does not match its signature."),
    h("div", { class: "status-slab__stats" },
      h("span", {}, `Failed against key ${keyId}`),
      h("span", {}, `Caught in ${singleText || batchText}`),
      h("span", {}, "WebCrypto Ed25519")));
}

function buildDiffBox(orig, card, diffs, canVerify) {
  const changed = diffs.length > 0;
  return h("section", { class: "diff-box", id: "benchDiffBox", dataset: { changed: String(changed) } },
    h("div", { class: "diff-box__head" },
      changed ? `Tampered field${diffs.length === 1 ? "" : "s"} (${diffs.length})` : "Signed payload intact"),
    changed
      ? h("div", { class: "diff-pair" },
          diffs.map(d => [
            h("div", { class: "diff-line diff-line--good" }, h("span", {}, `Signed ${d.label}`), h("span", {}, d.signed)),
            h("div", { class: "diff-line diff-line--bad" }, h("span", {}, `Edited ${d.label}`), h("span", {}, d.current)),
          ]))
      : h("p", { style: "color:var(--ink-2)" },
          canVerify
            ? "All signed metric values and 95% intervals match the original minted card."
            : "Unverified in this browser."),
    buildCanonicalSnippet(orig, card));
}

// Fast in-place re-verification on every keystroke (keeps input focus & caret intact!)
async function handleDigitInput(cardId, metricIdx, field, inputEl) {
  const idx = findCardIndex(cardId);
  if (idx < 0) return;
  const orig = S.originalCards[idx];
  const working = S.workingCards[idx];
  const prevStatus = S.cardReports.get(cardId)?.status;

  if (!S.cardRawEdits.has(cardId)) S.cardRawEdits.set(cardId, new Map());
  const raw = inputEl.value;
  S.cardRawEdits.get(cardId).set(`${metricIdx}:${field}`, raw);

  // Parse numeric input; non-numeric strings become strings so Ed25519 still catches the edit honestly
  const trimmed = raw.trim();
  const parsed = trimmed !== "" && Number.isFinite(Number(trimmed)) ? Number(trimmed) : raw;

  if (field === "value") working.metrics[metricIdx].value = parsed;
  else if (field === "ci0") working.metrics[metricIdx].ci95[0] = parsed;
  else if (field === "ci1") working.metrics[metricIdx].ci95[1] = parsed;

  const { res, dt } = await reverifyCard(cardId);
  const receiptEl = document.getElementById("benchReceipt");
  const keyId = S.report?.key_id || PINNED_KEY_ID;

  // Update receipt DOM in-place so the focused <input> never loses cursor position
  if (receiptEl) {
    receiptEl.dataset.verify = res.status;

    const oldSeal = receiptEl.querySelector("[data-sig-seal]");
    if (oldSeal) oldSeal.replaceWith(buildSigSeal(res.status, S.report?.key_id, res.reason));

    const origVal = field === "value"
      ? orig.metrics[metricIdx].value
      : field === "ci0"
        ? orig.metrics[metricIdx].ci95[0]
        : orig.metrics[metricIdx].ci95[1];
    const isMut = parsed !== origVal;
    inputEl.classList.toggle("is-mutated", isMut);

    const row = receiptEl.querySelector(`[data-edit-row="${metricIdx}"]`);
    if (row) {
      const rowChanged = working.metrics[metricIdx].value !== orig.metrics[metricIdx].value
        || JSON.stringify(working.metrics[metricIdx].ci95) !== JSON.stringify(orig.metrics[metricIdx].ci95);
      row.classList.toggle("is-changed", rowChanged);
    }

    if (field === "value") {
      const deltaEl = receiptEl.querySelector(`[data-delta-for="${metricIdx}:value"]`);
      if (deltaEl) {
        deltaEl.hidden = !isMut;
        deltaEl.textContent = isMut ? `Signed: ${origVal}  ->  Edited: ${parsed}` : "";
      }
      const sameEl = receiptEl.querySelector(`[data-same-float-for="${metricIdx}:value"]`);
      const sameFloat = !isMut && raw !== String(origVal);
      if (sameEl) {
        sameEl.hidden = !sameFloat;
        sameEl.textContent = sameFloat
          ? "Same floating-point number (RFC 8785 signs parsed values, not trailing zeros). Change a digit that changes the number."
          : "";
      }
    }

    // Trigger VOID stamp slam (< 220 ms) on valid -> invalid transition, or lift on invalid -> valid
    const wasBad = prevStatus === "invalid" || prevStatus === "malformed";
    const nowBad = res.status === "invalid" || res.status === "malformed";
    if (!wasBad && nowBad) {
      slamVoidStamp(receiptEl, { restTiltDeg: -0.8 });
    } else if (wasBad && res.status === "valid") {
      liftVoidStamp(receiptEl);
    }
  }

  // Update right-hand status slab, diff box, Restore button, wall slip, and header tally
  const slab = document.getElementById("benchStatusSlab");
  if (slab) slab.replaceWith(buildStatusSlab(res, keyId, dt));

  const diffBox = document.getElementById("benchDiffBox");
  if (diffBox) diffBox.replaceWith(buildDiffBox(orig, working, getDiffSummary(orig, working), res.status !== "unsupported"));

  const restoreBtn = document.getElementById("restoreCardBtn");
  if (restoreBtn) restoreBtn.disabled = !isCardModified(cardId) && !S.cardRawEdits.has(cardId);

  refreshWallCard(cardId);
  updateHeaderStatus();
  syncUrl(cardId, isCardModified(cardId));
}

async function triggerOneDigitTamper(cardId) {
  const idx = findCardIndex(cardId);
  if (idx < 0) return;
  const mi = primaryMetricIndex(S.originalCards[idx]);
  const currentVal = S.workingCards[idx].metrics[mi].value;
  const baseVal = typeof currentVal === "number" && Number.isFinite(currentVal)
    ? currentVal
    : S.originalCards[idx].metrics[mi].value;
  const nudged = nudgeSingleDigit(baseVal);

  // If nudging happened to land back on the original, nudge once more
  const finalNudge = nudged.num === S.originalCards[idx].metrics[mi].value
    ? nudgeSingleDigit(nudged.num)
    : nudged;

  S.editMode = true;
  S.workingCards[idx].metrics[mi].value = finalNudge.num;
  if (!S.cardRawEdits.has(cardId)) S.cardRawEdits.set(cardId, new Map());
  S.cardRawEdits.get(cardId).set(`${mi}:value`, finalNudge.raw);

  await reverifyCard(cardId);
  renderBench(cardId, { animateVoid: true });
  refreshWallCard(cardId);
  updateHeaderStatus();
  syncUrl(cardId, true);
}

async function restoreOneCard(cardId) {
  const idx = findCardIndex(cardId);
  if (idx < 0) return;
  const prevStatus = S.cardReports.get(cardId)?.status;
  S.workingCards[idx] = deepClone(S.originalCards[idx]);
  S.cardRawEdits.delete(cardId);

  await reverifyCard(cardId);
  renderBench(cardId, { animateVoid: false });
  if (prevStatus === "invalid" || prevStatus === "malformed") {
    const el = document.getElementById("benchReceipt");
    if (el) liftVoidStamp(el);
  }
  refreshWallCard(cardId);
  updateHeaderStatus();
  syncUrl(cardId, false);
}

// ---- Wire global controls & boot ----
function wireControls() {
  document.querySelectorAll("[data-filter]").forEach(btn => {
    btn.addEventListener("click", () => {
      S.filter = btn.dataset.filter;
      document.querySelectorAll("[data-filter]").forEach(b =>
        b.setAttribute("aria-pressed", String(b.dataset.filter === S.filter)));
      renderWall();
    });
  });

  const pitchBtn = document.getElementById("pitchTamperBtn");
  if (pitchBtn) {
    pitchBtn.addEventListener("click", () => openCard(LEAD_PITCH_CARD_ID, { edit: true, focusDigit: true }));
  }

  const barPitchBtn = document.getElementById("barPitchBtn");
  if (barPitchBtn) {
    barPitchBtn.addEventListener("click", () => openCard(LEAD_PITCH_CARD_ID, { edit: true, focusDigit: true }));
  }

  document.getElementById("benchCloseBtn").addEventListener("click", closeBench);
  dialog.addEventListener("cancel", e => { e.preventDefault(); closeBench(); });
  dialog.addEventListener("click", e => {
    if (e.target === dialog || e.target.classList.contains("bench-shell")) closeBench();
  });
}

async function boot() {
  const qs = new URLSearchParams(location.search);
  if (qs.get("motion") === "reduce" || isMotionReduced()) {
    document.documentElement.dataset.motion = "reduce";
  }
  S.simUnsupported = qs.get("sim") === "unsupported";
  if (S.simUnsupported) {
    // Exercise the real cards.js unsupported code path (missing WebCrypto)
    S.cryptoOpts = { crypto: null };
  }
  const filterParam = qs.get("filter");
  if (filterParam && ["all", "final", "stopped", "validation"].includes(filterParam)) {
    S.filter = filterParam;
    document.querySelectorAll("[data-filter]").forEach(b =>
      b.setAttribute("aria-pressed", String(b.dataset.filter === S.filter)));
  }

  wireControls();

  const [cardsRes, keyRes] = await Promise.all([
    fetch("./lib/cards.json"),
    fetch("./lib/cards_public_key.json"),
  ]);
  if (!cardsRes.ok || !keyRes.ok) {
    throw new Error("Could not load signed cards or public key from ./lib/.");
  }
  S.doc = await cardsRes.json();
  S.pubKey = await keyRes.json();
  S.originalCards = S.doc.cards || [];
  S.workingCards = S.originalCards.map(deepClone);

  const t0 = performance.now();
  const [imported, report] = await Promise.all([
    import_public_key(S.pubKey, { expected_key_id: PINNED_KEY_ID, ...S.cryptoOpts }),
    verify_all(S.doc, S.pubKey, { expected_key_id: PINNED_KEY_ID, ...S.cryptoOpts }),
  ]);
  S.initialVerifyMs = performance.now() - t0;
  S.importedKey = imported;
  S.report = report;

  // Store per-card results by index (never rely solely on by_id in case of duplicate ids)
  S.originalCards.forEach((c, i) => {
    S.cardReports.set(c.card_id, report.results[i]);
  });

  // Expose lightweight read-only status for automated timing/verification checks
  window.__evenKeelCards = {
    pinnedKeyId: PINNED_KEY_ID,
    report: () => S.report,
    counts: () => verifyCounts(),
    lastVerifyMs: id => S.cardVerifyMs.get(id),
    openCard,
  };

  updateHeaderStatus();
  renderWall();
  renderManifestGaps();

  // URL flags: ?card=<id> and ?tamper=1
  const cardParam = qs.get("card");
  const tamperParam = qs.get("tamper") === "1" || qs.get("tamper") === "true";

  if (cardParam) {
    const idx = findCardIndex(cardParam);
    if (idx >= 0) {
      await openCard(S.originalCards[idx].card_id, { edit: tamperParam, tamperFirst: tamperParam, focusDigit: false });
    }
  } else if (tamperParam) {
    await openCard(LEAD_PITCH_CARD_ID, { edit: true, tamperFirst: true, focusDigit: false });
  }
}

boot().catch(err => {
  const host = document.getElementById("wallHost");
  if (host) {
    host.replaceChildren(h("section", { class: "wall-section" },
      h("h2", {}, "Could not load signed receipts"),
      h("p", { class: "wall-section__lede", style: "margin-top:12px" }, String(err && err.message || err))));
  }
});
