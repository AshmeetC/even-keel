// YOUR SLEEP WINDOW: from your nights, to a proposal, to a test on yourself.
//   clock     every night on a 24-hour ring, with four figures: usual bedtime, usual wake, regularity, hours asleep
//   low       when the band's heart rate read lowest inside each sleep (a description of readings only)
//   best      your lowest-heart-rate and highest-HRV nights, and what their timing had in common (with the warning)
//   proposal  a window made by printed rules, a published alertness model run on both windows, and the hand-off to Trials
// Every number is computed here from the state the app passes in (js/schedule/calc.js); nothing is typed in.
// URL states: #/schedule?hours=7.5 (the slider)  ?night=YYYY-MM-DD (the night in the readout)  ?section=clock|low|best|proposal
import { h, s } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { screenHead } from "../ui/screenhead.js";
import { autosize } from "../ui/chart.js";
import { openSheet } from "../ui/sheet.js";
import { reveal } from "../ui/reveal.js";
import { motion } from "../ui/motion.js";
import { has, clockAt } from "./nights/model.js";
import { readSchedule, RULES, SPREAD_WORDS, MIN_NIGHTS, MIN_PER_SIDE, hhmm } from "../schedule/calc.js";
import { ring } from "../schedule/ring.js";

const DESCRIPTIVE = "Descriptive: your nights, not a test";
const day = d => fmt.day(d, { weekday: "short", month: "short", day: "numeric" });
const mins = m => { const a = Math.abs(Math.round(m)); return a < 60 ? `${a} min` : `${Math.floor(a / 60)} h${a % 60 ? ` ${String(a % 60).padStart(2, "0")} min` : ""}`; };
const shiftWords = (m, earlier = "earlier", later = "later") => (!has(m) ? "not available" : Math.abs(m) < 1 ? "the same" : `${mins(m)} ${m < 0 ? earlier : later}`);
const split = str => { const m = /^(.*)\s(AM|PM)$/.exec(str); return m ? [m[1], m[2]] : [str, ""]; };
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const stampEl = (text, cls = "") => h("span", { class: `stamp sc-stamp ${cls}`.trim(), dataset: { grade: "none" } }, text);
const cut = () => h("hr", { class: "receipt__cut" });
/** the habit as Trials prints it each evening: "Do it tonight: In bed by 4:45 AM, up at 12:30 PM." (60 characters at most) */
const windowText = p => `In bed by ${clockAt(p.bed)}, up at ${clockAt(p.wake)}`;
const row = (k, v) => h("dd", { class: "receipt__row" }, h("span", {}, k), h("span", {}, v));

/** a till receipt in the shared sheet: title, stamp, how many nights, the per-night lines, how it was read */
function paper({ title, n, span, lines, how, limits }) {
  return h("article", { class: "receipt sc-receipt" },
    h("header", { class: "receipt__grab", "data-sheet-grab": "" }, h("span", { class: "receipt__brand" }, "Even Keel"),
      h("button", { class: "receipt__close", type: "button", "data-sheet-close": "" }, "Close")),
    h("div", { class: "receipt__roll", tabindex: "0", role: "document", "aria-label": `Receipt for ${title}` },
      h("div", { class: "receipt__print" },
        h("div", { class: "receipt__head" }, h("h2", {}, title), stampEl(DESCRIPTIVE), h("p", { class: "receipt__meta" }, `Rests on ${plural(n, "night")}${span ? `, ${span}` : ""}. Read from the band's sleep sessions.`)),
        cut(),
        h("dl", {}, lines.map(([k, v]) => h("div", { class: "receipt__item" }, row(k, v)))),
        cut(),
        h("section", { class: "sc-rsec" }, h("h3", {}, "How it is read"), h("p", {}, how)),
        limits && h("section", { class: "sc-rsec" }, h("h3", {}, "What it cannot say"), h("p", {}, limits)),
        h("p", { class: "receipt__foot" }, "A description of your own nights. Nothing here was tested."))));
}
function tab(label, onclick) {
  return h("button", { class: "receipt-tab", type: "button", onclick, "aria-label": `${label}. Opens the receipt.` }, h("span", {}, "Receipt"), h("span", { class: "receipt-tab__grade" }, "Descriptive"));
}

