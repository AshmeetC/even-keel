// NOW: the fortnight as a thermal map, you against your usual, the Tonight what-if, night breathing.
// Every number comes from state.json / evidence.json or is computed here with the sb modules.
// Demo states: #/?hours=7.5  #/?receipt=baseline  #/?cell=2026-11-25T14  #/?motion=reduce
import { h, s } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { heat, heatGradient, HEAT_DOMAIN } from "../ui/heat.js";
import { thermalMap } from "../ui/thermal.js";
import { scaleLinear, extent, niceTicks, linePath, areaPath, median, quantile, histogram, autosize } from "../ui/chart.js";
import { countUp } from "../ui/countup.js";
import { reveal } from "../ui/reveal.js";
import { motion, typewriter, wipe } from "../ui/motion.js";
import { receiptTab, findReceipt } from "../ui/receipt.js";
import { stamp } from "../ui/grades.js";
import { rangeBar } from "../ui/rangebar.js";
import { tip } from "../ui/tooltip.js";
import { personal_baseline } from "../sb/index.js";

const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const pad2 = n => String(n).padStart(2, "0");

export default {
  title: "Now",
  render(root, ctx) {
    const off = [];
    root.classList.add("now");
    root.append(hero(ctx, off), usual(ctx, off), tonight(ctx, off), breathing(ctx, off), sources(ctx));
    return () => { off.forEach(fn => fn()); tip.hide(); };
  },
};

/* =====================================================================================
   HERO: heart rate by day and hour, as a thermal map with contour lines
   ===================================================================================== */
