// A SHORTER FLASH: how short could the band's 45 s optical reading be before the answer changes?
// Every number on this page is read from data/dutycycle.json (proto/dutycycle/analyse.py, one wearer's own readings)
// or from the generated header. Nothing is typed in by hand.
import { h, s } from "../../js/ui/dom.js";
import { fmt } from "../../js/ui/format.js";
import { scaleLinear, linePath, autosize } from "../../js/ui/chart.js";
import { motion } from "../../js/ui/motion.js";

const q = new URLSearchParams(location.search);
if (q.get("motion") === "reduce") motion.force("reduce");

function pct(v, d = 0) { return `${fmt.num(v * 100, d)}%`; }
function sec(v, d = 1) { return `${fmt.num(v, d)} s`; }

const main = document.getElementById("main");
try {
  const [d, header] = await Promise.all([
    fetch("../../data/dutycycle.json", { cache: "no-store" }).then(r => { if (!r.ok) throw new Error(`dutycycle.json HTTP ${r.status}`); return r.json(); }),
    fetch("./sensorbio_duty_policy.h.txt", { cache: "no-store" }).then(r => { if (!r.ok) throw new Error(`header HTTP ${r.status}`); return r.text(); }),
  ]);
  main.replaceChildren(hero(d), tape(d), receipts(d), code(d, header), honesty(d));
  const focus = q.get("focus");
  const jump = () => document.getElementById(focus)?.scrollIntoView({ block: "start" });
  if (focus) { jump(); setTimeout(jump, 500); }          // again once the charts above have sized themselves
} catch (err) {
  console.error(err);
  main.replaceChildren(h("p", { class: "boot" }, `Could not load the study: ${err.message}`));
}

/* ---------------- HERO: the claim, the stamp, and the two trade-off curves ---------------- */
function hero(d) {
  const op = d.operating_point, hr = d.chosen, src = d.source;
  const curves = h("div", { class: "dc-curves", role: "img",
    "aria-label": `Trade-off curves. Heart rate within 1 bpm of the full reading: ${d.fixed.map(f => `${f.seconds} s ${pct(f.hr_agree)}`).join(", ")}. Breathing within 1 a minute: ${d.fixed.map(f => `${f.seconds} s ${pct(f.breath_agree)}`).join(", ")}. Operating point ${sec(op.mean_led_s)}: heart rate ${pct(op.hr_agree)}, breathing ${pct(op.breath_agree)}.` });
  const panels = [["hr_agree", "Heart rate", "within 1 bpm of the full 45 s"], ["breath_agree", "Breathing rate", "within 1 breath a minute of the full 45 s"]]
    .map(([k, title, sub]) => {
      const box = h("div", { class: "dc-panel__plot" });
      autosize(box, w => panel(d, k, w));
      return h("figure", { class: "dc-panel" }, h("figcaption", {}, h("b", {}, title), h("span", {}, sub)), box);
    });
  curves.append(...panels);

  return h("section", { class: "dc-hero", id: "top" },
    h("div", { class: "dc-hero__words" },
      h("p", { class: "dc-kicker" }, "Firmware idea · LED duty cycle"),
      h("h1", {}, "A shorter", h("br"), "flash."),
      h("p", { class: "dc-lede" }, `Each reading in the export is 45 seconds of beats. If the LEDs were lit only for those 45 seconds, how much could go? We cut this wearer's own ${fmt.int(src.readings)} readings short, re-scored each one, and asked when the answer starts to change.`),
      h("div", { class: "dc-strips", role: "img", "aria-label": `LED-on time per reading: today 45 s; heart-rate rule ${sec(hr.mean_led_s)} on average; guarded rule ${sec(op.mean_led_s)} on average.` },
        [["Today", 45, "full"], ["Heart-rate rule", hr.mean_led_s, "hr"], ["Guarded rule", op.mean_led_s, "op"]].map(([k, v, cls]) =>
          h("div", { class: `dc-strip dc-strip--${cls}` },
            h("span", { class: "dc-strip__k" }, k),
            h("span", { class: "dc-strip__bar" }, h("i", { style: { "--on": (v / 45).toFixed(4) } }), Array.from({ length: 8 }, (_, j) => h("b", { style: { left: `${((j + 1) * 5 / 45 * 100).toFixed(3)}%` } }))),
            h("span", { class: "dc-strip__v" }, sec(v)))),
        h("p", { class: "micro" }, "Average LED-on seconds per reading; ticks every 5 s.")),
      h("div", { class: "dc-hero__stat" },
        h("div", { class: "dc-hero__block" },
          h("span", { class: "num dc-hero__num" }, `−${fmt.num(op.led_saved_share * 100, 0)}`, h("span", { class: "unit" }, "%")),
          h("p", {}, h("b", {}, "less LED-on time"), ` at the operating point: ${sec(op.mean_led_s)} a reading instead of 45 s, about ${fmt.num(d.led.op_min_per_day, 0)} instead of ${fmt.num(d.led.full_min_per_day, 0)} minutes of light a day for these readings (not the band's whole light budget).`)),
        h("div", { class: "dc-hero__proto" },
          h("span", { class: "stamp stamp--xl dc-stamp", "data-grade": "none" }, "Prototype"),
          h("p", {}, h("b", {}, "Not yet tested on people it has never seen."), ` One wearer, ${src.first_day} to ${src.last_day}. A simulation by truncation; never run on a band.`))),
    ),
    h("div", { class: "dc-hero__chart" },
      curves,
      h("p", { class: "dc-axisnote micro" }, "Across: average seconds of LED light per reading. Up: share of readings whose answer matches the full 45 s. Fixed length: cut every reading at the same second. HR rule: stop once heart rate settles. Guarded: wait for breathing to settle too. Each square is one rule tolerance; the ringed one is the operating point.")));
}

