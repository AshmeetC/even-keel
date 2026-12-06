// TWIN: "if you keep this up, this is what we expect", said honestly.
//   keep    IF YOU KEEP THIS UP: the wearer's habits, each placed in the published group of every study that measured it
//   whatif  WHAT IF: a slider moves a second mark along the same published curve; KEEP THIS UP beside CHANGE THIS
//   locked  YOUR OWN TWIN, LOCKED: the personal day-ahead twin, the nights it still needs, and the test it failed
// Every figure is read from data/longview.json, state.habits / state.nights, data/evidence.json or twin/twin_final.json.
// No ratio is computed for the wearer, read between published points, divided, scaled or combined (SCHEMA.md 2.10, 6).
// URL states: #/twin?section=keep|whatif|locked   &habit=sleep_hours|sleep_onset_clock   &curve=<curve id>   &to=<value>
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { screenHead } from "../ui/screenhead.js";
import { has, isRef, groupFor, spanOf, sayRatio, sayInterval, groupName, sayValue, SLIDERS, drawWhatIf, chartPads, headcount } from "./twin/curves.js";
import { figureReceipt, twinReceipt, openPaper, wordStamp, NOT_YOU, studyLines } from "./twin/receipts.js";

const FILES = { longview: new URL("../../data/longview.json", import.meta.url), twin: new URL("../../data/twin_final.json", import.meta.url) };
let filesP = null;
const loadFiles = () => (filesP ||= Promise.all(Object.values(FILES).map(u => fetch(u, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).catch(() => null)))
  .then(([longview, twin]) => ({ longview, twin })));

const ORDER = ["sleep_hours", "sleep_onset_clock", "sleep_regularity_index", "steps_per_day"];
const WORD = { sleep_hours: "Hours asleep", sleep_onset_clock: "Falling asleep at", sleep_regularity_index: "Sleep regularity", steps_per_day: "Steps a day" };
const UNIT = { sleep_hours: "h a night on average", sleep_onset_clock: "median", sleep_regularity_index: "index, up to 100", steps_per_day: "median" };
const TWIN_NIGHTS = 60, TWIN_NIGHTS_HI = 90;

/** The wearer's habits: state.habits when the build made it; otherwise hours asleep from state.nights (a signed-in visitor). */
function habitsOf(state) {
  const hb = state?.habits?.habits;
  if (hb && Object.keys(hb).length) return { habits: hb, positions: state.habits.positions || [], computed: false };
  const hrs = (state?.nights || []).map(n => n.hours_asleep).filter(v => typeof v === "number" && v > 0);
  if (hrs.length < 5) return { habits: {}, positions: [], computed: true, have: hrs.length };
  const mean = hrs.reduce((a, b) => a + b, 0) / hrs.length;
  return { habits: { sleep_hours: { value: Math.round(mean * 100) / 100, n_nights: hrs.length, enough: true, computed: true } }, positions: [], computed: true };
}
const daysWord = hb => (hb.n_day_pairs !== undefined ? `${fmt.int(hb.n_day_pairs)} pairs of days` : hb.n_nights !== undefined ? `${fmt.int(hb.n_nights)} nights` : `${fmt.int(hb.n_days)} days`);
const bigValue = (metric, hb) => {
  if (metric === "sleep_onset_clock") { const w = sayValue(metric, hb.value, hb); const m = /^(\d+(?::\d\d)?)\s*(AM|PM)$/.exec(w); return m ? [m[1], m[2]] : [w, ""]; }
  if (metric === "sleep_hours") return [fmt.num(hb.value, 1), "h"];
  if (metric === "steps_per_day") return [fmt.int(hb.value), ""];
  return [fmt.num(hb.value, 1), ""];
};
const studyName = st => String(st.study || "").replace(/(\d{4})$/, " $1").replace(/^\w/, c => c.toUpperCase());

