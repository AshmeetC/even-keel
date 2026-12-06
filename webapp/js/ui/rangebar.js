// RANGE BAR: a person's own 80% range as one big block of color, with their nights set on it as ink dots.
// The block is the range itself (not a box on an axis): nights inside it sit on the color, nights outside sit on bare paper.
import { h, s } from "./dom.js";
import { fmt } from "./format.js";
import { scaleLinear, extent, pad, autosize } from "./chart.js";

/**
 * rangeBar({
 *   label: "Resting heart rate", unit: "bpm", decimals: 1, tone: "blue" | "pink" | "yellow" | "orange",
 *   usual: {value, lo80, hi80},
 *   points: [{value, date: "2026-11-25", expected: {value, lo80, hi80} | null, isNew: false}],   // oldest first; null values are skipped; isNew marks a night the last sync added
 * }) -> <div class="rangebar reveal">  (add it to the page, then call reveal(el) from ui/reveal.js)
 */
export function rangeBar({ label, unit = "", decimals = 0, usual, points, tone = "blue" }) {
  const pts = points.filter(p => p.value !== null && p.value !== undefined);
  const f = v => fmt.num(v, decimals);
  const fu = v => (unit ? `${f(v)} ${unit}` : f(v));
  let active = pts.length - 1;
  // the block is where the tested baseline expects 8 nights in 10; the count printed on it is how many of the wearer's did
  const inN = pts.filter(p => p.value >= usual.lo80 && p.value <= usual.hi80).length;
  const inWords = `${fmt.int(inN)} of ${fmt.plural(pts.length, "night")} inside`;

  const read = h("p", { class: "rangebar__read", "aria-live": "polite" });
  const plot = h("div", { class: "rangebar__plot", tabindex: "0", role: "group",
    "aria-label": `${label}: ${pts.length} nights against your 8-in-10 range of ${f(usual.lo80)} to ${f(usual.hi80)} ${unit}. Left and right arrows step through the nights.` });
  const root = h("div", { class: "rangebar reveal", dataset: { tone } },
    h("div", { class: "rangebar__label" },
      h("h3", {}, label),
      h("div", { class: "num rangebar__value" }, f(usual.value), h("span", { class: "unit" }, unit)),
      h("p", { class: "micro" }, `Your 8-in-10 range: ${fmt.range(usual.lo80, usual.hi80, decimals)}, where the tested baseline expects 8 nights in 10. ${fmt.int(inN)} of your ${fmt.plural(pts.length, "night")} landed inside.`),
      pts.length && inN * 2 < pts.length ? h("p", { class: "micro rangebar__few" }, "Fewer than half of your nights landed inside this range, so read it as a rough guide.") : null),
    plot, read,
    h("ul", { class: "sr-only" }, pts.map(p => h("li", {}, `${fmt.day(p.date)}: ${fu(p.value)}`))));

  function describe(i) {
    read.replaceChildren();
    const p = pts[i];
    if (!p) { read.textContent = "No nights recorded yet. Your 8-in-10 range appears after a few synced nights."; return; }
    const where = p.value > usual.hi80 ? "above your 8-in-10 range" : p.value < usual.lo80 ? "below your 8-in-10 range" : "inside your 8-in-10 range";
    read.append(h("b", {}, `${fmt.day(p.date)}${i === pts.length - 1 ? " (latest)" : ""}${p.isNew ? ", new" : ""}: ${fu(p.value)}`), `, ${where}.`);
    if (p.expected) read.append(` Earlier nights pointed to ${f(p.expected.value)} (${fmt.range(p.expected.lo80, p.expected.hi80, decimals)}).`);
  }

  let dots = [], halo = null, xs = [], ys = [];
  function setActive(i) {
    active = Math.max(0, Math.min(pts.length - 1, i));
    dots.forEach((d, k) => d.classList.toggle("is-active", k === active));
    if (halo && pts[active]) { halo.setAttribute("cx", xs[active]); halo.setAttribute("cy", ys[active]); halo.classList.add("is-active"); }
    describe(active);
  }

  autosize(plot, W => {
    const big = W >= 340, R = big ? 9 : 7.5, RL = big ? 13 : 11, top = 34, BH = big ? 150 : 112, foot = 34, H = top + BH + foot, m = RL + 4;
    const dom = pad(extent([usual.lo80, usual.hi80, ...pts.map(p => p.value)]), 0.06);
    const x = scaleLinear(dom, [m, W - m]), x0 = x(usual.lo80), x1 = Math.max(x0 + 4, x(usual.hi80)), mid = top + BH / 2;
    const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });
    svg.append(
      s("line", { class: "rangebar__axis", x1: 0, x2: W, y1: top + BH, y2: top + BH }),
      s("rect", { class: "rangebar__print", x: x0 + 6, y: top + 6, width: x1 - x0, height: BH }),
      s("rect", { class: "rangebar__band", x: x0, y: top, width: x1 - x0, height: BH }),
      s("path", { class: "rangebar__mid", d: `M${x(usual.value) - 7} ${top}h14l-7 10z` }));
    // the count printed on the block as an ink chip (legible on every tone), and the corner it keeps clear of dots
    const chipW = inWords.length * 8.6 + 14, label = x1 - x0 > 150, lx1 = x0 + 6 + chipW + 5, ly1 = top + 7 + 21 + 5;
    if (label) svg.append(s("rect", { class: "rangebar__inchip", x: x0 + 6, y: top + 7, width: chipW, height: 21 }),
      s("text", { class: "rangebar__in", x: x0 + 13, y: top + 22 }, inWords));
    svg.append(
      s("text", { class: "rangebar__tick rangebar__tick--edge", x: x0, y: H - 6, "text-anchor": x0 < 40 ? "start" : "middle" }, f(usual.lo80)),
      s("text", { class: "rangebar__tick rangebar__tick--edge", x: x1, y: H - 6, "text-anchor": x1 > W - 40 ? "end" : "middle" }, f(usual.hi80)));
    // nights: dodge up and down so no two dots overlap (a small beeswarm), newest drawn last and largest
    xs = pts.map(p => x(p.value)); ys = new Array(pts.length).fill(mid);
    const placed = [], order = pts.map((_, i) => i).sort((a, b) => (a === pts.length - 1) - (b === pts.length - 1) || xs[a] - xs[b]);
    for (const i of order) {
      const r = i === pts.length - 1 ? RL : R;
      for (let k = 0; k < 9; k++) {
        const y = mid + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * (R * 2 + 3);
        if (y - r < top + 6 || y + r > top + BH - 6) continue;
        if (label && xs[i] + r > x0 && xs[i] - r < lx1 && y - r < ly1) continue;   // keep dots clear of the printed count
        if (placed.every(q => Math.hypot(q.x - xs[i], q.y - y) >= q.r + r + 2)) { ys[i] = y; break; }
      }
      placed.push({ x: xs[i], y: ys[i], r });
    }
    const li = pts.length - 1;
    if (li >= 0) {                                         // the latest night carries a flag with its value
      const lx = xs[li], right = lx > W * 0.62, txt = `${fmt.dayShort(pts[li].date)}  ${f(pts[li].value)}`, tw = txt.length * 7.6 + 16;
      const fx = Math.max(0, Math.min(W - tw, right ? lx - tw + 1.5 : lx - 1.5));
      svg.append(s("line", { class: "rangebar__pole", x1: lx, x2: lx, y1: 22, y2: ys[li] }),
        s("rect", { class: "rangebar__flag", x: fx, y: 0, width: tw, height: 22 }),
        s("text", { class: "rangebar__flagtext", x: fx + 8, y: 15.5 }, txt));
    }
    halo = s("circle", { class: "rangebar__halo", cy: mid, r: RL + 6 });
    svg.append(halo);
    dots = pts.map((p, i) => s("circle", { class: "rangebar__dot" + (i === li ? " is-latest" : "") + (p.isNew ? " is-new" : ""), cx: xs[i], cy: ys[i], r: i === li ? RL : R, style: { "--i": i } }));
    svg.append(...dots);
    queueMicrotask(() => setActive(active));
    return svg;
  });

  const nearest = (clientX, clientY) => {
    const r = plot.getBoundingClientRect(), px = clientX - r.left, py = clientY - r.top;
    let best = 0, bd = Infinity;
    xs.forEach((v, i) => { const d = Math.hypot(v - px, (ys[i] - py) * 0.35); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  plot.addEventListener("pointermove", e => setActive(nearest(e.clientX, e.clientY)));
  plot.addEventListener("pointerdown", e => setActive(nearest(e.clientX, e.clientY)));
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
