// NIGHTS: what a wearer does about sleep, in four posters.
//   last     <NEWEST NIGHT> AGAINST YOUR USUAL ("Last night" only when the newest night ended today): the fixed-window heart rate beside the band's resting figure, skin temperature,
//            and the five night measures set against the wearer's own earlier nights
//   ledger   YOUR SLEEP LEDGER: sleep debt as a till tab, regularity, mid-sleep, weekday against weekend
//   longview THE LONG VIEW: the wearer's sleep habits beside published study points, one curve at a time
//   test     RUN YOUR OWN TEST: a self-experiment written down before any result exists
// Every number is read from data/state.json, data/nightly_evidence.json or data/longview.json, or computed from them here.
// URL states: #/nights?section=last|ledger|longview|test   ?night=YYYY-MM-DD   ?curve=<curve id>   ?proof=nightly|curve
//             ?experiment=example|new|mine   ?habit=bed_by|up_by|steady   ?outcome=sleep_score|hours|fixed_hr   ?at=0530
//             (and everything the shell offers: ?motion=reduce, ?t=1200)
import { h, s } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { screenHead } from "../ui/screenhead.js";
import { reveal } from "../ui/reveal.js";
import { autosize, scaleLinear } from "../ui/chart.js";
import { motion, animate } from "../ui/motion.js";
import { has, clock, clockAt, clockWord, buildNights, pickNight, debtWindow, CHANNELS, parseClock, medianStart, dateMs } from "./nights/model.js";
import { nightlyReceipt, curveReceipt, wordStamp, openPaper } from "./nights/receipts.js";
import { drawCurve, describeCurve, SLEEP_METRICS, HABIT_WORD, youLabel } from "./nights/longview.js";
import * as X from "./nights/experiment.js";

const SECTIONS = [
  { id: "last", label: "Newest night" },     // relabelled "Last night" in render() only when the newest night ended today
  { id: "ledger", label: "Ledger" },
  { id: "longview", label: "Long view" },
  { id: "test", label: "Your test" },
];
// the two extra files this screen reads; resolved from this module so the screen works from the app and from its harness page
const FILES = { nightly: new URL("../../data/nightly_evidence.json", import.meta.url), longview: new URL("../../data/longview.json", import.meta.url) };
let filesP = null;
const loadFiles = () => (filesP ||= Promise.all(Object.values(FILES).map(u => fetch(u, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).catch(() => null)))
  .then(([nightly, longview]) => ({ nightly, longview })));

const day = d => fmt.day(d, { weekday: "short", month: "short", day: "numeric" });
const signed = (v, d = 1) => (v > 0 ? "+" : "") + fmt.num(v, d);
/** whole days between a night's date (its wake date) and today's local date; 0 = woke today */
const daysOld = date => Math.max(0, Math.round((dateMs(new Date().toLocaleDateString("en-CA")) - dateMs(date)) / 86400000));
const why = (reason, fallback = "Not available.") => h("p", { class: "ni-why" }, reason ? `Not available: ${reason}.` : fallback);

/** the torn receipt tab, opening one of this screen's own receipts */
function proofTab(tag, onOpen, label = "Receipt") {
  return h("button", { class: "receipt-tab", type: "button", onclick: onOpen, "aria-label": `${label}. ${tag}. Opens the evidence.` },
    h("span", {}, label), h("span", { class: "receipt-tab__grade" }, tag));
}

export default {
  title: "Nights",
  css: "css/screens/nights.css",
  render(root, ctx) {
    const off = [], { state } = ctx;
    root.classList.add("ni");
    const rows = buildNights(state);
    const night = pickNight(rows, ctx.query.night);
    const files = { nightly: null, longview: null };
    let sheet = null;
    const openProof = (key, build) => {
      const el = build();
      if (!el) return;
      ctx.setQuery({ proof: key });
      sheet = openPaper(el, el.getAttribute("aria-label") || "Receipt", () => { sheet = null; ctx.setQuery({ proof: null }); });
    };
    off.push(() => { if (sheet) sheet.close(); });

    // head: the title is a computed sentence (nights on file, mean hours asleep over the same nights); the stat is the newest night
    const newest = rows[rows.length - 1] || null;
    const slept = rows.map(r => r.hours).filter(has);
    const meanH = slept.length ? slept.reduce((a, b) => a + b, 0) / slept.length : null;
    const md = d => fmt.day(d, { month: "short", day: "numeric" });
    const span = !newest ? "" : rows.length < 2 ? md(newest.date) : rows[0].date.slice(0, 7) === newest.date.slice(0, 7)
      ? `${md(rows[0].date)} to ${fmt.day(newest.date, { day: "numeric" })}` : `${md(rows[0].date)} to ${md(newest.date)}`;
    root.append(screenHead({
      title: newest ? `${fmt.plural(rows.length, "night")}. ${has(meanH) ? `${fmt.num(meanH, 1)} h a night.` : ""}`.trim() : "Nights",
      kicker: newest ? `Nights asleep, ${span}${slept.length < rows.length ? ` (average of ${fmt.int(slept.length)})` : ""}` : "No nights yet",
      lede: `Your nights, plainly: ${newest && daysOld(newest.date) === 0 ? "last night" : "your newest night"} beside your own usual, a running tab on the hours, where your habits sit in large studies, and a test you can run yourself.`,
      stat: newest && has(newest.hours) ? { value: fmt.num(newest.hours, 1), unit: "h", label: `asleep, night of ${day(newest.date)}`, tone: "blue" } : undefined,
    }));
    const index = h("nav", { class: "ni-index", "aria-label": "Parts of Nights" });
    root.append(index);

    if (!night) {
      root.append(h("div", { class: "empty" }, h("h2", {}, "No nights on file yet"), h("p", {}, "Once you wear the band overnight and sync, each main sleep of 3 hours or more will appear here.")));
      return () => off.forEach(fn => fn());
    }

    const secs = {
      last: lastNight(ctx, rows, night, files, openProof, off),
      ledger: ledger(ctx, rows, off),
      longview: longView(ctx, files, openProof, off),
      test: yourTest(ctx, rows, off),
    };
    for (const sct of SECTIONS) root.append(secs[sct.id].el);

    // fill the parts that wait for the two extra files
    loadFiles().then(f => {
      Object.assign(files, f);
      if (!root.isConnected) return;
      for (const sct of SECTIONS) secs[sct.id].ready?.();
      if (ctx.query.proof === "nightly" && f.nightly) secs.last.open();
      if (ctx.query.proof === "curve" && f.longview) secs.longview.open();
    });

    /* ---------- parts as URL state ---------- */
    const jump = (id, smooth) => {
      const el = secs[id]?.el;
      if (!el) return false;
      el.scrollIntoView({ block: "start", behavior: smooth && !motion.reduced ? "smooth" : "instant" });
      if (smooth) { ctx.setQuery({ section: id }); const hd = el.querySelector("h2"); if (hd) { hd.setAttribute("tabindex", "-1"); hd.focus({ preventScroll: true }); } }
      return true;
    };
    const label = sct => (sct.id === "last" && daysOld(newest.date) === 0 ? "Last night" : sct.label);
    index.append(...SECTIONS.map((sct, i) => h("a", { class: "ni-index__item", href: `#${ctx.path}?section=${sct.id}`, dataset: { to: sct.id },
      onclick: e => { e.preventDefault(); jump(sct.id, true); } }, h("span", { class: "ni-index__n" }, String(i + 1)), h("span", {}, label(sct)))));
    const target = () => { if (ctx.query.section) jump(ctx.query.section, false); };
    const timers = [setTimeout(target, 0), setTimeout(target, 500)];
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (root.isConnected) target(); });
    off.push(() => timers.forEach(clearTimeout));
    return () => off.forEach(fn => fn());
  },
};