export default {
  title: "Twin",
  css: "css/screens/twin.css",
  render(root, ctx) {
    ctx = { ...ctx, query: ctx.query || {}, setQuery: ctx.setQuery || (() => {}) };
    const state = ctx.state || {}, nights = Array.isArray(state.nights) ? state.nights : [];
    const offs = [];
    let sheet = null;
    const open = (el, label) => { sheet = openPaper(el, label, () => { sheet = null; }); };

    root.append(screenHead({
      title: "Twin",
      kicker: "If you keep this up",
      lede: "If you keep this up, here is what studies of other people found. Your own twin stays locked until it passes its own test.",
      stat: { value: String(nights.length), unit: `of ${TWIN_NIGHTS}`, label: "nights on file toward your own twin", tone: "yellow" },
    }));
    const secKeep = h("section", { class: "section tw-keep", id: "tw-keep", dataset: { part: "keep" } }, h("p", { class: "micro" }, "Loading the published studies."));
    const secWhat = h("section", { class: "section tw-what", id: "tw-whatif", dataset: { part: "whatif" } });
    const secLock = h("section", { class: "section tw-lock", id: "tw-locked", dataset: { part: "locked" } });
    // studies of other people cannot say what a habit does for this person; a trial on themselves can
    const secNext = h("section", { class: "section tw-next" },
      h("p", { class: "section__lede" }, "Studies of other people cannot say what a habit does for you. ", h("a", { href: "#/trials?section=start" }, "Test one on yourself in Trials"), ": 14 nights, a coin each evening, a verdict receipt."));
    root.append(secKeep, secWhat, secNext, secLock);

    let alive = true;
    loadFiles().then(files => {
      if (!alive) return;
      const L = files.longview;
      const H = habitsOf(state);
      const placeable = metric => (L?.studies || []).filter(st => st.wearer_metric === metric && st.place_wearer && (st.points || []).length);
      fillKeep(secKeep, L, H, placeable, open);
      fillWhat(secWhat, L, H, placeable, ctx, open, offs);
      fillLock(secLock, ctx, files.twin, nights, open);
      const want = { keep: secKeep, whatif: secWhat, locked: secLock }[ctx.query.section];
      if (want) setTimeout(() => want.scrollIntoView({ block: "start" }), 60);
      // review pictures: #/twin?paper=<curve id> opens that figure's receipt, ?paper=dayahead the tried twin's
      if (ctx.query.paper) setTimeout(() => {
        const btn = ctx.query.paper === "dayahead" ? secLock.querySelector(".tw-lock__right") : secKeep.querySelector(`.tw-tile[data-curve="${CSS.escape(ctx.query.paper)}"]`);
        if (btn) btn.click();
      }, 120);
    });
    return () => { alive = false; for (const f of offs) try { f(); } catch { /* gone */ } if (sheet) sheet.close(true); };
  },
};

/* ---------- 1. IF YOU KEEP THIS UP ---------- */
function fillKeep(sec, L, H, placeable, open) {
  sec.replaceChildren();
  sec.append(h("div", { class: "tw-sechead" },
    h("h2", {}, "If you keep this up"),
    h("p", { class: "section__lede" }, "Your last nights, as habits. Where a large study grouped people by the same habit, here is the group that holds your value and what the study found for those people. The studies used their own devices, not this band.")));
  if (!L) { sec.append(panel("The studies did not load", "This screen reads data/longview.json. Reload the page to try again.")); return; }
  const metrics = ORDER.filter(m => H.habits[m] && H.habits[m].enough !== false && has(H.habits[m].value) && placeable(m).length);
  if (!metrics.length) {
    sec.append(panel("Not enough nights yet", H.computed && has(H.have)
      ? `Your habits are summarized from at least 5 nights with hours asleep. ${fmt.plural(H.have, "night")} on file so far.`
      : "Your habits are summarized once enough nights are on file. Sync the band and come back."));
    return;
  }
  for (const m of metrics) {
    const hb = H.habits[m], [v, u] = bigValue(m, hb);
    const row = h("div", { class: "tw-habit" });
    row.append(h("div", { class: "tw-habit__you", dataset: { tone: m === "steps_per_day" ? "orange" : m === "sleep_hours" ? "blue" : m === "sleep_onset_clock" ? "pink" : "yellow" } },
      h("p", { class: "tw-habit__word" }, WORD[m]),
      h("span", { class: `num tw-habit__num${(v + u).length > 4 ? " is-long" : ""}` }, v, u && h("span", { class: "unit" }, u)),
      h("p", { class: "tw-habit__days" }, `${UNIT[m]}, from ${daysWord(hb)}`, hb.computed ? ", worked out in this browser" : ""),
      wordStamp("Provisional", { cls: "tw-stamp--prov" })));
    const tiles = h("div", { class: "tw-tiles" });
    for (const st of placeable(m)) {
      const t = tile(st, m, hb, H.positions.find(p => p.curve_id === st.id), open);
      if (t) tiles.append(t);
    }
    row.append(tiles);
    sec.append(row);
  }
  sec.append(h("p", { class: "tw-foot" }, ...(L.how_to_read || []).slice(0, 2).map(t => t + " "), "Positions rest on few nights and can cross a group boundary within their own spread."));
}

