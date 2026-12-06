// NOW: the fortnight as a thermal relief map, you against your usual, the Tonight what-if, night breathing.
// Every number comes from state.json / evidence.json or is computed here with the sb modules.
// Demo states: #/?cell=2026-11-25T14  #/?hours=7.5  #/?receipt=baseline  #/?motion=reduce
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
import { personal_baseline } from "../sb/index.js";

const has = v => v !== null && v !== undefined && !Number.isNaN(v);

export default {
  title: "Now",
  render(root, ctx) {
    const off = [];
    root.classList.add("now");
    root.append(hero(ctx, off), usual(ctx, off), ...tonight(ctx, off), breathing(ctx, off), sources(ctx));
    return () => { off.forEach(fn => fn()); tip.hide(); };
  },
};

/* =====================================================================================
   HERO: heart rate by day and hour as a thermal relief map, with the latest reading set huge beside it
   ===================================================================================== */
function hero(ctx, off) {
  const { state, fresh } = ctx, g = state.hr_grid, latest = state.latest || {}, c = state.meta.counts;
  const asleep = median(state.days.map(d => d.hr_asleep_median)), awake = median(state.days.map(d => d.hr_awake_median));
  const first = g.days[0], last = g.days[g.days.length - 1];
  const byDay = new Map(g.days.map((d, i) => [d, g.bpm[i]]));
  const days = g.days.length ? fmt.daysBetween(first, last) : [];
  const rows = days.map(d => byDay.get(d) || new Array(24).fill(null));
  const ok = has(latest.bpm) && latest.bpm > 0, STEP = 5;

  // the latest reading: its true value is in the markup from first paint; motion only ever dresses it
  const latestBox = h("div", { class: "now-latest" },
    h("p", { class: "now-latest__label" }, "Latest reading"),
    h("div", { class: "now-latest__clip" },
      h("span", { class: "num now-latest__num", dataset: { len: String(ok ? fmt.num(latest.bpm).length : 3) } }, ok ? fmt.num(latest.bpm) : "n/a"),
      ok && h("span", { class: "now-latest__unit" }, "bpm")),
    h("p", { class: "now-latest__when" }, latest.t_ms ? [h("b", {}, fmt.stamp(latest.t_ms)), h("span", {}, fmt.ago(latest.t_ms))] : "No readings yet"));

  const words = h("div", { class: "now-hero__words" },
    latestBox,
    h("h1", { tabindex: "-1" }, first && last ? `Your heart rate from ${fmt.dayShort(first)} to ${fmt.dayShort(last)}, drawn as land.` : "Your heart rate, drawn as land."),
    h("p", { class: "now-hero__lede" },
      has(asleep) && has(awake)
        ? `Low ground is sleep, near ${fmt.num(asleep)} beats a minute. High ground is the waking day, near ${fmt.num(awake)}. Each line is a step of ${STEP}.`
        : "Each line is a level of heart rate, like height on a map."),
    h("p", { class: "small now-hero__status" }, fresh.stale
      ? `Nothing newer has come off the band since ${fmt.stamp(fresh.lastMs)}, so this screen shows that snapshot. It fills in on the next sync.`
      : "The band has synced recently. New readings join the land as they arrive."));

  // the map: hours across and days down on a laptop; days across and hours down on a phone
  const heroEl = h("section", { class: "now-hero" });
  const mapBox = h("div", { class: "now-hero__plot" });
  const tall = window.matchMedia("(max-width: 719px)");
  let map = null, played = false;
  let mark = null;
  if (ok && latest.t_ms) {
    const d = new Date(latest.t_ms), ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, r = days.indexOf(ymd);
    if (r >= 0) mark = { r, c: d.getHours(), label: "Latest" };
  }
  let sel = null;
  if (ctx.query.cell) { const [d, hr] = ctx.query.cell.split("T"), r = days.indexOf(d); if (r >= 0) sel = { r, c: Number(hr) || 0 }; }   // ?cell=2026-11-25T14
  // the slip: what this fortnight is made of, and the way into the Lab
  const slipLine = h("span", { class: "now-slip__line" });
  const slip = h("a", { class: "now-slip", href: "#/lab", "aria-label": "See everything we tested, in the Lab" },
    h("span", { class: "now-slip__paper" },
      h("span", { class: "now-slip__row now-slip__row--head" }, h("b", {}, "Even Keel"), h("span", {}, "receipt")),
      h("span", { class: "now-slip__row" }, h("span", {}, "readings"), h("span", {}, fmt.int(c.readings))),
      h("span", { class: "now-slip__row" }, h("span", {}, "nights"), h("span", {}, fmt.int(c.nights))),
      h("span", { class: "now-slip__row" }, h("span", {}, "recordings"), h("span", {}, fmt.int(c.recordings))),
      slipLine));
  const slipText = "Every claim opens to its proof.";
  if (motion.reduced) slipLine.textContent = slipText;
  else { const tw = typewriter(slipLine, slipText, { delay: 2500, cps: 40 }); off.push(tw.cancel); }

  // on a laptop the slip lies on the map's open paper when there is room for it (no readings there, so it covers nothing)
  const wide = window.matchMedia("(min-width: 1024px)");
  const hole = rows.length ? largestEmptyRect(rows) : null;
  const build = () => {
    if (map) map.destroy();
    const onMap = wide.matches && !tall.matches && hole && hole.cols >= 9 && hole.rows >= 5;
    slip.classList.toggle("is-on-map", !!onMap);
    if (!onMap) heroEl.append(slip);
    if (rows.length < 2) { mapBox.replaceChildren(h("p", { class: "now-hero__none" }, "Not enough readings yet to draw the land. Sync the band to fill it in.")); return; }
    const every = tall.matches ? 5 : 3;
    map = thermalMap({
      grid: rows, transpose: tall.matches, step: STEP, mark, select: sel, intro: !played, gapLabel: "no readings", gapAt: onMap ? 0.74 : 0.5,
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
    h("table", {}, h("caption", {}, `Median heart rate by day, ${g.days.length} days`),
      h("thead", {}, h("tr", {}, h("th", {}, "Day"), h("th", {}, "Awake"), h("th", {}, "Asleep"))),
      h("tbody", {}, state.days.map(d => h("tr", {}, h("th", {}, fmt.day(d.local_date)), h("td", {}, has(d.hr_awake_median) ? fmt.num(d.hr_awake_median) : "no data"), h("td", {}, has(d.hr_asleep_median) ? fmt.num(d.hr_asleep_median) : "no data"))))));

  words.append(h("div", { class: "now-hero__foot" }, legend, h("p", { class: "micro now-hero__key" }, h("i", { class: "key-sea" }), "Hatched paper: no readings")));
  heroEl.append(words, h("div", { class: "now-hero__map" }, mapBox, summary));
  build();
  return heroEl;
}

/* =====================================================================================
   YOU, AGAINST YOUR USUAL
   ===================================================================================== */
function evidenceNumber(key, test) {
  const rec = findReceipt(key);
  return rec ? (rec.entry.numbers || []).find(n => test(n.metric)) || null : null;
}

function usual(ctx, off) {
  const { state } = ctx, u = state.usual_range, nights = state.nights;
  const inside = evidenceNumber("baseline", m => /inside the 80% range/i.test(m));
  const bars = [
    ["Resting heart rate", "bpm", 1, "resting_hr", "blue"],
    ["Heart rate variability", "ms", 0, "resting_hrv", "pink"],
    ["Sleep score", "", 0, "sleep_score", "yellow"],
  ].filter(([, , , k]) => u[k]).map(([label, unit, decimals, k, tone], i) => {
    const b = rangeBar({ label, unit, decimals, tone, usual: u[k], points: nights.map(n => ({ value: n[k], date: n.date, expected: n.expected ? n.expected[k] : null })) });
    b.style.setProperty("--i", i);
    return b;
  });
  bars.forEach(b => off.push(reveal(b, { threshold: 0.3 })));

  const v = inside && typeof inside.val === "object" ? inside.val : null;
  return h("section", { class: "section now-usual" },
    h("div", { class: "now-head" },
      h("h2", {}, "You, against your usual"),
      h("p", { class: "section__lede" }, `Your own ${fmt.plural(nights.length, "night")} set these ranges. The colored band is where 8 nights in 10 are expected to land; each dot is a night.`)),
    h("div", { class: "now-usual__bars" }, bars),
    h("div", { class: "claim now-usual__claim" },
      h("p", { class: "small" }, v
        ? `Tested on ${fmt.int(v.n_subjects)} people it had never seen, over ${fmt.int(v.n_nights)} nights: ${fmt.num(v.value * 100)}% of their nights landed inside the range (95% interval ${fmt.num(v.ci95[0] * 100)} to ${fmt.num(v.ci95[1] * 100)}%).`
        : "The range comes from your own running average."),
      receiptTab("baseline")));
}

/* =====================================================================================
   TONIGHT: hours asleep -> expected sleep score, computed in the browser
   ===================================================================================== */
function tonight(ctx, off) {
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
      h("h3", {}, "No forecast for resting heart rate or HRV"),
      h("p", {}, heartVal
        ? `We tested one on ${fmt.int(heartVal.n_subjects)} people over ${fmt.int(heartVal.n_nights)} nights. Its skill over a person's own average was ${fmt.num(heartVal.value, 3)}, so nothing beat your own average and the app does not pretend otherwise.`
        : "We tested one. Nothing beat a person's own average, so the app does not show it."),
      receiptTab("neg-heart-whatif")));
  off.push(reveal(refusal, { threshold: 0.5 }));

  return [h("section", { class: "section now-tonight" },
    h("div", { class: "now-head" },
      h("h2", {}, "Tonight"),
      h("p", { class: "section__lede" }, `Slide to a night's length. On your nights so far, each extra hour asleep has gone with about ${fmt.num(slope, 1)} more points of sleep score, up to ${fmt.num(cap)} hours and flat beyond.`)),
    h("div", { class: "now-tonight__panel" },
      block,
      h("div", { class: "now-tonight__chart" }, plot, h("div", { class: "now-tonight__slider" }, slider),
        h("p", { class: "micro" }, lastNight ? `Dots are your nights. The slider starts at your latest, ${fmt.hours(lastNight.hours_asleep)} on ${fmt.day(lastNight.date)}.` : "Dots are your nights."))),
    h("div", { class: "claim now-tonight__claim" },
      h("p", { class: "small" }, "The score is mostly the band's own formula applied to hours asleep. This shows what goes together, not what causes what."),
      receiptTab("baseline"))), refusal];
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
  const perNight = h("div", { class: "chart now-breath__nights", tabindex: "0", role: "group",
    "aria-label": `Median breathing rate asleep for ${nights.length} nights. Left and right arrows step through the nights.` });
  const hist = h("div", { class: "chart now-breath__hist reveal", role: "img",
    "aria-label": has(med) ? `Spread of ${fmt.int(asleep.length)} asleep readings: half fall between ${fmt.num(q1, 1)} and ${fmt.num(q3, 1)} breaths a minute.` : "No asleep readings yet." });
  let active = nights.length - 1, marks = [], xs = [];
  const describe = i => {
    const n = nights[i]; read.replaceChildren();
    if (!n) return void (read.textContent = "No nights with breathing yet.");
    read.append(h("b", {}, `${fmt.day(n.date)}: ${fmt.num(n.ours, 1)}`), " breaths a minute from heartbeat timing.",
      has(n.band) ? ` The band's own figure for that night: ${fmt.num(n.band, 1)}.` : "");
  };
  const setActive = i => { active = Math.max(0, Math.min(nights.length - 1, i)); marks.forEach((mk, k) => mk.classList.toggle("is-active", k === active)); describe(active); };

  if (nights.length) off.push(autosize(perNight, W => {
    const H = 260, m = { l: 36, r: 16, t: 18, b: 32 };
    const [a, b] = extent(nights.flatMap(n => [n.ours, n.band]));
    const y = scaleLinear([Math.floor(a - 2), Math.ceil(b + 2)], [H - m.b, m.t]);
    const x = scaleLinear([0, Math.max(1, nights.length - 1)], [m.l + 16, W - m.r - 16]);
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    for (const tk of niceTicks(y.domain[0], y.domain[1], 4)) svg.append(
      s("line", { class: "chart__grid", x1: m.l, x2: W - m.r, y1: y(tk), y2: y(tk) }),
      s("text", { class: "chart__tick", x: m.l - 9, y: y(tk) + 4, "text-anchor": "end" }, tk));
    svg.append(s("line", { class: "chart__axis", x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }));
    const every = Math.ceil(nights.length / Math.max(2, Math.floor(W / 86)));
    nights.forEach((n, i) => { if (i % every === 0 || i === nights.length - 1 && i % every > every / 2) svg.append(s("text", { class: "chart__tick", x: x(i), y: H - 8, "text-anchor": "middle" }, fmt.dayShort(n.date))); });
    nights.forEach((n, i) => { if (has(n.band)) svg.append(s("line", { class: "now-breath__gap", x1: x(i), x2: x(i), y1: y(n.ours), y2: y(n.band) })); });
    svg.append(s("path", { class: "chart__line now-breath__line", d: linePath(nights.map((n, i) => [x(i), y(n.ours)])) }));
    nights.forEach((n, i) => { if (has(n.band)) { const cx = x(i), cy = y(n.band); svg.append(s("path", { class: "now-breath__band", d: `M${cx} ${cy - 8}L${cx + 8} ${cy}L${cx} ${cy + 8}L${cx - 8} ${cy}Z` })); } });
    xs = nights.map((n, i) => x(i));
    marks = nights.map((n, i) => s("circle", { class: "chart__dot now-breath__dot", cx: x(i), cy: y(n.ours), r: 8 }));
    svg.append(...marks);
    queueMicrotask(() => setActive(active));
    return svg;
  }));
  const nearest = cx => { const px = cx - perNight.getBoundingClientRect().left; let bi = 0, bd = Infinity; xs.forEach((v, i) => { const d = Math.abs(v - px); if (d < bd) { bd = d; bi = i; } }); return bi; };
  perNight.addEventListener("pointermove", e => setActive(nearest(e.clientX)));
  perNight.addEventListener("pointerdown", e => setActive(nearest(e.clientX)));
  perNight.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") setActive(nights.length - 1); });
  perNight.addEventListener("keydown", e => { const st = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (st) { setActive(active + st); e.preventDefault(); } });
  describe(active);

  if (asleep.length) off.push(autosize(hist, W => {
    const H = 260, m = { l: 14, r: 14, t: 26, b: 32 }, LO = Math.floor(Math.min(...asleep)), HI = Math.ceil(Math.max(...asleep));
    const bins = histogram(asleep, LO, HI, Math.max(1, HI - LO)), top = Math.max(...bins.map(bn => bn.n));
    const x = scaleLinear([LO, HI], [m.l, W - m.r]), y = scaleLinear([0, top], [H - m.b, m.t + 8]);
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    svg.append(s("rect", { class: "chart__band", x: x(q1), width: x(q3) - x(q1), y: m.t, height: H - m.b - m.t }),
      s("text", { class: "chart__label", x: (x(q1) + x(q3)) / 2, y: m.t - 8, "text-anchor": "middle" }, "half of readings"));
    bins.forEach((bn, i) => { if (bn.n) svg.append(s("rect", { class: "now-breath__bar", style: { "--i": i }, x: x(bn.x0) + 1.5, width: Math.max(1, x(bn.x1) - x(bn.x0) - 3), y: y(bn.n), height: H - m.b - y(bn.n) }, s("title", {}, `${bn.x0} to ${bn.x1} breaths a minute: ${fmt.int(bn.n)} readings`))); });
    svg.append(s("line", { class: "chart__axis", x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }));
    for (const tk of niceTicks(LO, HI, Math.max(3, Math.floor(W / 70)))) svg.append(s("text", { class: "chart__tick", x: x(tk), y: H - 8, "text-anchor": "middle" }, tk));
    return svg;
  }));
  off.push(reveal(hist, { threshold: 0.4 }));

  const fs = fin(slow), fa = fin(all);
  const big = has(med) && h("div", { class: "now-breath__block reveal" },
    h("span", { class: "num now-breath__num" }, fmt.num(med, 1)),
    h("p", {}, `breaths a minute asleep, the middle of ${fmt.int(asleep.length)} readings`));
  if (big) off.push(reveal(big, { threshold: 0.3 }));
  return h("section", { class: "section now-breath" },
    h("div", { class: "now-head" },
      h("h2", {}, "Night breathing, read from your heartbeat"),
      h("p", { class: "section__lede" }, "No microphone, no chest strap. The gaps between heartbeats stretch and shrink with every breath, and that is enough to count them.")),
    h("div", { class: "now-breath__grid" },
      big,
      h("figure", { class: "now-breath__fig" },
        h("figcaption", {}, h("h3", {}, "Night by night"),
          h("p", { class: "micro now-breath__key" }, h("i", { class: "key-dot" }), "from heartbeat timing", h("i", { class: "key-dia" }), "the band's own figure, for comparison only")),
        perNight, read),
      h("figure", { class: "now-breath__fig" },
        h("figcaption", {}, h("h3", {}, "Every asleep reading"), h("p", { class: "micro" }, has(med) ? `Half fall between ${fmt.num(q1, 1)} and ${fmt.num(q3, 1)}.` : "")),
        hist)),
    h("div", { class: "claim now-breath__claim" },
      h("p", { class: "small" }, fs && fa
        ? `On public recordings from people it had never seen, it was off by ${fmt.num(fs.value, 1)} breaths a minute at slow rates (95% interval ${fmt.num(fs.ci95[0], 1)} to ${fmt.num(fs.ci95[1], 1)}) and ${fmt.num(fa.value, 1)} across all rates (${fmt.num(fa.ci95[0], 1)} to ${fmt.num(fa.ci95[1], 1)}). It has never been checked against a reference on the band.`
        : "Tested on public recordings, not on the band."),
      receiptTab("breath")));
}

/* ===================================================================================== */
function sources(ctx) {
  const m = ctx.state.meta, src = m.sources || {};
  return h("footer", { class: "now-sources" },
    h("h2", {}, "Where this comes from"),
    h("ul", {},
      src.raw_intervals && h("li", {}, src.raw_intervals, has(src.raw_exports) ? `, ${fmt.plural(src.raw_exports, "export")}` : ""),
      src.computed && h("li", {}, src.computed, has(src.rest_readings) ? `, ${fmt.plural(src.rest_readings, "reading")}` : ""),
      h("li", {}, `One wearer's own data. Snapshot built ${m.generated_local}.`)),
    h("p", { class: "now-sources__fine" }, "The band is a wellness device. Nothing on this screen is a diagnosis or medical advice."));
}
