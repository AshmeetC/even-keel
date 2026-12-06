// THE PRIVACY CHAPTER: poster-scale renderer reading every number at runtime from privacy.json (confirmed)
// and privacy_open.json (13-candidate development scatter only).
// Grafts directly into webapp/js/screens/lab/ext.js via renderPrivacyChapter(section, { confirmed, open }, ctx).

import { h, s } from "../../js/ui/dom.js";
import { fmt } from "../../js/ui/format.js";
import { scaleLinear, autosize } from "../../js/ui/chart.js";
import { reveal } from "../../js/ui/reveal.js";

const pct = v => `${(Math.min(1, Math.max(0, Number(v) || 0)) * 100).toFixed(2)}%`;
const cleanStatus = str => String(str || "").replace(/\s*Show this line next to anything taken from this file\.?\s*$/i, "").trim();

function exactInterval(obj) {
  // Always draw exact Clopper-Pearson interval when present; never show a zero-width interval.
  const lo = obj.exact_lo ?? obj.lo;
  const hi = obj.exact_hi ?? obj.hi;
  return { lo, hi, isExact: obj.exact_lo !== undefined && obj.exact_hi !== undefined };
}

function fmtRate(v, d = 2) {
  return fmt.num(v, d);
}

function fmtPct(v, d = 0) {
  return `${fmt.num(v * 100, d)}%`;
}

function attackerOrder(byAttacker) {
  const keys = ["gauss", "centroid", "trees"];
  return [...keys.filter(k => byAttacker[k]), ...Object.keys(byAttacker).filter(k => !keys.includes(k))];
}

function candidateFamily(id) {
  if (id === "own_level") return "chosen";
  if (id === "raw") return "raw";
  if (id === "own_level_spread") return "own_spread";
  if (id === "frozen_ref") return "calib";
  if (id.includes("project")) return "project";
  if (id.includes("noise")) return "noise";
  return "other";
}

function shortCandLabel(c) {
  const map = {
    raw: "Nothing changed",
    own_level: "Own running avg (chosen)",
    own_level_spread: "Own avg ÷ own spread",
    frozen_ref: "First-3-night calibration",
    project_1: "Project out 1 direction",
    project_2: "Project out 2 directions",
    project_4: "Project out 4 directions",
    "own_level+project_2": "Own avg + project 2 dirs",
    "raw+noise_0.5": "Raw + 0.5 SD noise",
    "raw+noise_1": "Raw + 1 SD noise",
    "raw+noise_2": "Raw + 2 SD noise",
    "own_level+noise_0.5": "Own avg + 0.5 SD noise",
    "own_level+noise_1": "Own avg + 1 SD noise",
  };
  return map[c.id] || c.label;
}

/* =====================================================================================
   ZONE 1: HERO CONFRONTATION (BEFORE -> AFTER, HUGE NUMERALS + EXACT INTERVALS TO SCALE)
   ===================================================================================== */
function buildMonolith({ kind, tag, stat, chance, say, note }) {
  const iv = exactInterval(stat);
  const meter = h("div", {
    class: "priv-meter",
    role: "img",
    "aria-label": `${tag}: ${stat.correct} of ${stat.of} (${fmtRate(stat.value, 3)}), exact 95% interval ${fmtRate(iv.lo, 2)} to ${fmtRate(iv.hi, 2)}. Chance is ${fmtRate(chance, 3)}.`,
  },
    h("div", { class: "priv-meter__top" },
      h("span", {}, h("b", {}, fmtRate(stat.value, 3)), ` · exact 95% CI [${fmtRate(iv.lo, 2)}, ${fmtRate(iv.hi, 2)}]`),
      h("span", {}, `chance ${fmtRate(chance, 3)}`)),
    h("div", { class: "priv-meter__track", "aria-hidden": "true" },
      h("i", { class: "priv-meter__chance", style: { "--chance": pct(chance) } }),
      h("i", { class: "priv-meter__bar", style: { "--lo": pct(iv.lo), "--hi": pct(iv.hi) } }),
      h("i", { class: "priv-meter__dot", style: { "--v": pct(stat.value) } })),
    h("div", { class: "priv-meter__axis", "aria-hidden": "true" },
      h("span", { class: "is-start" }, "0"),
      h("span", { class: "is-chance", style: { left: pct(chance) } }, `chance 1/${stat.of}`),
      h("span", { style: { left: "50%" } }, "0.50"),
      h("span", { class: "is-end" }, "1.00")),
    note && h("p", { class: "priv-meter__note" }, note));

  return h("div", { class: `priv-monolith priv-monolith--${kind}` },
    h("p", { class: "priv-monolith__tag" }, tag),
    h("div", { class: "priv-monolith__clip" },
      h("span", { class: "num priv-monolith__num" },
        String(stat.correct),
        h("span", { class: "priv-monolith__of" }, "OF"),
        String(stat.of))),
    h("p", { class: "priv-monolith__say" }, say),
    meter);
}

