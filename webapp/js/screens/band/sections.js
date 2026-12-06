// YOUR BAND: the result of one dropped file, in the app's own language. Every value is read from the worker's result
// (`out`, shaped like state.json; see data/SCHEMA.md section 9) or counted here from it.
import { h, s } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";
import { heat, inkOn, HEAT_DOMAIN } from "../../ui/heat.js";
import { median, quantile, autosize } from "../../ui/chart.js";
import { reveal } from "../../ui/reveal.js";
import { wipe } from "../../ui/motion.js";
import { thermalMap } from "../../ui/thermal.js";
import { receiptTab } from "../../ui/receipt.js";
import { openSheet } from "../../ui/sheet.js";
import { stamp } from "../../ui/grades.js";
import { analyse, field, span, WINDOW_H } from "./field.js";

const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const MAP_MIN_DAYS = 5;          // the land map needs this many days to read as land; fewer are printed as day strips (a design rule)
const STEPS_LABEL = "heart-rate steps (sleep and movement not known)";
const dayTime = ms => new Date(ms).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const clock = ms => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

/** results(out, {ctx, off, file, lab, net, enter}) -> [section, ...] */
export function results(out, o) {
  const sim = () => (o.file?.sample ? h("span", { class: "chip chip--sim" }, "Synthetic sample") : null);
  const A = analyse(out);
  return [count(out, o, sim), hours(out, o, sim), rhythm(out, o, sim, A), breathing(out, o, sim), recordings(out, o, sim), steps(out, o, sim), assumptions(out, o, sim), proof(out, o, sim)];
}
const headOf = (title, lede, sim, extra) => h("div", { class: "bd-head" }, h("div", { class: "bd-head__t" }, sim(), h("h2", {}, title)), h("div", { class: "bd-head__l" }, lede && h("p", { class: "section__lede" }, lede), extra));

/* ---------- 1. what the file held: the count of readings and days ---------- */
function count(out, o, sim) {
  const m = out.meta, c = m.counts, inp = m.input || {}, sm = o.ctx && out.readings;
  const mega = h("p", { class: "num bd-count__mega" }, fmt.int(c.readings));
  const days = h("div", { class: "bd-count__days" }, h("p", { class: "num" }, fmt.int(c.days)), h("p", { class: "bd-count__k" }, c.days === 1 ? "local day" : "local days"));
  o.off.push(reveal(days));
  const row = (n, what) => h("li", {}, h("b", { class: "num" }, fmt.int(n)), h("span", {}, what));
  const worn = c.readings - c.not_worn;
  return h("section", { class: "section bd-count", "aria-label": "What the file held" },
    h("div", { class: "bd-count__top" },
      h("div", { class: "bd-count__left" },
        h("p", { class: "bd-count__k" }, sim(), "45-second readings in this file"),
        mega,
        h("p", { class: "bd-count__sub" }, `Cut from ${fmt.plural(inp.beats || 0, "heartbeat")} in ${fmt.plural(inp.bursts || 0, "burst")} of steady signal. ${inp.bursts_too_short ? `${fmt.int(inp.bursts_too_short)} bursts were too short to make a reading.` : ""}`)),
      days),
    h("ul", { class: "bd-ledger" },
      row(worn, "worn readings, scored"),
      row(c.not_worn, "off the wrist, skin below 28 C, left empty"),
      row(c.recordings, c.recordings === 1 ? "continuous recording" : "continuous recordings"),
      row(c.rhythm_flags, "above the rhythm line"),
      row(c.arousal_flags, STEPS_LABEL)),
    h("div", { class: "claim bd-claim" }, h("p", { class: "small" }, "Each reading is the first 45 seconds of a burst of beats, cut exactly as the app cuts the band's own data, then scored by the same code the app uses."), receiptTab("bursts", { label: "How it is cut" })));
}

