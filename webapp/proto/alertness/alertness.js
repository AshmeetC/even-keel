// YOUR DAY, FROM YOUR NIGHTS. A prototype: a textbook model of alertness run on the wearer's real sleep times.
import { h, s } from "../../js/ui/dom.js";
import { fmt } from "../../js/ui/format.js";
import { scaleLinear, linePath, median, autosize } from "../../js/ui/chart.js";
import { reveal } from "../../js/ui/reveal.js";
import { wipe, motion } from "../../js/ui/motion.js";
import { tip } from "../../js/ui/tooltip.js";
import { K, sessions, runIn, day, sleepFor, summary, clockStr as clock24, features } from "./model.js";
const clockStr = v => fmt.clock(clock24(v));      // every clock time on screen in the app's one style: "6:04 AM"

const q = new URLSearchParams(location.search);
if (q.get("motion") === "reduce") motion.force("reduce");
const setQuery = patch => { for (const [k, v] of Object.entries(patch)) v == null ? q.delete(k) : q.set(k, v); history.replaceState(null, "", `${location.pathname}?${q}`); };

const root = document.getElementById("al-root");
const state = await fetch("../../data/state.json", { cache: "no-store" }).then(r => r.json());

const sess = sessions(state);
const newest = sess[sess.length - 1];
const midH = state.nightly?.summary?.regularity?.mid_sleep?.value_h ?? median(sess.map(x => { const [hh, mm] = x.midClock.split(":").map(Number); return hh + mm / 60; }));
const midClock = fmt.clock(state.nightly?.summary?.regularity?.mid_sleep?.clock ?? clock24(midH));
const sri = state.nightly?.summary?.regularity?.sri?.value;
const bedClock = median(sess.map(x => x.bedtimeH));            // hours after the previous local midnight (e.g. 30.07 = 06:04)
const HOURS = { min: 3, max: 10, step: 0.25 };

let clockMode = q.get("clock") === "textbook" ? "textbook" : "yours";
let hoursTonight = clamp(Number(q.get("hours")) || roundQ(median(sess.map(x => x.sessionH))), HOURS.min, HOURS.max);
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function roundQ(v) { return Math.round(v * 4) / 4; }

// ---------- compute everything for one clock mode ----------
function compute(mode) {
  const shift = mode === "yours" ? midH - K.refMid : 0;
  const run = runIn(sess, shift);
  const alt = [6, 14].map(s0 => runIn(sess, shift, s0).S_atLastWake);
  const lastDayStart = Math.floor(run.lastWake / 24) * 24;         // local midnight of the newest night's date, in frame hours
  const wake = run.lastWake - lastDayStart;                         // today's wake, clock hours
  const bed = bedClock;                                             // tonight's bed, clock hours on the same frame (may pass 24)
  const today = day(run.S_atLastWake, wake, bed, shift);
  const tomorrow = {};
  for (let n = HOURS.min; n <= HOURS.max + 1e-9; n += HOURS.step) {
    const S = sleepFor(today.S_end, n);
    tomorrow[n.toFixed(2)] = { ...day(S, bed - 24 + n, bed, shift), S_wake: S, wake: bed - 24 + n };
  }
  let lo = Infinity, hi = -Infinity;
  for (const p of today.points) { lo = Math.min(lo, p.A); hi = Math.max(hi, p.A); }
  for (const t of Object.values(tomorrow)) for (const p of t.points) { lo = Math.min(lo, p.A); hi = Math.max(hi, p.A); }
  return { mode, shift, run, alt, wake, bed, today, tomorrow, yDom: [Math.floor(lo - 0.5), Math.ceil(hi + 0.5)], todaySum: summary(today.points) };
}
let M = compute(clockMode);