function buildConfrontation(confirmed, off) {
  const hc = confirmed.headline.confirmed;
  const before = hc.before_worst_attacker;
  const after = hc.after_worst_attacker;
  const afterIv = exactInterval(after);
  const chance = hc.chance;
  const people = hc.people;

  const beforeBlock = buildMonolith({
    kind: "before",
    tag: "Before · Nightly values as measured",
    stat: before,
    chance,
    say: `picked out from later nights by the strongest of 3 attackers (${fmtPct(before.value, 1)}).`,
    note: `Exact Clopper-Pearson interval over ${people} held-back people (descriptive for worst of 3).`,
  });

  const bridge = h("div", { class: "priv-bridge", "aria-label": "Transformation: subtract your own running average on the device" },
    h("div", { class: "priv-bridge__text" },
      h("b", {}, "− Own running avg"),
      h("span", {}, "On device · first 3 nights held back")),
    s("svg", { class: "priv-bridge__arrow", viewBox: "0 0 40 24", "aria-hidden": "true" },
      s("path", { d: "M2 12H35M25 4l10 8-10 8" })));

  const afterBlock = buildMonolith({
    kind: "after",
    tag: "After · Only change from your own usual",
    stat: after,
    chance,
    say: `picked out by the strongest of 3 attackers (${fmtPct(after.value, 1)}). Chance is 1 of ${people}.`,
    note: `Interval still runs up to ${fmtRate(afterIv.hi, 2)} (about 1 in 2): harder to pick out, not anonymous.`,
  });

  const foldFoot = h("div", { class: "priv-fold-foot" },
    h("span", {},
      "Off-usual flags kept: ",
      h("b", {}, `${fmtPct(hc.flag_agreement.value, 0)}`),
      ` (${fmtRate(hc.flag_agreement.lo, 2)} to ${fmtRate(hc.flag_agreement.hi, 2)}, ${fmt.int(hc.flag_cells)} checks, resting HR & HRV)`),
    h("span", {},
      `${confirmed.halves.confirmed.nights.training_total} train / ${confirmed.halves.confirmed.nights.test_total} later nights · ${confirmed.halves.confirmed.features} features · ≥ 2 days apart`));

  const wrap = h("div", {}, h("div", { class: "priv-confront" }, beforeBlock, bridge, afterBlock), foldFoot);
  off.push(reveal(wrap, { threshold: 0.1 }));
  return wrap;
}

/* =====================================================================================
   ZONE 2: EVERY ATTACKER ON ONE ALIGNED SCALE (EXACT INTERVALS, NEVER ZERO-WIDTH)
   ===================================================================================== */