function panel(d, key, W) {
  const H = Math.max(300, Math.min(470, Math.round(window.innerHeight * 0.5)));
  const m = { l: 46, r: W < 520 ? 84 : 104, t: 14, b: 40 };
  const obst = [];                       // boxes the callouts must not cover: every mark on the chart
  const mark = (px, py, r) => obst.push([px - r, py - r, px + r, py + r]);
  const x = scaleLinear([8, 47], [m.l, W - m.r]);
  const y = scaleLinear([0, 100], [H - m.b, m.t]);
  const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
  // the band that matters: 90 to 100 percent
  svg.append(s("rect", { class: "chart__band", x: m.l, y: y(100), width: W - m.l - m.r, height: y(90) - y(100) }),
    s("text", { class: "dc-bandlbl", x: m.l + 8, y: y(100) + 15 }, "9 in 10 or better"));
  obst.push([m.l, y(100), m.l + 8 + 17 * 7.2, y(100) + 20]);
  for (const t of [0, 25, 50, 75, 100]) {
    svg.append(s("line", { class: "chart__grid", x1: m.l, x2: W - m.r, y1: y(t), y2: y(t) }),
      s("text", { class: "chart__tick", x: m.l - 8, y: y(t) + 4, "text-anchor": "end" }, `${t}%`));
  }
  for (const t of (W < 520 ? [10, 20, 30, 45] : [10, 20, 30, 40, 45])) svg.append(s("text", { class: "chart__tick", x: x(t), y: H - m.b + 22, "text-anchor": "middle" }, `${t} s`));
  svg.append(s("line", { class: "chart__axis", x1: m.l, x2: W - m.r, y1: y(0), y2: y(0) }));

  // fixed-length cuts: the ink line (a gap where there is no value at that length)
  const pts = d.fixed.map(f => [x(f.seconds), (key === "breath_agree" && !f.breath_err) ? null : y(f[key] * 100)]);
  svg.append(s("path", { class: "chart__line", d: linePath(pts) }));
  for (const [px, py] of pts) if (py !== null) { svg.append(s("circle", { class: "chart__dot", cx: px, cy: py, r: 6 })); mark(px, py, 8); }
  const ends = [];                        // direct labels at each line's right end, in the margin
  const lastFixed = pts.filter(p => p[1] !== null).pop();
  if (lastFixed) ends.push({ px: lastFixed[0], py: lastFixed[1], text: "Fixed length", cls: "fixed" });
  if (key === "breath_agree") {
    const none = d.fixed.filter(f => !f.breath_err);
    if (none.length) {
      const narrow = W < 520, x0 = Math.max(m.l + 3, x(none[0].seconds) - 10), x1 = Math.max(x(none[none.length - 1].seconds) + 10, x0 + (narrow ? 78 : 104));
      const by = y(0) - (narrow ? 64 : 30);  // on a narrow chart the box rises clear of the heart-rate rule's first squares
      svg.append(s("rect", { class: "dc-none", x: x0, y: by, width: x1 - x0, height: 26 }),
        s("text", { class: "dc-none__t", x: (x0 + x1) / 2, y: by + 18, "text-anchor": "middle" }, narrow ? "No value" : "No value yet"));
      obst.push([x0, by, x1, by + 26]);
    }
  }
  // rule families
  const fam = (rules, cls) => {
    const p = rules.map(r => [x(r.mean_led_s), y(r[key] * 100)]).sort((a, b) => a[0] - b[0]);
    svg.append(s("path", { class: `dc-fam dc-fam--${cls}`, d: linePath(p) }));
    for (const [px, py] of p) { svg.append(s("rect", { class: `dc-sq dc-sq--${cls}`, x: px - 7, y: py - 7, width: 14, height: 14 })); mark(px, py, 9); }
    for (let i = 1; i < p.length; i++) for (let k = 1; k < 4; k++) mark(p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k / 4, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k / 4, 3);
    const e = p[p.length - 1];
    if (e) ends.push({ px: e[0], py: e[1], text: cls === "hr" ? "HR rule" : "Guarded", cls });
  };
  fam(d.rules, "hr");
  fam(d.rules_breath, "guard");
  for (let i = 1; i < pts.length; i++) if (pts[i][1] !== null && pts[i - 1][1] !== null) for (let k = 1; k < 4; k++) mark(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k / 4, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k / 4, 3);
  // end labels: stacked in the right margin, pushed apart so they never touch, each joined to its line end
  ends.sort((a, b) => a.py - b.py);
  let floor = m.t + 6;
  for (const e of ends) { e.ly = Math.max(e.py, floor); floor = e.ly + 17; }
  const over = floor - (H - m.b);
  if (over > 0) for (const e of ends) e.ly -= over;
  const lx = W - m.r + 8;
  for (const e of ends) svg.append(
    s("path", { class: `dc-endlead dc-endlead--${e.cls}`, d: `M${e.px + 9},${e.py} L${lx - 4},${e.ly}` }),
    s("text", { class: `dc-end dc-end--${e.cls}`, x: lx, y: e.ly + 4.5 }, e.text));
  // the HR-only rule at 1 bpm, labelled
  const c = d.chosen;
  const cx = x(c.mean_led_s), cy = y(c[key] * 100);
  svg.append(s("rect", { class: "dc-sq dc-sq--hr dc-sq--big", x: cx - 10, y: cy - 10, width: 20, height: 20 }));
  mark(cx, cy, 12);
  // the operating point
  const op = d.operating_point;
  const ox = x(op.mean_led_s), oy = y(op[key] * 100);
  svg.append(s("circle", { class: "dc-op__ring", cx: ox, cy: oy, r: 17 }),
    s("rect", { class: "dc-sq dc-sq--guard dc-sq--big", x: ox - 10, y: oy - 10, width: 20, height: 20 }));
  mark(ox, oy, 19);
  const placed = [];
  tag(svg, ox, oy, `Operating point ${pct(op[key], 1)}`, "op", W, H, m, obst, placed);
  tag(svg, cx, cy, `1 bpm rule ${pct(c[key], 1)}`, "hr", W, H, m, obst, placed);
  return svg;
}