// ---------- the chart: one day on a clock axis from 06:00 to 06:00 ----------
const X0 = Math.floor(bedClock - 24), X1 = Math.ceil(bedClock) + 0.25;
function dayChart(w, { points, compare, sleeps, tone, label, marks = true }) {
  const phone = w < 640;
  const H = phone ? 300 : Math.round(Math.min(360, Math.max(300, w * 0.24)));
  const m = { l: phone ? 42 : 52, r: phone ? 10 : 16, t: phone ? 104 : 74, b: 34 };
  const x = scaleLinear([X0, X1], [m.l, w - m.r]), y = scaleLinear(M.yDom, [H - m.b, m.t]);
  const svg = s("svg", { viewBox: `0 0 ${w} ${H}`, width: w, height: H, role: "img", "aria-label": label });
  svg.append(s("text", { class: "al-yaxis", transform: `translate(11 ${(m.t + H - m.b) / 2}) rotate(-90)`, "text-anchor": "middle" }, "alertness, model units"));
  // sleep blocks: heat blue
  for (const sl of sleeps) {
    const a = x(Math.max(X0, sl.a)), b = x(Math.min(X1, sl.b));
    svg.append(s("rect", { class: "al-sleep", x: a, y: m.t - 8, width: Math.max(0, b - a), height: H - m.b - m.t + 8 }));
    const label = [sl.text, "ASLEEP", "Z"].find(l => l && l.length * 8.6 + 16 <= b - a);
    if (label) svg.append(s("text", { class: "al-sleep__t", x: a + 8, y: H - m.b - 10 }, label));
  }
  // grid + axis
  for (let c = Math.ceil(X0 / 3) * 3; c <= X1; c += phone ? 6 : 3) {
    svg.append(s("line", { class: "chart__grid", x1: x(c), x2: x(c), y1: m.t, y2: H - m.b }), s("text", { class: "chart__tick", x: x(c), y: H - m.b + 22, "text-anchor": "middle" }, clockStr(c)));
  }
  for (const v of [M.yDom[0] + 1, Math.round((M.yDom[0] + M.yDom[1]) / 2), M.yDom[1] - 1]) {
    svg.append(s("line", { class: "chart__grid", x1: m.l, x2: w - m.r, y1: y(v), y2: y(v) }), s("text", { class: "chart__tick", x: m.l - 8, y: y(v) + 4, "text-anchor": "end" }, String(v)));
  }
  // the day: one solid block of heat under an ink line
  const pts = points.map(p => [x(p.clock), y(p.A)]);
  const area = linePath(pts) + `L${pts[pts.length - 1][0]} ${H - m.b}L${pts[0][0]} ${H - m.b}Z`;
  const g = s("g", { class: "al-plot" },
    s("path", { class: "al-area", d: area, style: `fill: var(--heat-${tone})` }),
    compare && s("path", { class: "al-compare", d: linePath(compare.map(p => [x(p.clock), y(p.A)])) }),
    s("path", { class: "chart__line al-line", d: linePath(pts) }));
  svg.append(g);
  svg.append(s("line", { class: "chart__axis", x1: m.l, x2: w - m.r, y1: H - m.b, y2: H - m.b }));
  // peak, dip and second wind: all read off this curve
  const pk = summary(points).peak, ft = features(points, M.shift);
  const same = ft.windTurns && Math.abs(ft.wind.clock - pk.clock) <= 0.3;
  const flags = [];
  // a dip or second wind is pinned only where the curve really turns; where it only flattens, nothing is claimed
  if (marks && ft.dipTurns) flags.push({ p: ft.dip, name: `DIP ${clockStr(ft.dip.clock)}`, cls: "al-dip" });
  if (marks && !same && ft.windTurns) flags.push({ p: ft.wind, name: `SECOND WIND ${clockStr(ft.wind.clock)}`, cls: "al-wind" });
  flags.push({ p: pk, name: same ? `PEAK · SECOND WIND ${clockStr(pk.clock)}` : `PEAK ${clockStr(pk.clock)}`, cls: "al-peak" });
  // poles first, then every flag over them, so no pole cuts through another pin's box
  const pins = flags.sort((a, b) => a.p.clock - b.p.clock).map((f, i) => {
    const px = x(f.p.clock), py = y(f.p.A), tw = f.name.length * 8.2 + 14, fy = 6 + (i % (phone ? 3 : 2)) * 30;
    return { f, px, py, tw, fy, fx: clamp(px - 12, 0, w - tw) };
  });
  for (const p of pins) svg.append(s("line", { class: "al-pole", x1: p.px, x2: p.px, y1: p.fy + 22, y2: p.py - 9 }));
  for (const p of pins) svg.append(s("rect", { class: "al-win__flag", x: p.fx, y: p.fy, width: p.tw, height: 22 }), s("text", { class: "al-win__t", x: p.fx + 7, y: p.fy + 16 }, p.f.name),
    s("circle", { class: `chart__dot ${p.f.cls}`, cx: p.px, cy: p.py, r: 8 }));
  // hover readout
  const cur = s("line", { class: "al-cursor", x1: 0, x2: 0, y1: m.t, y2: H - m.b, visibility: "hidden" });
  svg.append(cur);
  const hit = s("rect", { x: m.l, y: 0, width: w - m.l - m.r, height: H, fill: "transparent" });
  hit.addEventListener("pointermove", e => {
    const r = svg.getBoundingClientRect(), c = x.invert(e.clientX - r.left);
    const p = points.reduce((a, b) => Math.abs(b.clock - c) < Math.abs(a.clock - c) ? b : a);
    if (Math.abs(p.clock - c) > 0.2) { tip.hide(); cur.setAttribute("visibility", "hidden"); return; }
    cur.setAttribute("x1", x(p.clock)); cur.setAttribute("x2", x(p.clock)); cur.setAttribute("visibility", "visible");
    tip.show([h("b", {}, fmt.num(p.A, 1)), h("div", {}, `${clockStr(p.clock)} · model units`), h("div", {}, `S ${fmt.num(p.S, 1)} · C ${fmt.num(p.Cv, 1)} · U ${fmt.num(p.Uv, 1)} · W ${fmt.num(p.Wv, 1)}`)], e.clientX, e.clientY);
  });
  hit.addEventListener("pointerleave", () => { tip.hide(); cur.setAttribute("visibility", "hidden"); });
  svg.append(hit);
  return svg;
}