function buildAttackers(confirmed, off) {
  let halfKey = "confirmed";
  const list = h("div", { class: "priv-attack-list" });
  const btnRes = h("button", { type: "button", "aria-pressed": "true" }, `Reserved · Confirmed (${confirmed.halves.confirmed.people})`);
  const btnOpen = h("button", { type: "button", "aria-pressed": "false" }, `Open half · Dev (${confirmed.halves.open.people})`);

  function makeLaneRow({ badge, name, meta, before, after, chance, dropText, pAfter }) {
    const bIv = exactInterval(before), aIv = exactInterval(after);
    const barBox = h("div", { class: "priv-attack-row__bars" },
      h("div", {
        class: "priv-dual",
        role: "img",
        "aria-label": `${name}: before ${before.correct} of ${before.of}, exact 95% interval ${fmtRate(bIv.lo, 2)} to ${fmtRate(bIv.hi, 2)}; after ${after.correct} of ${after.of}, exact 95% interval ${fmtRate(aIv.lo, 2)} to ${fmtRate(aIv.hi, 2)}; chance ${fmtRate(chance, 3)}.`,
      },
        h("i", { class: "priv-dual__chance", style: { "--chance": pct(chance) } }),
        h("div", { class: "priv-dual__lane" },
          h("i", { class: "priv-dual__bar priv-dual__bar--before", style: { "--lo": pct(bIv.lo), "--hi": pct(bIv.hi) } }),
          h("i", { class: "priv-dual__dot", style: { "--v": pct(before.value) } })),
        h("div", { class: "priv-dual__lane" },
          h("i", { class: "priv-dual__bar priv-dual__bar--after", style: { "--lo": pct(aIv.lo), "--hi": pct(aIv.hi) } }),
          h("i", { class: "priv-dual__dot", style: { "--v": pct(after.value) } }))),
      h("div", { class: "priv-attack-axis", "aria-hidden": "true" },
        h("span", {}, "0"),
        h("span", { class: "is-chance", style: { left: pct(chance) } }, `chance ${fmtRate(chance, 3)}`),
        h("span", { style: { left: "50%" } }, "0.50"),
        h("span", { class: "is-end" }, "1.00")));

    return h("div", { class: `priv-attack-row${badge ? " priv-attack-row--extra" : ""}` },
      h("div", { class: "priv-attack-row__info" },
        badge && h("span", { class: "priv-attack-row__badge" }, badge),
        h("p", { class: "priv-attack-row__name" }, name),
        meta && h("p", { class: "priv-attack-row__meta" }, meta)),
      barBox,
      h("div", { class: "priv-attack-row__nums" },
        h("span", {}, "Before: ", h("b", {}, `${before.correct} of ${before.of}`), ` · exact [${fmtRate(bIv.lo, 2)}, ${fmtRate(bIv.hi, 2)}]`),
        h("span", {}, "After:  ", h("b", {}, `${after.correct} of ${after.of}`), ` · exact [${fmtRate(aIv.lo, 2)}, ${fmtRate(aIv.hi, 2)}]`),
        h("span", { class: "priv-attack-row__meta" }, `${dropText}${pAfter !== undefined ? ` · perm p=${fmtRate(pAfter, 2)}` : ""}`)));
  }

  function renderList() {
    const half = confirmed.halves[halfKey];
    const rows = attackerOrder(half.reidentification_by_attacker).map(k => {
      const a = half.reidentification_by_attacker[k];
      const zeroNote = a.after.correct === 0
        ? " (0 of " + a.after.of + ": exact bar avoids a zero-width bootstrap)"
        : "";
      return makeLaneRow({
        name: a.label,
        meta: `${half.people} people · ${half.nights.training_total} train / ${half.nights.test_total} later nights · ${half.features} features${zeroNote}`,
        before: a.before,
        after: a.after,
        chance: half.chance,
        dropText: `Drop ${fmtRate(a.drop.value, 2)} [${fmtRate(a.drop.lo, 2)}, ${fmtRate(a.drop.hi, 2)}]`,
        pAfter: a.after.p_above_chance,
      });
    });

    // Always append the verifier's independent 4th attacker, explicitly scoped to the open half (9 people)
    const ind = confirmed.independent_attack_open_half;
    if (ind) {
      rows.push(makeLaneRow({
        badge: `Verifier's 4th attacker · Open half only (${ind.people} people)`,
        name: "Drift-aware batch matcher (one-to-one)",
        meta: `Uses night order, batch centring, and joint Hungarian assignment · ${ind.training_nights} train / ${ind.test_nights} later nights · intervals descriptive`,
        before: ind.primary_joint_assignment.before,
        after: ind.primary_joint_assignment.after,
        chance: ind.chance,
        dropText: `Drop ${fmtRate(ind.primary_joint_assignment.drop.value, 2)} [${fmtRate(ind.primary_joint_assignment.drop.lo, 2)}, ${fmtRate(ind.primary_joint_assignment.drop.hi, 2)}]`,
        pAfter: ind.primary_joint_assignment.after.p_above_chance,
      }));
    }
    list.replaceChildren(...rows);
  }

  const setHalf = key => {
    halfKey = key;
    btnRes.setAttribute("aria-pressed", String(key === "confirmed"));
    btnOpen.setAttribute("aria-pressed", String(key === "open"));
    renderList();
  };
  btnRes.addEventListener("click", () => setHalf("confirmed"));
  btnOpen.addEventListener("click", () => setHalf("open"));
  renderList();

  const sec = h("div", { class: "priv-subsec" },
    h("div", { class: "priv-subhead" },
      h("div", {},
        h("h3", {}, "Every attacker, drawn to exact scale"),
        h("p", {}, "Bars show 95% exact Clopper-Pearson intervals from the count — never a collapsed zero-width bar when an attacker hits 0. Training and later nights are always at least two calendar days apart.")),
      h("div", { class: "priv-toggle", role: "group", "aria-label": "Choose study half" }, btnRes, btnOpen)),
    h("div", { class: "priv-legend-inline", "aria-hidden": "true" },
      h("span", {}, h("i", { class: "priv-swatch priv-swatch--before" }), "Before (as measured)"),
      h("span", {}, h("i", { class: "priv-swatch priv-swatch--after" }), "After (minus own running average)"),
      h("span", {}, h("i", { class: "priv-swatch priv-swatch--chance" }), "Chance (1 / people)")),
    list);
  off.push(reveal(sec, { threshold: 0.1 }));
  return sec;
}

/* =====================================================================================
   ZONE 3: WHAT WAS KEPT (OFF-USUAL FLAGS) + CONFIRMED TILL RECEIPT
   ===================================================================================== */
