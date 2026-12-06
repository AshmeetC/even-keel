// RANGE BAR: a person's own 80% range, with their nights placed on it. The axis is a dim strip of the heat ramp
// (cool is less, hot is more); the usual range is the part of it that is lit.
import { h, s } from "./dom.js";
import { heatGradient } from "./heat.js";
import { fmt } from "./format.js";
import { scaleLinear, extent, pad, autosize } from "./chart.js";

/**
 * rangeBar({
 *   label: "Resting heart rate", unit: "bpm", decimals: 1,
 *   usual: {value, lo80, hi80},
 *   points: [{value, date: "2026-11-25", expected: {value, lo80, hi80} | null}],   // oldest first; null values are skipped
 * }) -> <div class="rangebar reveal">  (add it to the page, then call reveal(el) from ui/reveal.js)
 */
export function rangeBar({ label, unit = "", decimals = 0, usual, points }) {
  const pts = points.filter(p => p.value !== null && p.value !== undefined);
  const f = v => fmt.num(v, decimals);
  const fu = v => (unit ? `${f(v)} ${unit}` : f(v));
  let active = pts.length - 1;

  const read = h("p", { class: "rangebar__read", "aria-live": "polite" });
  const plot = h("div", { class: "rangebar__plot", tabindex: "0", role: "group",
    "aria-label": `${label}: ${pts.length} nights against your usual range of ${f(usual.lo80)} to ${f(usual.hi80)} ${unit}. Left and right arrows step through the nights.` });
  const root = h("div", { class: "rangebar reveal" },
    h("div", { class: "rangebar__label" },
      h("h3", {}, label),
      h("div", { class: "num rangebar__value" }, f(usual.value), h("span", { class: "unit" }, unit)),
      h("p", { class: "micro" }, `Usual range ${fmt.range(usual.lo80, usual.hi80, decimals)}`)),
    plot, read,
    h("ul", { class: "sr-only" }, pts.map(p => h("li", {}, `${fmt.day(p.date)}: ${fu(p.value)}`))));

  function describe(i) {
    read.replaceChildren();
    const p = pts[i];
    if (!p) { read.textContent = "No nights yet."; return; }
    const where = p.value > usual.hi80 ? "above your usual range" : p.value < usual.lo80 ? "below your usual range" : "inside your usual range";
    read.append(h("b", {}, `${fmt.day(p.date)}${i === pts.length - 1 ? " (latest)" : ""}: ${fu(p.value)}`), `, ${where}.`);
    if (p.expected) read.append(` Earlier nights pointed to ${f(p.expected.value)} (${fmt.range(p.expected.lo80, p.expected.hi80, decimals)}).`);
  }

  let dots = [], halo = null, xs = [];
  function setActive(i) {
    active = Math.max(0, Math.min(pts.length - 1, i));
    dots.forEach((d, k) => d.classList.toggle("is-active", k === active));
    if (halo && pts[active]) { halo.setAttribute("cx", xs[active]); halo.classList.add("is-active"); }
    describe(active);
  }

  autosize(plot, W => {
    const H = 92, m = 16, y = 40;
    const dom = pad(extent([usual.lo80, usual.hi80, ...pts.map(p => p.value)]), 0.09);
    const x = scaleLinear(dom, [m, W - m]);
    const ramp = heatGradient([m, 0, W - m, 0], { from: 0.05, to: 0.95 });
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" }, s("defs", {}, ramp.node));
    svg.append(
      s("rect", { class: "rangebar__track", x: m, y: y - 4, width: W - 2 * m, height: 8, rx: 4, fill: ramp.url }),
      s("rect", { class: "rangebar__band", x: x(usual.lo80), y: y - 17, width: Math.max(2, x(usual.hi80) - x(usual.lo80)), height: 34, rx: 17, fill: ramp.url }),
      s("line", { class: "rangebar__mid", x1: x(usual.value), x2: x(usual.value), y1: y - 27, y2: y + 27 }),
      s("text", { class: "rangebar__tick rangebar__tick--edge", x: x(usual.lo80), y: H - 6, "text-anchor": "middle" }, f(usual.lo80)),
      s("text", { class: "rangebar__tick rangebar__tick--edge", x: x(usual.hi80), y: H - 6, "text-anchor": "middle" }, f(usual.hi80)));
    halo = s("circle", { class: "rangebar__halo", cy: y, r: 14 });
    svg.append(halo);
    xs = pts.map(p => x(p.value));
    dots = pts.map((p, i) => s("circle", { class: "rangebar__dot" + (i === pts.length - 1 ? " is-latest" : ""), cx: xs[i], cy: y, r: i === pts.length - 1 ? 8 : 5.5, style: { "--i": i } }));
    svg.append(...dots);
    queueMicrotask(() => setActive(active));
    return svg;
  });

  const nearest = clientX => {
    const r = plot.getBoundingClientRect(), px = clientX - r.left;
    let best = 0, bd = Infinity;
    xs.forEach((v, i) => { const d = Math.abs(v - px); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  plot.addEventListener("pointermove", e => setActive(nearest(e.clientX)));
  plot.addEventListener("pointerdown", e => setActive(nearest(e.clientX)));
  plot.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") setActive(pts.length - 1); });
  plot.addEventListener("keydown", e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1 }[e.key];
    if (e.key === "Home") { setActive(0); e.preventDefault(); }
    else if (e.key === "End") { setActive(pts.length - 1); e.preventDefault(); }
    else if (step) {            // step in value order, which is what the eye sees on the bar
      const order = pts.map((p, i) => i).sort((a, b) => pts[a].value - pts[b].value), at = order.indexOf(active);
      setActive(order[Math.max(0, Math.min(order.length - 1, at + step))]); e.preventDefault();
    }
  });
  describe(active);
  return root;
}