/* ---------- 2. heart rate hour by hour: the land map, or day strips for a short file ---------- */
function hours(out, o, sim) {
  const g = out.hr_grid || { days: [], bpm: [] }, days = g.days || [];
  const vals = g.bpm.flat().filter(has), lo = vals.length ? Math.min(...vals) : null, hi = vals.length ? Math.max(...vals) : null;
  const lede = days.length >= MAP_MIN_DAYS
    ? `Every hour of ${fmt.plural(days.length, "day")}, colored by the median heart rate of that hour's readings: ${fmt.num(lo)} to ${fmt.num(hi)} bpm here. Each line is a step of 5.`
    : `Every hour of ${fmt.plural(days.length, "day")}, one square each, colored by the median heart rate of that hour's readings: ${fmt.num(lo)} to ${fmt.num(hi)} bpm here. With ${MAP_MIN_DAYS} days or more this becomes the app's map.`;
  const [d0, d1] = HEAT_DOMAIN;
  const legend = h("div", { class: "legend-heat bd-legend", role: "img", "aria-label": `Color shows heart rate from ${d0} to ${d1} beats a minute.` },
    h("span", {}, "Heart rate, beats a minute"), h("div", { class: "legend-heat__bar" }),
    h("div", { class: "legend-heat__ticks" }, [0, 1, 2, 3, 4].map(i => h("span", { style: { left: `${i * 25}%` } }, Math.round(d0 + (i * (d1 - d0)) / 4)))));
  let vis;
  if (!vals.length) vis = h("p", { class: "bd-none" }, "No worn reading in this file, so there is no heart rate to draw.");
  else if (days.length >= MAP_MIN_DAYS) {
    vis = h("div", { class: "bd-map" });
    const tall = window.matchMedia("(max-width: 719px)");
    let map = null, played = false;
    const every = Math.max(1, Math.ceil(days.length / (tall.matches ? 6 : 9)));
    const build = () => {
      if (map) map.destroy();
      map = thermalMap({ grid: g.bpm, transpose: tall.matches, step: 5, intro: !played, gapLabel: "no readings",
        rowLabel: r => fmt.dayShort(days[r]), colLabel: c => fmt.hourOfDay(c),
        rowTicks: days.map((_, i) => i).filter(i => i % every === 0), colTicks: [0, 3, 6, 9, 12, 15, 18, 21],
        label: `Heart rate from ${o.file?.sample ? "the synthetic sample" : "your file"} by day and hour. Arrow keys move through the hours; the reading is announced.`,
        describe: (r, c, v) => ({ title: v === null ? "No reading" : `${fmt.num(v)} bpm`, line: `${fmt.day(days[r])}, ${fmt.hourOfDay(c)} to ${fmt.hourOfDay(c + 1)}`, say: `${fmt.day(days[r])}, ${fmt.hourOfDay(c)}: ${v === null ? "no reading" : fmt.num(v) + " beats a minute"}.` }) });
      played = true;
      vis.replaceChildren(map.el);
    };
    build();
    tall.addEventListener("change", build);
    o.off.push(() => { tall.removeEventListener("change", build); if (map) map.destroy(); });
  } else {
    vis = h("div", { class: "bd-strips", role: "img", "aria-label": `Heart rate by hour for ${fmt.plural(days.length, "day")}, ${fmt.num(lo)} to ${fmt.num(hi)} beats a minute.` },
      h("div", { class: "bd-strips__hours", "aria-hidden": "true" }, h("span"), Array.from({ length: 24 }, (_, k) => h("span", {}, k % 3 === 0 ? fmt.hourOfDay(k) : ""))),
      days.map((d, r) => {
        const row = h("div", { class: "bd-strip-row" },
          h("p", { class: "bd-strip-row__day" }, h("b", {}, fmt.day(d, { weekday: "short" })), h("span", {}, fmt.dayShort(d))),
          h("div", { class: "bd-strip-row__cells" }, g.bpm[r].map((v, c) => h("i", { class: has(v) ? null : "is-none", style: has(v) ? { background: heat(v), color: inkOn(v) } : null, title: has(v) ? `${fmt.day(d)}, ${fmt.hourOfDay(c)}: ${fmt.num(v)} bpm` : `${fmt.day(d)}, ${fmt.hourOfDay(c)}: no reading` }, has(v) ? h("span", {}, fmt.num(v)) : null))));
        o.off.push(reveal(row, { threshold: 0.2, onIn: el => wipe(el.querySelector(".bd-strip-row__cells"), { duration: 900, delay: r * 120 }) }));
        return row;
      }));
  }
  return h("section", { class: "section bd-hours" },
    headOf(o.file?.sample ? "The sample's heart rate, hour by hour" : "Your heart rate, hour by hour", lede, sim),
    vis,
    h("div", { class: "bd-hours__foot" }, legend,
      h("p", { class: "small" }, "Paper means no worn reading in that hour. This map is made from the file's 45-second readings; the app's own map uses the band's 5-minute readings, so the two will not match exactly.")));
}