// ---------- run-in strip: S across every night on file ----------
function runChart(w) {
  const phone = w < 640, H = phone ? 190 : 220, m = { l: phone ? 34 : 46, r: 10, t: 16, b: 34 };
  const ser = M.run.series, t0 = ser[0].t, t1 = ser[ser.length - 1].t;
  const x = scaleLinear([t0, t1], [m.l, w - m.r]), y = scaleLinear([2, 15], [H - m.b, m.t]);
  const svg = s("svg", { viewBox: `0 0 ${w} ${H}`, width: w, height: H, role: "img", "aria-label": `Sleep pressure, the model's S, across ${sess.length} nights from ${fmt.day(sess[0].date)} to ${fmt.day(newest.date)}: it refills in each blue night and drains while awake.` });
  for (const sl of M.run.sleeps) svg.append(s("rect", { class: "al-sleep", x: x(sl.a), y: m.t, width: x(sl.b) - x(sl.a), height: H - m.b - m.t }));
  for (const v of [4, 8, 12]) svg.append(s("line", { class: "chart__grid", x1: m.l, x2: w - m.r, y1: y(v), y2: y(v) }), s("text", { class: "chart__tick", x: m.l - 8, y: y(v) + 4, "text-anchor": "end" }, String(v)));
  const every = phone ? 3 : 1;
  M.run.sleeps.forEach((sl, i) => { if (i % every === 0 || i === M.run.sleeps.length - 1) svg.append(s("text", { class: "chart__tick", x: Math.min(x(sl.a), w - m.r), y: H - m.b + 22, "text-anchor": x(sl.a) > w - m.r - 50 ? "end" : "start" }, fmt.dayShort(sl.date))); });
  svg.append(s("path", { class: "chart__line al-sline", d: linePath(ser.map(p => [x(p.t), y(p.S)])) }));
  svg.append(s("line", { class: "chart__axis", x1: m.l, x2: w - m.r, y1: H - m.b, y2: H - m.b }));
  const lx = x(t1), ly = y(M.run.S_atLastWake);
  svg.append(s("circle", { class: "chart__dot al-peak", cx: lx, cy: ly, r: 8 }));
  return svg;
}