function buildKeptAndReceipt(confirmed, off) {
  const hc = confirmed.headline.confirmed;
  const ho = confirmed.headline.open;
  const fa = hc.flag_agreement;
  const faOpen = ho.flag_agreement;
  const halfC = confirmed.halves.confirmed;
  const halfO = confirmed.halves.open;
  const prov = confirmed.provenance || {};

  const flagMeter = h("div", {
    class: "priv-meter",
    role: "img",
    "aria-label": `Off-usual flag agreement: ${fmtPct(fa.value, 1)}, 95% interval ${fmtPct(fa.lo, 1)} to ${fmtPct(fa.hi, 1)}, across ${hc.flag_cells} person-night checks. Pre-registered floor is 90%.`,
  },
    h("div", { class: "priv-meter__top" },
      h("span", {}, h("b", {}, fmtPct(fa.value, 1)), ` · 95% CI [${fmtPct(fa.lo, 1)}, ${fmtPct(fa.hi, 1)}]`),
      h("span", {}, `rule ≥ 90%`)),
    h("div", { class: "priv-meter__track", "aria-hidden": "true" },
      h("i", { class: "priv-meter__chance", style: { "--chance": "90%" } }),
      h("i", { class: "priv-meter__bar", style: { "--lo": pct(fa.lo), "--hi": pct(fa.hi), background: "var(--heat-blue)" } }),
      h("i", { class: "priv-meter__dot", style: { "--v": pct(fa.value) } })),
    h("div", { class: "priv-meter__axis", "aria-hidden": "true" },
      h("span", { class: "is-start" }, "0%"),
      h("span", { style: { left: "50%" } }, "50%"),
      h("span", { class: "is-floor", style: { left: "90%" } }, "90% floor"),
      h("span", { class: "is-end" }, "100%")));

  const keptBlock = h("div", { class: "priv-kept-block" },
    h("p", { class: "priv-kept-block__tag" }, "What was kept · The app's off-usual view"),
    h("span", { class: "num priv-kept-block__num" }, fmtPct(fa.value, 0)),
    h("p", { class: "priv-kept-block__say" },
      `agreement on resting heart rate and HRV off-usual flags across ${fmt.int(hc.flag_cells)} checks on the held-back group.`),
    flagMeter,
    h("div", { class: "priv-kept-block__stats" },
      h("span", {}, `Reserved (${hc.people} people): ${fmtRate(fa.value, 2)} [${fmtRate(fa.lo, 2)}, ${fmtRate(fa.hi, 2)}] · kappa ${fmtRate(hc.flag_kappa, 2)} · ${fmt.int(hc.flag_cells)} checks`),
      h("span", {}, `Open half (${ho.people} people): ${fmtRate(faOpen.value, 2)} [${fmtRate(faOpen.lo, 2)}, ${fmtRate(faOpen.hi, 2)}] · kappa ${fmtRate(ho.flag_kappa, 2)} · ${fmt.int(ho.flag_cells)} checks`)));

  const splitStrip = h("div", { class: "priv-split-strip" },
    h("div", { class: "priv-split-strip__col" },
      h("h4", {}, "Stays on your device"),
      h("p", {}, "Your actual resting heart rate in bpm, your HRV level in ms, your first 3 warm-up nights, and any between-person comparison.")),
    h("div", { class: "priv-split-strip__col" },
      h("h4", {}, "What the release carries"),
      h("p", {}, "Only tonight minus your own running average of earlier nights. Because that is the app's own deviation, within-person night order is unchanged by construction; only resting HR and HRV flags were tested (not sleep score).")));

  // Literal Even Keel till receipt with verbatim safe wording & confirmation provenance
  const stampEl = h("span", { class: "stamp", dataset: { grade: "held" } }, "Confirmed once");
  const receipt = h("div", { class: "priv-receipt-wrap" },
    h("article", { class: "priv-receipt", "aria-label": "Privacy study proof receipt" },
      h("div", { class: "priv-receipt__paper" },
        h("div", { class: "priv-receipt__head" },
          h("div", {},
            h("p", { class: "priv-receipt__brand" }, "Even Keel"),
            h("p", { class: "priv-receipt__sub" }, `Privacy study · ${(confirmed.generated_local || "").slice(0, 10)}`)),
          stampEl),
        h("p", { class: "priv-receipt__quote" }, confirmed.statement.safe_wording),
        h("div", { class: "priv-receipt__rows" },
          h("div", { class: "priv-receipt__row" }, h("span", {}, "Reserved group"), h("b", {}, `${halfC.people} people · ${halfC.nights.training_total}/${halfC.nights.test_total} nights`)),
          h("div", { class: "priv-receipt__row" }, h("span", {}, "Open group"), h("b", {}, `${halfO.people} people · ${halfO.nights.training_total}/${halfO.nights.test_total} nights`)),
          h("div", { class: "priv-receipt__row" }, h("span", {}, "Physiology features"), h("b", {}, `${halfC.features} nightly (HR, breath, temp)`)),
          h("div", { class: "priv-receipt__row" }, h("span", {}, "Span of data"), h("b", {}, "About 2.5 weeks")),
          h("div", { class: "priv-receipt__row" }, h("span", {}, "Runs on reserved half"), h("b", {}, `${confirmed.confirmation.runs_on_reserved_half} (locked by marker)`)),
          h("div", { class: "priv-receipt__row" }, h("span", {}, "Missingness-only attacker"), h("b", {}, `${fmtRate(halfC.missingness_only_attacker.profile_top1.value, 3)} (p=${fmtRate(halfC.missingness_only_attacker.p_above_chance, 2)})`))),
        h("hr", { class: "priv-receipt__cut" }),
        h("div", { class: "priv-receipt__barcode", "aria-hidden": "true" }),
        h("p", { class: "priv-receipt__foot" },
          `Frozen transform: ${confirmed.frozen_transformation.id}. `,
          prov.frozen_script_sha256 ? `Script sha256 ${prov.frozen_script_sha256.slice(0, 16)}… ` : "",
          prov.confirmed_result_sha256 ? `Result sha256 ${prov.confirmed_result_sha256.slice(0, 16)}… ` : "",
          "Proposed on-device export rule; not yet built into the band's export."))));

  const sec = h("div", { class: "priv-subsec" },
    h("div", { class: "priv-subhead" },
      h("div", {},
        h("h3", {}, "What stayed intact"),
        h("p", {}, "Keeping the app's off-usual flags — not 100% of every metric, and never absolute levels."))),
    h("div", { class: "priv-kept-grid" },
      h("div", { class: "priv-kept-left" }, keptBlock, splitStrip),
      receipt));
  off.push(reveal(sec, { threshold: 0.1 }));
  return sec;
}