// a callout in clear space: the nearest spot inside the plot that covers no mark and no other callout, and whose
// leader line runs through no other callout
function tag(svg, px, py, text, cls, W, H, m, obst, placed) {
  const one = { lines: [text], tw: text.length * 7.4 + 16, th: 24 };
  const cut = text.lastIndexOf(" "), two = { lines: [text.slice(0, cut), text.slice(cut + 1)], th: 40 };
  two.tw = Math.max(...two.lines.map(l => l.length)) * 7.4 + 16;
  // one line where it fits; on a narrow chart the callout folds onto two lines rather than sit on the marks
  const r1 = place(one), r2 = r1 ? null : place(two);
  const [tx, ty, sh] = r1 ? [...r1, one] : r2 ? [...r2, two] : [Math.max(m.l + 2, Math.min(W - m.r - one.tw, px - one.tw / 2)), Math.max(m.t, py - 40 - one.th), one];
  const { tw, th } = sh;
  placed.push([tx - 2, ty - 2, tx + tw + 2, ty + th + 2]);
  const ax = Math.max(tx, Math.min(tx + tw, px)), ay = Math.max(ty, Math.min(ty + th, py));
  for (let k = 1; k < 10; k++) obst.push([px + (ax - px) * k / 10 - 2, py + (ay - py) * k / 10 - 2, px + (ax - px) * k / 10 + 2, py + (ay - py) * k / 10 + 2]);
  svg.append(s("line", { class: "dc-lead", x1: px, y1: py, x2: ax, y2: ay }),
    s("rect", { class: `dc-tag dc-tag--${cls}`, x: tx, y: ty, width: tw, height: th }),
    ...sh.lines.map((l, i) => s("text", { class: `dc-tag__t dc-tag__t--${cls}`, x: tx + tw / 2, y: ty + 16.5 + i * 16, "text-anchor": "middle" }, l)));
  function place({ tw, th }) {
    const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    // every spot in the plot, on an 6 px grid; keep the clear one nearest the point (but not touching it)
    let best = null, bestD = Infinity;
    for (let ty = m.t; ty <= H - m.b - th - 2; ty += 6) for (let tx = m.l + 2; tx <= W - m.r - tw; tx += 6) {
      const box = [tx - 3, ty - 3, tx + tw + 3, ty + th + 3];
      const ax = Math.max(tx, Math.min(tx + tw, px)), ay = Math.max(ty, Math.min(ty + th, py));
      const dd = Math.hypot(ax - px, ay - py);
      if (dd < 26 || dd >= bestD) continue;
      if (obst.some(o => hit(box, o)) || placed.some(o => hit(box, o))) continue;
      let crosses = false;                  // the leader line must not run through another callout
      for (let k = 1; k < 12 && !crosses; k++) { const lx = px + (ax - px) * k / 12, ly = py + (ay - py) * k / 12; crosses = placed.some(o => lx > o[0] && lx < o[2] && ly > o[1] && ly < o[3]); }
      if (crosses) continue;
      best = [tx, ty]; bestD = dd;
    }
    return best;
  }
}