// ---------- page ----------
const todayLabel = fmt.day(newest.date);
const stops = [];
function render() {
  stops.splice(0).forEach(f => f());
  M = compute(clockMode);
  const T = M.todaySum;
  const tKey = hoursTonight.toFixed(2);
  root.replaceChildren(
    // poster head
    h("header", { class: "screen__head screen__head--poster al-head" },
      h("h1", { tabindex: "-1" }, "Your day"),
      h("p", { class: "screen__kicker" }, `From your nights · ${todayLabel}`),
      h("div", { class: "screen__side" },
        h("div", { class: "screen__stat", dataset: { tone: "orange" } },
          h("span", { class: "num" }, clockStr(T.peak.clock)),
          h("p", {}, `The model's most alert moment on ${todayLabel}`)),
        h("p", { class: "screen__lede" }, `A textbook model of alertness from sleep science, run on your own ${sess.length} nights (${fmt.dayShort(sess[0].date)} to ${fmt.dayShort(newest.date)}). The math and constants are published; only the sleep times are yours.`))),

    // TODAY
    h("section", { class: "section al-sec", id: "today" },
      h("div", { class: "al-sechead" },
        h("div", {}, h("h2", {}, `${todayLabel}, hour by hour`),
          h("p", { class: "section__lede" }, `${todayLabel} is the day after your newest night on file. You woke at ${clockStr(M.wake)} after ${fmt.hours(newest.sessionH)} in bed (${fmt.hours(newest.hoursAsleep)} asleep). The day runs to your usual bedtime, ${clockStr(bedClock)} (median of ${sess.length} nights).`)),
        clockSwitch()),
      h("div", { class: "chart al-chart reveal", id: "chart-today" }),
      h("p", { class: "micro al-key" }, "Up: alertness in the model's own units, higher is more alert. A dip or second wind is pinned only where the curve really turns."),
      h("div", { class: "al-strip" },
        fact(fmt.num(T.mean, 1), "units", "Average while awake, model units (higher is more alert)"),
        fact(clockStr(T.peak.clock), "", `Peak, ${fmt.num(T.peak.A, 1)} units: body clock and rest add up best here`),
        fact(fmt.num(M.today.points.at(-1).A, 1), "units", `At ${clockStr(bedClock)}, ${fmt.num(bedClock - M.wake, 1)} h after waking`),
        h("p", { class: "micro al-foot" }, featureNote(features(M.today.points, M.shift))))),

    // TONIGHT
    h("section", { class: "section al-sec al-tonight", id: "tonight" },
      h("div", { class: "al-sechead" },
        h("div", {}, h("h2", {}, "What if I sleep"),
          h("p", { class: "section__lede" }, `Slide tonight's sleep from your usual bedtime, ${clockStr(bedClock)}. Tomorrow's curve is the orange block; today's is the dashed line.`)),
        h("div", { class: "al-dial" },
          h("label", { class: "al-dial__num", for: "al-hours" }, h("span", { class: "num", id: "al-hours-num" }, fmt.num(hoursTonight, 2).replace(/\.?0+$/, "")), h("span", { class: "unit" }, "hours tonight")),
          h("input", { class: "slider", type: "range", id: "al-hours", min: HOURS.min, max: HOURS.max, step: HOURS.step, value: hoursTonight, "aria-label": "Hours of sleep tonight", style: { "--fill": `${(100 * (hoursTonight - HOURS.min)) / (HOURS.max - HOURS.min)}%` } }),
          h("div", { class: "al-dial__ticks micro" }, h("span", {}, `${HOURS.min} h`), h("span", {}, `${HOURS.max} h`)))),
      h("div", { class: "chart al-chart", id: "chart-tomorrow" }),
      h("div", { class: "al-strip", id: "al-tomorrow-strip" })),

    // RUN-IN
    h("section", { class: "section al-sec al-runin", id: "nights" },
      h("div", { class: "al-sechead" },
        h("div", {}, h("h2", {}, `Fed by ${sess.length} real nights`),
          h("p", { class: "section__lede" }, `The model's rest reserve (S) refills in each blue night and drains while you are awake. These are your sleep-session start and end times, ${fmt.dayShort(sess[0].date)} to ${fmt.dayShort(newest.date)}. Shorter daytime sleeps are on file but left out here, so they count as awake.`))),
      h("div", { class: "chart al-chart al-chart--run reveal", id: "chart-run" }),
      h("p", { class: "micro al-foot" }, `S before the first night is unknown; this page starts it at ${K.S0}. Starting it at 6 or 14 instead moves today's waking value by ${Math.abs(M.alt[1] - M.alt[0]) < 0.01 ? "less than 0.01" : fmt.num(Math.abs(M.alt[1] - M.alt[0]), 2)} units in total: after ${sess.length} nights the guess has washed out.`)),

    // RECEIPT + REFUSAL
    h("section", { class: "section al-sec al-proof", id: "receipt" },
      h("div", { class: "al-proof__left" },
        h("h2", {}, "The math, on the receipt"),
        h("p", { class: "section__lede" }, "Every equation and constant, and where it was published. This team tested none of it on people; it is a 1990s model with textbook constants, applied to your sleep times."),
        h("div", { class: "al-refusal" },
          h("span", { class: "stamp stamp--xl", dataset: { grade: "stopped" }, style: { "--stamp-bg": "var(--ink)" } }, "Not a verdict"),
          h("p", {}, "This is not a judgment of whether you are fit to drive, work, or do anything else. It is a model of an average person's alertness, not a reading of yours."),
          h("p", { class: "micro" }, `Your sleep timing is irregular (regularity index ${fmt.num(sri, 1)} from sleep-session times), and the model assumes a steady body clock.`))),
      receipt()),
  );

  // charts
  const ct = document.getElementById("chart-today");
  const sleepToday = [{ a: X0 - 1, b: M.wake, text: `ASLEEP TO ${clockStr(M.wake)}` }, { a: bedClock, b: X1 + 1, text: "BED" }];
  stops.push(autosize(ct, w => dayChart(w, { points: M.today.points, sleeps: sleepToday, tone: "yellow", label: `Modeled alertness on ${todayLabel}, from waking at ${clockStr(M.wake)} to ${clockStr(bedClock)}. Peak at ${clockStr(T.peak.clock)}.` })));
  stops.push(reveal(ct, { onIn: el => { const p = el.querySelector(".al-plot"); if (p) wipe(p, { duration: 1100 }); } }));
  drawTomorrow();
  const cr = document.getElementById("chart-run");
  stops.push(autosize(cr, runChart));
  stops.push(reveal(cr));

  const slider = document.getElementById("al-hours");
  slider.addEventListener("input", () => {
    hoursTonight = Number(slider.value);
    slider.style.setProperty("--fill", `${(100 * (hoursTonight - HOURS.min)) / (HOURS.max - HOURS.min)}%`);
    document.getElementById("al-hours-num").textContent = fmt.num(hoursTonight, 2).replace(/\.?0+$/, "");
    setQuery({ hours: hoursTonight });
    drawTomorrow();
  });
  for (const b of root.querySelectorAll("[data-clock]")) b.addEventListener("click", () => { clockMode = b.dataset.clock; setQuery({ clock: clockMode === "yours" ? null : clockMode }); const y = scrollY; render(); scrollTo(0, y); });
}