/* =====================================================================================
   ZONE 4: 13 CANDIDATES SCATTER (FROM privacy_open.json ONLY, WITH confirmed STATUS LINE)
   ===================================================================================== */
function buildScatter(confirmed, openData, off) {
  const candidates = openData.candidates || [];
  const chance = openData.sample?.chance ?? 1 / 9;
  const rawCand = candidates.find(c => c.id === "raw");
  const halfRaw = rawCand ? rawCand.reidentification_worst_attacker.value / 2 : 0.4444;
  const utilFloor = 0.90;

  let selectedId = (candidates.find(c => c.frozen) || candidates[0] || {}).id;
  const plotBox = h("div", {
    class: "priv-scatter-frame",
    tabindex: "0",
    role: "group",
    "aria-label": `Scatter of ${candidates.length} privacy candidates on the open development half: off-usual flag agreement against worst-attacker pick-out rate. Use left and right arrow keys to step through candidates.`,
  });

  const readoutK = h("p", { class: "priv-readout__k" });
  const readoutTitle = h("p", { class: "priv-readout__title" });
  const readoutNums = h("div", { class: "priv-readout__nums" });
  const readoutNote = h("p", { class: "priv-readout__note" });
  const readout = h("div", { class: "priv-readout", "aria-live": "polite" }, readoutK, readoutTitle, readoutNums, readoutNote);

  let pointEls = new Map();

  function updateReadout(id) {
    const c = candidates.find(x => x.id === id) || candidates[0];
    if (!c) return;
    selectedId = c.id;
    for (const [k, el] of pointEls) el.classList.toggle("is-selected", k === selectedId);
    const w = c.reidentification_worst_attacker;
    const f = c.utility_flag_agreement;
    const roleTag = c.frozen
      ? "CHOSEN & FROZEN (OPEN HALF)"
      : c.id === "raw"
        ? "BASELINE · NOTHING CHANGED"
        : c.meets_utility_rule && c.meets_much_harder_rule
          ? "MET BOTH RULES (LOST TIE-BREAK)"
          : "DID NOT MEET BOTH RULES";
    readoutK.textContent = roleTag;
    readoutTitle.textContent = shortCandLabel(c);
    readoutNums.replaceChildren(
      h("div", {}, "Worst attacker (open)", h("b", {}, fmtRate(w.value, 2)), h("span", {}, `boot [${fmtRate(w.lo, 2)}, ${fmtRate(w.hi, 2)}]`)),
      h("div", {}, "Flag agreement", h("b", {}, fmtPct(f.value, 0)), h("span", {}, `95% CI [${fmtPct(f.lo, 0)}, ${fmtPct(f.hi, 0)}]`)));
    const extra = c.id === "own_level_spread"
      ? " Same worst-attacker rate as own_level; lost pre-registered tie-break on identification AUC."
      : c.id === "own_level"
        ? " Chosen by pre-registered rule on this open half before confirming once on the 8 held-back people."
        : c.id.startsWith("project")
          ? " Projection estimated on 9 open-half people did not help here."
          : "";
    readoutNote.textContent = `${c.label}.${extra}`;
  }

  // Ordered left-to-right by usefulness for keyboard arrow navigation
  const navOrder = [...candidates].sort((a, b) => a.utility_flag_agreement.value - b.utility_flag_agreement.value || b.reidentification_worst_attacker.value - a.reidentification_worst_attacker.value);
  plotBox.addEventListener("keydown", e => {
    const idx = navOrder.findIndex(c => c.id === selectedId);
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      updateReadout(navOrder[(idx + 1) % navOrder.length].id);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      updateReadout(navOrder[(idx - 1 + navOrder.length) % navOrder.length].id);
    }
  });

  // Hand-tuned non-overlapping callouts for key points on the open-half scatter
  const CALLOUTS = {
    raw: { dx: -14, dy: 4, anchor: "end", text: "Nothing changed", shortText: "Raw" },
    own_level: { xVal: 1.02, dy: -16, anchor: "end", text: "Own avg (chosen)", shortText: "Chosen", inZone: true },
    own_level_spread: { dx: 4, dy: 22, anchor: "end", text: "÷ spread", inZone: true },
    frozen_ref: { dx: 0, dy: -13, anchor: "middle", text: "1st 3 nights cal." },
    project_1: { dx: 12, dy: 4, anchor: "start", text: "Project 1 dir" },
    project_4: { dx: -12, dy: 4, anchor: "end", text: "Project 4 dirs" },
    "raw+noise_2": { dx: 11, dy: 4, anchor: "start", text: "Raw + 2 SD noise" },
    "own_level+noise_1": { dx: 0, dy: -11, anchor: "middle", text: "Own avg + noise" },
  };

  function drawShape(fam, cx, cy) {
    if (fam === "chosen") {
      return [
        s("circle", { class: "priv-scatter__ring", cx, cy, r: 15 }),
        s("rect", { x: cx - 9, y: cy - 9, width: 18, height: 18, fill: "var(--heat-blue)", stroke: "var(--ink)", "stroke-width": 3 }),
      ];
    }
    if (fam === "own_spread") {
      return [
        s("circle", { class: "priv-scatter__ring", cx, cy, r: 13 }),
        s("rect", { x: cx - 7, y: cy - 7, width: 14, height: 14, fill: "var(--paper-hi)", stroke: "var(--heat-blue)", "stroke-width": 3 }),
      ];
    }
    if (fam === "raw") {
      return [
        s("circle", { class: "priv-scatter__ring", cx, cy, r: 14 }),
        s("circle", { cx, cy, r: 8.5, fill: "var(--heat-red)", stroke: "var(--ink)", "stroke-width": 3 }),
      ];
    }
    if (fam === "calib") {
      return [
        s("circle", { class: "priv-scatter__ring", cx, cy, r: 13 }),
        s("circle", { cx, cy, r: 7.5, fill: "var(--heat-orange)", stroke: "var(--ink)", "stroke-width": 2.5 }),
      ];
    }
    if (fam === "project") {
      const pts = `${cx},${cy - 8.5} ${cx + 8},${cy + 6.5} ${cx - 8},${cy + 6.5}`;
      return [
        s("circle", { class: "priv-scatter__ring", cx, cy, r: 13 }),
        s("polygon", { points: pts, fill: "var(--paper-hi)", stroke: "var(--ink)", "stroke-width": 2.5 }),
      ];
    }
    // noise
    return [
      s("circle", { class: "priv-scatter__ring", cx, cy, r: 12 }),
      s("circle", { cx, cy, r: 6, fill: "var(--ink)", stroke: "var(--paper-hi)", "stroke-width": 2 }),
    ];
  }

  off.push(autosize(plotBox, W => {
    const innerW = Math.max(260, W - 32);
    const H = Math.round(Math.min(430, Math.max(290, innerW * 0.56)));
    const m = { l: 54, r: 22, t: 24, b: 50 };
    const x = scaleLinear([0.55, 1.03], [m.l, innerW - m.r]);
    const y = scaleLinear([0, 1.0], [H - m.b, m.t]);

    const svg = s("svg", { class: "priv-scatter-svg", width: innerW, height: H, viewBox: `0 0 ${innerW} ${H}` });

    // Target zone: meets both pre-registered rules (flag >= 0.90, worst <= half of raw)
    svg.append(
      s("rect", {
        class: "priv-scatter__zone",
        x: x(utilFloor), y: y(halfRaw),
        width: x(1.03) - x(utilFloor), height: y(0) - y(halfRaw),
      }),
      s("text", {
        class: "priv-scatter__axlabel",
        x: (x(utilFloor) + x(1.03)) / 2, y: y(halfRaw) + 16,
        "text-anchor": "middle",
      }, "RULES MET"));

    // Gridlines & ticks
    for (const yt of [0, 0.25, 0.5, 0.75, 1.0]) {
      svg.append(
        s("line", { class: "priv-scatter__grid", x1: m.l, x2: innerW - m.r, y1: y(yt), y2: y(yt) }),
        s("text", { class: "priv-scatter__tick", x: m.l - 10, y: y(yt) + 4, "text-anchor": "end" }, fmtRate(yt, 2)));
    }
    for (const xt of [0.6, 0.7, 0.8, 0.9, 1.0]) {
      svg.append(
        s("line", { class: "priv-scatter__grid", x1: x(xt), x2: x(xt), y1: m.t, y2: H - m.b }),
        s("text", { class: "priv-scatter__tick", x: x(xt), y: H - m.b + 18, "text-anchor": "middle" }, `${Math.round(xt * 100)}%`));
    }

    // Rule lines: utility >= 90%, worst <= half of raw, chance = 1/9
    svg.append(
      s("line", { class: "priv-scatter__rule", x1: x(utilFloor), x2: x(utilFloor), y1: m.t, y2: H - m.b }),
      s("line", { class: "priv-scatter__rule", x1: m.l, x2: innerW - m.r, y1: y(halfRaw), y2: y(halfRaw) }),
      s("text", { class: "priv-scatter__tick", x: m.l + 6, y: y(halfRaw) - 6 }, `half of raw (${fmtRate(halfRaw, 2)})`),
      s("line", { class: "priv-scatter__rule--chance", x1: m.l, x2: innerW - m.r, y1: y(chance), y2: y(chance) }),
      s("text", { class: "priv-scatter__tick", x: m.l + 6, y: y(chance) - 5, fill: "var(--heat-blue)" }, `chance 1/${openData.sample.people} (${fmtRate(chance, 2)})`),
      s("line", { class: "priv-scatter__axis", x1: m.l, x2: innerW - m.r, y1: H - m.b, y2: H - m.b }),
      s("line", { class: "priv-scatter__axis", x1: m.l, x2: m.l, y1: m.t, y2: H - m.b }),
      s("text", { class: "priv-scatter__axlabel", x: (m.l + innerW - m.r) / 2, y: H - 6, "text-anchor": "middle" }, "Off-usual flag agreement (higher = more useful) →"),
      s("text", { class: "priv-scatter__axlabel", x: 14, y: (m.t + H - m.b) / 2, "text-anchor": "middle", transform: `rotate(-90 14 ${(m.t + H - m.b) / 2})` }, "Worst attacker (lower = better)"));

    // Plot all 13 candidates (draw non-chosen first, chosen last so it sits cleanly on top)
    pointEls = new Map();
    const sortedDraw = [...candidates].sort((a, b) => (a.frozen ? 1 : 0) - (b.frozen ? 1 : 0));
    const showLabels = innerW >= 420;

    for (const c of sortedDraw) {
      const cx = x(c.utility_flag_agreement.value);
      const cy = y(c.reidentification_worst_attacker.value);
      const fam = candidateFamily(c.id);
      const g = s("g", {
        class: `priv-scatter__pt${c.id === selectedId ? " is-selected" : ""}`,
        dataset: { id: c.id },
        onclick: () => updateReadout(c.id),
        onpointerenter: e => { if (e.pointerType === "mouse") updateReadout(c.id); },
      },
        s("title", {}, `${shortCandLabel(c)}: worst attacker ${fmtRate(c.reidentification_worst_attacker.value, 2)}, flag agreement ${fmtPct(c.utility_flag_agreement.value, 0)}`),
        ...drawShape(fam, cx, cy));
      pointEls.set(c.id, g);
      svg.append(g);

      const call = CALLOUTS[c.id];
      if (call && (showLabels || c.frozen || c.id === "raw")) {
        const rawX = call.xVal !== undefined ? x(call.xVal) : cx + (call.dx || 0);
        const tx = Math.min(innerW - m.r - 4, Math.max(m.l + 4, rawX));
        const ty = Math.min(H - m.b - 6, Math.max(m.t + 12, cy + call.dy));
        svg.append(s("text", {
          class: `priv-scatter__tag${call.inZone ? " priv-scatter__tag--inzone" : ""}`,
          x: tx, y: ty,
          "text-anchor": call.anchor,
          "font-weight": c.frozen ? 900 : 700,
        }, !showLabels && call.shortText ? call.shortText : call.text));
      }
    }
    return svg;
  }));

  updateReadout(selectedId);

  const keyList = h("ul", { class: "priv-scatter-key", "aria-label": "Scatter symbol key" },
    h("li", {}, s("svg", { viewBox: "0 0 18 18", "aria-hidden": "true" }, s("rect", { x: 2, y: 2, width: 14, height: 14, fill: "var(--heat-blue)", stroke: "var(--ink)", "stroke-width": 2.5 })), "Frozen & chosen (own running avg)"),
    h("li", {}, s("svg", { viewBox: "0 0 18 18", "aria-hidden": "true" }, s("rect", { x: 3, y: 3, width: 12, height: 12, fill: "var(--paper-hi)", stroke: "var(--heat-blue)", "stroke-width": 2.5 })), "Own avg ÷ own spread (tie-break)"),
    h("li", {}, s("svg", { viewBox: "0 0 18 18", "aria-hidden": "true" }, s("circle", { cx: 9, cy: 9, r: 6.5, fill: "var(--heat-red)", stroke: "var(--ink)", "stroke-width": 2.5 })), "Nothing changed (raw values)"),
    h("li", {}, s("svg", { viewBox: "0 0 18 18", "aria-hidden": "true" }, s("circle", { cx: 9, cy: 9, r: 6, fill: "var(--heat-orange)", stroke: "var(--ink)", "stroke-width": 2.2 })), "One-time first-3-night calibration"),
    h("li", {}, s("svg", { viewBox: "0 0 18 18", "aria-hidden": "true" }, s("polygon", { points: "9,2 16,15 2,15", fill: "var(--paper-hi)", stroke: "var(--ink)", "stroke-width": 2.2 })), "Projection (did not help here)"),
    h("li", {}, s("svg", { viewBox: "0 0 18 18", "aria-hidden": "true" }, s("circle", { cx: 9, cy: 9, r: 5.5, fill: "var(--ink)" })), "Added random noise (0.5 to 2 spreads)"));

  const sec = h("div", { class: "priv-subsec" },
    h("div", { class: "priv-subhead" },
      h("div", {},
        h("h3", {}, `${candidates.length} candidates compared on the open half`),
        h("p", {}, `Development half only (${openData.sample.people} people, chance 1/${openData.sample.people}). Only subtracting your own running average landed in the bottom-right corner — lower pick-out rate while keeping off-usual flags ≥ 90%.`))),
    h("div", { class: "priv-scatter-grid" },
      plotBox,
      h("div", { class: "priv-scatter-side" },
        readout,
        keyList,
        h("p", { class: "priv-scatter-status" }, cleanStatus(confirmed.status)))));

  off.push(reveal(sec, { threshold: 0.1 }));
  return sec;
}