/* =====================================================================================
   1. LAST NIGHT AGAINST YOUR USUAL
   ===================================================================================== */
function lastNight(ctx, rows, night, files, openProof, off) {
  const { state } = ctx, nn = night.n.nightly || {}, x = night.x;
  const isNewest = night === rows[rows.length - 1], age = daysOld(night.date);
  const newNights = new Set(ctx.sync?.newNights || []);
  const scored = rows.filter(r => has(r.n.nightly?.matched_hr_bpm) && has(r.n.resting_hr));
  const above = scored.filter(r => r.n.nightly.matched_hr_bpm > r.n.resting_hr).length;

  /* --- the fixed window: every night from falling asleep, the same 0.5 to 4 h stretch printed on each --- */
  const W0 = has(nn.matched_window_h?.[0]) ? nn.matched_window_h[0] : x?.matched?.window_h?.[0], W1 = has(nn.matched_window_h?.[1]) ? nn.matched_window_h[1] : x?.matched?.window_h?.[1];
  const maxH = Math.ceil(Math.max(W1 || 4, ...rows.map(r => r.sessionH || r.hours || 0)));
  const pct = v => `${((v / maxH) * 100).toFixed(2)}%`;
  const list = [...rows].reverse();
  const field = h("div", { class: "ni-win__rows", role: "list" }, list.map((r, i) => {
    const m = r.n.nightly || {}, len = r.sessionH || r.hours || 0, sel = r === night, fits = has(m.matched_hr_bpm);
    const pick = () => rerender(ctx, r === rows[rows.length - 1] ? null : r.date);
    return h("div", { class: "ni-win__row" + (sel ? " is-sel" : "") + (fits ? "" : " is-short"), role: "listitem", style: { "--i": i } },
      h("button", { class: "ni-win__day", type: "button", "aria-pressed": String(sel), onclick: pick,
        "aria-label": `Night of ${day(r.date)}: ${fmt.num(len, 1)} hours in session. ${fits ? `Fixed-window heart rate ${fmt.num(m.matched_hr_bpm)} bpm.` : `Not scored: ${m.matched_reason || "no fixed window"}.`} Show this night.` },
        h("span", {}, fmt.dayShort(r.date)), newNights.has(r.date) && h("b", { class: "ni-new" }, "New")),
      h("div", { class: "ni-win__track" },
        h("i", { class: "ni-win__night", style: { width: pct(len) } }),
        has(W0) && h("span", { class: "ni-win__block", style: { left: pct(W0), width: pct(W1 - W0) } },
          fits ? h("b", { class: "num" }, fmt.num(m.matched_hr_bpm)) : h("small", {}, sel ? "Short night (under 4 h): not scored" : "under 4 h"))));
  }));
  const ticks = [];
  for (let t = 0; t <= maxH; t += maxH > 8 ? 2 : 1) ticks.push(h("span", { style: { left: pct(t) } }, `${t} h`));
  const win = h("figure", { class: "ni-win reveal" },
    h("figcaption", { class: "ni-win__cap" },
      h("b", {}, "The same stretch of every night"),
      h("span", {}, has(W0) ? `Across: hours after falling asleep. Yellow: ${fmt.num(W0, 1)} to ${fmt.num(W1, 1)} hours after falling asleep, the fixed window, with its median heart rate. Paper: the whole sleep session.` : `Paper: the whole sleep session, in hours after falling asleep. No fixed-window heart rate here${nn.matched_reason ? `: ${nn.matched_reason}` : ""}.`)),
    field, h("div", { class: "ni-win__axis micro", "aria-hidden": "true" }, ticks));
  off.push(reveal(win, { threshold: 0.15 }));

  /* --- two numbers, two quantities --- */
  const band = night.n.resting_hr, fixed = nn.matched_hr_bpm;
  const two = h("div", { class: "ni-two" },
    h("div", { class: "ni-two__cell ni-two__cell--fixed" },
      h("p", { class: "ni-k" }, "Fixed-window heart rate"),
      has(fixed) ? h("p", { class: "num ni-two__num" }, fmt.num(fixed), h("span", { class: "unit" }, "bpm")) : h("p", { class: "num ni-two__num", "aria-label": "not available" }, "—"),
      has(fixed) ? h("p", { class: "ni-two__note" }, `Median of ${fmt.int(nn.matched_n_readings)} readings, ${fmt.num(W0, 1)} to ${fmt.num(W1, 1)} h after falling asleep. Measured the same way every night of 4 hours or more.`) : why(nn.matched_reason)),
    h("p", { class: "ni-two__vs" }, h("b", {}, "Not the same quantity"),
      scored.length ? h("span", {}, `The fixed-window figure sat above the band's on ${fmt.int(above)} of your ${fmt.plural(scored.length, "scored night")}. It is not a corrected resting heart rate.`) : null),
    h("div", { class: "ni-two__cell" },
      h("p", { class: "ni-k" }, "The band's resting figure"),
      h("p", { class: "num ni-two__num", "aria-label": has(band) ? null : "not available" }, has(band) ? fmt.num(band) : "—", has(band) && h("span", { class: "unit" }, "bpm")),
      h("p", { class: "ni-two__note" }, "The band's own number for the night. How the band computes it is not documented.")));

  const claimText = h("p", { class: "small ni-claim__text" }, "Why show both: across 9 other band wearers (not your own nights), the band's resting figure read lower after longer nights while the fixed window did not fall the same way. This is a descriptive check, not a sealed test.");
  const tabHolder = h("div", { class: "claim ni-claim" }, claimText);
  const open = () => openProof("nightly", () => files.nightly && nightlyReceipt(files.nightly, state.meta?.generated_local));
  const ready = () => {
    if (!files.nightly) return;
    const sw = files.nightly.reading?.safe_wording;
    if (sw) claimText.textContent = sw;
    tabHolder.append(proofTab("Descriptive", open));
  };

  /* --- skin temperature against earlier nights --- */
  const st = x?.skin_temp || {};
  const temp = h("div", { class: "ni-temp reveal" },
    h("h3", {}, "Skin temperature"),
    has(nn.skin_temp_delta_c)
      ? [h("p", { class: "num ni-temp__num" }, signed(nn.skin_temp_delta_c, 2), h("span", { class: "unit" }, "°C")),
        h("p", { class: "ni-temp__note" }, `${nn.skin_temp_delta_c >= 0 ? "Warmer" : "Cooler"} than the median of your ${has(st.n_earlier) ? fmt.int(st.n_earlier) + " " : ""}earlier nights${has(st.usual_c) ? ` (${fmt.num(st.usual_c, 2)} °C)` : ""}. This night: ${fmt.num(nn.skin_temp_c, 2)} °C at the wrist, which also follows the room and the bedding.`)]
      : [h("p", { class: "num ni-temp__num", "aria-label": has(nn.skin_temp_c) ? null : "not available" }, has(nn.skin_temp_c) ? fmt.num(nn.skin_temp_c, 1) : "—",has(nn.skin_temp_c) && h("span", { class: "unit" }, "°C")), why(nn.skin_temp_reason)]);
  off.push(reveal(temp, { threshold: 0.3 }));

  /* --- off your usual range: five measures, the flag needs two --- */
  const ou = x?.off_usual || {}, chans = ou.channels || {}, lim = has(ou.deviations) ? ou.deviations : null, agree = ou.min_agree;
  const flagged = ou.flag === true;
  const D = Math.max(3, (lim || 1.5) * 2);
  const xs = v => `${(((Math.max(-D, Math.min(D, v)) + D) / (2 * D)) * 100).toFixed(2)}%`;
  const tracks = Object.keys(CHANNELS).filter(k => k in chans).map((k, i) => {
    const c = chans[k], C = CHANNELS[k], dev = c.deviation, moved = has(dev) && lim !== null && dev >= lim;
    return h("li", { class: "ni-ch" + (moved ? " is-moved" : "") + (moved && flagged ? " is-off" : ""), style: { "--i": i } },
      h("p", { class: "ni-ch__name" }, h("b", {}, C.name), h("span", {}, `${C.where}; counts when ${C[c.direction] || c.direction}`)),
      has(dev)
        ? h("div", { class: "ni-ch__track", role: "img", "aria-label": `${C.name}: ${fmt.num(Math.abs(dev), 2)} times your usual night-to-night spread, ${dev >= 0 ? "toward" : "away from"} the side that counts. The line is at ${fmt.num(lim, 1)}.${moved ? " Moved past it." : ""}` },
          h("i", { class: "ni-ch__zone", style: { left: xs(lim), right: "0" } }),
          h("i", { class: "ni-ch__mid", style: { left: xs(0) } }),
          h("i", { class: "ni-ch__dot", style: { left: xs(dev) } }))
        : h("p", { class: "ni-why" }, c.reason || "Not judged."),
      h("p", { class: "ni-ch__val micro" }, has(c.value) ? chanVal(c, C) : ""));
  });
  // a quiet night is named by the rule ("No night flag"), as on Now, so it is never read as the 8-in-10 range Now also shows
  const verdictWord = ou.flag === true ? "Off your usual range" : ou.flag === false ? "No night flag" : "Too few nights to judge yet";
  const offChans = (ou.off_channels || []).map(k => CHANNELS[k]?.name || k);
  const usual = h("div", { class: "ni-usual reveal" + (flagged ? " is-off" : "") },
    h("div", { class: "ni-usual__head" },
      h("h3", {}, verdictWord),
      h("p", {}, nn.off_usual_text || ou.text || ""),
      flagged && offChans.length ? h("p", { class: "ni-usual__which" }, `Moved together: ${offChans.join(", ")}.`) : null,
      h("p", { class: "micro" }, lim !== null ? `Each bar sets this night against your own earlier nights. A measure counts as moved when it sits at least ${fmt.num(lim, 1)} times your usual night-to-night spread past them, on its marked side. A night is flagged only when ${agree || 2} or more move together. It describes the night; it never names a cause.` : "")),
    tracks.length ? h("ul", { class: "ni-chs" }, h("li", { class: "ni-chs__key micro", "aria-hidden": "true" }, h("span", {}, "your usual"), h("span", {}, "moved")), tracks) : why(ou.reason || nn.off_usual_reason));
  off.push(reveal(usual, { threshold: 0.2 }));

  const el = h("section", { class: "section ni-last", id: "ni-last", dataset: { part: "last" } },
    h("div", { class: "ni-head" },
      h("div", {},
        h("p", { class: "ni-kicker" }, isNewest ? `Newest night on file. ${age === 0 ? "Woke today" : age === 1 ? "Woke yesterday" : `Woke ${fmt.plural(age, "day")} ago`}` : "An earlier night on file"),
        h("h2", {}, `${isNewest && age === 0 ? "Last night" : day(night.date)} against your usual`)),
      h("p", { class: "section__lede" }, `${has(night.hours) ? fmt.hours(night.hours) + " asleep. " : ""}Two heart rates measured two ways, then five measures set against your own earlier nights.${isNewest ? "" : " "}`,
        !isNewest && h("a", { class: "ni-link", href: `#${ctx.path}?section=last`, onclick: e => { e.preventDefault(); ctx.setQuery({ night: null }); rerender(ctx, null); } }, "Back to the newest night"))),
    h("div", { class: "ni-last__grid" }, win, h("div", { class: "ni-last__side" }, two, tabHolder)),
    h("div", { class: "ni-last__pair" }, temp, usual));
  return { el, ready, open };
}
/** one measure's value against its usual; beat-to-beat variation is judged as ln(RMSSD) and printed back in ms */
function chanVal(c, C) {
  const v = C.exp ? Math.exp(c.value) : c.value, u = C.exp && has(c.usual) ? Math.exp(c.usual) : c.usual;
  return `${fmt.num(v, C.d)}${C.unit ? " " + C.unit : ""} against ${has(u) ? fmt.num(u, C.d) : "not available"}${has(c.n_earlier) ? `, ${fmt.int(c.n_earlier)} earlier nights` : ""}${C.exp ? " (compared on a log scale)" : ""}`;
}
/** re-render the screen with a new ?night=(the shell re-renders on hashchange; the harness page does the same) */
function rerender(ctx, date) { ctx.navigate(ctx.path, { ...ctx.query, night: date || null, section: "last" }); }