let stopTomorrow = null;
function drawTomorrow() {
  const tm = M.tomorrow[hoursTonight.toFixed(2)];
  const el = document.getElementById("chart-tomorrow");
  if (stopTomorrow) stopTomorrow();
  const sleeps = [{ a: X0 - 1, b: tm.wake, text: `${fmt.num(hoursTonight, 2).replace(/\.?0+$/, "")} H ASLEEP` }, { a: bedClock, b: X1 + 1, text: "BED" }];
  // today's curve on tomorrow's axis (same clock hours)
  stopTomorrow = autosize(el, w => dayChart(w, { points: tm.points, compare: M.today.points, sleeps, tone: "orange", label: `Tomorrow after ${hoursTonight} hours of sleep: waking at ${clockStr(tm.wake)}, peak at ${clockStr(summary(tm.points).peak.clock)}.` }));
  const Sm = summary(tm.points), d = Sm.mean - M.todaySum.mean;
  document.getElementById("al-tomorrow-strip").replaceChildren(
    fact(`${d >= 0 ? "+" : "−"}${fmt.num(Math.abs(d), 1)}`, "units", "Tomorrow's waking average against today's"),
    fact(clockStr(tm.wake), "", `You would wake here, after ${fmt.hours(hoursTonight)} from ${clockStr(bedClock)}`),
    fact(clockStr(Sm.peak.clock), "", `Tomorrow's peak, ${fmt.num(Sm.peak.A, 1)} units`),
    h("p", { class: "micro al-foot" }, "More sleep tonight also means a later wake and a shorter day before the same bedtime; both are in the average. Hours here are time in bed: the model does not know how much of it is sleep."));
}

