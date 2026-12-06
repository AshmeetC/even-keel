// RHYTHM: every reading against the line, the count behind the verdict, beat-to-beat pictures, the one rule, the receipt.
// Every number comes from state.json / evidence.json / program.json or is counted here from them. Nothing is typed in.
// Demo states: #/rhythm?reading=2033 (any scored reading's index)  #/rhythm?view=beats  #/rhythm?receipt=rhythm  #/rhythm?motion=reduce
//   #/rhythm?demo=second-look (SIMULATED: one stand-in reading copies a real crossing's score inside the window; never linked)
//   #/rhythm?checks=replay (SIMULATED phone checks from the wearer's own band recordings; never linked)
import { h, s } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { heat, inkOn } from "../ui/heat.js";
import { reveal } from "../ui/reveal.js";
import { motion, animate, wipe } from "../ui/motion.js";
import { receiptTab, findReceipt } from "../ui/receipt.js";
import { stamp, gradeFor } from "../ui/grades.js";
import { tip } from "../ui/tooltip.js";
import { checks } from "./rhythm/checks.js";

const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const HOUR = 3600000;
const WINDOW_H = 3;      // this app's own rule for "persistence": two readings above the line inside this many hours. Not a tested number, and the screen says so.
const GAP_H = 6;         // a silence this long is drawn as a break in the field, never bridged
const CREAM = "#FBF5E6", YELLOW = "#FFD21F";
const STALE_MS = 6 * HOUR;  // the shell's own freshness rule, applied to the newest scored reading, not to the REST data
const simChip = () => h("span", { class: "chip chip--sim rh-sim" }, "Simulated");

const dayTime = ms => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const stateOf = (r, i) => (r.asleep[i] ? "asleep" : r.moving[i] ? "awake, moving" : "awake, still");
const span = hours => (hours < 1 ? `${fmt.num(hours * 60)} minutes` : hours < 100 ? `${fmt.num(hours, hours < 10 ? 1 : 0)} hours` : `${fmt.num(hours / 24, 1)} days`);
const spanParts = hours => (hours < 1 ? [fmt.num(hours * 60), "min"] : hours < 100 ? [fmt.num(hours, hours < 10 ? 1 : 0), "hours"] : [fmt.num(hours / 24, 1), "days"]);

/** Everything the verdict rests on, counted from the readings. */
function analyse(state) {
  const r = state.readings || {}, t = r.t_ms || [], sc = r.rhythm_learned || [], th = state.thresholds || {};
  const thr = has(th.rhythm_learned) ? th.rhythm_learned : null;
  const m = /in\s+([\d,]+)/.exec(String(th.rhythm_budget || ""));
  const budgetN = m ? Number(m[1].replace(/,/g, "")) : null;
  const scored = [], crossed = [];
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < t.length; i++) {
    const v = sc[i];
    if (!has(v) || !has(t[i])) continue;
    scored.push(i);
    if (v < min) min = v;
    if (v > max) max = v;
    if (thr !== null && v > thr) crossed.push(i);
  }
  let closest = null;
  for (let k = 1; k < crossed.length; k++) {
    const hours = (t[crossed[k]] - t[crossed[k - 1]]) / HOUR;
    if (!closest || hours < closest.hours) closest = { a: crossed[k - 1], b: crossed[k], hours };
  }
  const lastT = scored.length ? t[scored[scored.length - 1]] : null;
  return { thr, budgetN, scored, crossed, crossedSet: new Set(crossed), min, max, lastT, stale: !lastT || Date.now() - lastT > STALE_MS,
    expected: budgetN ? scored.length / budgetN : null, closest, persistent: !!closest && closest.hours <= WINDOW_H, sim: new Set() };
}

/** #/rhythm?demo=second-look: a labelled stand-in. One scored reading 1 to 3 hours after the first real crossing
 *  is given that crossing's own score, so the screen's only alert state can be seen. Never linked from the screen. */
function secondLook(ctx) {
  const st = ctx.state, r = st.readings || {}, T = r.t_ms || [], S = r.rhythm_learned || [], thr = st.thresholds?.rhythm_learned;
  if (!has(thr)) return ctx;
  const c = S.findIndex((v, i) => has(v) && v > thr && has(T[i]));
  if (c < 0) return ctx;
  // the scored reading inside the window that lies furthest from the crossing, so the pair reads as two marks
  let j = -1, best = -1;
  for (let i = 0; i < T.length; i++) {
    const d = Math.abs(T[i] - T[c]);
    if (i !== c && has(S[i]) && S[i] <= thr && d <= (WINDOW_H - 0.5) * HOUR && d > best) { best = d; j = i; }
  }
  if (j < 0) return ctx;
  const S2 = S.slice(); S2[j] = S[c];
  return { ...ctx, state: { ...st, readings: { ...r, rhythm_learned: S2 } }, simulated: new Set([c, j]) };
}

