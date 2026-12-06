// NOW: one real night read back (the pitch opens here), the fortnight as a thermal relief map, the band sync,
// this morning against your usual with one thing worth doing, your usual ranges, the Tonight what-if, night breathing.
// Every number comes from state.json / evidence.json or is computed here with the sb modules.
// Demo states: #/?cell=2026-11-25T14  #/?hours=7.5  #/?receipt=baseline  #/?motion=reduce
//   #/?night=latest           the night card fills the first screen (the pitch opening); #/?night=2026-11-27 for that night
//   #/?night=latest&proof=nightly   the same with the card's receipt open
//   #/?asof=night            This morning as it read on the morning after the newest night on file (labelled REPLAYED)
//   #/?sync=preview-busy | preview-ok | preview-new | preview-fail   the sync states with a stand-in answer (labelled SIMULATED)
//   #/?slip=footer           where the slip goes once a sync has filled the map's open paper
import { h, s } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { HEAT_DOMAIN } from "../ui/heat.js";
import { thermalMap, largestEmptyRect } from "../ui/thermal.js";
import { scaleLinear, extent, niceTicks, linePath, areaPath, median, quantile, histogram, autosize } from "../ui/chart.js";
import { reveal } from "../ui/reveal.js";
import { motion, animate, typewriter, wipe } from "../ui/motion.js";
import { receiptTab, findReceipt } from "../ui/receipt.js";
import { stamp } from "../ui/grades.js";
import { rangeBar } from "../ui/rangebar.js";
import { tip } from "../ui/tooltip.js";
import { syncPanel } from "../ui/syncpanel.js";
import { personal_baseline } from "../sb/index.js";
import { nightCard } from "./now/nightcard.js";

const has = v => v !== null && v !== undefined && !Number.isNaN(v);

export default {
  title: "Now",
  render(root, ctx) {
    const off = [], bus = { setTonight: null }, slipHome = h("div", { class: "now-sources__slip" });
    const panel = syncPanel(ctx);
    off.push(panel.destroy);
    root.classList.add("now");
    const card = nightCard(ctx, off);
    if (card) root.append(card);
    // TODAY band (js/trials/today.js): loaded on its own and guarded, so Now never breaks because of it
    try { import("../trials/today.js").then(m => { if (root.isConnected) m.mountToday(root, ctx); }).catch(() => {}); } catch { /* ignore */ }
    root.append(hero(ctx, off, slipHome, !!card), panel.el, morning(ctx, off, bus), usual(ctx, off), ...tonight(ctx, off, bus), breathing(ctx, off), sources(ctx, slipHome));
    return () => { off.forEach(fn => fn()); tip.hide(); };
  },
};

/* =====================================================================================
   HERO: heart rate by day and hour as a thermal relief map, with the latest reading set huge beside it
   ===================================================================================== */