/* =====================================================================================
   2. YOUR SLEEP LEDGER
   ===================================================================================== */
function ledger(ctx, rows, off) {
  const sum = ctx.state.nightly?.summary, reg = sum?.regularity || {}, debt = reg.sleep_debt || {}, last = rows[rows.length - 1];
  const target = has(debt.target_h) ? debt.target_h : null;
  const win = target !== null ? debtWindow(rows, last, debt.window_days || 7) : [];
  let mainShort = 0;
  const items = win.map(r => { const d = has(r.hours) ? target - r.hours : null; if (has(d)) mainShort += d; return { r, d }; });
  const mainHrs = win.filter(r => has(r.hours)).map(r => r.hours);
  const mainMean = mainHrs.length ? mainHrs.reduce((a, b) => a + b, 0) / mainHrs.length : null;
  const other = has(debt.value_h) ?(debt.value_h > 0 ? mainShort - debt.value_h : null) : null;

  /* --- the tab: one till receipt --- */
  const line = (k, v, cls = "") => h("p", { class: "ni-tab__row " + cls }, h("span", {}, k), h("span", {}, v));
  const tab = h("article", { class: "ni-tab", "aria-label": "Sleep tab for the last 7 days" },
    h("div", { class: "ni-tab__paper" },
      h("p", { class: "ni-tab__row ni-tab__row--head" }, h("b", {}, "Even Keel"), h("span", {}, "sleep tab")),
      target !== null && h("p", { class: "ni-tab__sub" }, `${fmt.int(debt.window_days || 7)} days to ${day(last.date)}. Reference line ${fmt.num(target, 0)} h a night.`),
      items.map(({ r, d }) => line(`${fmt.day(r.date, { weekday: "short", day: "numeric", month: "short" })}  ${has(r.hours) ? fmt.num(r.hours, 1) + " h" : "no reading"}`, has(d) ? (Math.abs(d) < 0.05 ? "on the line" : d > 0 ? `short ${fmt.num(d, 1)}` : `over ${fmt.num(-d, 1)}`) : "not available")),
      h("p", { class: "ni-tab__rule" }),
      items.length > 0 && line("main sleeps, net", mainShort >= 0 ? `short ${fmt.num(mainShort, 1)}` : `over ${fmt.num(-mainShort, 1)}`),
      has(other) && Math.abs(other) >= 0.05 && line("other sleep in those days", `${other > 0 ? "covers" : "adds"} ${fmt.num(Math.abs(other), 1)}`),
      has(debt.value_h) && debt.value_h === 0 && mainShort > 0 && line("other sleep in those days", `covers ${fmt.num(mainShort, 1)} or more`),
      h("p", { class: "ni-tab__total" }, h("span", {}, "Short of the line"), h("b", {}, has(debt.value_h) ? `${fmt.num(debt.value_h, 1)} h` : "not available")),
      h("p", { class: "ni-tab__foot" }, has(debt.value_h) ? `From ${fmt.plural(debt.nights, "recorded night")}: ${mainMean !== null ? `main sleeps average ${fmt.num(mainMean, 1)} h, ` : ""}${fmt.num(debt.mean_asleep_h, 1)} h with other sleep counted. Missing nights are not filled in.` : (debt.reason || last.n.nightly?.debt_reason || "Not enough nights yet."))));

  const block = h("div", { class: "ni-debt reveal" },
    h("p", { class: "ni-k" }, "Sleep debt, last 7 days"),
    h("p", { class: "num ni-debt__num", "aria-label": has(debt.value_h) ? null : "not available" }, has(debt.value_h) ? fmt.num(debt.value_h, 1) : "—", has(debt.value_h) && h("span", { class: "unit" }, "h")),
    h("p", { class: "ni-debt__note" }, has(debt.value_h) ? `Hours short of a ${fmt.num(target, 0)} h reference line, recorded nights only. ${fmt.num(target, 0)} h is a line to measure against, not your sleep need.` : `Not available: ${debt.reason || "too few nights"}.`));
  off.push(reveal(block, { threshold: 0.3 }));

  const top = h("div", { class: "ni-ledger__top" }, block, tab);
  off.push(reveal(top, { threshold: 0.2 }));     // the tab prints once the pair is in view (a clipped element cannot watch itself)

  /* --- the stripes: every sleep session on one clock, weekend nights pink --- */
  const sessions = rows.filter(r => has(r.start) && has(r.end));
  const strip = h("div", { class: "ni-stripes__plot", role: "img",
    "aria-label": `Sleep sessions on a clock, one row per night. ${sessions.map(r => `${day(r.date)}: ${clockAt(r.start)} to ${clockAt(r.end)}${r.n.nightly?.weekend ? ", weekend" : ""}`).join("; ")}.` });
  if (sessions.length) off.push(autosize(strip, W => {
    const phone = W < 640, lo = Math.floor(Math.min(...sessions.map(r => r.start)) - 1), hi = Math.ceil(Math.max(...sessions.map(r => r.end)) + 1);
    const ax = phone ? 54 : 78, rh = phone ? 22 : 26, gap = 6, top = 8, H = top + sessions.length * (rh + gap) + 30;
    const xx = scaleLinear([lo, hi], [ax, W - 4]);
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true", class: "ni-stripes__svg" });
    for (let t = Math.ceil(lo); t <= hi; t += phone ? 3 : 2) svg.append(
      s("line", { class: "chart__grid", x1: xx(t), x2: xx(t), y1: top - 4, y2: H - 26 }),
      s("text", { class: "chart__tick", x: xx(t), y: H - 8, "text-anchor": "middle" }, clockWord(t)));
    const mid = parseClock(reg.mid_sleep?.clock);
    sessions.forEach((r, i) => {
      const y = top + i * (rh + gap), wk = r.n.nightly?.weekend === true;
      svg.append(s("text", { class: "chart__tick", x: ax - 10, y: y + rh / 2 + 4, "text-anchor": "end" }, fmt.day(r.date, { weekday: "short" })),
        s("rect", { class: "ni-stripe" + (wk ? " is-weekend" : ""), x: xx(r.start), y, width: Math.max(2, xx(r.end) - xx(r.start)), height: rh, style: `--i:${i}` }));
      const m = parseClock(r.n.nightly?.mid_sleep_clock);
      if (has(m)) { let mm = m; while (mm < r.start - 0.01) mm += 24; svg.append(s("line", { class: "ni-stripe__mid", x1: xx(mm), x2: xx(mm), y1: y - 2, y2: y + rh + 2 })); }
    });
    if (has(mid)) { let mm = mid; while (mm < lo) mm += 24; svg.append(s("line", { class: "ni-stripe__usual", x1: xx(mm), x2: xx(mm), y1: 0, y2: H - 26 })); }
    return svg;
  }));
  const stripes = h("figure", { class: "ni-stripes reveal" }, strip,
    h("figcaption", { class: "ni-stripes__key micro" },
      h("span", {}, h("i", { class: "ni-key ni-key--wd" }), `Weekday nights (${fmt.int(reg.social_jet_lag?.weekday_nights ?? sessions.filter(r => !r.n.nightly?.weekend).length)})`),
      h("span", {}, h("i", { class: "ni-key ni-key--we" }), `Friday and Saturday nights (${fmt.int(reg.social_jet_lag?.weekend_nights ?? sessions.filter(r => r.n.nightly?.weekend).length)})`),
      h("span", {}, h("i", { class: "ni-key ni-key--mid" }), "Mid-sleep"),
      h("span", {}, h("i", { class: "ni-key ni-key--usual" }), "Your usual mid-sleep")));
  off.push(reveal(stripes, { threshold: 0.2 }));

  /* --- three numerals --- */
  const sri = reg.sri || {}, ms = reg.mid_sleep || {}, sj = reg.social_jet_lag || {};
  const stat = (k, numEl, note) => h("div", { class: "ni-stat" }, h("p", { class: "ni-k" }, k), numEl, h("p", { class: "ni-stat__note" }, note));
  const stats = h("div", { class: "ni-stats" },
    stat("Regularity", h("p", { class: "num ni-stat__num", "aria-label": has(sri.value) ? null : "not available" }, has(sri.value) ? fmt.num(sri.value, 0) : "—"),
      has(sri.value) ? `Sleep Regularity Index from sleep-session times, over ${fmt.plural(sri.day_pairs, "pair")} of days. 100 means the same hours every day. Not the published minute-by-minute index.` : `Not available: ${sri.reason}.`),
    stat("Mid-sleep", h("p", { class: "num ni-stat__num", "aria-label": ms.clock ? null : "not available" }, ms.clock ? fmt.clock(ms.clock) : "—"),
      ms.clock ? `The middle of your main sleep, median over ${fmt.plural(ms.nights, "night")}.` : `Not available: ${ms.reason}.`),
    stat("Weekend against weekday", h("p", { class: "num ni-stat__num", "aria-label": has(sj.value_h) ? null : "not available" }, has(sj.value_h) ? signed(sj.value_h, 1) : "—", has(sj.value_h) && h("span", { class: "unit" }, "h")),
      has(sj.value_h) ? `Mid-sleep on Friday and Saturday nights is ${fmt.num(Math.abs(sj.value_h), 1)} h ${sj.value_h < 0 ? "earlier" : "later"} than on other nights (${fmt.int(sj.weekend_nights)} weekend, ${fmt.int(sj.weekday_nights)} weekday nights). Weekend stands in for free days.` : `Not available: ${sj.reason}.`));

  const el = h("section", { class: "section ni-ledger", id: "ni-ledger", dataset: { part: "ledger" } },
    h("div", { class: "ni-head" },
      h("h2", {}, "Your sleep ledger"),
      h("p", { class: "section__lede" }, `A running tab of your recorded sleep against a ${has(debt.value_h) && target !== null ? fmt.num(target, 0) + "-hour" : "fixed"} reference line, and how steady your sleep timing has been. Each figure says how many nights it rests on.`)),
    !sum ? h("p", { class: "ni-why" }, `Your nightly summary isn't available in this snapshot (${ctx.state.nightly?.error || "no reason recorded"}).`) :
      [top, h("div", { class: "ni-ledger__bottom" }, stripes, stats)]);
  return { el };
}