export default {
  title: "Rhythm",
  css: "css/screens/rhythm.css",
  render(root, ctx) {
    if (ctx.query.demo === "second-look") ctx = secondLook(ctx);
    const off = [], A = analyse(ctx.state), r = ctx.state.readings;
    if (ctx.simulated) A.sim = ctx.simulated;
    const ev = findReceipt("rhythm")?.entry, caughtN = (ev?.numbers || []).find(x => /^learned: AF bursts flagged/i.test(x.metric));
    A.bandPeople = caughtN && has(caughtN.val?.n_band_people) ? caughtN.val.n_band_people : null;
    root.classList.add("rh");
    if (!A.scored.length || A.thr === null) {
      root.append(h("header", { class: "screen__head" },
        h("h1", { tabindex: "-1" }, "No readings to watch yet."),
        h("p", {}, "This screen sets every reading against a line. Beat-to-beat readings come from the band's raw export, not from a sync. Load a raw export and the field fills in.")),
        h("div", { class: "rh-none claim" }, receiptTab("rhythm")));
      return () => {};
    }
    // one selected reading, shared by the field, the slip and the beat pictures, and kept in the URL
    const subs = [];
    const store = { sel: null };
    const q = Number(ctx.query.reading);
    if (ctx.query.reading !== undefined && ctx.query.reading !== "" && Number.isInteger(q) && has(r.rhythm_learned[q])) store.sel = q;
    const select = i => { store.sel = i; subs.forEach(fn => fn(i)); ctx.setQuery({ reading: i === null ? null : String(i) }); };
    const onSel = fn => subs.push(fn);
    const jump = (el, view) => {
      const y = el ? el.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bar-h")) || 60) : 0;
      window.scrollTo({ top: Math.max(0, y), behavior: motion.reduced ? "instant" : "smooth" });
      ctx.setQuery({ view });
    };
    const beatsEl = beats(ctx, A, off, store, select, onSel, () => jump(null, null));
    const heroEl = hero(ctx, A, off, store, select, onSel, () => jump(beatsEl, "beats"));
    root.append(heroEl, count(ctx, A, off), beatsEl, rule(ctx, A, off), checks(ctx, A, off), proof(ctx, A, off));
    subs.forEach(fn => fn(store.sel));
    if (ctx.query.view === "beats") {       // #/rhythm?view=beats lands on the beat pictures
      const go = () => window.scrollTo({ top: Math.max(0, beatsEl.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bar-h")) || 60)), behavior: "instant" });
      const t1 = setTimeout(go, 60), t2 = setTimeout(go, 420);
      off.push(() => { clearTimeout(t1); clearTimeout(t2); });
    }
    return () => { off.forEach(fn => fn()); tip.hide(); };
  },
};

/* =====================================================================================
   HERO: the verdict in the biggest type on the page, the count as a till slip, and the field of every reading
   ===================================================================================== */
function hero(ctx, A, off, store, select, onSel, goBeats) {
  const { state } = ctx, r = state.readings, n = A.scored.length, nx = A.crossed.length;
  const firstT = r.t_ms[A.scored[0]], lastT = r.t_ms[A.scored[n - 1]];
  // what was observed, never what it means for the wearer: a low field is not reassurance
  // the same plain words the Band screen uses; "the line" is explained by the field's own label below.
  // Never "nothing that needs a second look": a low field is not reassurance (SCHEMA.md, thresholds).
  const verdict = A.persistent ? "Worth a second look." : nx ? "No repeat above the line." : "Nothing above the line.";
  const ofN = `${nx === 0 ? "None" : fmt.int(nx)} of ${fmt.int(n)} ${n === 1 ? "reading" : "readings"} crossed the line`;
  const counted = A.persistent
    ? `${ofN}, two of them ${span(A.closest.hours)} apart.`
    : `${ofN}${A.closest ? (nx === 2 ? `, ${span(A.closest.hours)} apart` : `, the closest two ${span(A.closest.hours)} apart`) : ""}.`;
  const observed = A.persistent
    ? `Two crossings inside ${WINDOW_H} hours flag a candidate irregular-rhythm episode, not a finding. A wellness screen, never a diagnosis.`
    : `This screen speaks up only when two cross within ${WINDOW_H} hours. A wellness screen, never a diagnosis. A quiet field is not an all-clear.`;
  // a quiet word for whoever opens this between midnight and 5 AM (browser clock only, no data)
  const late = new Date().getHours() < 5 ? h("p", { class: "small rh-hero__late" },
    "Checking in late? Take your time with this screen. One crossing is never an alert, and every reading here will still be here in the morning.") : null;

  const lede = A.budgetN && A.expected !== null ? h("p", { class: "rh-hero__lede" },
    h("b", {}, `About ${fmt.num(A.expected, 1)} by chance.`),
    ` At the line's budget of 1 ordinary reading in ${fmt.int(A.budgetN)}, that many of ${fmt.int(n)} would cross it by chance alone. ${A.bandPeople ? `The budget comes from ${fmt.int(A.bandPeople)} band wearers, so for one person the real figure could be several times higher or lower.` : ""}`) : null;
  const watch = h("p", { class: "small rh-hero__watch" },
    `Watching since ${fmt.dateOf(firstT)}. Latest reading scored ${fmt.stamp(lastT)}, ${fmt.ago(lastT)}. `,
    "Beat-to-beat readings come from the band's raw export, not from a sync, so the watch picks up when the next export is loaded.");

  // the slip: the count, or the one reading that is selected
  const paper = h("div", { class: "rh-slip__paper" });
  const slip = h("aside", { class: "rh-slip", "aria-label": "The count, or the selected reading", "aria-live": "polite" }, paper);
  const row = (k, v) => h("span", { class: "rh-slip__row" }, h("span", {}, k), h("span", {}, v));
  const fill = (...kids) => paper.replaceChildren(...kids.flat().filter(x => x !== null && x !== undefined && x !== false && x !== true));
  const exemplarAt = new Set([...(state.exemplars?.typical || []), ...(state.exemplars?.highest || [])].map(e => e.t_ms));
  let printed = false;
  const print = i => {
    if (i === null || !has(r.rhythm_learned[i])) {
      fill(
        h("span", { class: "rh-slip__row rh-slip__row--head" }, h("b", {}, "Even Keel"), h("span", {}, "rhythm count")),
        row("readings scored", fmt.int(n)),
        row("above the line", fmt.int(nx)),
        A.expected !== null && row("by chance, at the budget", `about ${fmt.num(A.expected, 1)}`),
        A.closest && row("closest two", `${span(A.closest.hours)} apart`),
        row("window that matters", `${WINDOW_H} hours`),
        h("span", { class: "rh-slip__line" }, A.persistent ? "= worth a second look" : `= no repeat within ${WINDOW_H} hours`),
        A.sim.size > 0 && simChip());
    } else if (r.rhythm_learned[i] > A.thr) {
      heldBack(i);
    } else {
      const v = r.rhythm_learned[i];
      fill(
        h("span", { class: "rh-slip__row rh-slip__row--head" }, h("b", {}, "Reading"), h("span", {}, dayTime(r.t_ms[i]))),
        row("score", fmt.num(v, 2)),
        row("the line", fmt.num(A.thr, 2)),
        row("so", "below the line"),
        row("you were", stateOf(r, i)),
        has(r.hr[i]) && row("heart rate", `${fmt.num(r.hr[i])} bpm`),
        beatsRow(i),
        h("span", { class: "rh-slip__line" }, "An ordinary mark on the field. Not an all-clear."),
        acts(i));
    }
    slip.classList.toggle("is-held", i !== null && has(r.rhythm_learned[i]) && r.rhythm_learned[i] > A.thr);
    if (printed) {
      animate(slip, [{ clipPath: "inset(0 -20px 100% -20px)" }, { clipPath: "inset(0 -20px -20px -20px)" }], { duration: 380, easing: "steps(8, end)", fill: "none" });
      if (i !== null && window.innerWidth < 1024) { const b = slip.getBoundingClientRect(); if (b.top > window.innerHeight - 80 || b.bottom < 60) slip.scrollIntoView({ block: "nearest", behavior: motion.reduced ? "instant" : "smooth" }); }
    }
    printed = true;
  };
  // beats in a reading against what its heart rate would give in 45 s: the plainest sign of dropped beats
  function beatsRow(i) {
    if (!has(r.n[i])) return null;
    const want = has(r.hr[i]) ? Math.round((r.hr[i] * 45) / 60) : null;
    return [row("beats in it", fmt.int(r.n[i])), want && row(`${fmt.num(r.hr[i])} bpm for 45 s gives`, `about ${fmt.int(want)}`)];
  }
  function acts(i) {
    return h("span", { class: "rh-slip__acts" },
      exemplarAt.has(r.t_ms[i]) && h("button", { class: "rh-slip__btn", type: "button", onclick: goBeats }, "See its beats"),
      h("button", { class: "rh-slip__btn", type: "button", onclick: () => select(null) }, "Back to the count"));
  }
  // a reading above the line prints a HELD BACK receipt: what crossed, how often, and why nothing was raised
  function heldBack(i) {
    const v = r.rhythm_learned[i];
    let near = null;
    for (const c of A.crossed) if (c !== i) { const d = Math.abs(r.t_ms[c] - r.t_ms[i]) / HOUR; if (near === null || d < near) near = d; }
    const isSim = A.sim.has(i);
    // two columns on a laptop (the figures, then what they mean), so the receipt stays short and clears the field
    const kids = list => list.flat().filter(x => x !== null && x !== undefined && x !== false && x !== true);
    fill(
      h("span", { class: "rh-slip__main" }, ...kids([
        h("span", { class: "rh-slip__row rh-slip__row--head" }, h("b", {}, "Even Keel"), h("span", {}, "held back")),
        h("span", { class: "rh-slip__title" }, h("b", {}, "One reading crossed the line."), h("span", { class: "stamp rh-stamp-back" }, "Held back")),
        isSim && simChip(),
        row("when", dayTime(r.t_ms[i])),
        row("score", `${fmt.num(v, 2)}, line ${fmt.num(A.thr, 2)}`),
        row("you were", stateOf(r, i)),
        has(r.hr[i]) && row("heart rate", `${fmt.num(r.hr[i])} bpm`),
        beatsRow(i),
        row(`crossed, ${fmt.dateOf(firstT)} to ${fmt.dateOf(lastT)}`, `${fmt.int(nx)} of ${fmt.int(n)}`),
        near !== null && row("nearest other crossing", span(near))])),
      h("span", { class: "rh-slip__side" },
        h("span", { class: "rh-slip__said" },
          A.budgetN && h("span", {}, `The line is set where 1 ordinary reading in ${fmt.int(A.budgetN)} crossed it${A.bandPeople ? `, on ${fmt.int(A.bandPeople)} band wearers` : ""}.`),
          h("span", {}, "We do not alert on one reading. Movement or a loose band can push one over."),
          h("span", {}, "A single reading flags a candidate irregular-rhythm episode. A candidate, not a finding."),
          h("span", {}, "A low score is not an all-clear either.")),
        acts(i)));
  }
  onSel(print);

  const f = field(ctx, A, off, store, select, onSel);
  return h("section", { class: "rh-hero" },
    h("div", { class: "rh-hero__top" },
      h("div", { class: "rh-hero__say" },
        h("p", { class: "rh-hero__kicker" }, "Irregular rhythm", A.sim.size > 0 && simChip()),
        h("h1", { tabindex: "-1" }, verdict),
        h("p", { class: "rh-hero__count" }, counted)),
      h("div", { class: "rh-hero__words" }, h("p", { class: "rh-hero__not" }, observed), late, lede, watch,
        h("div", { class: "claim" }, h("button", { class: "btn btn--quiet", type: "button", onclick: goBeats }, "See the beats"), receiptTab("rhythm"))),
      slip),
    f);
}

/* ---------- the field: every reading a mark, set against the line ---------- */
function field(ctx, A, off, store, select, onSel) {
  const { state } = ctx, r = state.readings, thr = A.thr, T = r.t_ms, S = r.rhythm_learned;
  const read = h("p", { class: "small rh-field__read", "aria-live": "polite" }, "Point at a mark, or focus the field and use the arrow keys, to read any reading.");
  const box = h("div", { class: "rh-field__box" });
  const uid = "rh" + Math.random().toString(36).slice(2, 7);
  const describe = i => `${fmt.stamp(T[i])}: ${stateOf(r, i)}${has(r.hr[i]) ? `, ${fmt.num(r.hr[i])} bpm` : ""}. Score ${fmt.num(S[i], 2)}, ${S[i] > thr ? "above" : "below"} the line.`;

  // stretches of watching, split wherever the band was silent for GAP_H hours or more
  const segs = [];
  for (const i of A.scored) {
    const last = segs[segs.length - 1];
    if (last && T[i] - last.t1 <= GAP_H * HOUR) last.t1 = T[i];
    else segs.push({ t0: T[i], t1: T[i], gap: last ? (T[i] - last.t1) / HOUR : 0 });
  }
  const segOf = new Int16Array(T.length);
  { let k = 0; for (const i of A.scored) { while (k < segs.length - 1 && T[i] > segs[k].t1) k++; segOf[i] = k; } }

  let px = null, py = null, cursor = null, flags = [], cur = -1, played = false, layerEl = null, touchy = false;
  const paintSel = i => flags.forEach(fl => { const on = fl.i === i; fl.btn.classList.toggle("is-selected", on); fl.dot.classList.toggle("is-selected", on); fl.btn.setAttribute("aria-pressed", String(on)); });
  const point = (i, announce = true) => {
    if (!cursor || i < 0 || !px) return;
    cursor.hidden = false;
    cursor.style.transform = `translate(${px[i].toFixed(1)}px, ${py[i].toFixed(1)}px)`;
    if (announce) read.textContent = describe(i);
  };
  onSel(i => { paintSel(i); if (i !== null && has(S[i])) { cur = A.scored.indexOf(i); point(i); } else if (cursor) cursor.hidden = true; });

  const draw = W => {
    const phone = W < 640, ax = phone ? 28 : 44, shadow = 7, bw = phone ? 14 : 36, capW = A.stale ? (phone ? 14 : 36) : 0;
    const plotW = W - ax - shadow;

    // widths: watched time shares the block; a stretch never gets thinner than minW
    const minW = phone ? 9 : 22, avail = plotW - bw * (segs.length - 1) - capW, durs = segs.map(sg => Math.max(sg.t1 - sg.t0, HOUR)), w = new Array(segs.length).fill(0), fixed = new Set();
    for (let pass = 0; pass < 4; pass++) {
      let tot = 0, changed = false;
      durs.forEach((d, k) => { if (!fixed.has(k)) tot += d; });
      const free = avail - fixed.size * minW;
      durs.forEach((d, k) => { if (fixed.has(k)) return void (w[k] = minW); w[k] = (free * d) / (tot || 1); if (w[k] < minW) { fixed.add(k); changed = true; } });
      if (!changed) break;
    }
    let x0 = 0;
    segs.forEach((sg, k) => { sg.x0 = x0; sg.w = w[k]; x0 += w[k] + bw; });
    px = new Float32Array(T.length); py = new Float32Array(T.length);
    for (const i of A.scored) { const sg = segs[segOf[i]]; px[i] = sg.x0 + ((T[i] - sg.t0) / ((sg.t1 - sg.t0) || 1)) * sg.w + (sg.t1 === sg.t0 ? sg.w / 2 : 0); }

    // the tags for readings above the line; two that would overlap stack, and the sky grows a row so the lower tag clears its dot
    const tagW = phone ? 68 : 136, rights = [-Infinity, -Infinity];
    const geo = A.crossed.map(i => {
      const left = Math.max(0, Math.min(plotW - tagW, px[i] - tagW / 2)), level = left > rights[0] + 6 ? 0 : left > rights[1] + 6 ? 1 : 0;
      rights[level] = left + tagW;
      return { i, left, top: level * 32 };
    });
    const extra = geo.some(gk => gk.top > 0) ? 32 : 0, skyH = (phone ? 112 : 86) + extra;
    // on a laptop the block takes what is left of the first screen, so the whole field shows without scrolling
    const boxTop = box.getBoundingClientRect().top + window.scrollY;
    const blockH = phone ? 330 : Math.round(Math.max((window.innerHeight < 800 ? 180 : 250) - extra, Math.min(460, window.innerHeight - boxTop - skyH - 30 - 16)));
    const H = skyH + blockH, axisH = 30;

    // one straight scale for the score: the block's top edge is the line itself
    let k = blockH / (thr - (A.min - 0.45));
    if (A.max > thr && (A.max - thr) * k > skyH - 34) k = (skyH - 34) / (A.max - thr);
    const y = v => skyH - (v - thr) * k, lo = thr - blockH / k;
    for (const i of A.scored) py[i] = y(S[i]);
    // a reading above the line is drawn wholly above it (its red disc is 22px with a ring), never sunk into it
    for (const i of A.crossed) py[i] = Math.min(py[i], skyH - 17);

    const svg = s("svg", { class: "rh-field__svg", width: W, height: H + axisH, viewBox: `0 0 ${W} ${H + axisH}`, "aria-hidden": "true" },
      s("defs", {}, s("pattern", { id: uid, width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
        s("rect", { width: 7, height: 7, fill: "var(--paper-lo)" }), s("line", { x1: 0, y1: 0, x2: 0, y2: 7, stroke: "var(--ink)", "stroke-width": 1.5, opacity: 0.34 }))),
      s("rect", { x: ax + shadow, y: skyH + shadow, width: plotW, height: blockH, fill: "var(--ink)" }),
      s("rect", { class: "rh-field__water", x: ax, y: skyH, width: plotW, height: blockH }));
    const breakCol = (bx, bwid, text) => {
      svg.append(s("rect", { x: bx, y: skyH, width: bwid, height: blockH, fill: `url(#${uid})` }),
        s("line", { class: "rh-field__cut", x1: bx, x2: bx, y1: skyH, y2: skyH + blockH }), s("line", { class: "rh-field__cut", x1: bx + bwid, x2: bx + bwid, y1: skyH, y2: skyH + blockH }));
      // the longest wording that fits the column's height (11px mono caps, about 8.4px a letter)
      const fit = (Array.isArray(text) ? text : [text]).find(tx => tx && tx.length * 8.4 <= blockH - 16);
      if (bwid >= 30 && fit) svg.append(s("text", { class: "rh-field__gap", transform: `translate(${bx + bwid / 2 + 4} ${skyH + blockH / 2}) rotate(-90)`, "text-anchor": "middle" }, fit));
    };
    segs.forEach((sg, kk) => { if (kk) breakCol(ax + sg.x0 - bw, bw, [`no worn readings, ${span(sg.gap)}`, span(sg.gap)]); });
    if (capW) breakCol(ax + plotW - capW, capW, ["waiting for the next export", "next export"]);
    // the side axis in words, not numbers: up is more scattered, down is steadier (numbers stay in the readout and the slip)
    const axX = ax - (phone ? 9 : 14);
    svg.append(
      s("text", { class: "chart__tick rh-field__axisword", transform: `translate(${axX} ${skyH + 8}) rotate(-90)`, "text-anchor": "end" }, blockH < 230 ? "scattered ↑" : "more scattered ↑"),
      s("text", { class: "chart__tick rh-field__axisword", transform: `translate(${axX} ${skyH + blockH - 8}) rotate(-90)`, "text-anchor": "start" }, "↓ steadier"));
    const ticks = [];
    const dayTick = (xx, ms) => { svg.append(s("line", { class: "rh-field__tick", x1: xx, x2: xx, y1: H, y2: H + 7 })); ticks.push([xx, ms]); };
    segs.forEach(sg => {
      const d = new Date(sg.t0); d.setHours(24, 0, 0, 0);
      let any = false;
      for (; d.getTime() <= sg.t1; d.setDate(d.getDate() + 1)) { any = true; dayTick(ax + sg.x0 + ((d.getTime() - sg.t0) / ((sg.t1 - sg.t0) || 1)) * sg.w, d.getTime()); }
      if (!any) dayTick(ax + sg.x0 + sg.w / 2, sg.t0);
    });
    {
      // a date label is about 44px wide on a laptop (36 on a phone); keep 10px between labels
      const half = phone ? 18 : 22, right = ax + plotW + shadow;
      let leftEdge = Infinity;
      ticks.sort((p, q) => q[0] - p[0]).forEach(([xx, ms]) => {
        const atEnd = xx > right - half - 4, mid = atEnd ? right - half : xx;
        if (mid + half + 10 > leftEdge) return;
        leftEdge = mid - half;
        svg.append(s("text", { class: "chart__tick", x: atEnd ? right : xx, y: H + 23, "text-anchor": atEnd ? "end" : "middle" }, fmt.dateOf(ms)));
      });
    }
    svg.append(s("rect", { class: "rh-field__frame", x: ax, y: skyH, width: plotW, height: blockH }),
      s("line", { class: "rh-field__line", x1: 0, x2: ax + plotW + shadow, y1: skyH, y2: skyH }));

    // the marks: asleep is a solid dot, awake is an open ring (shape first, color second)
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cv = h("canvas", { class: "rh-field__dots", width: Math.round(plotW * dpr), height: Math.round(H * dpr), "aria-hidden": "true", style: { left: `${ax}px`, width: `${plotW}px`, height: `${H}px` } });
    const g = cv.getContext("2d");
    g.scale(dpr, dpr);
    const rs = phone ? 1.6 : 2.3, rw = phone ? 2.3 : 3.2;
    g.fillStyle = CREAM;
    for (const i of A.scored) if (r.asleep[i] && !A.crossedSet.has(i)) { g.beginPath(); g.arc(px[i], py[i], rs, 0, 6.2832); g.fill(); }
    g.strokeStyle = YELLOW; g.lineWidth = phone ? 1.2 : 1.6;
    for (const i of A.scored) if (!r.asleep[i] && !A.crossedSet.has(i)) { g.beginPath(); g.arc(px[i], py[i], rw, 0, 6.2832); g.stroke(); }

    // overlay: the line's label, the readings above it (real buttons), the reading cursor
    // the line's own label goes on whichever side has no reading above the line; with no free side it keeps only its name
    const freeL = geo.length ? Math.min(...geo.map(gk => gk.left)) - 10 : plotW, freeR = geo.length ? plotW - Math.max(...geo.map(gk => gk.left + tagW)) - 10 : plotW;
    const onRight = freeR > freeL && freeL < (phone ? 150 : 380), labelW = Math.min(phone ? 170 : 380, onRight ? freeR : freeL);
    const lineLabel = h("p", { class: "rh-field__label" + (onRight ? " is-right" : "") + (labelW < 104 ? " is-short" : ""), style: { bottom: `${blockH + 9}px`, maxWidth: `${Math.max(104, labelW)}px` } },
      h("b", {}, "The line ", h("span", { class: "rh-field__thr" }, fmt.num(thr, 2))), h("span", {}, A.budgetN ? `Set where 1 ordinary reading in ${fmt.int(A.budgetN)} from ${A.bandPeople ? fmt.int(A.bandPeople) + " " : ""}band wearers the model never saw landed above it.` : "Set on band wearers the model never saw."));
    cursor = h("i", { class: "rh-field__cursor", hidden: true });
    const layer = layerEl = h("div", { class: "rh-field__layer" + (played ? "" : " is-arriving"), tabindex: "0", role: "group", style: { left: `${ax}px`, width: `${plotW}px`, height: `${H}px` },
      "aria-label": `Field of ${fmt.int(A.scored.length)} readings against the line. ${fmt.plural(A.crossed.length, "reading")} above it. Left and right arrows step through readings, up and down jump between the ones above the line, Enter opens one.` },
      lineLabel, cursor);
    flags = geo.map(({ i, left, top }, kk) => {
      const btn = h("button", { class: "rh-flag", type: "button", style: { left: `${left}px`, top: `${top}px`, width: `${tagW}px`, "--i": kk },
        "aria-label": `Above the line${A.sim.has(i) ? " (simulated)" : ""}: ${fmt.stamp(T[i])}, ${stateOf(r, i)}. Print its receipt.`, onclick: e => { e.stopPropagation(); select(store.sel === i ? null : i); } },
        phone ? fmt.dateOf(T[i]) : dayTime(T[i]), A.sim.has(i) && h("span", { class: "rh-flag__sim" }, "SIM"));
      const stem = h("i", { class: "rh-flag__stem", style: { left: `${px[i]}px`, top: `${top + 28}px`, height: `${Math.max(0, py[i] - top - 28)}px`, "--i": kk } });
      const dot = h("i", { class: "rh-flag__dot", style: { left: `${px[i]}px`, top: `${py[i]}px`, "--i": kk } });
      layer.append(stem, dot, btn);
      return { i, btn, dot };
    });
    paintSel(store.sel);
    if (store.sel !== null && has(S[store.sel])) point(store.sel, false);

    const nearest = e => {
      const b = layer.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top;
      let best = -1, bd = (e.pointerType === "mouse" ? 22 : 30) ** 2;
      for (const i of A.scored) { const dx = px[i] - mx, dy = py[i] - my, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
      return best;
    };
    const hover = e => {
      const i = nearest(e);
      if (i < 0) { tip.hide(); return; }
      cur = A.scored.indexOf(i); point(i);
      tip.show([h("b", {}, fmt.num(S[i], 2)), h("div", {}, `${S[i] > thr ? "above" : "below"} the line (${fmt.num(thr, 2)})`), h("div", {}, `${dayTime(T[i])}, ${stateOf(r, i)}`)], e.clientX, e.clientY);
    };
    layer.addEventListener("pointermove", hover);
    layer.addEventListener("pointerdown", hover);
    layer.addEventListener("pointerleave", () => { tip.hide(); if (store.sel === null) cursor.hidden = true; else point(store.sel, false); });
    const clear = () => { tip.hide(); if (store.sel === null) cursor.hidden = true; else point(store.sel, false); };
    layer.addEventListener("pointercancel", clear);
    layer.addEventListener("pointerdown", e => { touchy = e.pointerType !== "mouse"; });
    layer.addEventListener("click", e => { const i = nearest(e); if (i >= 0) select(i); });
    layer.addEventListener("keydown", e => {
      if (e.target !== layer) return;
      const N = A.scored.length;
      let nxt = cur;
      if (e.key === "ArrowRight") nxt = Math.min(N - 1, cur + 1);
      else if (e.key === "ArrowLeft") nxt = Math.max(0, cur < 0 ? N - 1 : cur - 1);
      else if (e.key === "Home") nxt = 0;
      else if (e.key === "End") nxt = N - 1;
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        const at = cur < 0 ? -1 : A.scored[cur], list = A.crossed;
        const hit = e.key === "ArrowUp" ? list.find(c => c > at) ?? list[0] : [...list].reverse().find(c => c < at) ?? list[list.length - 1];
        if (hit === undefined) return;
        nxt = A.scored.indexOf(hit);
      } else if (e.key === "Enter" || e.key === " ") { if (cur >= 0) select(A.scored[cur]); e.preventDefault(); return; }
      else if (e.key === "Escape") { select(null); return; }
      else return;
      e.preventDefault(); cur = nxt; point(A.scored[cur]);
    });

    if (!played) { played = true; wipe(cv, { duration: 1050 }); const tm = setTimeout(() => layerEl && layerEl.classList.remove("is-arriving"), 2400); off.push(() => clearTimeout(tm)); }
    return h("div", { class: "rh-field__stage", style: { height: `${H + axisH}px` } }, svg, cv, layer);
  };
  // redraw at the true width, and again if the block's place on the page or the window's height changes (late fonts, a resized window)
  let lastW = -1, lastTop = -1, lastVH = -1;
  const run = () => {
    const W = Math.round(box.clientWidth), top = Math.round(box.getBoundingClientRect().top + window.scrollY), vh = window.innerHeight;
    if (!W || (W === lastW && Math.abs(top - lastTop) < 6 && vh === lastVH)) return;
    lastW = W; lastTop = top; lastVH = vh;
    tip.hide();
    box.replaceChildren(draw(W));
  };
  const ro = new ResizeObserver(run);
  ro.observe(box);
  window.addEventListener("resize", run);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (box.isConnected) run(); });
  const onScroll = () => { if (!touchy) return; touchy = false; tip.hide(); if (cursor && store.sel === null) cursor.hidden = true; };
  window.addEventListener("scroll", onScroll, { passive: true });
  off.push(() => { ro.disconnect(); window.removeEventListener("resize", run); window.removeEventListener("scroll", onScroll); });

  const key = h("ul", { class: "rh-key micro" },
    h("li", {}, h("i", { class: "rh-key__dot" }), `Asleep (${fmt.int(A.scored.filter(i => r.asleep[i]).length)})`),
    h("li", {}, h("i", { class: "rh-key__ring" }), `Awake (${fmt.int(A.scored.filter(i => !r.asleep[i]).length)})`),
    h("li", {}, h("i", { class: "rh-key__hot" }), `Above the line (${fmt.int(A.crossed.length)})`),
    h("li", {}, h("i", { class: "rh-key__gap" }), `No worn readings for ${GAP_H} hours or more`));
  // the day counts include readings taken off the wrist, which were never scored; say how many
  const dayTotal = (state.days || []).reduce((a, d) => a + (has(d.readings) ? d.readings : 0), 0), offWrist = dayTotal - A.scored.length;
  const table = h("div", { class: "sr-only" },
    h("table", {}, h("caption", {}, `Readings and readings above the line, by day.${offWrist > 0 ? ` The day counts include ${fmt.plural(offWrist, "reading")} taken off the wrist, not scored.` : ""}`),
      h("thead", {}, h("tr", {}, h("th", {}, "Day"), h("th", {}, "Readings, including off the wrist"), h("th", {}, "Above the line"))),
      h("tbody", {}, (state.days || []).map(d => h("tr", {}, h("th", {}, fmt.day(d.local_date)), h("td", {}, fmt.int(d.readings)), h("td", {}, fmt.int(d.rhythm_flags)))))),
    h("ul", {}, A.crossed.map(i => h("li", {}, describe(i)))));
  // the key sits above the field, so the marks are explained in the first screen
  return h("figure", { class: "rh-field" }, key, box,
    h("figcaption", { class: "rh-field__foot" }, read,
      h("p", { class: "micro rh-field__axis" }, "Up the side: the score, how uneven the gaps between beats looked to the model. Along the bottom: time, with long stretches of no worn readings cut out (hatched). Tap a reading above the line to print its receipt.")), table);
}

/* =====================================================================================
   THE COUNT: crossed, what the budget allows by chance, how far apart
   ===================================================================================== */
function count(ctx, A, off) {
  const n = A.scored.length, nx = A.crossed.length, r = ctx.state.readings;
  const gap = A.closest ? spanParts(A.closest.hours) : null;
  const cell = (cls, num, unit, label, note) => h("div", { class: "rh-count__cell " + cls },
    h("p", { class: "rh-count__k" }, label),
    h("p", { class: "num rh-count__num" }, num, unit && h("span", { class: "unit" }, unit)),
    h("p", { class: "rh-count__note" }, note));
  const hot = cell("rh-count__cell--hot", fmt.int(nx), null, "Above the line", `Out of ${fmt.plural(n, "scored reading")}.${r.t_ms.length > n ? ` ${fmt.int(r.t_ms.length - n)} more could not be scored: the band was off the wrist.` : ""}`);
  off.push(reveal(hot, { threshold: 0.3 }));
  return h("section", { class: "section rh-count" },
    h("div", { class: "rh-head" },
      h("h2", {}, "How that was counted"),
      h("p", { class: "section__lede" }, A.budgetN
        ? `The line is not a medical cutoff. It is set high enough that only about 1 ordinary reading in ${fmt.int(A.budgetN)}${A.bandPeople ? ` from ${fmt.int(A.bandPeople)} band wearers` : ""} crossed it by chance, which keeps false flags rare.`
        : "The line is not a medical cutoff. It is set high enough to keep false flags rare, on band wearers the model never saw.")),
    h("div", { class: "rh-count__row" },
      hot,
      A.expected !== null
        ? cell("", fmt.num(A.expected, 1), null, "By chance, at the budget", `${fmt.int(n)} readings at 1 in ${fmt.int(A.budgetN)}.${A.bandPeople ? ` The budget comes from ${fmt.int(A.bandPeople)} band wearers, so for one person the real figure could be several times higher or lower.` : ""} ${nx <= Math.ceil(A.expected) ? "This count is about what chance alone puts there. It does not point to a problem, and it is not an all-clear." : "That is more than chance alone usually gives, and movement or a loose band can add crossings too. What matters is whether two land close together: the rule below."}`)
        : cell("", "n/a", null, "By chance, at the budget", "The data does not say how the line was budgeted, so this is unknown."),
      gap
        ? cell("", gap[0], gap[1], "Between the closest two", A.persistent ? `That is inside the ${WINDOW_H}-hour window, so the words change to: worth a second look.` : `Far outside the ${WINDOW_H}-hour window. Two that close together is the only thing that would change the words on this screen.`)
        : cell("", "0", "pairs", "Close together", nx ? `Only one reading is above the line, so there is no pair to measure against the ${WINDOW_H}-hour window.` : `Nothing is above the line, so there is no pair to measure against the ${WINDOW_H}-hour window.`)));
}

/* =====================================================================================
   BEAT AGAINST BEAT: each gap between heartbeats set against the next one
   ===================================================================================== */
function beats(ctx, A, off, store, select, onSel, goField) {
  const { state } = ctx, r = state.readings, ex = state.exemplars || {};
  const at = new Map(r.t_ms.map((ms, i) => [ms, i]));
  const RANK = ["Highest score", "2nd highest", "3rd highest", "4th highest"];
  const items = [...(ex.typical || []).map(e => ({ e, rank: "A typical reading" })), ...(ex.highest || []).map((e, k) => ({ e, rank: RANK[k] || `${k + 1}th highest` }))]
    .filter(it => Array.isArray(it.e.rr_ms) && it.e.rr_ms.length > 2);
  const all = items.flatMap(it => it.e.rr_ms);
  const lo = all.length ? Math.floor((Math.min(...all) - 40) / 100) * 100 : 0, hi = all.length ? Math.ceil((Math.max(...all) + 40) / 100) * 100 : 1;
  const u = v => ((v - lo) / (hi - lo)) * 100;
  const figs = items.map(({ e, rank }, fk) => {
    const first = fk === 0;
    const rr = e.rr_ms, idx = at.get(e.t_ms), over = has(A.thr) && e.rhythm_learned > A.thr, tone = heat(e.hr), ink = inkOn(e.hr), dark = ink === "#0C0A08";
    const ratio = Math.max(...rr) / Math.min(...rr);      // how many times longer the longest gap was than the shortest: what the eye reads as the size of the cloud
    const svg = s("svg", { viewBox: "0 0 100 100", role: "img", "aria-label": `${rank}: ${rr.length - 1} pairs of beats. Gaps between beats ran from ${fmt.int(Math.min(...rr))} to ${fmt.int(Math.max(...rr))} milliseconds. The longest gap was ${fmt.num(ratio, 1)} times the shortest.` },
      s("line", { class: "rh-beat__diag", x1: 0, y1: 100, x2: 100, y2: 0 }),
      rr.slice(0, -1).map((v, i) => s("circle", { class: "rh-beat__dot", cx: u(v).toFixed(2), cy: (100 - u(rr[i + 1])).toFixed(2), r: 3.1, style: { "--i": i } })));
    const fig = h("figure", { class: "rh-beat" + (over ? " is-over" : ""), dataset: idx !== undefined ? { idx: String(idx) } : {}, style: { "--tone": tone, "--tone-ink": ink, "--tone-ring": dark ? "var(--paper-hi)" : "var(--ink)" } },
      h("h3", { class: "rh-beat__rank" }, rank),
      h("div", { class: "rh-beat__block" }, svg),
      // the same axis ends under every picture (so the row stays level); the first one also says what is plotted
      h("p", { class: "micro rh-beat__axis", "aria-hidden": "true" }, h("span", {}, `${fmt.int(lo)} ms`), h("span", {}, first ? "each gap, then the next" : ""), h("span", {}, `${fmt.int(hi)} ms`)),
      h("figcaption", {},
        h("p", { class: "rh-beat__jump" }, h("b", { class: "num" }, fmt.num(ratio, 1), h("i", {}, "×")), h("span", {}, "the longest gap over the shortest")),
        h("b", {}, dayTime(e.t_ms)),
        h("span", {}, `${idx !== undefined ? stateOf(r, idx) : e.asleep ? "asleep" : "awake"}, ${fmt.num(e.hr)} bpm, ${fmt.int(rr.length)} beats`),
        h("span", {}, `Score ${fmt.num(e.rhythm_learned, 2)}, ${over ? "above the line" : "below the line"}`),
        idx !== undefined && over && h("button", { class: "rh-beat__find", type: "button", onclick: () => { select(idx); goField(); } }, "Find it on the field")));
    off.push(reveal(fig, { threshold: 0.25 }));
    return fig;
  });
  onSel(i => figs.forEach(f => f.classList.toggle("is-selected", i !== null && f.dataset.idx === String(i))));
  const hrs = items.map(it => it.e.hr).filter(has);
  return h("section", { class: "section rh-beats", id: "rh-beats" },
    h("div", { class: "rh-head" },
      h("h2", {}, "Beat against beat"),
      h("p", { class: "section__lede" }, "Each dot sets one gap between heartbeats against the very next gap. A steady rhythm stacks its dots into a tight cloud on the diagonal. An irregular one throws them wide, and so does a band that slipped: a loose or moving wrist drops and doubles beats, and the picture scatters the same way.")),
    items.length
      ? h("div", { class: "rh-beats__grid", style: { "--n": items.length } }, figs)
      : h("p", { class: "rh-none" }, "No beat-to-beat pictures in this snapshot yet. They arrive with the next raw export."),
    h("div", { class: "claim rh-beats__claim" },
      h("p", { class: "small" }, `Across and up both run from ${fmt.int(lo)} to ${fmt.int(hi)} milliseconds on every picture, so the clouds compare fairly. `,
        hrs.length ? `Each block is the color of that reading's heart rate (${fmt.num(Math.min(...hrs))} to ${fmt.num(Math.max(...hrs))} bpm here), the same scale as the map on Now. ` : "",
        "From one picture alone, this screen cannot say whether the scatter came from the heart or from the wrist."),
      receiptTab("rhythm")));
}

/* =====================================================================================
   THE RULE: one reading is never an alert
   ===================================================================================== */
function rule(ctx, A, off) {
  const r = ctx.state.readings, c = A.closest;
  // the pair that is closest together, drawn to scale against the window
  const domain = c ? Math.max(c.hours, WINDOW_H * 1.6) : WINDOW_H * 6;
  const pct = hrs => `${((hrs / domain) * 100).toFixed(2)}%`;
  const gapParts = c ? spanParts(c.hours) : null;
  const strip = h("div", { class: "rh-gap", role: "img", "aria-label": c
    ? `The two closest readings above the line were ${span(c.hours)} apart. The window that matters is ${WINDOW_H} hours.`
    : `The window that matters is ${WINDOW_H} hours. There is no pair of readings above the line to set against it.` },
    h("div", { class: "rh-gap__nums" },
      h("p", { class: "rh-gap__n" }, h("b", { class: "num" }, String(WINDOW_H)), h("span", {}, "hours: the window")),
      c && h("p", { class: "rh-gap__n rh-gap__n--far" }, h("b", { class: "num" }, gapParts[0]), h("span", {}, `${gapParts[1]}: how far apart they really were`))),
    h("div", { class: "rh-gap__track", style: { "--win": pct(WINDOW_H), "--far": c ? pct(c.hours) : "0%" } },
      h("i", { class: "rh-gap__win" }),
      h("span", { class: "rh-gap__brk micro" }, h("b", {}, `the ${WINDOW_H}-hour window`)),
      c && h("i", { class: "rh-gap__line" }),
      A.crossed.length > 0 && h("i", { class: "rh-gap__dot", style: { left: "0%" } }),
      c && h("i", { class: "rh-gap__dot", style: { left: pct(c.hours) } })),
    h("div", { class: "rh-gap__ends micro" },
      h("span", {}, c ? dayTime(r.t_ms[c.a]) : A.crossed.length ? dayTime(r.t_ms[A.crossed[0]]) : "No reading above the line"),
      c && h("span", {}, dayTime(r.t_ms[c.b]))));
  off.push(reveal(strip, { threshold: 0.4 }));
  const step = (k, title, text) => h("li", { class: "rh-step" }, h("span", { class: "num rh-step__k" }, k), h("h3", {}, title), h("p", {}, text));
  return h("section", { class: "rh-rule" },
    h("div", { class: "rh-head" },
      h("h2", {}, "One reading is never an alert"),
      h("p", { class: "section__lede" }, A.persistent
        ? `Two readings above the line fell inside the same ${WINDOW_H} hours. That, and only that, moves this screen, and only as far as the three steps below.`
        : `A reading above the line stays a mark on the field. Only two of them inside the same ${WINDOW_H} hours would move this screen, and then only as far as the three steps below.`)),
    strip,
    h("ol", { class: "rh-steps" },
      step("1", `Two crossings within ${WINDOW_H} hours`, "We wait for a repeat. One reading on its own never changes the words on this screen, however high it scores."),
      step("2", "The words change", "The screen reads \"worth a second look\". A still, seated 3-minute check sent from the phone is one way to look again, and it is scored below; this screen does not start one. Sitting still makes slips less likely, not impossible."),
      step("3", "Where this app stops", "No alarm, no diagnosis and no medical advice. The headline changes to \"worth a second look\" and stops there.")),
    h("p", { class: "micro rh-rule__fine" }, `The ${WINDOW_H}-hour window is this app's own rule of thumb. It has not been tested.`));
}

/* =====================================================================================
   THE RECEIPT: validation, the lower final test, and what has never been shown
   ===================================================================================== */
function proof(ctx, A, off) {
  const rec = findReceipt("rhythm"), e = rec ? rec.entry : null, nums = e ? e.numbers || [] : [];
  const caught = nums.find(x => /^learned: AF bursts flagged/i.test(x.metric)), wrong = nums.find(x => /^learned: normal-rhythm/i.test(x.metric)), nofit = nums.find(x => /^no-fit: AF bursts/i.test(x.metric));
  const obj = x => (x && typeof x === "object" && has(x.value) ? x : null);
  const track = ctx.program?.tracks?.rhythm, g = gradeFor("rhythm"), built = ctx.state.meta?.generated_local;
  const pc = v => fmt.num(v * 100);

  const bar = (label, res, tone) => {
    if (!res) return null;
    const ci = Array.isArray(res.ci95) ? res.ci95 : null;
    const el = h("div", { class: "rh-ci", style: { "--v": `${res.value * 100}%`, "--lo": ci ? `${ci[0] * 100}%` : `${res.value * 100}%`, "--hi": ci ? `${ci[1] * 100}%` : `${res.value * 100}%` } },
      h("p", { class: "rh-ci__k" }, label, has(res.n_subjects) ? `, ${fmt.int(res.n_subjects)} people` : ""),
      h("p", { class: "num rh-ci__num" }, pc(res.value), h("span", { class: "unit" }, "%")),
      h("div", { class: "rh-ci__track", role: "img", "aria-label": `${label}: ${pc(res.value)} percent${ci ? `, 95% interval ${pc(ci[0])} to ${pc(ci[1])} percent` : ""}.` },
        h("i", { class: "rh-ci__band" + (tone ? " " + tone : "") }), h("i", { class: "rh-ci__mark" }),
        ci && h("span", { class: "rh-ci__lo" }, pc(ci[0])), ci && h("span", { class: "rh-ci__hi" }, pc(ci[1]))),
      h("p", { class: "micro rh-ci__scale" }, h("span", {}, "0"), h("span", {}, ci ? `95% interval ${pc(ci[0])} to ${pc(ci[1])}` : ""), h("span", {}, "100%")));
    off.push(reveal(el, { threshold: 0.4 }));
    return el;
  };
  const val = caught ? obj(caught.val) : null, fin = caught ? obj(caught.final) : null;
  const cell = x => (obj(x) ? (Array.isArray(x.ci95) ? fmt.interval(x.value, x.ci95[0], x.ci95[1]) : fmt.num(x.value, 3)) : typeof x === "string" ? x : "n/a");
  const item = (title, who, n) => n && h("div", { class: "receipt__item" },
    h("dt", {}, title), h("dd", { class: "who" }, who),
    h("dd", { class: "receipt__row" }, h("span", {}, "validation"), h("span", {}, cell(n.val))),
    h("dd", { class: "receipt__row" }, h("span", {}, "final test"), h("span", {}, cell(n.final))));
  const big = stamp(g.grade);
  // the grade sentence, built from the numbers on this receipt (the shared one claims a budget the numbers do not keep)
  const in5 = x => `about ${fmt.int(Math.round(x.value * 5))} in 5`, pct1 = x => `${fmt.num(x.value * 100, 1)}%`;
  const wv = wrong ? obj(wrong.val) : null, wf = wrong ? obj(wrong.final) : null, budget = A.budgetN ? 1 / A.budgetN : null;
  const gradeLine = val && fin && wv && wf
    ? `Flagged ${in5(val)} AF-like stretches on validation and ${in5(fin)} on the final test, with a wide interval. Mistaken flags on steady rhythms ran at ${pct1(wv)} and ${pct1(wf)}${budget !== null ? (wv.value > budget && wf.value > budget ? `, above the 1-in-${fmt.int(A.budgetN)} budget` : `, against a 1-in-${fmt.int(A.budgetN)} budget`) : ""}. It has never been tested on a real episode from this band.`
    : g.why;
  const caveat1 = String(e?.caveat || "").split(/(?<=\.)\s/)[0];

  const till = e && h("article", { class: "rh-till", "aria-label": "Receipt: irregular rhythm score" },
    h("div", { class: "rh-till__paper" },
      h("header", { class: "rh-till__head" }, h("b", {}, "Even Keel"), h("span", {}, "receipt")),
      h("div", { class: "rh-till__title" }, h("h3", {}, rec.name), big),
      built && h("p", { class: "who" }, `Printed from data built ${built}`),
      h("hr", { class: "receipt__cut" }),
      h("dl", {},
        val && fin && h("div", { class: "receipt__item" }, h("dt", {}, "people it had never seen"),
          h("dd", { class: "receipt__row" }, h("span", {}, "validation"), h("span", {}, fmt.int(val.n_subjects))),
          h("dd", { class: "receipt__row" }, h("span", {}, "final test"), h("span", {}, fmt.int(fin.n_subjects))),
          has(val.n_band_people) && h("dd", { class: "receipt__row" }, h("span", {}, "band wearers who set the line"), h("span", {}, `${fmt.int(val.n_band_people)} / ${fmt.int(fin.n_band_people)}`))),
        item("irregular (AF-like) stretches flagged", "public ECG recordings, degraded to mimic the band", caught),
        item("steady-rhythm stretches flagged by mistake", wrong ? wrong.people : "", wrong),
        item("simpler no-fit score, AF-like stretches flagged", "kept as a sanity check", nofit),
        h("div", { class: "receipt__item" }, h("dt", {}, "real cases tested on this band"),
          h("dd", { class: "receipt__row" }, h("span", {}, "tested on it"), h("span", {}, "none yet"))),
        track && h("div", { class: "receipt__item" }, h("dt", {}, "methods tried on the way"),
          h("dd", { class: "receipt__row" }, h("span", {}, "candidates"), h("span", {}, fmt.int(track.candidates))),
          h("dd", { class: "receipt__row" }, h("span", {}, "given the one-time final test"), h("span", {}, fmt.int(track.final))))),
      h("p", { class: "who" }, "Value [95% interval over people]."),
      h("hr", { class: "receipt__cut" }),
      h("h4", {}, "What it cannot tell you"), h("p", {}, caveat1),
      e.do_not_claim && e.do_not_claim !== "-" && h("h4", {}, "We never claim"), e.do_not_claim && e.do_not_claim !== "-" && h("p", {}, e.do_not_claim),
      h("hr", { class: "receipt__cut" }),
      h("p", { class: "rh-till__grade" }, gradeLine),
      h("p", { class: "receipt__foot" }, e.candidate)));
  if (till) off.push(reveal(till, { threshold: 0.15 }));

  const never = h("div", { class: "rh-never" },
    h("h3", {}, "It has never been tested on a real case from this band."),
    h("p", {}, "Every irregular-rhythm example in its testing came from public ECG recordings, degraded to look like wrist-band data. How often it would catch a real episode on this band is unknown, so a quiet field is never an all-clear."));
  off.push(reveal(never, { threshold: 0.4 }));

  return h("section", { class: "section rh-proof" },
    h("div", { class: "rh-head" },
      h("h2", {}, "The receipt"),
      h("p", { class: "section__lede" }, "The method was frozen, then run on sealed recordings from people it had never seen: once to validate, once more as a final test. The final test came back lower, and both are printed here.")),
    h("div", { class: "rh-proof__grid" },
      h("div", { class: "rh-proof__left" },
        val || fin ? h("div", { class: "rh-proof__bars" },
          h("p", { class: "rh-proof__k" }, "Stretches of irregular rhythm it flagged, in public ECG recordings degraded to mimic the band"),
          bar("Sealed validation", val), bar("One-time final test", fin, "is-wide")) : null,
        never,
        h("div", { class: "claim" },
          h("p", { class: "small" }, wrong && obj(wrong.val) && obj(wrong.final)
            ? `On steady rhythms it flagged ${fmt.num(wrong.val.value * 100, 1)}% by mistake on validation (interval ${fmt.num(wrong.val.ci95?.[0] * 100, 1)} to ${fmt.num(wrong.val.ci95?.[1] * 100, 1)}%) and ${fmt.num(wrong.final.value * 100, 1)}% on the final test (${fmt.num(wrong.final.ci95?.[0] * 100, 1)} to ${fmt.num(wrong.final.ci95?.[1] * 100, 1)}%). Open the receipt for every figure and the method's name.`
            : "Open the receipt for every figure and the method's name."),
          receiptTab("rhythm", { label: "Full receipt" }))),
      till));
}