function hero(ctx, off) {
  const { state, fresh } = ctx, g = state.hr_grid, latest = state.latest || {}, STEP = 5;
  const asleep = median(state.days.map(d => d.hr_asleep_median)), awake = median(state.days.map(d => d.hr_awake_median));
  const first = g.days[0], last = g.days[g.days.length - 1];
  const byDay = new Map(g.days.map((d, i) => [d, g.bpm[i]]));
  const days = g.days.length ? fmt.daysBetween(first, last) : [];           // every calendar day, so missing days stay on the map as gaps
  const rows = days.map(d => byDay.get(d) || new Array(24).fill(null));
  const live = has(latest.bpm) && latest.bpm > 0;

  // where the latest reading sits in the fortnight
  let mark = null;
  if (live && latest.t_ms) {
    const t = new Date(latest.t_ms), r = days.indexOf(`${t.getFullYear()}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())}`);
    if (r >= 0) mark = { r, x: t.getHours() + t.getMinutes() / 60, value: latest.bpm };
  }
  let pre = null;                                                            // deterministic demo state: ?cell=2026-11-25T14
  if (ctx.query.cell) { const [d, hr] = ctx.query.cell.split("T"), r = days.indexOf(d); if (r >= 0) pre = { r, c: Number(hr) || 0 }; }

  const map = thermalMap({ rows: rows.length ? rows : [[]], days, step: STEP, unit: "bpm", latest: mark, select: pre });
  map.el.classList.add("now-hero__map");
  off.push(map.destroy);

  // the numeral holds its real value from first paint; the count only decorates it
  const num = h("span", {}, live ? fmt.num(latest.bpm) : "n/a");
  if (live) off.push(countUp(num, latest.bpm, { from: 0, duration: 950, delay: 150, format: v => fmt.num(v) }).cancel);
  const hud = h("div", { class: "now-hud" },
    h("h1", { tabindex: "-1" }, first && last ? `Your heart rate, ${fmt.dayShort(first)} to ${fmt.dayShort(last)}` : "Your heart rate"),
    h("div", { class: "num now-hud__num" }, num, h("span", { class: "unit" }, "bpm")),
    h("p", { class: "now-hud__when" }, live && h("i", { class: "now-hud__swatch", style: { background: heat(latest.bpm) } }),
      latest.t_ms ? ["Latest reading ", h("b", {}, fmt.ago(latest.t_ms)), `, ${fmt.stamp(latest.t_ms)}`] : "No readings yet"));

  const [lo, hi] = HEAT_DOMAIN, mid = i => Math.round(lo + (i * (hi - lo)) / 3);
  const key = h("div", { class: "now-key" },
    h("p", { class: "now-key__lede" }, has(asleep) && has(awake)
      ? `Each row is a day, midnight to midnight. Cool is sleep, near ${fmt.num(asleep)} beats a minute. Hot is the waking day, near ${fmt.num(awake)}. Each line is a step of ${STEP}.`
      : `Each row is a day, midnight to midnight. Each line is a step of ${STEP} beats a minute.`),
    h("div", { class: "legend-heat", role: "img", "aria-label": `Color shows heart rate, cool to hot, from ${lo} beats a minute or less to ${hi} or more. Dark means no readings.` },
      h("div", { class: "legend-heat__bar" }),
      h("div", { class: "legend-heat__ticks" }, h("span", {}, `${lo} or less`), h("span", {}, mid(1)), h("span", {}, mid(2)), h("span", {}, `${hi} or more`))),
    h("p", { class: "micro now-key__sync" }, fresh.stale
      ? `Nothing newer has come off the band since ${fmt.stamp(fresh.lastMs)}, so this screen shows that snapshot. It fills in on the next sync.`
      : "The band has synced recently. New readings join the map as they arrive."));

  const c = state.meta.counts;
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
  else { const tw = typewriter(slipLine, slipText, { delay: 2150, cps: 38 }); off.push(tw.cancel); }

  // a table for people who cannot see the map
  const summary = h("div", { class: "sr-only" },
    h("table", {}, h("caption", {}, "Median heart rate by day"),
      h("thead", {}, h("tr", {}, h("th", {}, "Day"), h("th", {}, "Awake"), h("th", {}, "Asleep"))),
      h("tbody", {}, state.days.map(d => h("tr", {}, h("th", {}, fmt.day(d.local_date)), h("td", {}, has(d.hr_awake_median) ? fmt.num(d.hr_awake_median) : "no data"), h("td", {}, has(d.hr_asleep_median) ? fmt.num(d.hr_asleep_median) : "no data"))))));

  const sec = h("section", { class: "now-hero bleed" }, map.el, h("div", { class: "now-hero__fore" }, hud, key, slip), summary);

  // parallax: the map falls behind the words as the page scrolls (laptop, full motion)
  if (!motion.reduced && window.matchMedia("(min-width: 1024px)").matches) {
    let raf = 0;
    const onScroll = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const y = Math.min(window.scrollY, sec.offsetHeight); map.el.style.transform = `translate3d(0, ${(y * 0.22).toFixed(1)}px, 0)`; }); };
    window.addEventListener("scroll", onScroll, { passive: true });
    off.push(() => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(raf); });
  }
  return sec;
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
    ["Resting heart rate", "bpm", 1, "resting_hr"],
    ["Heart rate variability", "ms", 0, "resting_hrv"],
    ["Sleep score", "", 0, "sleep_score"],
  ].filter(([, , , k]) => u[k]).map(([label, unit, decimals, k]) =>
    rangeBar({ label, unit, decimals, usual: u[k], points: nights.map(n => ({ value: n[k], date: n.date, expected: n.expected ? n.expected[k] : null })) }));
  bars.forEach(b => off.push(reveal(b)));

  const v = inside && typeof inside.val === "object" ? inside.val : null;
  return h("section", { class: "section now-usual" },
    h("div", { class: "now-head" },
      h("h2", {}, "You, against your usual"),
      h("p", { class: "section__lede" }, `Your own ${fmt.plural(nights.length, "night")} set these ranges. The lit band is where 8 nights in 10 are expected to land; each dot is a night.`)),
    h("div", { class: "panel now-usual__bars" }, bars),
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

  const outHours = h("output", { class: "num now-tonight__hours", for: "tonight-hours" });
  const outScore = h("span", { class: "num now-tonight__score" });
  const outRange = h("p", { class: "now-tonight__range" });
  const capNote = h("p", { class: "micro now-tonight__cap" });
  const slider = h("input", { class: "slider", id: "tonight-hours", type: "range", min: MIN, max: MAX, step: STEP, value: hours });
  const plot = h("div", { class: "chart now-tonight__plot", role: "img" });
  let mark = null;

  function update() {
    const p = predict(hours), capped = p.hi80 > TOP || p.value > TOP;
    const show = v => Math.min(TOP, v);
    outHours.textContent = fmt.hours(hours);
    outScore.textContent = fmt.num(show(p.value));
    outRange.replaceChildren("8 nights in 10 between ", h("b", {}, fmt.num(show(p.lo80))), " and ", h("b", {}, fmt.num(show(p.hi80))));
    capNote.textContent = capped ? `The model's range runs past ${TOP}; it is shown only up to ${TOP}, the top of the score.` : "";
    slider.style.setProperty("--fill", `${((hours - MIN) / (MAX - MIN)) * 100}%`);
    slider.setAttribute("aria-valuetext", `${fmt.hours(hours)} asleep: expected sleep score ${fmt.num(show(p.value))}, likely between ${fmt.num(show(p.lo80))} and ${fmt.num(show(p.hi80))}`);
    plot.setAttribute("aria-label", `Expected sleep score against hours asleep. It rises ${fmt.num(slope, 1)} points an hour up to ${fmt.num(cap)} hours, then stays flat. At ${fmt.hours(hours)} the expected score is ${fmt.num(show(p.value))}.`);
    if (mark) mark(hours, p);
  }

  let lineEl = null;
  off.push(autosize(plot, W => {
    const H = Math.round(Math.min(400, Math.max(240, W * 0.5))), m = { l: 40, r: 16, t: 20, b: 34 };
    const x = scaleLinear([MIN, MAX], [m.l, W - m.r]);
    const samples = []; for (let hh = MIN; hh <= MAX + 1e-9; hh += STEP) samples.push([hh, predict(hh)]);
    const scores = nights.filter(n => has(n.sleep_score)).map(n => n.sleep_score);
    const [d0] = extent([...scores, ...samples.map(sm => sm[1].lo80)]);
    const y = scaleLinear([Math.floor((d0 - 4) / 10) * 10, TOP], [H - m.b, m.t]);
    const cy = v => y(Math.min(TOP, v));
    const ramp = heatGradient([0, H - m.b, 0, m.t]);                 // hotter is a higher score
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" }, s("defs", {}, ramp.node));
    for (const tk of niceTicks(y.domain[0], TOP, 4)) svg.append(
      s("line", { class: "chart__grid", x1: m.l, x2: W - m.r, y1: y(tk), y2: y(tk) }),
      s("text", { class: "chart__tick", x: m.l - 10, y: y(tk) + 4, "text-anchor": "end" }, tk));
    for (let hh = MIN; hh <= MAX; hh++) svg.append(s("text", { class: "chart__tick", x: x(hh), y: H - 8, "text-anchor": "middle" }, `${hh} h`));
    lineEl = s("path", { class: "chart__line chart__line--glow", style: { "--line": ramp.url, strokeWidth: 3.5 }, d: linePath(samples.map(([hh, p]) => [x(hh), cy(p.value)])) });
    svg.append(
      s("path", { class: "chart__band", fill: ramp.url, d: areaPath(samples.map(([hh, p]) => [x(hh), cy(p.hi80)]), samples.map(([hh, p]) => [x(hh), cy(p.lo80)])) }),
      s("line", { x1: x(cap), x2: x(cap), y1: m.t, y2: H - m.b, stroke: "var(--ink-3)", "stroke-width": 1, "stroke-dasharray": "3 5" }),
      s("text", { class: "chart__tick", x: x(cap) + 8, y: H - m.b - 10 }, `flat past ${fmt.num(cap)} h`),
      lineEl);
    for (const n of nights) if (has(n.sleep_score) && has(n.hours_asleep)) svg.append(s("circle", { class: "chart__dot", cx: x.clamp(n.hours_asleep), cy: y(n.sleep_score), r: 5 }, s("title", {}, `${fmt.day(n.date)}: ${fmt.hours(n.hours_asleep)}, score ${fmt.num(n.sleep_score)}`)));
    const beam = s("line", { class: "now-tonight__beam" }), bracket = s("line", { class: "now-tonight__bracket" }), knob = s("circle", { class: "now-tonight__knob", r: 9 });
    svg.append(beam, bracket, knob);
    mark = (hh, p) => {
      const px = x(hh);
      beam.setAttribute("x1", px); beam.setAttribute("x2", px); beam.setAttribute("y1", H - m.b); beam.setAttribute("y2", m.t);
      bracket.setAttribute("x1", px); bracket.setAttribute("x2", px); bracket.setAttribute("y1", cy(p.lo80)); bracket.setAttribute("y2", cy(p.hi80));
      knob.setAttribute("cx", px); knob.setAttribute("cy", cy(p.value));
    };
    plot.style.setProperty("--ml", `${m.l}px`); plot.style.setProperty("--mr", `${m.r}px`);
    queueMicrotask(update);
    return svg;
  }));

  slider.addEventListener("input", () => { hours = Number(slider.value); update(); });
  slider.addEventListener("change", () => ctx.setQuery({ hours: String(hours) }));
  update();

  const chart = h("div", { class: "panel reveal-rise now-tonight__chart" }, plot, h("div", { class: "now-tonight__slider" }, slider),
    h("p", { class: "micro" }, lastNight ? `Dots are your nights. The slider starts at your latest, ${fmt.hours(lastNight.hours_asleep)} on ${fmt.day(lastNight.date)}.` : "Dots are your nights."));
  off.push(reveal(chart, { threshold: 0.25, onIn: () => { if (lineEl) wipe(lineEl, { duration: 1100, delay: 200 }); } }));
  const refusal = h("div", { class: "refusal reveal now-tonight__refusal" },
    h("div", { class: "refusal__words" },
      h("h3", {}, "No forecast for resting heart rate or HRV"),
      h("p", {}, heartVal
        ? `We tested one on ${fmt.int(heartVal.n_subjects)} people over ${fmt.int(heartVal.n_nights)} nights. Its skill over a person's own average was ${fmt.num(heartVal.value, 3)}, so nothing beat your own average and the app does not pretend otherwise.`
        : "We tested one. Nothing beat a person's own average, so the app does not show it.")),
    h("div", { class: "refusal__mark" }, Object.assign(stamp("stopped"), { className: "stamp stamp--xl" }), receiptTab("neg-heart-whatif")));
  off.push(reveal(refusal, { threshold: 0.4 }));

  return h("section", { class: "section now-tonight" },
    h("div", { class: "now-tonight__words" },
      h("h2", {}, "Tonight"),
      h("p", { class: "section__lede" }, `Slide to a night's length. On your nights so far, each extra hour asleep has gone with about ${fmt.num(slope, 1)} more points of sleep score, up to ${fmt.num(cap)} hours and flat beyond.`),
      h("div", { class: "now-tonight__result" },
        h("div", {}, h("p", { class: "small" }, "Expected sleep score"), outScore),
        h("div", {}, h("label", { for: "tonight-hours", class: "small" }, "Hours asleep tonight"), outHours),
        outRange, capNote),
      h("div", { class: "claim" },
        h("p", { class: "small" }, "The score is mostly the band's own formula applied to hours asleep. This shows what goes together, not what causes what."),
        receiptTab("baseline"))),
    chart, refusal);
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
  const hist = h("div", { class: "chart now-breath__hist", role: "img",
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
    const H = 250, m = { l: 36, r: 16, t: 18, b: 32 };
    const [a, b] = extent(nights.flatMap(n => [n.ours, n.band]));
    const y = scaleLinear([Math.floor(a - 2), Math.ceil(b + 2)], [H - m.b, m.t]);
    const x = scaleLinear([0, Math.max(1, nights.length - 1)], [m.l + 16, W - m.r - 16]);
    const ramp = heatGradient([0, H - m.b, 0, m.t], { from: 0.1, to: 0.9 });
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" }, s("defs", {}, ramp.node));
    for (const tk of niceTicks(y.domain[0], y.domain[1], 4)) svg.append(
      s("line", { class: "chart__grid", x1: m.l, x2: W - m.r, y1: y(tk), y2: y(tk) }),
      s("text", { class: "chart__tick", x: m.l - 10, y: y(tk) + 4, "text-anchor": "end" }, tk));
    const every = Math.ceil(nights.length / Math.max(2, Math.floor(W / 86)));
    nights.forEach((n, i) => { if (i % every === 0 || i === nights.length - 1 && i % every > every / 2) svg.append(s("text", { class: "chart__tick", x: x(i), y: H - 8, "text-anchor": "middle" }, fmt.dayShort(n.date))); });
    svg.append(s("path", { class: "chart__line chart__line--glow", style: { "--line": ramp.url, strokeWidth: 3 }, d: linePath(nights.map((n, i) => [x(i), y(n.ours)])) }));
    nights.forEach((n, i) => { if (has(n.band)) { const cx = x(i), cy = y(n.band); svg.append(s("path", { class: "now-breath__band", d: `M${cx} ${cy - 7}L${cx + 7} ${cy}L${cx} ${cy + 7}L${cx - 7} ${cy}Z` })); } });
    xs = nights.map((n, i) => x(i));
    marks = nights.map((n, i) => s("circle", { class: "chart__dot now-breath__dot", cx: x(i), cy: y(n.ours), r: 6 }));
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
    const H = 250, m = { l: 16, r: 16, t: 30, b: 32 }, LO = Math.floor(Math.min(...asleep)), HI = Math.ceil(Math.max(...asleep));
    const bins = histogram(asleep, LO, HI, Math.max(1, HI - LO)), top = Math.max(...bins.map(bn => bn.n));
    const x = scaleLinear([LO, HI], [m.l, W - m.r]), y = scaleLinear([0, top], [H - m.b, m.t + 8]);
    const ramp = heatGradient([m.l, 0, W - m.r, 0], { from: 0.05, to: 0.95 });      // faster breathing is hotter
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" }, s("defs", {}, ramp.node));
    svg.append(s("rect", { class: "now-breath__half", x: x(q1), width: x(q3) - x(q1), y: m.t, height: H - m.b - m.t, rx: 6 }),
      s("text", { class: "chart__label", x: (x(q1) + x(q3)) / 2, y: m.t - 9, "text-anchor": "middle" }, "half of readings"));
    bins.forEach((bn, i) => { if (bn.n) svg.append(s("rect", { class: "now-breath__bar", style: { "--i": i }, fill: ramp.url, x: x(bn.x0) + 1.5, width: Math.max(1, x(bn.x1) - x(bn.x0) - 3), y: y(bn.n), height: H - m.b - y(bn.n), rx: 3 }, s("title", {}, `${bn.x0} to ${bn.x1} breaths a minute: ${fmt.int(bn.n)} readings`))); });
    svg.append(s("line", { class: "chart__axis", x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }));
    for (const tk of niceTicks(LO, HI, Math.max(3, Math.floor(W / 70)))) svg.append(s("text", { class: "chart__tick", x: x(tk), y: H - 8, "text-anchor": "middle" }, tk));
    return svg;
  }));

  const fs = fin(slow), fa = fin(all);
  const figNights = h("figure", { class: "panel reveal-rise now-breath__fig" },
    h("figcaption", {}, h("h3", {}, "Night by night"),
      h("p", { class: "micro now-breath__key" }, h("i", { class: "key-dot" }), "from heartbeat timing", h("i", { class: "key-dia" }), "the band's own figure, for comparison only")),
    perNight, read);
  const figHist = h("figure", { class: "panel reveal-rise now-breath__fig now-breath__fig--hist" },
    h("figcaption", {}, h("h3", {}, "Every asleep reading"), h("p", { class: "micro" }, has(med) ? `Half fall between ${fmt.num(q1, 1)} and ${fmt.num(q3, 1)}.` : "")),
    hist);
  off.push(reveal(figNights, { threshold: 0.25 }), reveal(figHist, { threshold: 0.25 }));

  return h("section", { class: "section now-breath" },
    h("div", { class: "now-breath__words" },
      h("h2", {}, "Night breathing, read from your heartbeat"),
      h("p", { class: "section__lede" }, "No microphone, no chest strap. The gaps between heartbeats stretch and shrink with every breath, and that is enough to count them."),
      has(med) && h("div", { class: "now-breath__big" },
        h("div", { class: "now-breath__ring", "aria-hidden": "true", style: { "--period": `${(60 / med).toFixed(2)}s` } }, h("i"), h("i"), h("i")),
        h("p", {}, h("span", { class: "num" }, fmt.num(med, 1)), h("span", { class: "now-breath__cap" }, ` breaths a minute asleep, the middle of ${fmt.int(asleep.length)} readings. The rings swell once every ${fmt.num(60 / med, 1)} seconds, which is that pace.`))),
      h("div", { class: "claim" },
        h("p", { class: "small" }, fs && fa
          ? `On public recordings from people it had never seen, it was off by ${fmt.num(fs.value, 1)} breaths a minute at slow rates (95% interval ${fmt.num(fs.ci95[0], 1)} to ${fmt.num(fs.ci95[1], 1)}) and ${fmt.num(fa.value, 1)} across all rates (${fmt.num(fa.ci95[0], 1)} to ${fmt.num(fa.ci95[1], 1)}). It has never been checked against a reference on the band.`
          : "Tested on public recordings, not on the band."),
        receiptTab("breath"))),
    figNights, figHist);
}

/* ===================================================================================== */
function sources(ctx) {
  const m = ctx.state.meta, src = m.sources || {};
  return h("footer", { class: "section now-sources" },
    h("h2", {}, "Where this comes from"),
    h("ul", { class: "small" },
      src.raw_intervals && h("li", {}, src.raw_intervals, has(src.raw_exports) ? `, ${fmt.plural(src.raw_exports, "export")}` : ""),
      src.computed && h("li", {}, src.computed, has(src.rest_readings) ? `, ${fmt.plural(src.rest_readings, "reading")}` : ""),
      h("li", {}, `One wearer's own data. Snapshot built ${m.generated_local}.`)),
    h("p", { class: "micro" }, "The band is a wellness device. Nothing on this screen is a diagnosis or medical advice."));
}