const WINDOW_DAYS = 16;      // the map always shows the newest 16 calendar days, so its shape holds as the data grows
function hero(ctx, off, slipHome, cardAbove = false) {
  const { state, fresh } = ctx, g = state.hr_grid, latest = state.latest || {}, c = state.meta.counts;
  const asleep = median(state.days.map(d => d.hr_asleep_median)), awake = median(state.days.map(d => d.hr_awake_median));
  const first = g.days[0], last = g.days[g.days.length - 1];
  const byDay = new Map(g.days.map((d, i) => [d, g.bpm[i]]));
  const days = g.days.length ? fmt.daysBetween(first, last).slice(-WINDOW_DAYS) : [];
  const rows = days.map(d => byDay.get(d) || new Array(24).fill(null));
  const ok = has(latest.bpm) && latest.bpm > 0, STEP = 5;
  // state.latest is the newest reading that carries more than a bare heart rate; the map also holds heart-rate-only
  // readings, so find the newest hour on the map and say so when it is later
  let gridEnd = null;
  for (let i = g.days.length - 1; i >= 0 && !gridEnd; i--) for (let hr = 23; hr >= 0; hr--) if (has(g.bpm[i][hr])) {
    const [y, mo, dd] = g.days[i].split("-").map(Number);
    gridEnd = { day: g.days[i], hour: hr, ms: new Date(y, mo - 1, dd, hr).getTime() }; break;
  }
  const latestHour = latest.t_ms ? Math.floor(latest.t_ms / 3600000) * 3600000 : 0;
  const mapLater = gridEnd && gridEnd.ms > latestHour ? gridEnd : null;
  const endBpm = mapLater ? g.bpm[g.days.indexOf(mapLater.day)][mapLater.hour] : null;
  // one wording per referent: the newest hour on the map is said the way the top bar says it ("Fri Dec 4, 8 PM");
  // the bar's sync band keeps the only "N hours ago"
  const stampShort = ms => fmt.stamp(ms).replace(/^(\w+),/, "$1");
  const mapEnd = mapLater ? (fresh.heardShort || `${fmt.day(mapLater.day)}, ${fmt.hourOfDay(mapLater.hour)}`) : null;
  const lastAt = mapLater && mapLater.ms > (fresh.lastMs || 0) ? mapEnd : fresh.lastMs ? stampShort(fresh.lastMs) : null;

  // the latest reading: its true value is in the markup from first paint; motion only ever dresses it
  const latestName = latest.partial === false ? "Latest full reading" : "Latest reading";   // one name for the box and the map pin
  const latestBox = h("div", { class: "now-latest" },
    h("p", { class: "now-latest__label" }, latestName),
    h("div", { class: "now-latest__clip" },
      h("span", { class: "num now-latest__num", dataset: { len: String(ok ? fmt.num(latest.bpm).length : 3) } }, ok ? fmt.num(latest.bpm) : "n/a"),
      ok && h("span", { class: "now-latest__unit" }, "bpm")),
    h("p", { class: "now-latest__when" }, latest.t_ms ? h("b", {}, stampShort(latest.t_ms)) : "No readings yet"),
    mapLater && h("p", { class: "micro now-latest__more" }, `Heart-rate-only readings follow on the map to ${mapEnd}${endBpm !== null ? `; that hour's median is ${fmt.num(endBpm)} bpm, shown as the band reported it` : ""}.`));

  const words = h("div", { class: "now-hero__words" },
    latestBox,
    h("h1", { tabindex: "-1" }, days.length ? `Your heart rate from ${fmt.dayShort(days[0])} to ${fmt.dayShort(last)}, drawn as land.` : "Your heart rate, drawn as land."));
  // on a laptop these two lines sit under the map as its caption, so the reading, the title and the key fit beside it
  const notes = h("div", { class: "now-hero__notes" },
    h("p", { class: "now-hero__lede" },
      has(asleep) && has(awake)
        ? `Low ground is sleep, near ${fmt.num(asleep)} beats a minute. High ground is the waking day, near ${fmt.num(awake)}. Each line is a step of ${STEP}.`
        : "Each line is a level of heart rate, like height on a map."),
    h("p", { class: "small now-hero__status" }, fresh.stale && lastAt
      ? `Your newest reading is from ${lastAt}, so the land runs up to then. Sync whenever you are ready to add newer days.`
      : "The band has synced recently. New readings join the land as they arrive."));

  // the map: hours across and days down on a laptop; days across and hours down on a phone
  const heroEl = h("section", { class: "now-hero" });
  const mapBox = h("div", { class: "now-hero__plot" });
  const tall = window.matchMedia("(max-width: 719px)");
  let map = null, played = false;
  let mark = null;
  if (ok && latest.t_ms) {
    const d = new Date(latest.t_ms), ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, r = days.indexOf(ymd);
    // the pin carries its own value, so a cooler hour beside it (a heart-rate-only reading) is not read as the latest
    if (r >= 0) mark = { r, c: d.getHours(), label: `${latestName} · ${fmt.num(latest.bpm)} bpm` };
  }
  let sel = null;
  if (ctx.query.cell) { const [d, hr] = ctx.query.cell.split("T"), r = days.indexOf(d); if (r >= 0) sel = { r, c: Number(hr) || 0 }; }   // ?cell=2026-11-25T14
  // the slip: what this fortnight is made of, and the way into the Lab
  const slipLine = h("span", { class: "now-slip__line" });
  const slip = h("a", { class: "now-slip", href: "#/lab", "aria-label": "See everything we tested, in the Lab" },
    h("span", { class: "now-slip__paper" },
      h("span", { class: "now-slip__row now-slip__row--head" }, h("b", {}, "Even Keel"), h("span", {}, "receipt")),
      h("span", { class: "now-slip__row" }, h("span", {}, "45-s readings"), h("span", {}, fmt.int(c.readings))),
      h("span", { class: "now-slip__row" }, h("span", {}, "nights"), h("span", {}, fmt.int(c.nights))),
      h("span", { class: "now-slip__row" }, h("span", {}, "recordings"), h("span", {}, fmt.int(c.recordings))),
      slipLine));
  const slipText = "Every claim opens to its receipt.";
  if (motion.reduced) slipLine.textContent = slipText;
  else { const tw = typewriter(slipLine, slipText, { delay: 2500, cps: 40 }); off.push(tw.cancel); }

  // on a laptop the slip lies on the map's open paper when there is room for it (no readings there, so it covers nothing)
  const wide = window.matchMedia("(min-width: 1024px)");
  const hole = rows.length && ctx.query.slip !== "footer" ? largestEmptyRect(rows) : null;
  // the widest run of days with nothing at all is lettered on the map like a sea, with its dates
  let sea = null; for (let r = 0, run = 0; r <= rows.length; r++) { if (r < rows.length && rows[r].every(v => !has(v))) run++; else { if (run && (!sea || run > sea.n)) sea = { at: r - run, n: run }; run = 0; } }
  // its dates run from the first empty hour to the last one, not only the wholly empty days
  let seaNote = null;
  if (sea) {
    let a = sea.at, b = sea.at + sea.n - 1;
    if (a > 0 && !has(rows[a - 1][23])) a--;                        // the gap began on the day before
    if (b < rows.length - 1 && !has(rows[b + 1][0])) b++;           // and ran into the day after
    // a gap that starts or ends partway through a day carries the hour, so it never seems to swallow a day with readings
    // (the hours are the edges: the gap starts after the last reading on day a and ends where readings resume on day b)
    const endA = rows[a].reduce((k, v, i) => (has(v) ? i : k), -1), startB = rows[b].findIndex(v => has(v));
    const from = endA >= 0 ? `${fmt.dayShort(days[a])}, ${fmt.hourOfDay(endA + 1)}` : fmt.dayShort(days[a]);
    const to = startB >= 0 ? `${fmt.dayShort(days[b])}, ${fmt.hourOfDay(startB)}` : fmt.dayShort(days[b]);
    seaNote = from === to ? from : `${from} to ${to}`;
  }
  const build = () => {
    if (map) map.destroy();
    // under the night card the map is cut to fit the first screen, so its rows are too short to carry the slip: the night
    // card's own slip is the receipt on that screen, and this one waits in the colophon
    const onMap = !cardAbove && wide.matches && !tall.matches && hole && hole.cols >= 9 && hole.rows >= 5;
    slip.classList.toggle("is-on-map", !!onMap);
    // once a sync fills the open paper there is no room on the map: on a laptop the slip moves to the colophon, where the sources are
    if (!onMap) (wide.matches ? slipHome : heroEl).append(slip);
    if (rows.length < 2) { mapBox.replaceChildren(h("p", { class: "now-hero__none" }, "Not enough readings yet to draw the land. Sync the band to fill it in.")); return; }
    const every = tall.matches ? 5 : 3;
    map = thermalMap({
      grid: rows, transpose: tall.matches, step: STEP, mark, select: sel, intro: !played, gapLabel: "no readings", gapNote: seaNote, gapAt: onMap ? 0.72 : cardAbove ? 0.38 : 0.5,
      inset: onMap ? { node: slip, r: hole.r + 0.75, c: hole.c + 1.2 } : null,
      rowLabel: r => fmt.dayShort(days[r]), colLabel: cc => fmt.hourOfDay(cc),
      rowTicks: days.map((_, i) => i).filter(i => i % every === 0), colTicks: [0, 3, 6, 9, 12, 15, 18, 21],
      label: "Heart rate by day and hour. Arrow keys move through the hours; the reading is announced.",
      describe: (r, cc, v) => {
        const when = `${fmt.day(days[r])}, ${fmt.hourOfDay(cc)} to ${fmt.hourOfDay(cc + 1)}`;
        return { title: v === null ? "No reading" : `${fmt.num(v)} bpm`, line: when, say: `${fmt.day(days[r])}, ${fmt.hourOfDay(cc)}: ${v === null ? "no reading" : fmt.num(v) + " beats a minute"}.` };
      },
    });
    played = true;
    mapBox.replaceChildren(map.el);
  };
  tall.addEventListener("change", build); wide.addEventListener("change", build);
  off.push(() => { tall.removeEventListener("change", build); wide.removeEventListener("change", build); if (map) map.destroy(); });

  const [d0, d1] = HEAT_DOMAIN;
  const legend = h("div", { class: "legend-heat now-hero__legend", role: "img", "aria-label": `Color shows heart rate from ${d0} to ${d1} beats a minute, cool to hot.` },
    h("span", {}, "Heart rate, beats a minute"), h("div", { class: "legend-heat__bar" }),
    h("div", { class: "legend-heat__ticks" }, [0, 1, 2, 3, 4].map(i => { const b = d0 + (i * (d1 - d0)) / 4; return h("span", { style: { left: `${i * 25}%` } }, Math.round(b)); })));

  const summary = h("div", { class: "sr-only" },
    h("table", {}, h("caption", {}, `Median heart rate by day, ${state.days.length} days`),
      h("thead", {}, h("tr", {}, h("th", {}, "Day"), h("th", {}, "Awake"), h("th", {}, "Asleep"))),
      h("tbody", {}, state.days.map(d => h("tr", {}, h("th", {}, fmt.day(d.local_date)), h("td", {}, has(d.hr_awake_median) ? fmt.num(d.hr_awake_median) : "no data"), h("td", {}, has(d.hr_asleep_median) ? fmt.num(d.hr_asleep_median) : "no data"))))));

  // the key for the striped paper: no readings means the band was off or not synced, and a gap is not held against you
  const foot = h("div", { class: "now-hero__foot" }, legend,
    h("p", { class: "micro now-hero__key" }, h("i", { class: "key-sea" }), h("span", {}, "Striped paper: no readings (band off or not synced). No streak to keep.")));
  words.append(foot);
  heroEl.append(words, h("div", { class: "now-hero__map" }, mapBox, summary), notes);
  // on a laptop the map is cut to the height left under the night card, so the card, the whole fortnight and its
  // latest-reading marker share the first screen; the hero's own top is measured (the card's height varies by night)
  // when the card fills the first screen (#/?night=latest), the map gets a full viewport under the bar instead
  const fit = () => { const top = heroEl.getBoundingClientRect().top + window.scrollY; if (top > 0) heroEl.style.setProperty("--now-hero-top", `${Math.round(top > innerHeight * 0.6 ? 72 : top)}px`); };
  const ro = new ResizeObserver(() => requestAnimationFrame(fit));
  ro.observe(document.body);
  queueMicrotask(fit);
  off.push(() => ro.disconnect());
  build();
  return heroEl;
}

/* =====================================================================================
   THIS MORNING: the newest night against your own usual, and one thing worth doing, chosen by a rule printed in the block
   ===================================================================================== */
const DAY_MS = 86400000;
const FLAG = { above: "M4 30 20 6l16 24z", below: "M4 10h32L20 34z", inside: "M6 13h28v5H6zM6 23h28v5H6z" };
// the printed rule: it describes and points, it never sets a target or tells anyone how to live
// (a value outside its range is checked before the short-night line, so a short night never hides a second look)
const RULES = cap => [
  "Newest night on file is from before yesterday: sync the band first. If a sync brings no newer night, wear the band tonight.",
  "Anything outside your 8-in-10 range: worth a second look, and no fix offered. Testing found nothing that forecasts heart measures.",
  `A night under ${fmt.num(cap)} h and a sleep score under your average: point to Tonight. No target is set.`,
  "Nothing outside your 8-in-10 range: say so, and leave your day alone.",
];

function morning(ctx, off, bus) {
  const { state } = ctx, nights = state.nights || [], u = state.usual_range || {}, cap = state.sleep_hours_cap;
  const night = nights[nights.length - 1];
  if (!night) return h("section", { class: "section now-morning" }, h("div", { class: "now-head" }, h("h2", {}, "This morning"),
    h("p", { class: "section__lede" }, "No nights on file yet. After the first synced night, this block reads it against your own usual.")));

  // night dates are wake dates: a night dated the 29th ran into the morning of the 29th
  const mornYmd = night.date, now = new Date();
  const replay = ctx.query.asof === "night";
  const age = replay ? 0 : Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - fmt.ymd(mornYmd).getTime()) / DAY_MS);
  const stale = age >= 2, isNew = (ctx.sync.newNights || []).includes(night.date);
  const ou = ((state.nightly && state.nightly.nights) || []).find(x => x.date === night.date)?.off_usual || null;
  const simSync = !!(ctx.sync.last && ctx.sync.last.simulated);
  const syncedNothing = stale && !!(ctx.sync.last && ctx.sync.last.ok);

  // resting heart rate and HRV against the usual range; sleep score against what a night of that length has gone with
  // (the score moves with hours asleep, so it has no single usual range)
  const M = [["resting_hr", "Resting heart rate", "bpm", 1], ["resting_hrv", "Heart rate variability", "ms", 0], ["sleep_score", "Sleep score", "", 0]]
    .map(([k, label, unit, d]) => {
      const v = night[k], e = night.expected ? night.expected[k] : null, r = k === "sleep_score" ? e : u[k];
      if (!has(v) || !r || (k === "sleep_score" && !has(night.hours_asleep))) return null;
      return { k, label, unit, d, v, r, e, where: v > r.hi80 ? "above" : v < r.lo80 ? "below" : "inside" };
    }).filter(Boolean);
  const offList = M.filter(m => m.where !== "inside"), score = M.find(m => m.k === "sleep_score");
  const avgScore = u.sleep_score ? u.sleep_score.value : null;
  const short = has(night.hours_asleep) && night.hours_asleep < cap;
  const shortLow = has(night.sleep_score) && has(avgScore) && short && night.sleep_score < avgScore;
  const rule = stale ? 0 : offList.length ? 1 : shortLow ? 2 : 3;
  const openTonight = () => h("button", { class: "btn now-morning__btn", type: "button", onclick: () => bus.setTonight && bus.setTonight(night.hours_asleep) }, "Open Tonight");

  let title, text, action = null;
  if (rule === 0 && syncedNothing) {
    title = "Wear the band tonight";
    text = `A sync just ran and the newest night is still ${fmt.day(night.date)}. Sleep in the band, then sync in the morning.`;
  } else if (rule === 0) {
    title = "Sync when you are ready";
    text = "A sync brings in any newer nights from the band. If none arrive, wear it tonight and sync in the morning; this block then reads that night.";
    // the block's own sync button, the same call as the bar's; it holds still while a sync runs
    const canRun = () => !!(ctx.sync.available || ctx.sync.simulated);
    const btn = h("button", { class: "btn now-morning__btn", type: "button", onclick: () => { if (canRun() && !ctx.sync.busy) ctx.sync.run(); } }, "Sync band");
    const paint = () => { btn.hidden = !canRun(); btn.disabled = !!ctx.sync.busy; btn.textContent = ctx.sync.busy ? "Syncing" : "Sync band"; };
    paint();
    document.addEventListener("sync:change", paint);
    off.push(() => document.removeEventListener("sync:change", paint));
    action = btn;
  } else if (rule === 1) {
    title = "Worth a second look";
    text = `${offList.map((m, i) => (i ? m.label.toLowerCase() : m.label)).join(" and ")} sat outside your 8-in-10 range${short ? ` after a ${fmt.hours(night.hours_asleep)} night` : ""}. One night says what moved, not why; only you know why. We tested forecasts for heart measures and none beat a person's own average, so rather than guess at a fix, the app shows you what moved.`;
    action = [receiptTab("neg-heart-whatif"), short ? openTonight() : null];
  } else if (rule === 2) {
    title = "Short night: the score went with its length";
    const e = score && score.e;
    text = `Last night was ${fmt.hours(night.hours_asleep)}. A sleep score of ${fmt.num(night.sleep_score)} is what a night that short has gone with${e ? ` (${fmt.range(e.lo80, Math.min(100, e.hi80))} expected)` : ""}. Tonight shows what other lengths have gone with: what goes together, not a cause.`;
    action = openTonight();
  } else {
    title = "Nothing stands out";
    text = "Every value from last night sits inside your own 8-in-10 range, so there is nothing here to act on. A quiet night is not proof you are well.";
  }

  const row = (m, i) => h("li", { class: "now-morning__row", dataset: { where: m.where }, style: { "--i": i } },
    h("span", { class: "now-morning__flag", "aria-hidden": "true" }, s("svg", { viewBox: "0 0 40 40" }, s("path", { d: FLAG[m.where] }))),
    h("span", { class: "num now-morning__val" }, fmt.num(m.v, m.d), m.unit && h("span", { class: "unit" }, m.unit)),
    h("div", { class: "now-morning__words" },
      h("h3", {}, m.label),
      m.k === "sleep_score"
        ? h("p", {}, h("b", {}, m.where === "inside" ? "As expected" : m.where === "above" ? "Above" : "Below"),
          ` ${m.where === "inside" ? "for" : "what nights of"} ${m.where === "inside" ? "a night of " : ""}${fmt.hours(night.hours_asleep)}${m.where === "inside" ? "" : " have gone with"}: earlier nights pointed to ${fmt.num(m.e.value, m.d)} (${fmt.range(m.e.lo80, Math.min(100, m.e.hi80), m.d)}).`)
        : h("p", {}, h("b", {}, m.where === "inside" ? "Inside" : m.where === "above" ? "Above" : "Below"), ` your 8-in-10 range, ${fmt.range(m.r.lo80, m.r.hi80, m.d)}.`,
          m.e ? ` Earlier nights pointed to ${fmt.num(m.e.value, m.d)} (${fmt.range(m.e.lo80, m.e.hi80, m.d)}).` : "")));
  const list = h("ul", { class: "now-morning__rows reveal" }, M.map(row));
  off.push(reveal(list, { threshold: 0.2 }));

  const doBlock = h("div", { class: "now-morning__do reveal" },
    h("p", { class: "now-morning__k" }, "One thing worth doing"),
    h("h3", { class: "now-morning__act" }, title),
    h("p", { class: "now-morning__why" }, text),
    action,
    h("p", { class: "now-morning__fine" }, "Based only on your own nights and the tested model. Not medical advice."));
  off.push(reveal(doBlock, { threshold: 0.2 }));
  const ruleBlock = h("div", { class: "now-morning__how" },
    h("p", { class: "now-morning__k now-morning__k--rule" }, "How this was chosen. The first line that fits wins."),
    h("ol", { class: "now-morning__rule" }, RULES(cap).map((r, i) => h("li", { class: i === rule ? "is-hit" : null, "aria-current": i === rule ? "true" : null }, r))));

  const mornDay = fmt.day(mornYmd);
  return h("section", { class: "section now-morning", dataset: { stale: String(stale) } },
    h("div", { class: "now-head" },
      h("h2", {}, stale ? `The morning of ${mornDay}` : age === 1 ? "Yesterday morning" : "This morning",
        isNew && h("span", { class: "chip now-morning__new" + (simSync ? " chip--sim" : "") }, simSync ? "New (simulated)" : "New"),
        replay && h("span", { class: "chip chip--sim now-morning__new" }, `Replayed: ${mornDay}`)),
      h("p", { class: "section__lede" },
        h("b", {}, `The band's own figures, against a narrower 8-in-10 range: ${offList.length} of ${M.length} outside it.`),
        stale ? ` Newest night ${mornDay}, so these numbers are from that morning, not today.${syncedNothing ? "" : " A sync brings newer nights."}`
          : replay ? " Shown as it read on that morning." : "",
        has(night.hours_asleep) ? ` Asleep ${fmt.hours(night.hours_asleep)}.` : "",
        bridge(ou),
        " Red simply means different from your usual, not good or bad.")),
    h("div", { class: "now-morning__grid" }, list, doBlock, ruleBlock),
    h("div", { class: "claim now-morning__claim" },
      h("p", { class: "small" }, "Your 8-in-10 range is where 8 in 10 of your own nights are expected to land, from your running average; sleep score is read against nights of the same length. It does not compare you with anyone else."),
      receiptTab("baseline")));
}