/* =====================================================================================
   3. THE LONG VIEW
   ===================================================================================== */
const MORTAL = c => (/mortality/i.test(c.st.outcome) ? 1 : 0);
function longView(ctx, files, openProof, off) {
  const hb = ctx.state.habits || {}, positions = hb.positions || [];
  const reg = ctx.state.nightly?.summary?.regularity || {};
  const body = h("div", { class: "lv-body" }, h("p", { class: "ni-why" }, "Loading the published curves."));
  let curves = [], cur = null, stopChart = null, chartBox = null;

  const pick = (id, user) => {
    // with no ?curve, open on a disease-incidence curve rather than a mortality one
    const c = curves.find(k => k.st.id === id) || curves.find(k => /^incident cardiovascular disease$/i.test(k.st.outcome)) || curves.find(k => !MORTAL(k)) || curves[0];
    if (!c) return;
    cur = c;
    if (user) ctx.setQuery({ curve: c.st.id, section: "longview" });
    for (const b of body.querySelectorAll(".lv-pick")) b.setAttribute("aria-pressed", String(b.dataset.id === c.st.id));
    drawOne(user);
  };
  const open = () => cur && openProof("curve", () => curveReceipt(cur.st, cur.pos, cur.habit));

  const drawOne = animateIt => {
    const { st, pos, habit } = cur;
    if (stopChart) stopChart();
    const holder = h("div", { class: "lv-chart__svg", role: "img", "aria-label": describeCurve(st, pos, habit) });
    stopChart = autosize(holder, W => drawCurve(W, st, pos, habit, { phone: W < 600 }));
    const windred = /windred2024$/.test(st.id), g = pos?.group_containing_value;
    const days = habit ? (habit.n_day_pairs ?? habit.n_nights ?? habit.n_days) : null;
    const unit = habit?.n_day_pairs !== undefined ? "pairs of days" : "nights";
    const sentence = !pos ? "Your value is not placed on this curve." : windred && g?.group_range
      ? `Your ${HABIT_WORD[st.wearer_metric].toLowerCase()} of ${youLabel(st.wearer_metric, pos.your_value, habit?.clock)} (over ${days} ${unit}) falls inside the published range of the study's ${String(g.label).replace(/, median.*$/, "")} (${fmt.num(g.group_range.low, 2)} to ${fmt.num(g.group_range.high, 2)})${g.ratio === 1 ? ", the reference group" : ""}. These ratios compare groups of people in the study; they are not about you.`
      : String(pos.sentence || "").replace(/p\.m\.\./g, "p.m.")
        // the module drops trailing zeros ("1.02 to 1.1"); print both ends of an interval to two places
        .replace(/\b(\d+\.\d+) to (\d+\.\d+)\b/g, (_, a, b) => `${a.padEnd(a.indexOf(".") + 3, "0")} to ${b.padEnd(b.indexOf(".") + 3, "0")}`);
    const nTxt = typeof st.n === "number" ? `${fmt.int(st.n)} people` : String(st.n || "");
    const chart = h("figure", { class: "lv-chart" },
      h("div", { class: "lv-chart__top" },
        h("div", {}, h("h3", { class: "lv-chart__title" }, `${HABIT_WORD[st.wearer_metric]} in large studies`),
          h("p", { class: "lv-chart__outcome", title: st.outcome }, h("span", {}, "Outcome the study followed: "), String(st.outcome).replace(/\s*\(.*\)\s*$/, "").toLowerCase())),
        wordStamp("Provisional", { cls: "lv-prov" })),
      holder,
      h("figcaption", { class: "lv-chart__cap" },
        h("p", { class: "lv-sentence" }, sentence),
        windred && h("p", { class: "micro" }, (st.caveats || []).find(c => /fully adjusted/.test(c)) || ""),
        h("p", { class: "micro lv-cite" }, `${st.citation} (${nTxt}${st.follow_up ? `, followed ${st.follow_up}` : ""}). Up the side: ${st.ratio_type} against the study's reference group (1.0). Each mark is a published result with its 95% range; nothing is read between them.`),
        h("div", { class: "claim" }, h("p", { class: "small" }, st.comparability), proofTab("Provisional", open, "Study receipt"))));
    chartBox.replaceChildren(chart);
    if (animateIt && !motion.reduced) animate(chart, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }], { duration: 520, easing: "cubic-bezier(0.77, 0, 0.175, 1)" });
  };
  off.push(() => stopChart && stopChart());

  const ready = () => {
    const L = files.longview;
    if (hb.error || !L) { body.replaceChildren(h("p", { class: "ni-why" }, hb.error ? `Your study comparisons aren't available in this snapshot (${hb.error}).` : "The published curves did not load.")); return; }
    const byId = new Map((L.studies || []).map(st => [st.id, st]));
    curves = positions.filter(p => SLEEP_METRICS.includes(p.habit) && byId.get(p.curve_id)?.place_wearer && hb.habits?.[p.habit]?.enough !== false)
      .map(p => ({ st: byId.get(p.curve_id), pos: p, habit: hb.habits[p.habit] }))
      .sort((a, b) => MORTAL(a) - MORTAL(b));     // stable: within each habit, disease curves first, mortality curves after
    const notPlaced = (L.studies || []).filter(st => SLEEP_METRICS.includes(st.wearer_metric) && !st.place_wearer);
    if (!curves.length) { body.replaceChildren(h("p", { class: "ni-why" }, "No sleep habit has enough nights to be placed yet.")); return; }
    chartBox = h("div", { class: "lv-chartbox" });
    const groups = SLEEP_METRICS.map(m => ({ m, list: curves.filter(c => c.habit === hb.habits[m]) })).filter(g => g.list.length);
    const picker = h("div", { class: "lv-picker", role: "group", "aria-label": "Choose one published curve" },
      groups.map(g => {
        const hab = hb.habits[g.m], days = hab.n_day_pairs ?? hab.n_nights ?? hab.n_days;
        return h("div", { class: "lv-group" },
          h("p", { class: "lv-group__head" }, h("b", {}, HABIT_WORD[g.m]), h("span", { class: "num" }, youLabel(g.m, hab.value, hab.clock)),
            h("span", { class: "micro" }, `${days} ${hab.n_day_pairs !== undefined ? "day pairs" : "nights"}, provisional`)),
          g.list.map(c => h("button", { class: "lv-pick", type: "button", dataset: { id: c.st.id }, "aria-pressed": "false", onclick: () => pick(c.st.id, true) },
            h("span", {}, String(c.st.outcome).replace(/\s*\(.*\)\s*$/, "")), h("small", {}, `${c.st.citation.split(" ")[0]} ${(c.st.citation.match(/(19|20)\d\d/) || [""])[0]}`))));
      }));
    // the long view's habit figures come from their own module; say so where they differ from the ledger's
    const sriHere = hb.habits?.sleep_regularity_index?.value, sriLedger = reg.sri?.value;
    picker.append(h("p", { class: "micro lv-source" }, "These figures are worked out separately for the long view, so they can differ slightly from the ledger above",
      has(sriHere) && has(sriLedger) && Math.abs(sriHere - sriLedger) >= 0.05 ? ` (regularity ${fmt.num(sriHere, 1)} here, ${fmt.num(sriLedger, 1)} there).` : "."));
    body.replaceChildren(h("div", { class: "lv-grid" }, picker, chartBox),
      h("div", { class: "lv-not" },
        h("h3", {}, "Not placed, on purpose"),
        h("ul", {}, notPlaced.map(st => h("li", {}, h("b", {}, `${st.exposure?.name}, ${st.outcome}. `), st.comparability)),
          h("li", {}, h("b", {}, "Resting heart rate and heart rate variability curves. "), "A sleeping wrist reading is not a clinic reading, so nobody is placed on them.")),
        h("p", { class: "micro" }, (L.how_to_read || []).join(" "))));
    pick(ctx.query.curve, false);
  };

  const el = h("section", { class: "section ni-long", id: "ni-longview", dataset: { part: "longview" } },
    h("div", { class: "ni-head" },
      h("h2", {}, "The long view"),
      h("p", { class: "section__lede" }, "Where your sleep habits sit beside the published points of large studies. Each ratio compares groups of people in one study: not a personal risk, not a forecast, and not proof that changing the habit changes the outcome.")),
    body);
  return { el, ready, open };
}