/* ---------------- TAPE: second by second ---------------- */
function tape(d) {
  const full = d.denominators.rhythm_flags_full;
  const cols = d.fixed.map(f => {
    const hrGood = f.hr_agree >= 0.9, brGood = f.breath_agree >= 0.9, noBr = !f.breath_err;
    return h("li", { class: "dc-col", "data-full": f.seconds === 45 ? "1" : null },
      h("span", { class: "num dc-col__s" }, f.seconds, h("span", { class: "unit" }, "s")),
      h("span", { class: "dc-col__beats" }, `~${f.median_beats} beats`),
      h("span", { class: "dc-cell", "data-good": hrGood ? "1" : null }, h("b", { class: "num" }, pct(f.hr_agree)), h("i", {}, "heart rate")),
      h("span", { class: "dc-cell", "data-good": brGood ? "1" : null, "data-none": noBr ? "1" : null },
        noBr ? h("b", { class: "dc-cell__none" }, "No value") : h("b", { class: "num" }, pct(f.breath_agree)), h("i", {}, "breathing")),
      h("span", { class: "dc-cell dc-cell--flag", "data-lost": f.rhythm_flag_agree < 1 ? "1" : null },
        h("b", { class: "num" }, f.rhythm_flags), h("i", {}, f.rhythm_flags === 1 ? "rhythm flag" : "rhythm flags")));
  });
  const hr25 = d.fixed.find(f => f.seconds === 25), hr40 = d.fixed.find(f => f.seconds === 40);
  return h("section", { class: "section dc-tape", id: "tape" },
    h("div", { class: "dc-head" },
      h("h2", {}, "Second by second."),
      h("p", { class: "section__lede" }, `Each column re-scores every reading from only its first seconds. Breathing has no value at all before 25 s. Heart rate matches the full reading within 1 bpm in ${pct(hr25.hr_agree)} of readings at 25 s and ${pct(hr40.hr_agree)} at 40 s. The ${full} readings flagged for a second look at the rhythm over two weeks are both lost if the reading stops before 40 s.`)),
    h("ol", { class: "dc-cols" }, cols),
    h("p", { class: "micro dc-tape__note" }, `Yellow: 9 in 10 readings or more agree with the full 45 s. Red: not the same readings flagged as at 45 s. Heart rate: 60,000 divided by the middle beat gap, from at least 5 beats. Breathing: the app's own breathing-rate method. Rhythm: the learned score, flagged above ${fmt.num(d.method.rhythm_tau, 3)}. Base: ${fmt.int(d.denominators.hr)} readings with a heart rate, ${fmt.int(d.denominators.breath)} with a breathing rate.`));
}