/** How the This morning rows relate to the night check at the top: two rules, two sets of figures, said in one place. */
function bridge(ou) {
  // the 8-in-10 range sits about 1.28 spreads either side of the usual, so it is narrower than the check's 1.5
  if (!ou || !has(ou.n_available)) return "";
  const ch = ou.channels || {}, hr = ch.hr_bpm, rm = ch.ln_rmssd, dev = has(ou.deviations) ? fmt.num(ou.deviations, 1) : null;
  let there = "";
  if (hr && rm && !hr.reason && !rm.reason && dev) {
    const moved = [hr.off && "heart rate", rm.off && "variation"].filter(Boolean);
    there = moved.length === 0 ? ` There, neither moved ${dev} spreads or more${ou.flag === false ? ", so the check did not flag the night" : ""}.`
      : ` There, ${moved.join(" and ")} moved ${dev} spreads or more${ou.flag === true ? ", and the check flagged the night" : ""}.`;
  }
  return ` The check at the top reads heart rate and variation over the same fixed stretch of every night instead, and needs a wider move.${there}`;
}

/* =====================================================================================
   YOU, AGAINST YOUR USUAL
   ===================================================================================== */
function evidenceNumber(key, test) {
  const rec = findReceipt(key);
  return rec ? (rec.entry.numbers || []).find(n => test(n.metric)) || null : null;
}