function tile(st, metric, hb, pos, open) {
  const g = groupFor(st, hb.value);
  let big, tag = null, line, sub = null, tone = "paper", word = false;
  if (g) {
    big = fmt.num(g.ratio, 2);
    if (isRef(g)) { tag = "Reference group"; tone = "paper"; }
    else { tag = String(st.ratio_type || "").split(",")[0]; tone = g.ratio > 1 ? "red" : "yellow"; }
    line = `The study's group that holds your value: ${groupName(st, g).replace(/^\w/, c => c.toLowerCase())}.`;
    sub = isRef(g) ? `The group the others are compared with.` : `${sayInterval(g)}, against ${st.reference_level.replace(/^\w/, c => c.toLowerCase()).replace(/\.$/, "")}.`;
  } else if (pos && pos.status === "between_published_points" && pos.lower_point && pos.upper_point) {
    big = "Between"; tone = "paper"; word = true;
    const e = p => (metric === "steps_per_day" ? `${fmt.int(p.exposure)} steps` : fmt.num(p.exposure, 2));
    line = `Your value sits between two published points: ${e(pos.lower_point)} (${fmt.num(pos.lower_point.ratio, 2)}) and ${e(pos.upper_point)} (${fmt.num(pos.upper_point.ratio, 2)}).`;
    sub = "Nothing is read between them.";
  } else if (pos && pos.status === "below_lowest_published_point") {
    big = "Below"; tone = "paper"; word = true;
    line = "Your value is below the lowest published point.";
    sub = "Nothing is known from a curve outside its published points.";
  } else return null;
  const caveat60 = /paluch2023/.test(st.id) ? (st.caveats || []).find(c => /60/.test(c))
    : /nikbakhtian2021/.test(st.id) ? (st.caveats || []).find(c => /^In men/.test(c)) : null;
  // Windred 2024: the ratios come from the fully adjusted model, not from everyone studied (SCHEMA.md 6)
  const adj = /from the ([\d,]+) in the fully adjusted model/.exec(headcount(st));
  const who = adj ? `${adj[1]} people, adjusted model` : `${headcount(st)} people`;
  const marks = [{ word: "You", value: hb.value, group: g, own: true }];
  return h("button", { class: "tw-tile", type: "button", dataset: { tone, curve: st.id }, "aria-label": `${st.outcome}, ${studyName(st)}. Open its receipt.`,
    onclick: () => open(figureReceipt(st, marks, hb), `Receipt for ${st.outcome}`) },
    h("span", { class: "tw-tile__study" }, `${studyName(st)} · ${who}`),
    h("span", { class: "tw-tile__outcome" }, st.outcome.replace(/\s*\(.*\)$/, "")),
    h("span", { class: "tw-tile__fig" }, h("span", { class: `num${word ? " is-word" : ""}` }, big), tag && h("span", { class: "tw-tile__tag" }, tag)),
    h("span", { class: "tw-tile__line" }, line),
    sub && h("span", { class: "tw-tile__sub" }, sub),
    caveat60 && h("span", { class: "tw-tile__sub" }, caveat60),
    h("span", { class: "tw-tile__stamp" }, NOT_YOU),
    h("span", { class: "tw-tile__open" }, "Receipt"));
}