/* ---------------- RECEIPTS: three ways to end a reading ---------------- */
function receipts(d) {
  const full = d.denominators.rhythm_flags_full, perDay = d.led.readings_per_day;
  const opts = [
    { key: "full", title: "Today: 45 s", rule: "Light every reading for the full 45 seconds.", led: 45, hr: 1, br: 1, flags: full,
      hist: { 45: d.source.readings }, stamp: ["none", "Baseline"], tone: "paper" },
    { key: "hr", title: "Heart-rate rule", rule: `Stop at 20 s or later once two 5 s extensions each moved heart rate by under ${fmt.num(d.chosen.tol_bpm, 0)} bpm.`,
      led: d.chosen.mean_led_s, hr: d.chosen.hr_agree, br: d.chosen.breath_agree, flags: d.chosen.rhythm_flags, hist: d.chosen.stop_hist,
      stamp: ["stopped", "Not recommended"], why: `Breathing pays for it: only ${pct(d.chosen.breath_agree)} still match.`, tone: "red" },
    { key: "guard", title: "Guarded rule", rule: `The same, from 30 s, and only once breathing also moved under ${fmt.num(d.operating_point.br_tol, 0)} a minute over the last 5 s.`,
      led: d.operating_point.mean_led_s, hr: d.operating_point.hr_agree, br: d.operating_point.breath_agree, flags: d.operating_point.rhythm_flags,
      hist: d.operating_point.stop_hist, stamp: ["none", "Untested"], why: "The operating point. Chosen on the same readings it is scored on.", tone: "yellow" },
  ];
  const pick = q.get("pt");
  const slips = opts.map((o, i) => {
    const n = Object.values(o.hist).reduce((a, b) => a + b, 0);
    const bars = [20, 25, 30, 35, 40, 45].map(L => {
      const v = o.hist[L] || 0;
      return h("span", { class: "dc-hist__bar", style: { "--v": (v / n).toFixed(4) }, title: `${v} readings stopped at ${L} s` }, h("i"), h("em", {}, L));
    });
    return h("article", { class: "dc-slip", "data-tone": o.tone, "data-pick": pick === o.key ? "1" : null, style: { "--tilt": ["-1.2deg", "0.8deg", "-0.6deg"][i] } },
      h("div", { class: "dc-slip__paper" },
        h("div", { class: "dc-slip__head" }, h("b", {}, o.title), h("span", { class: "stamp dc-slip__stamp", "data-grade": o.stamp[0] }, o.stamp[1])),
        h("p", { class: "dc-slip__rule" }, o.rule),
        h("div", { class: "dc-led", "aria-label": `LEDs on ${sec(o.led)} of 45 s on average` },
          h("span", { class: "dc-led__on", style: { "--on": (o.led / 45).toFixed(4) } }), h("span", { class: "dc-led__lbl" }, `LED on ${sec(o.led)}`)),
        row("Light saved", pct(1 - o.led / 45)),
        row("Minutes of light a day", `${fmt.num(perDay * o.led / 60, 0)} min`),
        row("Heart rate within 1 bpm", pct(o.hr, 1)),
        row("Breathing within 1 a minute", pct(o.br, 1)),
        row("Rhythm flags kept", `${o.flags} of ${full}`),
        h("div", { class: "dc-hist", "aria-hidden": "true" }, h("span", { class: "dc-hist__lbl" }, "Readings stopped at"), h("div", { class: "dc-hist__bars" }, bars)),
        o.why ? h("p", { class: "dc-slip__why" }, o.why) : h("p", { class: "dc-slip__why" }, "Every number here is compared against this one.")));
  });
  return h("section", { class: "section dc-rules", id: "rules" },
    h("div", { class: "dc-head" },
      h("h2", {}, "Three ways to end a reading."),
      h("p", { class: "section__lede" }, "Settling on heart rate alone saves the most light and breaks breathing. Waiting for breathing too keeps most of both. Neither has been tried on a band, or on anyone else.")),
    h("div", { class: "dc-slips" }, slips));
}
function row(k, v) { return h("div", { class: "dc-row" }, h("span", {}, k), h("span", {}, v)); }