function usual(ctx, off) {
  const { state } = ctx, u = state.usual_range, nights = state.nights, fresh = new Set(ctx.sync.newNights || []);
  const simSync = !!(ctx.sync.last && ctx.sync.last.simulated);
  const inside = evidenceNumber("baseline", m => /inside the 80% range/i.test(m));
  // resting heart rate and HRV have a usual range; sleep score moves with hours asleep, so it gets no single range here
  const bars = [
    ["Resting heart rate", "bpm", 1, "resting_hr", "blue"],
    ["Heart rate variability", "ms", 0, "resting_hrv", "pink"],
  ].filter(([, , , k]) => u[k]).map(([label, unit, decimals, k, tone], i) => {
    const b = rangeBar({ label, unit, decimals, tone, usual: u[k], points: nights.map(n => ({ value: n[k], date: n.date, expected: n.expected ? n.expected[k] : null, isNew: fresh.has(n.date) })) });
    b.style.setProperty("--i", i);
    // the big number is the newest night, not the range's centre (which reads as a result); the centre is named beneath it
    const last = [...nights].reverse().find(n => has(n[k])), val = b.querySelector(".rangebar__value");
    if (last && val) {
      const v = last[k], where = v > u[k].hi80 ? "above" : v < u[k].lo80 ? "below" : "inside";
      val.replaceChildren(fmt.num(v, decimals), h("span", { class: "unit" }, unit));
      val.dataset.where = where;
      val.before(h("p", { class: "now-usual__k" }, `Newest night, ${fmt.day(last.date)}`));
      val.after(h("p", { class: "now-usual__where", dataset: { where } }, h("b", {}, where === "inside" ? "Inside" : where === "above" ? "Above" : "Below"), ` the range. Usual center ${fmt.num(u[k].value, decimals)} ${unit}.`));
    }
    return b;
  });
  bars.forEach(b => off.push(reveal(b, { threshold: 0.3 })));
  const scores = nights.map(n => n.sleep_score).filter(has);
  if (scores.length) {
    const lo = Math.min(...scores), hi = Math.max(...scores);
    const toTonight = h("a", { class: "btn btn--quiet now-usual__go", href: "#tonight", onclick: e => { e.preventDefault(); document.getElementById("tonight")?.scrollIntoView({ behavior: motion.reduced ? "auto" : "smooth", block: "start" }); } }, "See Tonight");
    bars.push(h("div", { class: "now-usual__score" },
      h("h3", {}, "Sleep score"),
      h("p", { class: "now-usual__span" }, h("span", { class: "num" }, fmt.num(lo)), h("span", { class: "now-usual__to" }, "to"), h("span", { class: "num" }, fmt.num(hi))),
      h("p", {}, `Sleep score moves with hours asleep, so it has no single usual range. Your ${fmt.plural(scores.length, "night")} ran from ${fmt.num(lo)} to ${fmt.num(hi)}. Tonight reads it against the length of the night.`),
      toTonight));
  }

  const v = inside && typeof inside.val === "object" ? inside.val : null, pending = inside && typeof inside.final === "string" && /pending/i.test(inside.final);
  return h("section", { class: "section now-usual" },
    h("div", { class: "now-head" },
      h("h2", {}, "You against your usual"),
      h("p", { class: "section__lede" }, `Your own ${fmt.plural(nights.length, "night")} set these ranges. Each block of color is your 8-in-10 range: where the tested baseline expects 8 nights in 10 to land; the count on it is how many of yours did. Each dot is a night; the flag is the newest${fresh.size ? (simSync ? ", and red dots are marked by the simulated sync" : ", and red dots arrived with the last sync") : ""}.`)),
    h("div", { class: "now-usual__bars" }, bars),
    h("div", { class: "claim now-usual__claim" },
      h("p", { class: "small" }, v
        ? `On sealed validation, ${fmt.int(v.n_subjects)} people it had never seen over ${fmt.int(v.n_nights)} nights: ${fmt.num(v.value * 100)}% of held-back nightly readings landed inside their 8-in-10 range (95% interval ${fmt.num(v.ci95[0] * 100)} to ${fmt.num(v.ci95[1] * 100)}%).${pending ? " The one-time final test has not been run yet." : (inside.final && typeof inside.final === "object" && Array.isArray(inside.final.ci95) ? ` On the one-time final test, ${fmt.int(inside.final.n_subjects)} people with one new night each: ${fmt.num(inside.final.value * 100)}% (95% interval ${fmt.num(inside.final.ci95[0] * 100)} to ${fmt.num(inside.final.ci95[1] * 100)}%). A small test.` : "")}`
        : "The range comes from your own running average."),
      receiptTab("baseline")));
}