export default {
  title: "Sleep window",
  css: "css/screens/schedule.css",
  render(root, ctx) {
    const off = [], q = ctx.query;
    root.classList.add("sc");
    let hours = Number(q.hours);
    if (!(hours >= 6 && hours <= 9)) hours = 7;
    hours = Math.round(hours * 4) / 4;
    let S = readSchedule(ctx.state, hours);
    let sheet = null;
    const open = el => { sheet = openSheet(el, { label: el.querySelector("h2")?.textContent || "Receipt", onClose: () => { sheet = null; } }); };
    off.push(() => sheet && sheet.close(true));

    if (!S.ok) {
      root.append(screenHead({ title: "Sleep window", kicker: "From your nights", lede: "When you fall asleep and wake, read back from the band, then one window to try on yourself." }),
        h("section", { class: "empty sc-empty" }, h("h2", {}, "Not enough nights yet"),
          h("p", {}, `This screen reads your sleep timing from the band and needs at least ${MIN_NIGHTS} nights with a bedtime.`),
          h("ul", { class: "sc-list" }, S.missing.map(m => h("li", {}, m))),
          h("p", {}, "Wear the band to sleep and sync. The ring fills in one night at a time.")));
      return () => off.forEach(f => f());
    }
    const { rows, t, reg, low, best } = S;
    const span = `${day(rows[0].date)} to ${day(rows[rows.length - 1].date)}`;

    root.append(screenHead({
      title: "Sleep window", kicker: "From your nights",
      stat: { value: String(S.n), unit: "nights", label: "is all this reads. Enough to describe, not to prove.", tone: "blue" },
      lede: "When you fall asleep and wake, read back from the band. Then one window to try, and a fair way to test it on yourself.",
    }));

    /* ---------- 1. the clock ---------- */
    const pickI = Math.max(0, rows.findIndex(r => r.date === q.night));
    let picked = q.night && rows.some(r => r.date === q.night) ? pickI : rows.length - 1;
    const readout = h("p", { class: "sc-readout", "aria-live": "polite" });
    const sayNight = i => {
      const r = rows[i], lp = low.nights[i];
      if (!r) return;
      readout.replaceChildren(h("b", {}, day(r.date)), " ",
        has(r.start) && has(r.end) ? `Asleep ${clockAt(r.start)}, awake ${clockAt(r.end)}${r.wakeFrom === "estimate" ? " (estimated)" : ""}. ` : "No times. ",
        has(r.hours) ? `${fmt.hours(r.hours)} asleep. ` : "",
        lp && lp.source ? `Heart rate lowest at ${clockAt(lp.at)}, ${fmt.num(lp.bpm, 0)} bpm, ${lp.part} in the sleep.` : "");
    };
    const ringBox = h("div", { class: "sc-ring", tabindex: "0", "aria-label": "Your nights on a clock. Use the arrow keys to step through the nights." });
    const pick = i => { picked = i; sayNight(i); ctx.setQuery({ night: rows[i].date }); for (const p of ringBox.querySelectorAll(".sc-ring__night")) p.classList.toggle("is-picked", Number(p.dataset.i) === i); };
    ringBox.addEventListener("keydown", e => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      pick((picked + (e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : rows.length - 1)) % rows.length);
    });
    const drawRing = () => {
      off.push(autosize(ringBox, w => ring(w, { rows, low: low.nights, usual: { bed: t.bed.median, wake: t.wake.median }, proposed: S.p.ok ? { bed: S.p.bed, wake: S.p.wake } : null,
        centre: [String(S.n), "NIGHTS"], onPick: pick })));
    };
    drawRing();
    setTimeout(() => pick(picked), 0);
    const rhrs = rows.map(r => r.rhr).filter(has);
    const legend = h("ul", { class: "sc-legend" },
      h("li", {}, h("i", { class: "sc-key sc-key--night" }), `One night, asleep to awake. Oldest in the middle. Color: the band's resting heart rate that night, on the app's one heart-rate scale${rhrs.length ? ` (${fmt.num(Math.min(...rhrs), 0)} to ${fmt.num(Math.max(...rhrs), 0)} bpm across these nights)` : ""}.`),
      low.n > 0 && h("li", {}, h("i", { class: "sc-key sc-key--low" }), "Where the heart rate read lowest that night."),
      t.estimatedWakes > 0 && h("li", {}, h("i", { class: "sc-key sc-key--est" }), `Dashed: ${plural(t.estimatedWakes, "night")} with no session end from the band. Wake is estimated as bedtime plus hours asleep, which runs early.`),
      h("li", {}, h("i", { class: "sc-key sc-key--usual" }), `Your usual window: ${clockAt(t.bed.median)} to ${clockAt(t.wake.median)}, the middle of your bedtimes and of your wake times.`),
      S.p.ok && h("li", { class: "sc-legend__prop" }, h("i", { class: "sc-key sc-key--prop" }), h("span", {}, "The window proposed below: ", h("b", { class: "sc-prop-text" }, `${clockAt(S.p.bed)} to ${clockAt(S.p.wake)}`), ".")));

    // the four figures
    const bedLines = rows.filter(r => has(r.start)).map(r => [day(r.date), clockAt(r.start)]);
    const wakeLines = rows.filter(r => has(r.end)).map(r => [day(r.date), clockAt(r.end) + (r.wakeFrom === "estimate" ? " est." : "")]);
    const est = t.estimatedWakes ? ` On ${plural(t.estimatedWakes, "night")} the band gave no session end, so the wake time is bedtime plus hours asleep, which runs early.` : "";
    const figure = (label, value, unit, line, open_) => h("div", { class: "sc-fig" },
      h("p", { class: "sc-fig__label" }, label),
      h("p", { class: "num sc-fig__num" }, value, unit && h("span", { class: "unit" }, unit)),
      h("p", { class: "sc-fig__line" }, line),
      h("div", { class: "claim sc-fig__claim" }, tab(label, open_)));
    const [bedV, bedU] = split(clockAt(t.bed.median)), [wakeV, wakeU] = split(clockAt(t.wake.median));
    const figs = h("div", { class: "sc-figs" },
      figure("Usual bedtime", bedV, bedU, `Middle of ${t.bed.n} bedtimes. Earliest ${clockAt(t.bed.min)}, latest ${clockAt(t.bed.max)}.`,
        () => open(paper({ title: "Usual bedtime", n: t.bed.n, span, lines: [...bedLines, ["middle (median)", clockAt(t.bed.median)]],
          how: "Bedtime is when the band's main sleep session for that date began. The usual bedtime is the middle one: half your bedtimes were earlier, half later.",
          limits: "When you got into bed or meant to sleep. The band only knows when its sleep session starts." }))),
      figure("Usual wake", wakeV, wakeU, `Middle of ${t.wake.n} wake times. Earliest ${clockAt(t.wake.min)}, latest ${clockAt(t.wake.max)}.`,
        () => open(paper({ title: "Usual wake time", n: t.wake.n, span, lines: [...wakeLines, ["middle (median)", clockAt(t.wake.median)]],
          how: `Wake time is when the band's sleep session for that date ended.${est} The usual wake time is the middle one.`,
          limits: "Whether an alarm, light or anything else woke you. Naps are not counted: only the main sleep of each date." }))),
      figure("Regularity", has(reg.bedSdMin) ? fmt.num(reg.bedSdMin, 0) : "n/a", "min", `${reg.bedWord}: bedtimes typically sit this far from their average. Wake times: ${has(reg.wakeSdMin) ? fmt.num(reg.wakeSdMin, 0) : "n/a"} min, ${reg.wakeWord.toLowerCase()}.`,
        () => open(paper({ title: "Regularity", n: reg.n, span, lines: [
          ["bedtime spread", has(reg.bedSdMin) ? `${fmt.num(reg.bedSdMin, 0)} min` : "not available"], ["earliest to latest bedtime", has(reg.bedSpanH) ? fmt.hours(reg.bedSpanH) : "not available"],
          ["wake spread", has(reg.wakeSdMin) ? `${fmt.num(reg.wakeSdMin, 0)} min` : "not available"], ["earliest to latest wake", has(reg.wakeSpanH) ? fmt.hours(reg.wakeSpanH) : "not available"],
          ...(t.weekend.ok ? [["weekend minus weekday mid-sleep", `${t.weekend.diffH > 0 ? "+" : t.weekend.diffH < 0 ? "-" : ""}${fmt.hours(Math.abs(t.weekend.diffH))}`], ["weekend, weekday nights", `${t.weekend.weekendN}, ${t.weekend.weekdayN}`]] : [["weekend against weekday", "not enough nights"]]),
          ["words used", SPREAD_WORDS.map(([lim, w]) => (lim === Infinity ? `${w} above 90` : `${w} to ${lim}`)).join(", ") + " min"]],
          how: "Spread is the standard deviation of the clock times, in minutes: on a typical night the time sits about this far from your average. Weekend nights are Friday and Saturday nights; the difference of average mid-sleep, weekend minus weekday, is often called social jetlag.",
          limits: `Which days you were free: the band does not know your work days, so weekends stand in for them. The weekday-weekend difference needs ${MIN_PER_SIDE} nights of each.` }))),
      figure("Hours asleep", has(t.hours.median) ? fmt.num(t.hours.median, 1) : "n/a", "h", `Middle of ${t.hours.n} nights. Time in the window: ${has(t.window.median) ? fmt.hours(t.window.median) : "not available"}.`,
        () => open(paper({ title: "Hours asleep", n: t.hours.n, span, lines: [...rows.filter(r => has(r.hours)).map(r => [day(r.date), fmt.hours(r.hours)]), ["middle (median)", fmt.hours(t.hours.median)],
          ["share of the window asleep", has(t.efficiency.median) ? `${Math.round(t.efficiency.median * 100)}%` : "not available"]],
          how: "Hours asleep are the band's own light, deep and REM minutes for the main sleep. The share of the window asleep is hours asleep over the time from session start to end, middle of your nights.",
          limits: "How much sleep you need. Seven hours is a reference line elsewhere in this app, not your need." }))));

    const wkLine = t.weekend.ok
      ? (Math.round(Math.abs(t.weekend.diffH) * 60) === 0
        ? `Weekend and weekday nights sat at the same mid-sleep (${t.weekend.weekendN} against ${t.weekend.weekdayN} nights). A gap there is often called social jetlag.`
        : `Weekend nights sat ${mins(t.weekend.diffH * 60)} ${t.weekend.diffH < 0 ? "earlier" : "later"} at mid-sleep than weekday nights (${t.weekend.weekendN} against ${t.weekend.weekdayN} nights). This gap is often called social jetlag.`)
      : `Weekend against weekday: not enough nights yet (${t.weekend.reason}).`;

    const secClock = h("section", { class: "section sc-clock", id: "clock" },
      h("div", { class: "sc-clock__ring" }, h("h2", { class: "sc-h2" }, "Your nights on a clock"), ringBox, readout, legend),
      h("div", { class: "sc-clock__side" },
        h("p", { class: "sc-k" }, stampEl(DESCRIPTIVE, "stamp--sm")),
        figs, h("p", { class: "sc-wk" }, wkLine)));
    root.append(secClock);
    off.push(reveal(ringBox));

    /* ---------- 2. low point ---------- */
    if (low.n) {
      const most = [["late", low.late], ["middle", low.middle], ["early", low.early]].sort((a, b) => b[1] - a[1])[0];
      const strip = h("ol", { class: "sc-strip", "aria-label": "Each night as a bar from falling asleep to waking, with the lowest heart rate marked" },
        rows.map((r, i) => { const lp = low.nights[i];
          return h("li", {}, h("span", { class: "sc-strip__day" }, fmt.dayShort(r.date)),
            h("span", { class: "sc-strip__bar" }, lp.source ? h("i", { class: "sc-strip__dot", style: { left: `${(lp.frac * 100).toFixed(1)}%` }, title: `${clockAt(lp.at)}, ${fmt.num(lp.bpm, 0)} bpm` }) : null),
            h("span", { class: "sc-strip__at" }, lp.source ? clockAt(lp.at) : "no heart rate")); }));
      const src = low.sources.readings && low.sources.hourly ? `the 45-second readings on ${low.sources.readings} nights and the hourly map on ${low.sources.hourly}`
        : low.sources.readings ? "the 45-second readings inside each sleep, as a running middle of 5 readings so one stray reading cannot set it" : "the hourly heart-rate map, the hours that sit inside each sleep";
      root.append(h("section", { class: "section sc-low", id: "low" },
        h("div", { class: "sc-low__head" },
          h("h2", { class: "sc-h2" }, "When your heart rate read lowest"),
          h("p", { class: "num sc-low__num" }, String(most[1]), h("span", { class: "unit" }, `of ${low.n} nights`)),
          h("p", { class: "sc-low__say" }, `The band's heart rate read lowest in the ${most[0]} part of the sleep on ${most[1]} of ${low.n} nights. Early ${low.early}, middle ${low.middle}, late ${low.late}, each a third of that night's sleep.`),
          h("p", { class: "micro" }, `From ${src}. A description of the band's readings. What the timing means for you is not something this app can say.`)),
        h("div", { class: "sc-low__strip" }, h("p", { class: "sc-strip__axis micro", "aria-hidden": "true" }, h("span", {}, ""), h("span", { class: "sc-strip__thirds" }, h("span", {}, "early"), h("span", {}, "middle"), h("span", {}, "late")), h("span", {}, "lowest at")), strip)));
    } else {
      root.append(h("section", { class: "section sc-lowmiss", id: "low" },
        h("h2", { class: "sc-h2" }, "When your heart rate read lowest"),
        h("p", {}, "Not available yet. This needs the band's heart-rate readings from inside each sleep, either the 45-second readings or the hourly heart-rate map, and none are on file for these nights. Sync with the band worn overnight and this part fills in.")));
    }

    /* ---------- 3. best nights ---------- */
    const bestCol = (B, title, unit, d, say) => {
      if (!B.ok) return h("div", { class: "sc-best__col" }, h("h3", {}, title), h("p", {}, `Not yet: ${B.reason}.`));
      const tS = B.topSum, rS = B.restSum;
      return h("div", { class: "sc-best__col" },
        h("h3", {}, title),
        h("ul", { class: "sc-best__nights" }, B.top.map(x => h("li", {}, h("b", {}, day(x.date)), ` ${fmt.num(x.value, d)} ${unit}`, has(x.start) ? `, asleep ${clockAt(x.start)}` : ""))),
        h("table", { class: "sc-best__table" },
          h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, `These ${B.k}`), h("th", {}, `Other ${B.restN}`))),
          h("tbody", {},
            h("tr", {}, h("th", {}, "Bedtime"), h("td", {}, clockAt(tS.bed)), h("td", {}, clockAt(rS.bed))),
            h("tr", {}, h("th", {}, "Wake"), h("td", {}, has(tS.wake) ? clockAt(tS.wake) : "n/a"), h("td", {}, has(rS.wake) ? clockAt(rS.wake) : "n/a")),
            h("tr", {}, h("th", {}, "Asleep"), h("td", {}, has(tS.hours) ? fmt.hours(tS.hours) : "n/a"), h("td", {}, has(rS.hours) ? fmt.hours(rS.hours) : "n/a")),
            h("tr", {}, h("th", {}, "Weekend"), h("td", {}, `${tS.weekend} of ${B.k}`), h("td", {}, `${rS.weekend} of ${B.restN}`)))),
        h("p", { class: "micro" }, say(tS, rS)));
    };
    const sayDiff = (tS, rS) => {
      const dh = has(tS.hours) && has(rS.hours) ? Math.round((tS.hours - rS.hours) * 60) : null;
      return `Middle values, against the other nights. Bedtime ${shiftWords(Math.round((tS.bed - rS.bed) * 60))}. ${dh === null ? "Sleep not compared." : dh === 0 ? "The same hours asleep." : `${mins(dh)} ${dh > 0 ? "more" : "less"} sleep.`}`;
    };
    root.append(h("section", { class: "section sc-best", id: "best" },
      h("h2", { class: "sc-h2" }, "Your lowest heart rate and highest HRV nights"),
      h("p", { class: "section__lede" }, "The nights with the band's lowest resting heart rate, and with its highest HRV, set beside the rest. Neither figure proves a night was better. What did their timing have in common?"),
      h("div", { class: "sc-best__cols" },
        bestCol(best.hr, "Lowest resting heart rate", "bpm", 1, sayDiff),
        bestCol(best.hrv, "Highest HRV", "ms", 0, sayDiff)),
      h("div", { class: "sc-warn" },
        h("p", { class: "sc-warn__big" }, `${S.n} nights cannot tell timing apart from everything else.`),
        h("p", {}, "Those days also differed in what you ate, drank, did and felt. Any of it could sit behind those numbers. In a check of 9 band wearers, the band's own resting heart rate read about 0.5 bpm lower for each extra hour of night, so a long night can read lower on that figure. The way to find out what a window does for you is to test it."))));

    /* ---------- 4. the proposal ---------- */
    const P = () => S.p;
    const slider = h("input", { class: "slider sc-slider", type: "range", min: 6, max: 9, step: 0.25, value: hours, "aria-label": "Hours asleep to aim for" });
    const hoursOut = h("span", { class: "num sc-prop__hours" });
    const windowOut = h("div", { class: "sc-prop__window" });
    const rulesOut = h("div", { class: "receipt sc-rules" });
    const modelOut = h("div", { class: "sc-model__chart" });
    const modelSay = h("p", { class: "sc-model__say" });
    const handNote = h("p", { class: "micro sc-go__note", "aria-live": "polite" });
    const setFill = () => slider.style.setProperty("--fill", `${((hours - 6) / 3) * 100}%`);
    const paintProposal = () => {
      const p = P();
      setFill();
      hoursOut.replaceChildren(fmt.num(hours, hours % 1 ? 2 : 0).replace(/0$/, "").replace(/\.$/, ""), h("span", { class: "unit" }, "h asleep"));
      if (!p.ok) { windowOut.replaceChildren(h("p", {}, `No proposal: ${p.reason}.`)); return; }
      const [b, bu] = split(clockAt(p.bed)), [w, wu] = split(clockAt(p.wake));
      windowOut.replaceChildren(
        h("div", { class: "sc-prop__t" }, h("span", { class: "sc-prop__k" }, "In bed"), h("span", { class: "num" }, b, h("span", { class: "unit" }, bu))),
        h("div", { class: "sc-prop__t" }, h("span", { class: "sc-prop__k" }, "Up"), h("span", { class: "num" }, w, h("span", { class: "unit" }, wu))),
        h("p", { class: "sc-prop__vs" }, `Bedtime ${shiftWords(p.shiftBedMin)} than your usual, wake ${shiftWords(p.shiftWakeMin)}. ${fmt.hours(p.inBed)} in bed, every night of the week.`));
      rulesOut.replaceChildren(h("div", { class: "receipt__print sc-rules__print" },
        h("div", { class: "receipt__head" }, h("h3", {}, "The rules"), h("p", { class: "receipt__meta" }, `Written in js/schedule/calc.js. Rests on ${plural(p.n, "night")}.`)),
        h("ol", { class: "sc-rules__list" }, RULES.map(r => h("li", {}, r))),
        cut(),
        h("dl", {},
          h("div", { class: "receipt__item" }, row("your usual wake time", `${clockAt(p.wakeRaw)}, middle of ${p.n}${p.estimatedWakes ? `, ${p.estimatedWakes} estimated` : ""}`)),
          h("div", { class: "receipt__item" }, row("hours asleep chosen", fmt.hours(p.hoursWanted))),
          h("div", { class: "receipt__item" }, row("share of window asleep", `${Math.round(p.eff * 100)}%${p.effNote ? ` (${p.effNote})` : `, middle of ${p.effN}`}`)),
          h("div", { class: "receipt__item" }, row("time in bed", fmt.hours(p.inBed))),
          h("div", { class: "receipt__item" }, row("window", `${clockAt(p.bed)} to ${clockAt(p.wake)}`))),
        h("p", { class: "receipt__foot" }, "A rule of thumb, not a finding. Nothing in it was tested on you.")));
      for (const el of root.querySelectorAll(".sc-prop-text")) el.textContent = `${clockAt(p.bed)} to ${clockAt(p.wake)}`;
      paintModel();
    };
    let stopModel = null;
    const paintModel = () => {
      const M = S.model;
      if (stopModel) { stopModel(); stopModel = null; }
      if (!M) { modelSay.textContent = "The model needs a usual bedtime, wake time and mid-sleep; one is missing."; modelOut.replaceChildren(); return; }
      stopModel = autosize(modelOut, w => drawModel(w, M));
      const dir = Math.abs(M.diff) < 0.05 ? "about level with" : M.diff > 0 ? "higher than" : "lower than";
      const by = Math.abs(M.diff) < 0.05 ? "" : `, on average by ${fmt.num(Math.abs(M.diff), 2)} on the model's own scale`;
      modelSay.textContent = `In the model, from ${clockAt(M.from)} to ${clockAt(M.to)}, the hours both days are awake, the day after the proposed window sits ${dir} the day after your usual one${by}. The model's body clock is set ${fmt.hours(Math.abs(M.shift))} ${M.shift >= 0 ? "later" : "earlier"} than its textbook one to match your middle of sleep, ${clockAt(t.mid.median)}, and is held the same for both windows. That is an assumption, the same one the page Your day, from your nights makes.`;
    };
    off.push(() => stopModel && stopModel());
    slider.addEventListener("input", () => {
      hours = Number(slider.value);
      S = readSchedule(ctx.state, hours);
      ctx.setQuery({ hours: hours === 7 ? null : String(hours) });
      paintProposal();
      ringBox.style.width = ""; // redraw the ring with the new red arc
      ringBox.replaceChildren(ring(ringBox.clientWidth, { rows, low: low.nights, usual: { bed: t.bed.median, wake: t.wake.median }, proposed: S.p.ok ? { bed: S.p.bed, wake: S.p.wake } : null, centre: [String(S.n), "NIGHTS"], onPick: pick }));
      for (const p of ringBox.querySelectorAll(".sc-ring__night")) p.classList.toggle("is-picked", Number(p.dataset.i) === picked);
    });
    const go = h("button", { class: "btn sc-go", type: "button", onclick: async () => {
      const p = P();
      if (!p.ok) return;
      // The hand-off contract (see SCHEDULE_REPORT.md): Trials' own "Your own habit", named with the window, plus the window as
      // 24 h clock times for any later use. Trials reads habit and section today; if it does not yet read text, the name is
      // typed into its own-habit box below, only when that box is empty.
      const text = windowText(p);
      const query = { habit: "own", text, bed: hhmm(p.bed), wake: hhmm(p.wake), from: "schedule", section: "start" };
      let there = false;
      try { there = (await fetch(new URL("./trials.js", import.meta.url), { method: "HEAD", cache: "no-store" })).ok; } catch { there = false; }
      if (!there) { handNote.textContent = `The Trials screen is not in this build yet. Your window to test: ${text}.`; return; }
      ctx.navigate("/trials", query);
      const t0 = Date.now();
      const fill = () => {
        const box = document.querySelector("input.tr-own");
        if (box) { if (!box.value.trim()) { box.value = text; box.dispatchEvent(new Event("input", { bubbles: true })); } return; }
        if (Date.now() - t0 < 3000) setTimeout(fill, 100);
      };
      setTimeout(fill, 100);
    } }, "Test this window for 14 nights");

    const secProp = h("section", { class: "section sc-prop", id: "proposal" },
      h("div", { class: "sc-prop__block" },
        h("h2", { class: "sc-h2" }, "The proposal"),
        windowOut,
        h("div", { class: "sc-prop__pick" }, h("p", { class: "sc-prop__k" }, "Hours asleep to aim for"), hoursOut, slider,
          h("p", { class: "sc-prop__ends micro", "aria-hidden": "true" }, h("span", {}, "6 h"), h("span", {}, "9 h"))),
        h("p", { class: "sc-prop__hyp" }, h("span", { class: "stamp stamp--xl sc-hyp", dataset: { grade: "stopped" } }, "Hypothesis until your trial prints"))),
      h("div", { class: "sc-prop__side" },
        rulesOut,
        h("div", { class: "sc-go__box" },
          h("p", {}, "Fourteen evenings. A coin decides each one: keep the window, or sleep as usual. After the last night, a receipt prints what changed for you, or says it could not tell."),
          go, handNote)));
    root.append(secProp);

    const secModel = h("section", { class: "section sc-model", id: "model" },
      h("div", { class: "sc-model__head" },
        h("h2", { class: "sc-h2" }, "What a published model says"),
        h("p", {}, stampEl("Model from published parameters, not fitted to you", "sc-stamp--model")),
        modelSay,
        h("p", { class: "micro" }, "The three-process model of alertness (Akerstedt and Folkard), constants as listed in Ingre et al. 2014, PLoS ONE 9(10): e108679. Each window is run for eight days in a row so the line is its steady day. Higher means more alert in the model, for an average person with these sleep times."),
        ctx.state?.meta?.visitor ? null : h("p", {}, h("a", { href: "proto/alertness/" }, "Your day, from your nights: alertness hour by hour")),   // that page reads the laptop's band only
        h("ul", { class: "sc-legend sc-legend--model" },
          h("li", {}, h("i", { class: "sc-key sc-key--line" }), "After your usual window"),
          h("li", {}, h("i", { class: "sc-key sc-key--line-prop" }), "After the proposed window"))),
      modelOut);
    root.append(secModel);

    /* ---------- 5. the long view, on the Twin screen ---------- */
    if (S.twin.sleepHours || S.twin.regularity) {
      root.append(h("section", { class: "section sc-twin" },
        h("p", {}, `Large published studies on ${S.twin.sleepHours && S.twin.regularity ? "sleep length and sleep regularity" : S.twin.sleepHours ? "sleep length" : "sleep regularity"}: see where your nights sit beside them on the `, h("a", { href: "#/twin?section=keep" }, "Twin screen"), ". Studies of groups of people, not a forecast for you.")));
    }

    slider.value = hours;
    paintProposal();
    if (q.section) setTimeout(() => root.querySelector(`#${CSS.escape(q.section)}`)?.scrollIntoView({ block: "start", behavior: "instant" }), 60);
    return () => off.forEach(f => { try { f(); } catch {} });
  },
};