/* ---------------- CODE: the rule as firmware ---------------- */
function code(d, text) {
  const pre = h("pre", { class: "dc-code__pre", tabindex: "0", "aria-label": "sensorbio_duty_policy.h" });
  for (const line of text.split("\n")) {
    const cls = /^\s*(\/\*|\*)/.test(line) ? "c" : /^#define/.test(line) ? "d" : /^#/.test(line) ? "p" : /sb_duty_decide/.test(line) && /static inline/.test(line) ? "f" : "";
    pre.append(h("span", { class: cls ? `dc-ln dc-ln--${cls}` : "dc-ln" }, line || " "), "\n");
  }
  const defs = [...text.matchAll(/#define\s+(SB_DUTY_\w+)\s+(\d+)u/g)];
  const op = d.operating_point;
  return h("section", { class: "dc-code", id: "code" },
    h("div", { class: "dc-code__side" },
      h("h2", {}, "The rule,", h("br"), "as firmware."),
      h("p", { class: "dc-code__warn" }, "Not yet compiled for, or flashed to, a band."),
      h("div", { class: "dc-code__pay" },
        h("div", { class: "dc-code__payrow" },
          h("span", { class: "num dc-code__paynum" }, `−${fmt.num(op.led_saved_share * 100, 0)}`, h("span", { class: "unit" }, "%")),
          h("b", {}, "LED-on time")),
        h("p", {}, `Heart rate within 1 bpm on ${pct(op.hr_agree, 1)} of readings, breathing within 1 a minute on ${pct(op.breath_agree, 1)}. One wearer, simulated.`)),
      h("p", {}, "Generated from the analysis, not typed: the constants are the thresholds the simulation used, and the comment says exactly what data they came from. Integer only, no state, no allocation."),
      h("dl", { class: "dc-defs" }, defs.map(([, k, v]) => h("div", {}, h("dt", {}, k.replace("SB_DUTY_", "")), h("dd", { class: "num" }, v)))),
      h("a", { class: "btn dc-dl", href: "./sensorbio_duty_policy.h.txt", download: "sensorbio_duty_policy.h" }, "Download the header")),
    h("div", { class: "dc-code__sheet" }, pre));
}

/* ---------------- HONESTY ---------------- */
function honesty(d) {
  const src = d.source;
  const items = [
    ["One wearer", `${fmt.int(src.readings)} readings from one person over ${fmt.num(src.days, 0)} days (${src.first_day} to ${src.last_day}). Nobody else's data.`],
    ["Intervals as the firmware reported them", "Beat intervals exactly as the band exported them, prepared as the app prepares every reading. No re-detection from the raw light."],
    ["A simulation by truncation", "Each recorded 45 s reading was cut short after the fact. A band that really switches off early may behave differently: warm-up, motion, contact."],
    ["Chosen where it was scored", "Tolerances were picked on the same readings they are scored on, so these agreements are a best case."],
  ];
  return h("section", { class: "section dc-honest", id: "honest" },
    h("div", { class: "dc-honest__stamp" }, h("span", { class: "stamp stamp--xl dc-stamp", "data-grade": "none" }, "Prototype"),
      h("p", {}, "Not yet tested on people it has never seen. A wellness idea about battery and light, not a medical claim.")),
    h("ul", { class: "dc-honest__list" }, items.map(([k, v]) => h("li", {}, h("b", {}, k), h("span", {}, v)))),
    h("p", { class: "dc-honest__next" }, h("b", {}, "What a real test needs: "),
      "the guarded rule running on bands worn by people it has never seen, each early stop paired with a full 45 s reading taken right after, agreement and minutes of light counted before anyone looks at the thresholds again."));
}