/* =====================================================================================
   TONIGHT: hours asleep -> expected sleep score, computed in the browser
   ===================================================================================== */
function tonight(ctx, off, bus) {
  const { state } = ctx, nights = state.nights, slope = state.sleep_score_points_per_hour, cap = state.sleep_hours_cap;
  const MIN = 3, MAX = 10, STEP = 0.25, TOP = 100;
  const lastNight = [...nights].reverse().find(n => has(n.hours_asleep));
  const clampH = x => Math.min(MAX, Math.max(MIN, Math.round(x / STEP) * STEP));
  let hours = clampH(has(Number(ctx.query.hours)) && ctx.query.hours ? Number(ctx.query.hours) : lastNight ? lastNight.hours_asleep : cap);
  const predict = hrs => personal_baseline(nights, hrs).sleep_score;
  const vHeart = evidenceNumber("baseline", m => /skill_resting_hr/i.test(m));
  const heartVal = vHeart && typeof vHeart.val === "object" ? vHeart.val : null;

  const outHours = h("output", { class: "now-tonight__hours", for: "tonight-hours" });
  const outScore = h("span", { class: "num now-tonight__score" });
  const outRange = h("p", { class: "now-tonight__range" });
  const capNote = h("p", { class: "micro now-tonight__cap" });
  const slider = h("input", { class: "slider", id: "tonight-hours", type: "range", min: MIN, max: MAX, step: STEP, value: hours });
  const plot = h("div", { class: "chart now-tonight__plot", role: "img" });
  let mark = null, shown = null;

  function update() {
    const p = predict(hours), capped = p.hi80 > TOP || p.value > TOP;
    const show = v => Math.min(TOP, v), score = fmt.num(show(p.value));
    outHours.textContent = fmt.hours(hours);
    if (shown !== null && shown !== score) animate(outScore, [{ transform: "translateY(7%) scaleY(0.94)" }, { transform: "none" }], { duration: 170, fill: "none" });   // a tick when the number changes; the value itself is instant
    shown = score; outScore.textContent = score;
    outRange.replaceChildren("8 nights in 10 between ", h("b", {}, fmt.num(show(p.lo80))), " and ", h("b", {}, fmt.num(show(p.hi80))));
    capNote.textContent = capped ? `The model's range runs past ${TOP}; it is shown only up to ${TOP}, the top of the score.` : "";
    slider.style.setProperty("--fill", `${((hours - MIN) / (MAX - MIN)) * 100}%`);
    slider.setAttribute("aria-valuetext", `${fmt.hours(hours)} asleep: expected sleep score ${score}, likely between ${fmt.num(show(p.lo80))} and ${fmt.num(show(p.hi80))}`);
    plot.setAttribute("aria-label", `Expected sleep score against hours asleep. It rises ${fmt.num(slope, 1)} points an hour up to ${fmt.num(cap)} hours, then stays flat. At ${fmt.hours(hours)} the expected score is ${score}.`);
    if (mark) mark(hours, p);
  }

  let drawnOnce = false;
  off.push(autosize(plot, W => {
    const H = Math.round(Math.min(400, Math.max(240, W * 0.5))), m = { l: 40, r: 16, t: 20, b: 32 };
    const x = scaleLinear([MIN, MAX], [m.l, W - m.r]);
    const samples = []; for (let hh = MIN; hh <= MAX + 1e-9; hh += STEP) samples.push([hh, predict(hh)]);
    const scores = nights.filter(n => has(n.sleep_score)).map(n => n.sleep_score);
    const [d0] = extent([...scores, ...samples.map(sm => sm[1].lo80)]);
    const y = scaleLinear([Math.floor((d0 - 4) / 10) * 10, TOP], [H - m.b, m.t]);
    const cy = v => y(Math.min(TOP, v));
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    for (const tk of niceTicks(y.domain[0], TOP, 4)) svg.append(
      s("line", { class: "chart__grid", x1: m.l, x2: W - m.r, y1: y(tk), y2: y(tk) }),
      s("text", { class: "chart__tick", x: m.l - 9, y: y(tk) + 4, "text-anchor": "end" }, tk));
    for (let hh = MIN; hh <= MAX; hh++) svg.append(s("text", { class: "chart__tick", x: x(hh), y: H - 8, "text-anchor": "middle" }, `${hh} h`));
    const drawn = s("g", {},
      s("path", { class: "chart__band", d: areaPath(samples.map(([hh, p]) => [x(hh), cy(p.hi80)]), samples.map(([hh, p]) => [x(hh), cy(p.lo80)])) }),
      s("path", { class: "chart__line", d: linePath(samples.map(([hh, p]) => [x(hh), cy(p.value)])) }));
    svg.append(drawn,
      s("line", { class: "chart__axis", x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }),
      s("line", { x1: x(cap), x2: x(cap), y1: m.t, y2: H - m.b, stroke: "var(--ink)", "stroke-width": 2, "stroke-dasharray": "2 5" }),
      s("text", { class: "chart__label", x: x(cap) + 8, y: H - m.b - 10 }, `flat past ${fmt.num(cap)} h`));
    for (const n of nights) if (has(n.sleep_score) && has(n.hours_asleep)) svg.append(s("circle", { class: "chart__dot", cx: x.clamp(n.hours_asleep), cy: y(n.sleep_score), r: 6.5 }, s("title", {}, `${fmt.day(n.date)}: ${fmt.hours(n.hours_asleep)}, score ${fmt.num(n.sleep_score)}`)));
    const stem = s("line", { stroke: "var(--ink)", "stroke-width": 2.5 }), bracket = s("line", { stroke: "var(--heat-red)", "stroke-width": 9 });
    const knob = s("circle", { r: 11, fill: "var(--heat-red)", stroke: "var(--ink)", "stroke-width": 3.5 });
    svg.append(stem, bracket, knob);
    mark = (hh, p) => {
      const px = x(hh);
      stem.setAttribute("x1", px); stem.setAttribute("x2", px); stem.setAttribute("y1", H - m.b); stem.setAttribute("y2", cy(p.hi80));
      bracket.setAttribute("x1", px); bracket.setAttribute("x2", px); bracket.setAttribute("y1", cy(p.lo80)); bracket.setAttribute("y2", cy(p.hi80));
      knob.setAttribute("cx", px); knob.setAttribute("cy", cy(p.value));
    };
    if (!drawnOnce) { drawnOnce = true; off.push(reveal(plot, { threshold: 0.4, onIn: () => wipe(drawn, { duration: 1100 }) })); }
    queueMicrotask(update);
    return svg;
  }));

  slider.addEventListener("input", () => { hours = Number(slider.value); update(); });
  slider.addEventListener("change", () => ctx.setQuery({ hours: String(hours) }));
  update();

  const block = h("div", { class: "now-tonight__block reveal" },
    h("label", { for: "tonight-hours", class: "now-tonight__k" }, "Hours asleep tonight"), outHours,
    h("p", { class: "now-tonight__k" }, "Expected sleep score"), outScore, outRange, capNote);
  off.push(reveal(block, { threshold: 0.3 }));

  const stopped = stamp("stopped");
  stopped.classList.add("stamp--xl");
  const refusal = h("section", { class: "now-refusal" },
    h("div", { class: "now-refusal__stamp" }, stopped),
    h("div", { class: "now-refusal__words" },
      h("h3", {}, "No forecast for resting heart rate or heart rate variability"),
      h("p", {}, heartVal
        ? `We would rather leave a blank space than hand you a guess. We tested nightly forecasts on ${fmt.int(heartVal.n_subjects)} people over ${fmt.int(heartVal.n_nights)} nights, and none beat a person's own average (skill ${fmt.num(heartVal.value, 3)}), so the app does not show one.`
        : "We would rather leave a blank space than hand you a guess. We tested one, nothing beat a person's own average, so the app does not show it."),
      receiptTab("neg-heart-whatif")));
  off.push(reveal(refusal, { threshold: 0.5 }));

  const section = h("section", { class: "section now-tonight", id: "tonight" },
    h("div", { class: "now-head" },
      h("h2", {}, "Tonight"),
      h("p", { class: "section__lede" }, `Slide to a night's length. In the research nights, each extra hour asleep went with about ${fmt.num(slope, 1)} more points of sleep score, up to ${fmt.num(cap)} hours and flat beyond. The line is set to the level of your own nights.`)),
    h("div", { class: "now-tonight__panel" },
      block,
      h("div", { class: "now-tonight__chart" }, plot, h("div", { class: "now-tonight__slider" }, slider),
        h("p", { class: "micro" }, lastNight ? `Dots are your nights. The slider starts at the quarter hour nearest your latest night (${fmt.hours(lastNight.hours_asleep)} on ${fmt.day(lastNight.date)}).` : "Dots are your nights."))),
    h("div", { class: "claim now-tonight__claim" },
      h("p", { class: "small" }, "The score is mostly the band's own formula applied to hours asleep. This shows what goes together, not what causes what."),
      receiptTab("baseline")));
  // "This morning" can set the slider: bus.setTonight(5.25)
  bus.setTonight = hrs => {
    hours = clampH(hrs); slider.value = String(hours); update(); ctx.setQuery({ hours: String(hours) });
    section.scrollIntoView({ behavior: motion.reduced ? "auto" : "smooth", block: "start" });
    slider.focus({ preventScroll: true });
  };
  return [section, refusal];
}