/* ---------- 3. rhythm: every reading against the line, with the Rhythm screen's verdict ---------- */
function rhythm(out, o, sim, A) {
  const avail = out.meta?.rhythm_learned?.available;
  if (!avail || !A.scored.length || A.thr === null) {
    return h("section", { class: "section bd-rhythm" },
      headOf("Irregular rhythm: not computed", `The learned rhythm score is not available here${out.meta?.rhythm_learned?.reason ? ` (${out.meta.rhythm_learned.reason})` : ""}. Not computed is not the same as clear.`, sim),
      h("div", { class: "claim" }, receiptTab("rhythm")));
  }
  const n = A.scored.length, nx = A.crossed.length;
  const verdict = A.persistent ? "Worth a second look." : nx ? "No repeat above the line." : "Nothing above the line.";      // the Rhythm screen's own words
  return h("section", { class: "section bd-rhythm" },
    h("div", { class: "bd-rhythm__top" },
      h("div", {},
        h("p", { class: "bd-count__k" }, sim(), "Irregular rhythm, same rule as the Rhythm screen"),
        h("h2", { class: "bd-rhythm__verdict" }, verdict),
        h("p", { class: "micro" }, "A wellness check, never a diagnosis. A quiet field can't rule anything out.")),
      h("div", { class: "bd-rhythm__words" },
        h("p", {}, h("b", {}, `${fmt.int(nx)} of ${fmt.plural(n, "reading")}`), " scored above the line. ",
          A.budgetN ? `The line is set so about 1 ordinary reading in ${fmt.int(A.budgetN)} still crosses it, so about ${fmt.num(A.expected, 1)} of this many would land above it by chance. That rate was set on a small group of band wearers the model never saw; one person's rate can differ several-fold. ` : "",
          A.closest ? (A.persistent ? `Two of them fell ${span(A.closest.hours)} apart, inside the ${WINDOW_H}-hour window.` : `The closest two were ${span(A.closest.hours)} apart; only two inside ${WINDOW_H} hours would change the verdict.`) : `Only two inside ${WINDOW_H} hours would change the verdict.`),
        h("p", { class: "small" }, `The ${WINDOW_H}-hour window is the app's own rule of thumb and has not been tested. One reading above the line is a candidate, never an alert.`),
        h("div", { class: "claim" }, receiptTab("rhythm")))),
    field(out, A, o.off));
}