function panel(title, words) {
  return h("div", { class: "empty tw-empty" }, h("h2", {}, title), h("p", {}, words));
}

/* ---------- 2. WHAT IF ---------- */
function fillWhat(sec, L, H, placeable, ctx, open, offs) {
  sec.replaceChildren(h("div", { class: "tw-sechead" },
    h("h2", {}, "What if"),
    h("p", { class: "section__lede" }, "Drag to another level. The red mark moves along the same published curve, and the study's own figure for the group at that level prints beside the group that holds your value. It is what the study found for other people, never a promise.")));
  if (!L) return;
  const metrics = Object.keys(SLIDERS).filter(m => H.habits[m] && H.habits[m].enough !== false && has(H.habits[m].value)
    && placeable(m).some(st => (st.points || []).some(p => spanOf(p))));
  if (!metrics.length) { sec.append(panel("Nothing to move yet", "The slider needs your own hours asleep or time of falling asleep from at least 5 nights.")); return; }
  const q = ctx.query;
  let metric = metrics.includes(q.habit) ? q.habit : metrics[0];
  const curvesFor = m => placeable(m).filter(st => (st.points || []).some(p => spanOf(p)));
  let curve = curvesFor(metric).find(st => st.id === q.curve) || curvesFor(metric)[0];
  // the slider's range always holds the wearer's own value, so the KEEP mark never sits pinned to an edge away from it
  const cfgOf = m => {
    const c = SLIDERS[m], k = H.habits[m].value;
    return { ...c, min: Math.min(c.min, Math.floor(k / c.step) * c.step), max: Math.max(c.max, Math.ceil(k / c.step) * c.step) };
  };
  const cfg0 = cfgOf(metric);
  const snap = (v, cfg) => Math.max(cfg.min, Math.min(cfg.max, Math.round(v / cfg.step) * cfg.step));
  // a starting point in another published group than yours, so the two blocks differ; never presented as a target
  const defaultTo = (m, cfg) => {
    const k = H.habits[m].value;
    return snap(m === "sleep_hours" ? (k <= 8 ? k + 1.5 : k - 1.5) : k >= 24 ? 23.5 : k < 22 ? 22.5 : k + 1, cfg);
  };
  let to = has(Number(q.to)) && q.to !== undefined && q.to !== "" ? snap(Number(q.to), cfg0) : defaultTo(metric, cfg0);

  const habitTabs = h("div", { class: "tw-tabs", role: "group", "aria-label": "Habit" });
  const curveTabs = h("div", { class: "tw-tabs tw-tabs--curves", role: "group", "aria-label": "Study" });
  const chart = h("div", { class: "tw-chart", role: "img" });
  const slider = h("input", { class: "slider tw-slider", type: "range", "aria-label": "Change this" });
  const sliderWrap = h("div", { class: "tw-slider-wrap" }, slider);
  const keepBlock = h("div", { class: "tw-block tw-block--keep" });
  const changeBlock = h("div", { class: "tw-block tw-block--change" });
  const said = h("p", { class: "tw-said", "aria-live": "polite" });
  const slip = h("div", { class: "tw-slip" });
  const full = h("button", { class: "btn btn--quiet tw-full", type: "button" }, "Full receipt");
  sec.append(h("div", { class: "tw-what__controls" }, habitTabs, curveTabs),
    h("div", { class: "tw-what__grid" },
      h("div", { class: "tw-what__left" }, chart, sliderWrap),
      h("div", { class: "tw-what__right" }, h("div", { class: "tw-blocks" }, keepBlock, changeBlock), said, slip, full)));

  let W = 0;
  const phone = () => W < 560;
  function drawChart() {
    const cfg = cfgOf(metric), keep = H.habits[metric].value;
    W = chart.clientWidth || 360;
    chart.replaceChildren(drawWhatIf(W, curve, cfg, keep, to, { phone: phone(), keepLabel: sayValue(metric, keep, H.habits[metric]) }));
    const { padL, padR } = chartPads(phone());
    // the slider's thumb centre travels from padL to W - padR, so its value sits exactly under the CHANGE mark
    sliderWrap.style.setProperty("--pl", `${padL - 17}px`); sliderWrap.style.setProperty("--pr", `${padR - 17}px`);
    chart.setAttribute("aria-label", `${curve.outcome}, ${studyName(curve)}. Published groups and their ratios. Your value ${cfg.say(keep)}; the slider at ${cfg.say(to)}.`);
  }
  function blockFill(el, word, v, g, own) {
    const cfg = SLIDERS[metric];
    el.replaceChildren(
      h("p", { class: "tw-block__word" }, word),
      h("p", { class: "tw-block__val" }, own ? sayValue(metric, v, H.habits[metric]) : cfg.say(v), own ? h("span", {}, ` from ${daysWord(H.habits[metric])}`) : null),
      g ? h("p", { class: "tw-block__group" }, groupName(curve, g)) : h("p", { class: "tw-block__group" }, "No published group holds this value."),
      h("span", { class: "num tw-block__num" }, g ? fmt.num(g.ratio, 2) : "None"),
      h("p", { class: "tw-block__iv" }, g ? (isRef(g) ? "Reference group" : sayInterval(g)) : (curve.other_reported ? "See the receipt for what the paper says here." : "The paper gives no ratio here.")));
  }
  function sentence(gk, gc) {
    const ref = curve.reference_level.replace(/^\w/, c => c.toLowerCase()).replace(/(?<![ap]\.m)\.$/, "");   // keeps the period of "p.m."
    // "the second fifth of the study (6.02 to 6.59 h)" / 'the "under 7 hours" group'
    const nm = g => {
      const w = groupName(curve, g).replace(/^\w/, c => c.toLowerCase());
      return g.group_range ? `the ${w.replace(/ of the study, (.*)$/, " of the study ($1)")}` : `the "${w}" group`;
    };
    const dot = t => (/\.$/.test(t) ? t : t + ".");
    const type = String(curve.ratio_type || "ratio").split(",")[0];
    if (!gc) return `No published group in ${studyName(curve)} holds ${SLIDERS[metric].say(to)}, so no figure is printed for it.${curve.other_reported ? " " + curve.other_reported : ""}`;
    if (!gk) return `In the paper, ${nm(gc)} had a ${type} of ${sayRatio(gc)} against the reference group, ${dot(ref)} No published group holds your own value.`;
    if (gk === gc) return "The slider sits in the same published group as your value. The paper reports one ratio for that whole group, so the printed figure does not change inside it.";
    if (isRef(gk)) return `In the paper, ${nm(gc)} had a ${type} of ${sayRatio(gc)} against the reference group, ${ref}, which holds your value.`;
    if (isRef(gc)) return `In the paper, ${nm(gk)}, which holds your value, had a ${type} of ${sayRatio(gk)} against the reference group, ${dot(ref)} The slider is in that reference group.`;
    return `Both against the reference group, ${ref}: ${sayRatio(gk)} for the group that holds your value, ${sayRatio(gc)} for the slider's group. The paper does not compare these two groups with each other, so this screen does not either.`;
  }
  function printSlip(gc) {
    const cfg = SLIDERS[metric];
    slip.replaceChildren(h("div", { class: "tw-slip__paper" },
      h("p", { class: "tw-slip__brand" }, "Even Keel · what if"),
      h("p", { class: "tw-slip__line tw-slip__big" }, `${cfg.short} ${cfg.say(to)}`),
      h("p", { class: "tw-slip__line" }, gc ? `${groupName(curve, gc)}: ${sayRatio(gc)}` : "No published group holds this value."),
      h("p", { class: "tw-slip__line" }, curve.citation),
      studyLines(curve),
      h("p", { class: "tw-slip__stamp" }, NOT_YOU)));
    slip.classList.remove("is-printing"); void slip.offsetWidth; slip.classList.add("is-printing");
  }
  // an open-ended or wide group (Windred's top fifth runs 7.56 to 13.49 h) gives one figure for everyone in it,
  // so a slider value far out in that group was not itself studied as a dose
  function wideWords(g) {
    const sp = spanOf(g);
    if (!sp) return "";
    if (!has(sp.lo) || !has(sp.hi)) return " That group is open-ended. Its figure covers everyone in it, not this exact value.";
    if (sp.hi - sp.lo >= 3) return " That group is wide. Its figure covers everyone in it, not this exact value.";
    return "";
  }
  let settleT = 0, lastGc = undefined, lastTo = undefined;
  function update({ redrawChart = true, settle = true } = {}) {
    const cfg = cfgOf(metric), keep = H.habits[metric].value;
    slider.min = cfg.min; slider.max = cfg.max; slider.step = cfg.step; slider.value = to;
    slider.style.setProperty("--fill", `${((to - cfg.min) / (cfg.max - cfg.min)) * 100}%`);
    slider.setAttribute("aria-valuetext", cfg.say(to));
    if (redrawChart) drawChart();
    const gk = groupFor(curve, keep), gc = groupFor(curve, to);
    blockFill(keepBlock, "Keep this up", keep, gk, true);
    blockFill(changeBlock, "Change this", to, gc, false);
    changeBlock.dataset.same = gk && gk === gc ? "1" : "";
    said.textContent = sentence(gk, gc) + (gc && gc !== gk ? wideWords(gc) : "");
    slider.setAttribute("aria-label", `What if: ${SLIDERS[metric].word.toLowerCase()}`);
    clearTimeout(settleT);
    if (settle) settleT = setTimeout(() => { if (gc !== lastGc || to !== lastTo) { lastGc = gc; lastTo = to; printSlip(gc); } ctx.setQuery({ habit: metric, curve: curve.id, to: String(to) }); }, 260);
  }
  function tabs() {
    habitTabs.replaceChildren(...metrics.map(m => h("button", { class: "tw-tab", type: "button", "aria-pressed": String(m === metric),
      onclick: () => { if (m === metric) return; metric = m; curve = curvesFor(m)[0]; to = defaultTo(m, cfgOf(m)); lastGc = undefined; tabs(); update(); habitTabs.querySelector('[aria-pressed="true"]')?.focus(); } }, SLIDERS[m].word)));
    curveTabs.replaceChildren(...curvesFor(metric).map(st => h("button", { class: "tw-tab tw-tab--curve", type: "button", "aria-pressed": String(st === curve),
      onclick: () => { if (st === curve) return; curve = st; lastGc = undefined; tabs(); update(); curveTabs.querySelector('[aria-pressed="true"]')?.focus(); } },
      h("b", {}, studyName(st)), " ", st.outcome.replace(/\s*\(.*\)$/, ""))));
  }
  slider.addEventListener("input", () => { to = snap(Number(slider.value), cfgOf(metric)); update(); });
  full.addEventListener("click", () => {
    const keep = H.habits[metric].value;
    open(figureReceipt(curve, [{ word: "Keep this up (you)", value: keep, group: groupFor(curve, keep), own: true }, { word: "Change this (the slider)", value: to, group: groupFor(curve, to) }], H.habits[metric]), `Receipt for ${curve.outcome}`);
  });
  tabs(); update();
  const ro = new ResizeObserver(() => { if (Math.abs((chart.clientWidth || 0) - W) > 2) drawChart(); });
  ro.observe(chart); offs.push(() => ro.disconnect(), () => clearTimeout(settleT));
}