/** the alertness lines: usual (ink) and proposed (red), clock hours across from the shared wake time */
function drawModel(width, M) {
  const W = Math.max(300, width), H = W < 560 ? 230 : 300, padL = 38, padR = 16, padT = 18, padB = 34;
  const all = [...M.usual.points, ...M.proposed.points];
  const x0 = Math.min(...all.map(p => p.clock)), x1 = Math.max(...all.map(p => p.clock));
  const y0 = Math.floor(Math.min(...all.map(p => p.A)) - 0.5), y1 = Math.ceil(Math.max(...all.map(p => p.A)) + 0.5);
  const X = v => padL + ((v - x0) / (x1 - x0 || 1)) * (W - padL - padR), Y = v => padT + (1 - (v - y0) / (y1 - y0 || 1)) * (H - padT - padB);
  const line = pts => pts.map((p, i) => `${i ? "L" : "M"}${X(p.clock).toFixed(1)} ${Y(p.A).toFixed(1)}`).join("");
  const svg = s("svg", { class: "sc-model__svg", viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img",
    "aria-label": `Model alertness across the waking day: the usual window's day and the proposed window's day.` });
  const step = W < 560 ? 4 : 2;
  for (let c = Math.ceil(x0); c <= x1; c++) {
    if (c % step) continue;
    svg.append(s("line", { class: "chart__grid", x1: X(c), x2: X(c), y1: padT, y2: H - padB }));
    svg.append(s("text", { class: "chart__tick", x: X(c), y: H - padB + 20, "text-anchor": "middle" }, fmt.hourOfDay(((c % 24) + 24) % 24)));
  }
  svg.append(s("line", { class: "chart__axis", x1: padL, x2: W - padR, y1: H - padB, y2: H - padB }));
  svg.append(s("text", { class: "chart__label", x: padL, y: 12 }, "Model alertness"));
  svg.append(s("path", { class: "chart__line sc-model__usual", d: line(M.usual.points) }));
  svg.append(s("path", { class: "chart__line sc-model__prop", d: line(M.proposed.points) }));
  return svg;
}