/* ---------- 4. breathing rate from heartbeat timing ---------- */
function breathing(out, o, sim) {
  const r = out.readings, b = (r.breath || []).filter(has);
  if (!b.length) return h("section", { class: "section bd-breath" }, headOf("Breathing rate", "No worn reading in this file gave a breathing rate.", sim), h("div", { class: "claim" }, receiptTab("breath")));
  const med = median(b), p10 = quantile(b, 0.1), p90 = quantile(b, 0.9);
  const step = Math.max(...b) - Math.min(...b) > 12 ? 1 : 0.5;          // half-breath bins when the rates sit close together
  const lo = Math.max(0, Math.floor(Math.min(...b))), hi = Math.ceil(Math.max(...b) + 0.001);
  const bins = Array.from({ length: Math.round((hi - lo) / step) }, (_, k) => ({ x0: lo + k * step, n: 0 }));
  for (const v of b) bins[Math.min(bins.length - 1, Math.floor((v - lo) / step))].n++;
  const top = Math.max(...bins.map(x => x.n));
  const chart = h("div", { class: "bd-hist", role: "img", "aria-label": `${fmt.plural(b.length, "breathing rate")}, from ${fmt.num(Math.min(...b), 1)} to ${fmt.num(Math.max(...b), 1)} breaths a minute; the middle 80% from ${fmt.num(p10, 1)} to ${fmt.num(p90, 1)}.` });
  o.off.push(autosize(chart, W => {
    const H = W < 500 ? 180 : 240, base = H - 28, bw = W / bins.length, x = v => ((v - lo) / (hi - lo)) * W;
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" },
      s("rect", { class: "bd-hist__band", x: x(p10), y: 0, width: Math.max(2, x(p90) - x(p10)), height: base }),
      // a narrow band cannot hold its own label: it goes to the left of the band instead, where there is room
      x(p90) - x(p10) < 110 && x(p10) > 110 ? s("text", { class: "chart__label", x: x(p10) - 8, y: 18, "text-anchor": "end" }, "middle 80%")
        : s("text", { class: "chart__label", x: x(p10) + 8, y: 18 }, "middle 80%"),
      bins.map((bn, k) => { const bh = bn.n ? Math.max(4, (bn.n / top) * (base - 30)) : 0;     // a bin with a few readings stays visible
        return s("rect", { class: "bd-hist__bar" + (med >= bn.x0 && med < bn.x0 + step ? " is-med" : ""), x: k * bw + 2, width: Math.max(1, bw - 4), y: base - bh, height: bh, style: { "--i": k } }, s("title", {}, `${fmt.plural(bn.n, "reading")} at ${fmt.num(bn.x0, 1)} to ${fmt.num(bn.x0 + step, 1)} breaths a minute`)); }),
      s("line", { class: "chart__axis", x1: 0, x2: W, y1: base, y2: base }),
      bins.map((bn, k) => (Number.isInteger(bn.x0) && bn.x0 % Math.max(1, Math.ceil((hi - lo) / (W < 500 ? 6 : 12))) === 0 ? s("text", { class: "chart__tick", x: k * bw, y: H - 6, "text-anchor": "middle" }, bn.x0) : null)));
    return svg;
  }));
  o.off.push(reveal(chart, { threshold: 0.3 }));
  return h("section", { class: "section bd-breath" },
    headOf("Breathing rate, from heartbeat timing", "Your heart speeds up a little on each breath in and slows on each breath out. Every reading's 45 seconds of beats gives one breathing rate.", sim),
    h("div", { class: "bd-breath__grid" },
      h("div", { class: "bd-block bd-block--blue" },
        h("p", { class: "bd-count__k" }, "Median across worn readings"),
        h("p", { class: "num bd-block__num" }, fmt.num(med, 1)),
        h("p", { class: "bd-block__unit" }, "breaths a minute"),
        h("p", {}, `From ${fmt.plural(b.length, "reading")}. The middle 80% ran from ${fmt.num(p10, 1)} to ${fmt.num(p90, 1)} breaths a minute.`)),
      h("figure", { class: "bd-breath__fig" }, chart, h("figcaption", { class: "micro" }, "Readings at each breathing rate, breaths a minute along the bottom. The darker bar holds the median."))),
    h("div", { class: "claim bd-claim" }, h("p", { class: "small" }, "Breathing rate from 45 seconds of heartbeat timing, within about 1 breath per minute at slow rates on held-out public recordings. It is much less exact at normal rates and has never been checked against a reference on the band."), receiptTab("breath")));
}