/* =====================================================================================
   4. RUN YOUR OWN TEST
   ===================================================================================== */
function yourTest(ctx, rows, off) {
  const q = ctx.query, box = h("div", { class: "xt-body" });
  const usual = medianStart(rows);
  const suggested = has(usual) ? Math.floor((((usual % 24) + 24) % 24) * 2) / 2 : 23;    // the half hour at or before your usual bedtime
  const atQ = /^\d{4}$/.test(q.at || "") ? Number(q.at.slice(0, 2)) + Number(q.at.slice(2)) / 60 : null;
  const draft = { habit: X.HABITS[q.habit] ? q.habit : "bed_by", outcome: X.OUTCOMES[q.outcome] ? q.outcome : "sleep_score", at: atQ ?? suggested };
  const enc = v => `${String(Math.floor(v)).padStart(2, "0")}${String(Math.round((v % 1) * 60)).padStart(2, "0")}`;

  const show = mode => {
    const mine = X.current();
    if (mode === "example") return box.replaceChildren(...board(X.illustration(), true));
    if (mode === "mine" || (!mode && mine)) { if (mine) return box.replaceChildren(...board({ exp: mine, rows }, false)); }
    box.replaceChildren(builder(mine));
  };
  const go = (mode, extra = {}) => { ctx.setQuery({ experiment: mode, section: "test", ...extra }); show(mode); box.scrollIntoView({ block: "start", behavior: motion.reduced ? "instant" : "smooth" }); };

  /* --- the builder: one habit, one outcome, written down before any result --- */
  function builder(mine) {
    const choice = (name, key, label, sub, checked, onchange) => h("label", { class: "xt-opt" },
      h("input", { type: "radio", name, value: key, checked, onchange }), h("span", { class: "xt-opt__box" }, h("b", {}, label), sub && h("small", {}, sub)));
    const timeIn = h("input", { class: "xt-time", type: "time", step: 900, value: clock(draft.at), "aria-label": "The time",
      onchange: e => { const v = parseClock(e.target.value); if (has(v)) { draft.at = v; ctx.setQuery({ at: enc(v) }); paintRule(); } } });
    const timeRow = h("p", { class: "xt-timerow" }, h("span", {}, "The time"), timeIn,
      has(usual) && h("span", { class: "micro" }, `Your usual bedtime (when your recorded sleep starts): ${clockAt(usual)}. Your usual wake time: ${clockAt(medianOf(rows.map(r => r.end)))}.`));
    const rule = h("div", { class: "xt-preview" });
    const paintRule = () => {
      timeRow.hidden = !X.HABITS[draft.habit].needsTime;
      const exp = { habit: draft.habit, outcome: draft.outcome, param: X.HABITS[draft.habit].needsTime ? { at: draft.at } : { at: ((usual % 24) + 24) % 24 }, min_each: X.MIN_EACH, diff: X.OUTCOMES[draft.outcome].diff, created_local: new Date().toLocaleDateString("en-CA") };
      rule.replaceChildren(ruleReceipt(exp, false));
    };
    const form = h("form", { class: "xt-form", onsubmit: e => {
      e.preventDefault();
      X.create(draft, rows);
      go("mine", { habit: null, outcome: null, at: null });
    } },
      h("fieldset", { class: "xt-field" }, h("legend", {}, h("span", { class: "num" }, "1"), "One habit"),
        Object.entries(X.HABITS).map(([k, H]) => choice("habit", k, H.label, k === "steady" && has(usual) ? `within 45 min of ${clockAt(usual)}` : null, k === draft.habit,
          () => { draft.habit = k; ctx.setQuery({ habit: k }); paintRule(); })), timeRow),
      h("fieldset", { class: "xt-field" }, h("legend", {}, h("span", { class: "num" }, "2"), "One outcome"),
        Object.entries(X.OUTCOMES).map(([k, O]) => choice("outcome", k, O.label, O.src, k === draft.outcome,
          () => { draft.outcome = k; ctx.setQuery({ outcome: k }); paintRule(); }))),
      h("div", { class: "xt-go" },
        h("button", { class: "btn xt-btn", type: "submit" }, mine ? "Replace my test with this one" : "Write it down and start"),
        h("p", { class: "micro" }, X.isPersistent() ? "Saved only in this browser. Nothing leaves your device." : "This browser won't keep it between visits, so this test lasts for this visit only.")));
    paintRule();
    return h("div", { class: "xt-build" }, form, h("div", { class: "xt-side" }, h("p", { class: "ni-k" }, "The rule, as it will be printed"), rule,
      mine && h("button", { class: "btn btn--quiet", type: "button", onclick: () => go("mine") }, "Back to my running test")));
  }

  /* --- the receipt: the rule, written before any night counts --- */
  function ruleReceipt(exp, stamped, example = false) {
    const H = X.HABITS[exp.habit], O = X.OUTCOMES[exp.outcome];
    const r = (k, v) => h("dd", { class: "receipt__row" }, h("span", {}, k), h("span", {}, v));
    return h("article", { class: "receipt xt-receipt" + (stamped ? " is-stamped" : "") },
      h("div", { class: "receipt__roll" }, h("div", {},
        h("div", { class: "receipt__head" },
          h("h2", {}, `${H.label} against ${O.label.toLowerCase()}`),
          stamped ? wordStamp("Pre-registered", { cls: "xt-stamp" }) : h("span", { class: "xt-draft micro" }, "Draft"),
          h("p", { class: "receipt__meta" }, stamped ? `Written down ${new Date(exp.created_ms).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: example ? "UTC" : undefined })}, before any night counted.` : `Will be dated ${day(exp.created_local)} when you start.`,
            example ? h("span", {}, h("br"), "ILLUSTRATION: made-up nights, not yours.") : null)),
        h("hr", { class: "receipt__cut" }),
        h("dl", {},
          h("div", { class: "receipt__item" }, h("dt", {}, "Which nights count"),
            h("dd", {}, "Every night whose sleep session begins after the moment this was written, with a value for the outcome.")),
          h("div", { class: "receipt__item" }, h("dt", {}, "The habit"), h("dd", {}, H.rule(exp.param))),
          h("div", { class: "receipt__item" }, h("dt", {}, "Outcome"), h("dd", {}, `${O.label}: ${O.src}.`)),
          h("div", { class: "receipt__item" }, h("dt", {}, "How many"),
            r("habit nights needed", fmt.int(exp.min_each)), r("other nights needed", fmt.int(exp.min_each))),
          h("div", { class: "receipt__item" }, h("dt", {}, "What would count"),
            r("compare", "median against median"), r("a difference of at least", `${fmt.num(exp.diff, O.d)} ${O.unit}`),
            h("dd", { class: "who" }, `Until both sides have ${exp.min_each} nights: too early to tell. Then one of three: higher on habit nights, lower on habit nights, or no clear difference.`))),
        h("hr", { class: "receipt__cut" }),
        h("p", { class: "receipt__foot" }, "Your own test on your own nights. Nights differ in other ways too, so a difference is a lead, not proof. The numbers needed and the difference are this app's rules of thumb."))));
  }

  /* --- progress, night by night, and the verdict --- */
  function board({ exp, rows: rr }, example) {
    const sc = X.score(exp, rr), O = X.OUTCOMES[exp.outcome];
    const slots = (list, needLeft, label, kept) => h("div", { class: "xt-side-row" + (kept ? " is-kept" : "") },
      h("p", { class: "xt-side-row__k" }, h("b", {}, label), h("span", {}, `${fmt.plural(list.length, "night")}, ${fmt.int(exp.min_each)} needed${list.length >= exp.min_each && sc.verdict !== "wait" ? `, median ${fmt.num(kept ? sc.medYes : sc.medNo, O.d)} ${O.unit}` : ""}`)),
      h("ol", { class: "xt-slots" },
        list.map((c, i) => h("li", { class: "xt-slot is-full", style: { "--i": i }, title: `${day(c.row.date)}: ${fmt.num(c.v, O.d)} ${O.unit}` },
          h("b", {}, fmt.num(c.v, O.d)), h("small", {}, fmt.dayShort(c.row.date)))),
        Array.from({ length: needLeft }, () => h("li", { class: "xt-slot is-empty", "aria-hidden": "true" }))));
    const v = sc.verdict;
    const verdict = h("div", { class: "xt-verdict" + (v === "wait" ? " is-wait" : " is-done") },
      wordStamp(X.VERDICT[v], { xl: true, cls: "xt-verdict__stamp" }),
      h("p", {}, v === "wait"
        ? `Needs ${sc.need.yes ? fmt.plural(sc.need.yes, "more habit night") : "no more habit nights"} and ${sc.need.no ? fmt.plural(sc.need.no, "more other night") : "no more other nights"}. ${example ? "" : "Each sync adds the nights the band has recorded."}`
        : `Median ${fmt.num(sc.medYes, O.d)} on habit nights against ${fmt.num(sc.medNo, O.d)} on other nights: a difference of ${signed(sc.diff, O.d)} ${O.unit}, ${Math.abs(sc.diff) >= exp.diff ? "at least" : "less than"} the ${fmt.num(exp.diff, O.d)} ${O.unit} written down in advance.${v === "same" ? " No clear difference is a useful answer too." : ""}`));
    const acts = h("div", { class: "xt-acts" },
      example
        ? [h("button", { class: "btn", type: "button", onclick: () => go(X.current() ? "mine" : "new") }, X.current() ? "Back to my test" : "Start my own test")]
        : [h("button", { class: "btn btn--quiet", type: "button", onclick: () => go("new") }, "Write a different test"),
          h("button", { class: "btn btn--quiet", type: "button", onclick: () => { X.end(exp.id); go("new"); } }, "Stop this test"),
          h("button", { class: "btn btn--quiet", type: "button", onclick: () => go("example") }, "See a finished example")]);
    const head = example ? h("p", { class: "xt-ill" }, h("span", { class: "chip chip--sim" }, "Illustration"), "An example with made-up nights, to show what a finished test looks like. None of these numbers are yours.") : null;
    const progress = h("div", { class: "xt-progress reveal" + (example ? " is-example" : "") },
      slots(sc.yes, sc.need.yes, "Nights with the habit", true), slots(sc.no, sc.need.no, "Nights without it", false),
      sc.skipped.length ? h("p", { class: "micro" }, `${fmt.plural(sc.skipped.length, "night")} left out: ${[...new Set(sc.skipped.map(k => k.why))].join("; ")}.`) : null,
      !example && !sc.counted.length ? h("p", { class: "micro" }, rows.length ? `No night has begun since this was written. The newest night on file is ${day(rows[rows.length - 1].date)}.` : "") : null,
      verdict);
    off.push(reveal(progress, { threshold: 0.15 }));
    return [head, h("div", { class: "xt-board" }, h("div", { class: "xt-board__receipt" }, ruleReceipt(exp, true, example)), progress), acts].filter(Boolean);
  }

  show(q.experiment || null);
  const el = h("section", { class: "section ni-test", id: "ni-test", dataset: { part: "test" } },
    h("div", { class: "ni-head" },
      h("h2", {}, "Run your own test"),
      h("p", { class: "section__lede" }, "Pick one habit and one outcome. The app writes the rule down before any result exists, then reads every new night against it.",
        " ", q.experiment !== "example" && h("a", { class: "ni-link", href: `#${ctx.path}?section=test&experiment=example`, onclick: e => { e.preventDefault(); go("example"); } }, "See a finished example"),
        " ", h("a", { class: "ni-link", href: "#/trials" }, "For a fairer test, let a coin pick the nights in Trials"), " ", h("a", { class: "ni-link", href: "#/schedule" }, "Find a sleep window to test"))),
    box);
  return { el };
}
const medianOf = list => { const v = list.filter(has).sort((a, b) => a - b); return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; };