/* =====================================================================================
   ZONE 5: LIMITS IN PLAIN WORDS (BLACK POSTER BAND)
   ===================================================================================== */
function buildLimits(confirmed, off) {
  const hc = confirmed.headline.confirmed;
  const ho = confirmed.headline.open;
  const ind = confirmed.independent_attack_open_half || {};
  const sc = ind.synthetic_controls || {};
  const trend = sc["level_plus_personal_trend_0.25_sd_per_night"];
  const walk = sc["level_plus_personal_random_walk_0.5_sd_per_night"];
  const afterHiC = exactInterval(hc.after_worst_attacker).hi;
  const afterHiO = exactInterval(ho.after_worst_attacker).hi;
  const totalPeople = hc.people + ho.people;

  const items = [
    {
      title: "Not anonymous — up to ~1 in 2",
      body: `With ${hc.people} held-back people, the exact 95% upper bound after the change is ${fmtRate(afterHiC, 2)} (and ${fmtRate(afterHiO, 2)} on the ${ho.people}-person open half) — several times chance. We cannot claim re-identification falls to chance.`,
    },
    {
      title: "About 2.5 weeks only · Drift breaks it",
      sim: "Invented data",
      body: trend && walk
        ? `Real data span about 2.5 weeks. On invented cohorts (9 people, 11 nights, chance 0.11) with a steady personal trend, the verifier's attacker still picked out ${fmtRate(trend.own, 2)} (and nearest-average ${fmtRate(trend.own_builder_centroid, 2)}) because a running average lags behind drift. With a random walk: ${fmtRate(walk.own, 2)}.`
        : "Real data span about 2.5 weeks. On invented cohorts with a steady personal trend, a running average lags behind drift and the protection failed.",
    },
    {
      title: "Metadata & outside sources untested",
      body: "Dates, timestamps, night counts, device IDs, nights 1 day apart (here always at least 2 calendar days apart), or an attacker who already holds raw nights from another source were never tested.",
    },
    {
      title: "22 physiology features only",
      body: `Tested on ${confirmed.halves.confirmed.features} nightly heart, breathing, and skin-temperature features. Bedtime, sleep stages, steps, and scores were not included, and the sleep-score flag was not checked.`,
    },
    {
      title: "No absolute levels · No legal status",
      body: "Sharing only differences removes resting heart rate in bpm and any comparison between people. Not k-anonymity, not differential privacy, not HIPAA or GDPR de-identification, and not yet built into the band's export.",
    },
    {
      title: "Small closed groups · Projection note",
      body: `${totalPeople} people total across two small closed groups (${hc.people} and ${ho.people}); larger or open-set groups were not tested. Projection did not help here (estimated from ${ho.people} people, up to 4 directions removed), which does not prove it can never work.`,
    },
  ];

  const band = h("div", { class: "priv-limits" },
    h("div", { class: "priv-limits__head" },
      h("h3", {}, "What this does not prove"),
      h("div", { class: "priv-limits__head-side" },
        h("span", { class: "priv-limits__scope" }, `About 2.5 weeks · ${hc.people} held-back people · Not anonymous`),
        h("p", {}, "Every boundary of the test is printed at the same size as the result. Harder to pick out is a narrow, honest step — not a blanket promise."))),
    h("ol", { class: "priv-limits__grid" }, items.map(it =>
      h("li", { class: "priv-limit" },
        h("div", { class: "priv-limit__head" },
          h("h4", {}, it.title),
          it.sim && h("span", { class: "chip chip--sim" }, it.sim)),
        h("p", {}, it.body)))),
    h("p", { class: "priv-limits__foot" },
      `Pre-registered rule: ${String(confirmed.confirmation.rule || "").replace(/^pre-registered:\s*/i, "")}. Reserved half note: ${confirmed.confirmation.note}`));

  off.push(reveal(band, { threshold: 0.08 }));
  return band;
}