/* ---------- 5. continuous recordings and the pacer check ---------- */
function recordings(out, o, sim) {
  const recs = out.recordings || [], th = out.thresholds || {}, MIN = th.pacer_min_pass, N = th.pacer_windows, W = th.pacer_window_s;
  if (!recs.length) return h("section", { class: "section bd-recs" },
    headOf("Continuous recordings", `None in this file. A recording is a stretch of at least 150 seconds with no break in the beats; sitting still with the arm rested for a few minutes makes one. The pacer check needs one.`, sim),
    h("div", { class: "claim" }, receiptTab("pacer")));
  const q = Number(o.ctx.query.rec), sel = Number.isInteger(q) && q >= 0 && q < recs.length ? q : recs.length - 1;
  const wrap = h("div", { class: "bd-rec" });
  const show = k => {
    const rec = recs[k], rates = Object.keys(rec.pacer || {}).sort((a, b) => Number(a) - Number(b));
    const rr = rec.rr_ms, bs = rec.beat_s, hr = rr.length ? 60000 / median(rr) : null, br = (rec.breath_per_45s || []).filter(has);
    const tape = h("div", { class: "bd-tape", role: "img", "aria-label": `Recording of ${fmt.num(rec.dur_s)} seconds: ${fmt.plural(rr.length, "beat")} kept, intervals from ${fmt.int(Math.min(...rr))} to ${fmt.int(Math.max(...rr))} milliseconds.` });
    o.off.push(autosize(tape, Wd => {
      const H = Wd < 500 ? 150 : 200, t1 = Math.max(...bs), lo = Math.min(...rr) - 20, hi = Math.max(...rr) + 20;
      const x = t => (t / t1) * Wd, y = v => H - 22 - ((v - lo) / (hi - lo)) * (H - 34);
      const bw = Math.max(1.2, Wd / rr.length - 0.6);
      return s("svg", { width: Wd, height: H, viewBox: `0 0 ${Wd} ${H}`, "aria-hidden": "true" },
        rr.map((v, i) => s("rect", { x: x(bs[i]) - bw, y: y(v), width: bw, height: H - 22 - y(v), fill: heat(60000 / v) })),
        Array.from({ length: N + 1 }, (_, k) => (k * W <= t1 + 1 ? s("line", { class: "bd-tape__win", x1: x(k * W), x2: x(k * W), y1: 0, y2: H - 22 }) : null)),
        s("line", { class: "chart__axis", x1: 0, x2: Wd, y1: H - 22, y2: H - 22 }),
        Array.from({ length: Math.floor(t1 / 60) + 1 }, (_, k) => s("text", { class: "chart__tick", x: Math.min(Wd - 14, x(k * 60) + (k ? 0 : 14)), y: H - 4, "text-anchor": "middle" }, `${k} min`)));
    }));
    o.off.push(reveal(tape, { threshold: 0.2, onIn: el => wipe(el, { duration: 1100 }) }));
    const rows = rates.map(rate => {
      const p = rec.pacer[rate], swung = p.n_pass >= MIN;
      return h("li", { class: "bd-pacer__row" + (swung ? " is-yes" : "") },
        h("p", { class: "bd-pacer__rate" }, h("b", { class: "num" }, fmt.num(Number(rate))), h("span", {}, "a minute")),
        h("ol", { class: "bd-pacer__wins", "aria-label": `${p.n_pass} of ${(p.passed || []).length} windows passed at ${rate} a minute` },
          (p.passed || []).map((ok, w) => h("li", { class: ok ? "is-pass" : null, title: `window ${w + 1}: score ${fmt.num(p.scores?.[w], 2)}` }, ok ? "pass" : ""))),
        h("p", { class: "bd-pacer__say" }, h("b", {}, `${fmt.int(p.n_pass)} of ${fmt.int((p.passed || []).length)}`), swung ? " Swung at this pace." : " Not at this pace."));
    });
    wrap.replaceChildren(
      h("div", { class: "bd-rec__head" },
        h("p", { class: "num bd-rec__dur" }, fmt.num(rec.dur_s / 60, 1), h("span", { class: "unit" }, "minutes")),
        h("p", {}, `Started ${dayTime(rec.t_ms)}. The first ${fmt.num(Math.max(...bs) / 60, 1)} minutes are kept: ${fmt.plural(rr.length, "beat")}${has(hr) ? `, median ${fmt.num(hr)} bpm` : ""}${br.length ? `, breathing ${fmt.num(median(br), 1)} a minute` : ""}. Each bar is one beat, its height the gap before it and its color the heart rate.`)),
      tape,
      h("div", { class: "bd-pacer" },
        h("div", { class: "bd-pacer__intro" },
          h("h3", {}, "The pacer check, run on it"),
          h("p", {}, `Nobody set a pacer for this recording, so the check only asks, pace by pace, whether the heartbeat rose and fell at that pace in each ${W}-second window. It counts a yes at ${MIN} or more of ${N}.`),
          h("p", { class: "small" }, "A heartbeat can swing near 6 a minute on its own, and the check cannot tell that from paced breathing, so a yes here does not mean anyone was breathing to a pacer.")),
        h("ul", { class: "bd-pacer__rows" }, rows)));
  };
  show(sel);
  const pick = recs.length > 1 ? h("div", { class: "bd-rec__pick", role: "group", "aria-label": "Choose a recording" },
    recs.map((rec, k) => h("button", { class: "bd-rec__btn", type: "button", "aria-pressed": String(k === sel), onclick: e => {
      for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget));
      o.ctx.setQuery({ rec: String(k) }); show(k);
    } }, dayTime(rec.t_ms), h("span", {}, `${fmt.num(rec.dur_s / 60, 1)} min`)))) : null;
  return h("section", { class: "section bd-recs" },
    headOf(recs.length === 1 ? "One continuous recording" : `${fmt.int(recs.length)} continuous recordings`, "A stretch of 150 seconds or more with no break in the beats. Here the beat-to-beat rhythm can be read minute by minute.", sim, pick),
    wrap,
    h("div", { class: "claim bd-claim" }, h("p", { class: "small" }, "On held-out data from one public study, a 30-second window recognized paced breathing in 86% of cases on the one-time final test (95% interval 73 to 99%, 8 paced people; 93% on validation), while passing about 3% of windows breathed 1 a minute off the pacer. It has never been checked on the band."), receiptTab("pacer")));
}