function featureNote(ft) {
  const flat = !ft.dipTurns || !ft.windTurns;
  return `Dip and second wind come from the model's twelve-hour term, lowest at ${clockStr(ft.dipT)} and highest at ${clockStr(ft.windT)}${M.shift ? ` (the textbook's 1:48 PM and 7:48 PM, slid ${fmt.hours(M.shift)} later to match your mid-sleep, ${midClock})` : ""}. ${flat ? "On this day that term only flattens the curve; it is not strong enough to turn it, so no dip or second wind is pinned on the chart. " : ""}They are where the model puts an average person with your sleep times, not something measured on you.`;
}
function fact(value, unit, words) {
  return h("div", { class: "al-fact" }, h("span", { class: "num" }, value, unit && h("span", { class: "unit" }, unit)), h("p", { class: "small" }, words));
}
function clockSwitch() {
  return h("div", { class: "al-switch", role: "group", "aria-label": "Body clock" },
    h("p", { class: "micro" }, "Body clock"),
    h("div", {},
      h("button", { class: clockMode === "yours" ? "btn" : "btn btn--quiet", "aria-pressed": String(clockMode === "yours"), dataset: { clock: "yours" } }, `Slid to your nights`),
      h("button", { class: clockMode === "textbook" ? "btn" : "btn btn--quiet", "aria-pressed": String(clockMode === "textbook"), dataset: { clock: "textbook" } }, "Textbook")),
    h("p", { class: "micro" }, clockMode === "yours"
      ? `Assumption: peak moved ${fmt.hours(M.shift)} later because your median mid-sleep is ${midClock}, not about 3:00 AM.`
      : "As published: body-clock peak at 4:48 PM, for people sleeping about 11:00 PM to 7:00 AM."));
}

function row(a, b) { return h("div", { class: "receipt__row" }, h("span", {}, a), h("span", {}, b)); }
function receipt() {
  const eq = t => h("p", { class: "al-eq" }, t);
  return h("article", { class: "receipt al-receipt", "aria-label": "Receipt: the model's equations and constants" },
    h("div", { class: "receipt__roll" },
      h("div", { class: "receipt__head" },
        h("h2", {}, "Three-process model of alertness"),
        h("span", { class: "stamp", dataset: { grade: "weak" } }, "Untested here"),
        h("p", { class: "receipt__meta" }, "Even Keel prototype · textbook model · no team test")),
      h("hr", { class: "receipt__cut" }),
      h("h3", {}, "Alertness"),
      eq("A = S + C + U + W"),
      h("p", { class: "who" }, "Model units. Higher is more alert. Shown only while awake."),
      h("hr", { class: "receipt__cut" }),
      h("h3", {}, "S · rest reserve (homeostatic)"),
      eq("awake:  S = la + (S₀ − la)·e^(d·t)"),
      eq("asleep: S = ha − (ha − S₀)·e^(g·t)"),
      row("ha upper asymptote", fmt.num(K.ha, 1)), row("la lower asymptote", fmt.num(K.la, 1)),
      row("d fall while awake", `${fmt.num(K.d, 4)} /h`), row("g recovery asleep", `${fmt.num(K.g, 4)} /h`),
      h("hr", { class: "receipt__cut" }),
      h("h3", {}, "C · body clock (circadian)"),
      eq("C = Ca·cos(2π(t − p)/24)"),
      row("Ca amplitude", fmt.num(K.Ca, 1)), row("p peak", `${clockStr(K.p)} (16.8 h)`),
      row("shift used here", M.shift ? `+${fmt.hours(M.shift)} (assumed)` : "none"),
      h("hr", { class: "receipt__cut" }),
      h("h3", {}, "U · twelve-hour term (afternoon dip)"),
      eq("U = Um + Ua·cos(2π(t − p − 3)/12)"),
      row("Ua amplitude", fmt.num(K.Ua, 1)), row("Um mesor", fmt.num(K.Um, 1)),
      h("hr", { class: "receipt__cut" }),
      h("h3", {}, "W · waking up (sleep inertia)"),
      eq("W = Wc·e^(Wd·t awake)"),
      row("Wc at waking", fmt.num(K.Wc, 2)), row("Wd recovery", `${fmt.num(K.Wd, 2)} /h`),
      h("hr", { class: "receipt__cut" }),
      h("h3", {}, "Left out on purpose"),
      h("p", { class: "who" }, "The 2008 brake that slows recovery once S passes 12.2, so long nights read a little better here than in the full model. Naps, light, caffeine and everything else in a real day."),
      h("hr", { class: "receipt__cut" }),
      h("h3", {}, `Input · your ${sess.length} nights`),
      ...sess.map(x => row(`${fmt.dayShort(x.date)}  ${clockStr(x.bedtimeH)} → ${clockStr(x.bedtimeH + x.sessionH)}`, `${fmt.num(x.hoursAsleep, 1)} h asleep`)),
      row("mid-sleep, median", midClock), row("bedtime, median", clockStr(bedClock)),
      h("hr", { class: "receipt__cut" }),
      h("h3", {}, "Published source"),
      h("p", { class: "who" }, "Åkerstedt T, Folkard S. The three-process model of alertness and its extension to performance, sleep latency and sleep length. Chronobiology International 1997;14(2):115–123."),
      h("p", { class: "who" }, "Åkerstedt T, Folkard S, Portin C. Predictions from the three-process model of alertness. Aviation, Space, and Environmental Medicine 2004;75(3 Suppl):A75–83."),
      h("p", { class: "who" }, "Constants as listed in Ingre M et al. Validating and extending the three process model of alertness in airline operations. PLoS ONE 2014;9(10):e108679."),
      h("p", { class: "who" }, "Idea of sleep pressure plus body clock: Borbély AA. A two process model of sleep regulation. Human Neurobiology 1982;1:195–204."),
      h("div", { class: "receipt__barcode", "aria-hidden": "true" }),
      h("p", { class: "receipt__foot" }, "Not yet tested on people it has never seen")));
}

render();
if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "start" });