/* =====================================================================================
   PUBLIC ENTRY: renders the whole poster chapter into `section` and returns cleanup()
   ===================================================================================== */
export function renderPrivacyChapter(section, { confirmed, open }) {
  const off = [];
  section.classList.add("lab-priv");
  const hc = confirmed.headline.confirmed;

  const head = h("header", { class: "priv-head" },
    h("div", {},
      h("p", { class: "priv-kicker" },
        h("span", { class: "priv-kicker__badge" }, "Confirmed once"),
        h("span", {}, `Reserved half · ${hc.people} people · About 2.5 weeks of nights`)),
      h("h2", { tabindex: "-1" }, "Share only the change")),
    h("div", { class: "priv-head__side" },
      h("p", { class: "priv-head__lede" },
        "Nightly physiology identifies you. Subtracting your own running average on the device first — holding back the first 3 nights — cuts how often an attacker picks you out while keeping the app's off-usual flags."),
      h("p", { class: "priv-status" }, cleanStatus(confirmed.status))));

  section.replaceChildren(
    head,
    buildConfrontation(confirmed, off),
    buildAttackers(confirmed, off),
    buildKeptAndReceipt(confirmed, off),
    buildScatter(confirmed, open, off),
    buildLimits(confirmed, off));

  return () => off.forEach(fn => { try { fn(); } catch { /* noop */ } });
}