/* ---------- 6. heart-rate steps: counted, never called moments of anything ---------- */
function steps(out, o, sim) {
  const r = out.readings, th = out.thresholds?.arousal_step_bpm, idx = [];
  r.arousal_flag.forEach((f, i) => { if (f) idx.push(i); });
  const list = idx.slice(-8).reverse();
  const block = h("div", { class: "bd-block bd-block--red" },
    h("p", { class: "num bd-block__num" }, fmt.int(idx.length)),
    h("p", { class: "bd-count__k" }, STEPS_LABEL));
  o.off.push(reveal(block));
  return h("section", { class: "section bd-steps" },
    headOf("Heart-rate steps", `A step is a worn reading whose heart rate rose more than ${fmt.num(th, 1)} bpm above the one before it. The app, which knows when you slept and walked, leaves those times out. A file does not know, so a step here can be a stand, a walk or a dream.`, sim),
    h("div", { class: "bd-steps__grid" }, block,
      idx.length ? h("ol", { class: "bd-steps__list" }, list.map(i => h("li", {}, h("b", {}, dayTime(r.t_ms[i])), h("span", {}, `up ${fmt.num(r.arousal[i], 1)} bpm, to ${fmt.num(r.hr[i])} bpm`))),
        idx.length > list.length ? h("li", { class: "micro" }, `and ${fmt.int(idx.length - list.length)} earlier`) : null)
        : h("p", {}, "No reading in this file stepped up that far.")),
    h("div", { class: "claim bd-claim" }, h("p", { class: "small" }, "These are steps in a number, nothing more: not stress, not anxiety, not a rate of anything.", (() => { const c = o.lab?.independent_check?.arousal_flags_same_wearer_same_readings; return c ? ` On one team member's own export the same rule marked ${fmt.int(c.export_view_without_them)} steps from the file alone, against ${fmt.int(c.app_view_with_sleep_sessions_and_steps)} in the app, which knows sleep and steps.` : ""; })()), receiptTab("arousal")));
}

/* ---------- 7. what the file cannot say ---------- */
function assumptions(out, o, sim) {
  const m = out.meta || {}, w = out.warnings || [];
  const unknown = [!m.sleep_known && "When you slept", !m.steps_known && "When you moved"].filter(Boolean);
  return h("section", { class: "bd-unknown" },
    h("div", { class: "bd-unknown__say" },
      h("p", { class: "bd-count__k" }, sim(), "What a file alone cannot say"),
      unknown.map(t => h("p", { class: "bd-unknown__big" }, t, h("span", {}, "not known")))),
    h("div", { class: "bd-unknown__list" },
      h("h2", {}, "How it was read"),
      h("ol", {}, plainAssumptions(out).map(t => h("li", {}, t))),
      h("p", { class: "micro bd-unknown__src" }, "In plain words from the engine's own list of assumptions, which travels with the result."),
      w.length ? h("div", { class: "bd-unknown__warn" }, h("h3", {}, "About this file"), h("ul", {}, w.map(t => h("li", {}, t)))) : null));
}