/* =====================================================================================
   NIGHT BREATHING: breathing rate read from heartbeat timing alone
   ===================================================================================== */
function breathing(ctx, off) {
  const { state } = ctx, r = state.readings;
  const asleep = []; for (let i = 0; i < r.breath.length; i++) if (r.asleep[i] && has(r.breath[i])) asleep.push(r.breath[i]);
  const med = median(asleep), q1 = quantile(asleep, 0.25), q3 = quantile(asleep, 0.75);
  const band = new Map(state.nights.map(n => [n.date, n.night_breath_band]));
  const nights = state.days.filter(d => has(d.breath_asleep_median)).map(d => ({ date: d.local_date, ours: d.breath_asleep_median, band: has(band.get(d.local_date)) ? band.get(d.local_date) : null }));
  const slow = evidenceNumber("breath", m => /^mae_slow \(/.test(m)), all = evidenceNumber("breath", m => /^mae_all/.test(m));
  const fin = n => (n && typeof n.final === "object" ? n.final : null);

  const read = h("p", { class: "now-breath__read small", "aria-live": "polite" });
  const perNight = h("div", { class: "chart now-breath__nights reveal", tabindex: "0", role: "group",
    "aria-label": `Median breathing rate asleep for ${nights.length} nights. Left and right arrows step through the nights.` });
  const hist = h("div", { class: "chart now-breath__hist reveal", role: "img",
    "aria-label": has(med) ? `Spread of ${fmt.int(asleep.length)} asleep readings: half fall between ${fmt.num(q1, 1)} and ${fmt.num(q3, 1)} breaths a minute.` : "No asleep readings yet." });
  let active = nights.length - 1, marks = [], labels = [], xs = [];
  const describe = i => {
    const n = nights[i]; read.replaceChildren();
    if (!n) return void (read.textContent = "No nights with breathing yet.");
    read.append(h("b", {}, `${fmt.day(n.date)}: ${fmt.num(n.ours, 1)}`), " breaths a minute from heartbeat timing.",
      has(n.band) ? ` The band's own figure for that night: ${fmt.num(n.band, 1)}.` : "");
  };
  const setActive = i => { active = Math.max(0, Math.min(nights.length - 1, i)); marks.forEach((mk, k) => mk.classList.toggle("is-active", k === active)); labels.forEach((lb, k) => lb.classList.toggle("is-active", k === active)); describe(active); };

  // night by night: one blue column per night, from zero. They stand almost level, and that steadiness is the finding.
  if (nights.length) off.push(autosize(perNight, W => {
    const H = W >= 700 ? 300 : 240, m = { l: 2, r: 2, t: 16, b: 30 };
    const top = Math.ceil(Math.max(...nights.flatMap(n => [n.ours, has(n.band) ? n.band : 0])) + 1);
    const y = scaleLinear([0, top], [H - m.b, m.t]);
    const widthOf = st => Math.max(5, Math.min(st - (st > 30 ? 12 : 3), 132));
    // columns too narrow to carry their numbers get a scale on the left instead
    const scaled = widthOf((W - m.l - m.r) / nights.length) < 44;
    if (scaled) m.l = 30;
    const step = (W - m.l - m.r) / nights.length, bw = widthOf(step), cx = i => m.l + step * (i + 0.5);
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    if (scaled) for (const tk of niceTicks(0, top, 4)) if (tk <= top) svg.append(
      s("line", { class: "chart__grid", x1: m.l, x2: W - m.r, y1: y(tk), y2: y(tk) }),
      s("text", { class: "chart__tick", x: m.l - 6, y: y(tk) + 4, "text-anchor": "end" }, tk));
    marks = nights.map((n, i) => s("rect", { class: "now-breath__bar now-breath__col", style: { "--i": Math.min(i, 14) }, x: cx(i) - bw / 2, width: bw, y: y(n.ours), height: H - m.b - y(n.ours) }));
    svg.append(...marks);
    labels = bw >= 44 ? nights.map((n, i) => s("text", { class: "now-breath__colval", x: cx(i), y: H - m.b - 12, "text-anchor": "middle" }, fmt.num(n.ours, 1))) : [];
    svg.append(...labels);
    nights.forEach((n, i) => { if (has(n.band)) { const x1 = cx(i) - bw / 2 - 5, x2 = cx(i) + bw / 2 + 5, yy = y(n.band); svg.append(s("line", { class: "now-breath__tickcase", x1, x2, y1: yy, y2: yy }), s("line", { class: "now-breath__tick", x1: x1 + 2, x2: x2 - 2, y1: yy, y2: yy })); } });
    svg.append(s("line", { class: "chart__axis", x1: 0, x2: W, y1: H - m.b, y2: H - m.b }));
    const every = Math.ceil(nights.length / Math.max(2, Math.floor(W / 92)));
    nights.forEach((n, i) => { if ((nights.length - 1 - i) % every === 0) svg.append(s("text", { class: "chart__tick", x: cx(i), y: H - 8, "text-anchor": "middle" }, fmt.dayShort(n.date))); });
    xs = nights.map((n, i) => cx(i));
    queueMicrotask(() => setActive(active));
    return svg;
  }));
  off.push(reveal(perNight, { threshold: 0.3 }));
  const nearest = cx => { const px = cx - perNight.getBoundingClientRect().left; let bi = 0, bd = Infinity; xs.forEach((v, i) => { const d = Math.abs(v - px); if (d < bd) { bd = d; bi = i; } }); return bi; };
  perNight.addEventListener("pointermove", e => setActive(nearest(e.clientX)));
  perNight.addEventListener("pointerdown", e => setActive(nearest(e.clientX)));
  perNight.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") setActive(nights.length - 1); });
  perNight.addEventListener("keydown", e => { const st = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (st) { setActive(active + st); e.preventDefault(); } });
  describe(active);

  if (asleep.length) off.push(autosize(hist, W => {
    const H = W >= 560 ? 330 : 250, m = { l: 4, r: 4, t: 30, b: 32 }, LO = Math.floor(Math.min(...asleep)), HI = Math.ceil(Math.max(...asleep));
    const bins = histogram(asleep, LO, HI, Math.max(1, HI - LO)), top = Math.max(...bins.map(bn => bn.n));
    const x = scaleLinear([LO, HI], [m.l, W - m.r]), y = scaleLinear([0, top], [H - m.b, m.t + 10]);
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    svg.append(s("rect", { class: "chart__band", x: x(q1), width: x(q3) - x(q1), y: m.t, height: H - m.b - m.t }),
      s("text", { class: "chart__label", x: (x(q1) + x(q3)) / 2, y: m.t - 9, "text-anchor": "middle" }, "half of readings"));
    bins.forEach((bn, i) => { if (bn.n) svg.append(s("rect", { class: "now-breath__bar", style: { "--i": i }, x: x(bn.x0) + 2, width: Math.max(1, x(bn.x1) - x(bn.x0) - 4), y: y(bn.n), height: H - m.b - y(bn.n) }, s("title", {}, `${bn.x0} to ${bn.x1} breaths a minute: ${fmt.plural(bn.n, "reading")}`))); });
    svg.append(s("line", { class: "chart__axis", x1: 0, x2: W, y1: H - m.b, y2: H - m.b }));
    const stepT = (HI - LO) * 34 > W ? 5 : 1;
    for (let tk = Math.ceil(LO / stepT) * stepT; tk <= HI; tk += stepT) svg.append(s("text", { class: "chart__tick", x: x(tk), y: H - 8, "text-anchor": tk === LO ? "start" : tk === HI ? "end" : "middle" }, tk));
    return svg;
  }));
  off.push(reveal(hist, { threshold: 0.4 }));

  const fs = fin(slow), fa = fin(all), [lo, hi] = nights.length ? extent(nights.map(n => n.ours)) : [null, null];
  // which of the two errors applies: the slow figure only covers rates at or under its reference
  const slowRef = slow ? Number((/<=\s*([\d.]+)/.exec(slow.metric) || [])[1]) : NaN, nightMed = nights.length ? median(nights.map(n => n.ours)) : null;
  const nearNote = has(slowRef) && has(nightMed) && nightMed > slowRef ? ` Your nights sit near ${fmt.num(nightMed)}, above the slow range, so the larger figure is the one that applies.` : "";
  const big = has(med) && h("div", { class: "now-breath__block reveal" },
    h("span", { class: "num now-breath__num" }, fmt.num(med, 1)),
    h("p", {}, `breaths a minute asleep, the middle of ${fmt.int(asleep.length)} readings`));
  if (big) off.push(reveal(big, { threshold: 0.3 }));
  return h("section", { class: "section now-breath" },
    h("div", { class: "now-head" },
      h("h2", {}, "Night breathing from your heartbeat"),
      h("p", { class: "section__lede" }, "No microphone, no chest strap. The gaps between heartbeats stretch and shrink with every breath, and that is enough to estimate how fast you breathe.")),
    h("div", { class: "now-breath__grid" },
      big,
      h("figure", { class: "now-breath__fig" },
        h("figcaption", {}, h("h3", {}, "Every asleep reading"), h("p", { class: "micro" }, has(med) ? `Half fall between ${fmt.num(q1, 1)} and ${fmt.num(q3, 1)}.` : "")),
        hist),
      h("figure", { class: "now-breath__fig now-breath__fig--nights" },
        h("figcaption", {}, h("h3", {}, has(lo) && has(hi) ? `Night by night it stays between ${fmt.num(lo, 1)} and ${fmt.num(hi, 1)}` : "Night by night"),
          h("p", { class: "micro now-breath__key" }, h("span", {}, h("i", { class: "key-bar" }), "breaths a minute from heartbeat timing, from zero"), h("span", {}, h("i", { class: "key-tick" }), "the band's own figure, for comparison only"))),
        perNight, read)),
    h("div", { class: "claim now-breath__claim" },
      h("p", { class: "small" }, fs && fa
        ? `On public recordings from people it had never seen, it was off by ${fmt.num(fs.value, 1)} breaths a minute at slow rates (95% interval ${fmt.num(fs.ci95[0], 1)} to ${fmt.num(fs.ci95[1], 1)}) and ${fmt.num(fa.value, 1)} across all rates (${fmt.num(fa.ci95[0], 1)} to ${fmt.num(fa.ci95[1], 1)}). It has never been checked against a reference on the band.${nearNote}`
        : "Tested on public recordings, not on the band."),
      receiptTab("breath")));
}

/* ===================================================================================== */
function sources(ctx, slipHome) {
  const m = ctx.state.meta, src = m.sources || {};
  return h("footer", { class: "now-sources" },
    h("div", { class: "now-sources__lead" }, h("h2", {}, "Where this comes from"), slipHome),
    h("ul", {},
      src.raw_intervals && h("li", {}, src.raw_intervals, has(src.raw_exports) ? `, ${fmt.plural(src.raw_exports, "export")}` : ""),
      src.computed && h("li", {}, src.computed, has(src.rest_readings) ? `, ${fmt.plural(src.rest_readings, "5-minute reading")}` : ""),
      h("li", {}, `Only your own data, nobody else's. Snapshot built ${m.generated_ms ? fmt.stamp(m.generated_ms) : m.generated_local}.`)),
    h("p", { class: "now-sources__fine" }, "The band is a wellness device. Everything here is for awareness, never a diagnosis or medical advice."));
}