/* ---------- 3. YOUR OWN TWIN, LOCKED ---------- */
function fillLock(sec, ctx, tw, nights, open) {
  const base = (ctx.evidence?.features || []).find(f => f.py === "personal_baseline");
  const neg = (ctx.evidence?.completed_negative_results || []).find(n => /what-if for heart/i.test(n.name));
  const valHr = base?.numbers?.find(n => n.metric === "skill_resting_hr")?.val;
  const fin = what => (tw?.results || []).find(r => r.what.startsWith(what));
  const fHr = fin("skill on resting heart rate"), fHrv = fin("skill on resting HRV"), fSleep = fin("skill on sleep score");
  const n = nights.length, frac = Math.min(1, n / TWIN_NIGHTS);
  sec.replaceChildren(
    h("div", { class: "tw-sechead" },
      h("h2", {}, "Your own twin, locked"),
      h("p", { class: "section__lede" }, "A twin of you would learn how your own body answers your own habits, night by night. It is not speaking yet.")),
    h("div", { class: "tw-lock__grid" },
      h("div", { class: "tw-lock__left" },
        wordStamp("Locked until it passes its own test", { xl: true, cls: "tw-stamp--lock" }),
        h("p", { class: "tw-lock__words" }, `Our plan is about ${TWIN_NIGHTS} to ${TWIN_NIGHTS_HI} nights from this band, about two to three months, before it is tried. Then, by the rule we use everywhere, it must first beat your own plain average on nights it has not seen. Until then it says nothing about you.`),
        h("div", { class: "tw-progress", role: "img", "aria-label": `${n} of ${TWIN_NIGHTS} nights on file` },
          h("div", { class: "tw-progress__bar" }, h("span", { style: { "--f": String(frac) } })),
          h("p", { class: "tw-progress__words" }, h("span", { class: "num" }, String(n)), h("span", {}, ` of ${TWIN_NIGHTS} nights on file`))),
        h("p", { class: "micro" }, n >= TWIN_NIGHTS ? "Enough nights to try it. It still has to pass the test before it is shown." : `${fmt.plural(TWIN_NIGHTS - n, "more night")} before it is even tried.`)),
      h("button", { class: "tw-lock__right", type: "button", "aria-label": "The day-ahead twin we tried. Open its receipt.",
        onclick: () => open(twinReceipt(tw, base, neg), "Receipt for the day-ahead twin") },
        h("span", { class: "tw-tried__k" }, "We tried a day-ahead twin"),
        h("span", { class: "tw-tried__q" }, "Tonight's resting heart rate and HRV, from the nights before."),
        h("span", { class: "tw-tried__fig" },
          h("span", { class: "num" }, fmt.num(fHr ? fHr.value : valHr?.value ?? 0, 3)),
          h("span", { class: "tw-tried__lab" }, "skill against each person's own plain average. 0 means no better.")),
        h("span", { class: "tw-tried__rows" },
          valHr && h("span", {}, `Resting heart rate, sealed validation: ${fmt.num(valHr.value, 3)} [${fmt.num(valHr.ci95[0], 3)}, ${fmt.num(valHr.ci95[1], 3)}], ${fmt.int(valHr.n_subjects)} people, ${fmt.int(valHr.n_nights)} nights.`),
          fHr && h("span", {}, `Resting heart rate, one-time final test: ${fmt.num(fHr.value, 3)} [${fmt.num(fHr.lo, 3)}, ${fmt.num(fHr.hi, 3)}], ${fHr.n}.`),
          fHrv && h("span", {}, `Resting HRV, one-time final test: ${fmt.num(fHrv.value, 3)} [${fmt.num(fHrv.lo, 3)}, ${fmt.num(fHrv.hi, 3)}], ${fHrv.n}.`),
          fSleep && h("span", {}, `Sleep score, final test: ${fmt.num(fSleep.value, 2)}, but only when told the hours actually slept, and the band's score is mostly hours asleep.`)),
        wordStamp("Did not beat the average", { cls: "tw-stamp--stopped" }),
        h("span", { class: "tw-tile__open" }, "Receipt"))));
}