/** The engine's assumptions (exportlab.js) in plain words, from the same flags; any sentence it adds beyond its standard nine is shown as written. */
function plainAssumptions(out) {
  const m = out.meta || {}, th = out.thresholds || {}, raw = out.assumptions || [];
  const list = [
    "A reading is the first 45 seconds of each unbroken run of beats; a gap of more than 30 seconds starts a new run. It needs at least 20 gaps between beats of 0.3 to 2 seconds. A run of 2.5 minutes or more is also kept as a recording.",
    "Worn means the skin read at least 28 C within 3 minutes of the reading, or there was no temperature at all. Readings off the wrist are counted but not scored.",
    m.sleep_known ? "Sleep times were supplied with the file." : "The file does not say when you slept, so no reading is called asleep or awake, and each day's heart rate covers every worn reading.",
    m.steps_known ? "Step counts were supplied with the file." : "The file has no step counts, so no reading is called moving.",
    m.sleep_known && m.steps_known ? "Heart-rate steps leave out sleep and movement, as the app does." : "Heart-rate steps treat every worn reading as if you were awake and sitting still, so a step can fall in sleep or in a walk.",
    `Days are counted in ${m.time_zone || "this device's time zone"}.`,
    m.rhythm_learned?.available ? `A reading is above the rhythm line when its learned score is over ${fmt.num(th.rhythm_learned, 2)}: the level that flagged 1 reading in 2,000 on band wearers the model never saw. One reading above it is a candidate, not a finding, and a low score is not reassurance.`
      : `The learned rhythm score was not computed (${m.rhythm_learned?.reason || "no reason given"}), which is not the same as clear.`,
    "Breathing rate from heartbeat timing was tested on public recordings at slow rates only, and never against a reference on the band.",
    "Every flag is only a candidate moment on a wellness device. Nothing here is a diagnosis, and nothing here rules a condition out.",
  ];
  return list.concat(raw.slice(9));
}

/* ---------- 8. the proof: requests and the Export Lab receipt ---------- */
function proof(out, o, sim) {
  const list = o.net ? o.net.list() : [], n = list.length;
  const slip = labReceipt(o.lab, { inline: true });
  if (slip) o.off.push(reveal(slip, { threshold: 0.15 }));
  return h("section", { class: "section bd-proofsec" },
    h("div", { class: "bd-proofsec__words" },
      h("h2", {}, "Read and scored in this browser; not uploaded."),
      h("p", { class: "section__lede" }, `${n === 0 ? "No request was made" : `${fmt.plural(n, "request")} ${n === 1 ? "was" : "were"} made`} by this page or its scoring worker since the file was chosen${n ? `, all ${list.every(e => e.local) ? "to this app's own folder" : "listed at the top of the page"}` : ""}. The browser's own record of requests is the source of that count; it starts when ${o.file?.sample ? "the sample has been loaded from this app's own folder" : "the file is chosen"}, or when the scoring worker has finished loading its own code, if that is later.`),
      h("p", { class: "small" }, "The result is held in this tab's memory only: nothing is saved in the browser and nothing goes in the address. Forgetting the file stops the worker that read it."),
      h("div", { class: "claim" }, h("button", { class: "btn bd-forget", type: "button", onclick: () => document.querySelector(".bd-strip .bd-forget")?.click() }, "Forget this file"),
        h("button", { class: "receipt-tab", type: "button", onclick: () => openLabReceipt(() => o.lab, o.ctx) }, h("span", {}, "Receipt")))),
    slip);
}

/* ---------- the Export Lab receipt, from data/exportlab.json ---------- */
export function labReceipt(lab, { inline = false } = {}) {
  if (!lab || !lab.parity) return null;
  const p = lab.parity, cols = Object.values(p.columns || {});
  const empty = cols.reduce((a, c) => a + (c.js_gave_no_value_where_python_has_one || 0), 0), outside = cols.reduce((a, c) => a + (c.outside_tolerance || 0), 0);
  const worst = Math.max(0, ...cols.map(c => c.largest_difference || 0));
  const row = (k, v) => h("dd", { class: "receipt__row" }, h("span", {}, k), h("span", {}, v));
  const body = [
    h("section", {}, h("h3", {}, "Safe to say"), h("p", { class: "receipt__quote" },
      `Your export is read and scored in this browser and is not uploaded; on our own wearer's ${fmt.int(p.readings)} readings the same code matched our Python pipeline `,
      empty === 0 && outside === 0
        ? `within tolerance on every value compared (largest difference ${worst.toExponential(1)}). Matching is agreement, not accuracy.`
        : `on every value except ${fmt.plural(empty + outside, "value")} (${fmt.int(empty)} left empty, ${fmt.int(outside)} outside tolerance). Matching is agreement, not accuracy.`)),
    h("hr", { class: "receipt__cut" }),
    h("dl", {},
      h("div", { class: "receipt__item" }, h("dt", {}, "Checked against the Python pipeline, run under Node on our laptop"),
        row("files", fmt.int(p.files)), row("readings", fmt.int(p.readings))),
      h("div", { class: "receipt__item" }, h("dt", {}, "Outside tolerance"),
        ...["hr", "rhythm", "rhythm_learned", "breath"].filter(k => p.columns?.[k]).map(k => row(({ hr: "heart rate", rhythm: "rhythm score", rhythm_learned: "learned rhythm score", breath: "breathing rate" })[k], `${fmt.int(p.columns[k].outside_tolerance)} of ${fmt.int(p.columns[k].compared)}`)),
        row("values left empty", fmt.int(empty))),
      lab.independent_check?.hostile_files_through_the_worker && h("div", { class: "receipt__item" }, h("dt", {}, "Unusable files fed to it"),
        row("ended with a clear message", fmt.int(lab.independent_check.hostile_files_through_the_worker.plain_error_message?.length || 0)),
        row("ended with no readings and a warning", fmt.int(lab.independent_check.hostile_files_through_the_worker.result_with_no_readings_and_a_warning?.length || 0))),
      lab.browser_check && h("div", { class: "receipt__item" }, h("dt", {}, "The synthetic sample, run once in a browser"), h("dd", { class: "who" }, lab.browser_check.browser))),
    h("hr", { class: "receipt__cut" }),
    h("section", {}, h("h3", {}, "What it cannot tell you"),
      h("p", {}, "Matching is agreement between two copies of the same method, not accuracy: no score has been checked against a reference on the band. Only the team's own wearer's files and synthetic files have been run, so other firmware may read differently. An export cut short is not caught automatically.")),
    (lab.not_checked || []).length ? h("section", { style: "margin-top:10px" }, h("h3", {}, "Not checked"), h("ul", {}, lab.not_checked.map(t => h("li", {}, `- ${plainNotChecked(t)}`)))) : null,
  ];
  const head = h("div", { class: "receipt__head" }, h("h2", {}, "Export Lab"), stamp("none"),
    h("p", { class: "receipt__meta" }, `Printed from data made ${lab.made_local}`));
  if (inline) return h("article", { class: "bd-till", "aria-label": "Receipt: Export Lab" },
    h("div", { class: "bd-till__paper" }, h("header", { class: "bd-till__brand" }, h("b", {}, "Even Keel"), h("span", {}, "receipt")), head, h("hr", { class: "receipt__cut" }), body,
      h("p", { class: "receipt__foot" }, "A wellness device. Every flag is a candidate, never a diagnosis.")));
  return h("article", { class: "receipt", dataset: { receiptKey: "exportlab" } },
    h("header", { class: "receipt__grab", "data-sheet-grab": "" }, h("span", { class: "receipt__brand" }, "Even Keel"), h("button", { class: "receipt__close", type: "button", "data-sheet-close": "" }, "Close")),
    h("div", { class: "receipt__roll", tabindex: "0", role: "document", "aria-label": "Receipt for Export Lab" },
      h("div", { class: "receipt__print" }, head, h("hr", { class: "receipt__cut" }), body,
        h("p", { class: "receipt__foot", style: "margin-top:14px" }, "A wellness device. Every flag is a candidate, never a diagnosis."))));
}
/** exportlab.json's not_checked list in plain words: the same limits, without file or module names. Anything new is shown as written. */
const NOT_CHECKED_PLAIN = [
  [/^a person using the file picker/i, "a person choosing or dragging in a file by hand (the tests fed files to the scoring code directly, plus one scripted run in a browser)"],
  [/^browsers other than/i, "browsers other than the one named above"],
  [/^exports from other firmware/i, "exports from other firmware or dashboard versions, or from any band but the team's"],
  [/^real exports larger than/i, "real exports larger than our own wearer's (one 30.9 MB synthetic file was run)"],
  [/^accuracy of any score/i, "the accuracy of any score on the band"],
];
function plainNotChecked(t) { const hit = NOT_CHECKED_PLAIN.find(([re]) => re.test(String(t))); return hit ? hit[1] : t; }

/** Opens the Export Lab receipt as a sheet; getLab() may still be loading, so it waits for it. */
export async function openLabReceipt(getLab, ctx) {
  let lab = getLab();
  for (let k = 0; !lab && k < 30; k++) { await new Promise(r => setTimeout(r, 100)); lab = getLab(); }
  const el = labReceipt(lab);
  if (!el) return null;
  ctx?.setQuery({ receipt: "exportlab" });
  return openSheet(el, { label: "Receipt: Export Lab", onClose: () => ctx?.setQuery({ receipt: null }) });
}
