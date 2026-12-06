// THERMAL MAP: a grid of readings drawn as a printed thermal relief map.
// The grid becomes a smooth surface (exact at every reading), filled with the heat scale at device resolution with
// hillshade, terraced bands and grain, and overlaid with true contour lines (marching squares) that draw in.
// Gaps stay paper: nothing is invented where there are no readings.
import { h, s } from "./dom.js";
import { heatLUT, HEAT_DOMAIN } from "./heat.js";
import { smoothField, contourLines, SEA } from "./contour.js";
import { motion, animate } from "./motion.js";
import { tip } from "./tooltip.js";

const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const LUT_N = 512, LUT = heatLUT(LUT_N);

/**
 * thermalMap({
 *   grid,                       // grid[row][col]: number | null
 *   transpose: false,           // true draws rows across and columns down (phone)
 *   step: 5,                    // contour interval, in the data's unit
 *   rowLabel: r => "Nov 19", colLabel: c => "6 AM", rowTicks: [0, 3, ...], colTicks: [0, 6, 12, 18],
 *   describe: (r, c, v) => ({title: "62 bpm", line: "Wed 25 Nov, 2 PM to 3 PM", say: "..."}),
 *   mark: {r, c, label} | null, // the pulsing "latest" marker
 *   gapLabel: "no readings", gapNote: "1 Dec to 2 Dec" (one small line under it), gapAt: 0.5, label: "aria label for the plot", select: {r, c} | null, intro: true,
 *   inset: {node, r, c} | null, // lay a node on the map with its top left corner at a cell (use largestEmptyRect to find open paper)
 * }) -> {el, destroy(), select(r, c)}
 */
/** The largest rectangle of cells with no readings: {r, c, rows, cols} or null. */
export function largestEmptyRect(grid) {
  const R = grid.length, C = grid[0].length, run = new Array(C).fill(0); let best = null;
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) run[c] = has(grid[r][c]) ? 0 : run[c] + 1;
    for (let c = 0; c < C; c++) { let hgt = Infinity; for (let c2 = c; c2 < C && run[c2] > 0; c2++) { hgt = Math.min(hgt, run[c2]); const area = hgt * (c2 - c + 1); if (!best || area > best.area) best = { r: r - hgt + 1, c, rows: hgt, cols: c2 - c + 1, area }; } }
  }
  return best;
}
export function thermalMap(o) {
  const T = !!o.transpose, step = o.step || 5;
  const G = T ? o.grid[0].map((_, c) => o.grid.map(row => row[c])) : o.grid;       // G[y][x] as drawn
  const R = G.length, C = G[0].length;
  const toData = (y, x) => (T ? { r: x, c: y } : { r: y, c: x }), toView = (r, c) => (T ? { y: c, x: r } : { y: r, x: c });
  const K = 8, f = smoothField(G, K);

  const canvas = h("canvas", { class: "thermal__fill", "aria-hidden": "true" });
  const land = h("div", { class: "thermal__land" }, canvas);
  const sweep = h("div", { class: "thermal__sweep", "aria-hidden": "true" });
  const svgFine = s("svg", { class: "thermal__lines", "aria-hidden": "true" });         // the 5-step lines
  const svg = s("svg", { class: "thermal__lines", "aria-hidden": "true" });             // index lines, coast, numbers
  // each layer sits in a "curtain" (overflow hidden) so the entrance can be two opposite transforms: composite only, nothing repaints
  const landCurtain = h("div", { class: "thermal__curtain" }, land), fineCurtain = h("div", { class: "thermal__curtain" }, svgFine), lineCurtain = h("div", { class: "thermal__curtain" }, svg);
  const cursor = h("div", { class: "thermal__cursor", hidden: true });
  const live = h("p", { class: "sr-only", "aria-live": "polite" });
  const hit = h("div", { class: "thermal__hit", tabindex: "0", role: "group", "aria-label": o.label || "Map of readings. Arrow keys move through the cells; each reading is announced." });
  const plot = h("div", { class: "thermal__plot", style: { "--cols": C, "--rows": R } }, landCurtain, sweep, fineCurtain, lineCurtain, cursor, hit);

  // axis labels, in the paper margin
  const xAxis = h("div", { class: "thermal__x", "aria-hidden": "true" }), yAxis = h("div", { class: "thermal__y", "aria-hidden": "true" });
  const xTicks = T ? o.rowTicks : o.colTicks, yTicks = T ? o.colTicks : o.rowTicks, xLab = T ? o.rowLabel : o.colLabel, yLab = T ? o.colLabel : o.rowLabel;
  (xTicks || []).forEach(i => xAxis.append(h("span", { class: (i + 0.5) / C > 0.93 ? "is-end" : null, style: { left: `${((i + 0.5) / C) * 100}%` } }, xLab(i))));
  (yTicks || []).forEach(i => yAxis.append(h("span", { style: { top: `${((i + 0.5) / R) * 100}%` } }, yLab(i))));

  // the widest band with no readings at all gets a plain label
  const empty = []; for (let r = 0; r < o.grid.length; r++) empty.push(o.grid[r].every(v => !has(v)));
  let best = null; for (let r = 0, run = 0; r <= empty.length; r++) { if (empty[r]) run++; else { if (run && (!best || run > best.n)) best = { at: r - run, n: run }; run = 0; } }
  if (best && o.gapLabel) {
    const mid = (best.at + best.n / 2) / o.grid.length * 100;
    // lettered like a sea on a map: big, widely spaced, sized to the band it names. o.gapNote adds one small line under it.
    plot.append(h("span", { class: "thermal__gap" + (T ? " is-tall" : "") + (best.n >= 2 ? " is-sea" : ""), style: { "--gap-rows": Math.min(best.n, 3), ...(T ? { left: `${mid}%` } : { top: `${mid}%`, left: `${(o.gapAt || 0.5) * 100}%` }) } },
      o.gapNote && !T ? h("small", {}, o.gapNote) : null, h("b", {}, o.gapLabel)));
  }

  // the "latest" marker: a dot with slow ripples
  let mark = null;
  if (o.mark && has((o.grid[o.mark.r] || [])[o.mark.c])) {
    const p = toView(o.mark.r, o.mark.c);
    mark = h("div", { class: "thermal__mark", style: { left: `${((p.x + 0.5) / C) * 100}%`, top: `${((p.y + 0.5) / R) * 100}%` }, "aria-hidden": "true" },
      h("i"), h("i"), h("i"), h("b"), o.mark.label && h("span", { class: "thermal__tag" + ((p.x + 0.5) / C > 0.6 ? " is-left" : "") }, o.mark.label));
    plot.append(mark);
  }
  if (o.inset && o.inset.node) { const p = toView(o.inset.r, o.inset.c); plot.append(h("div", { class: "thermal__inset", style: { left: `${(p.x / C) * 100}%`, top: `${(p.y / R) * 100}%` } }, o.inset.node)); }
  const el = h("div", { class: "thermal" + (T ? " thermal--tall" : "") }, yAxis, plot, xAxis, live);
  if (!f) { plot.append(h("p", { class: "thermal__none" }, "Not enough readings yet to draw the map. Sync the band to fill it in.")); return { el, destroy() {}, select() {} }; }

  // hillshade per fine node: light from the top left
  const { fw, fh, V, COV } = f, SH = new Float32Array(fw * fh), Lx = -0.52, Ly = -0.62, Lz = 0.59, ZF = 0.075;
  for (let i = 0; i < fh; i++) for (let j = 0; j < fw; j++) {
    const a = i * fw + j, gx = (V[i * fw + Math.min(fw - 1, j + 1)] - V[i * fw + Math.max(0, j - 1)]) * K / 2, gy = (V[Math.min(fh - 1, i + 1) * fw + j] - V[Math.max(0, i - 1) * fw + j]) * K / 2;
    const nx = -gx * ZF, ny = -gy * ZF, lam = (nx * Lx + ny * Ly + Lz) / Math.sqrt(nx * nx + ny * ny + 1);
    SH[a] = Math.max(0.66, Math.min(1.24, 1 + (lam - Lz) * 0.95));
  }
  // contour geometry in grid units (once); scaled to pixels on every layout
  const rows = []; for (let i = 0; i < fh; i++) { const row = new Array(fw); for (let j = 0; j < fw; j++) row[j] = COV[i * fw + j] >= SEA ? V[i * fw + j] : null; rows.push(row); }
  const covRows = []; for (let i = 0; i < fh; i++) covRows.push(Array.from(COV.subarray(i * fw, (i + 1) * fw)));
  const levels = []; for (let L = Math.ceil((f.lo + 0.5) / step) * step; L < f.hi; L += step) levels.push({ L, lines: contourLines(rows, L) });
  const coast = contourLines(covRows, SEA);

  function paint(w, hgt) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), W = Math.max(2, Math.round(w * dpr)), H = Math.max(2, Math.round(hgt * dpr));
    canvas.width = W; canvas.height = H;
    const cx = canvas.getContext("2d"), img = cx.createImageData(W, H), d = img.data, [lo, hi] = HEAT_DOMAIN, E = 0.035;
    let seed = 20261204;
    for (let py = 0; py < H; py++) {
      const fy = Math.min(fh - 1.001, ((py + 0.5) / H) * R * K), i0 = fy | 0, ty = fy - i0, o0 = i0 * fw, o1 = o0 + fw;
      for (let px = 0; px < W; px++) {
        const fx = Math.min(fw - 1.001, ((px + 0.5) / W) * C * K), j0 = fx | 0, tx = fx - j0, a = o0 + j0, b = o1 + j0;
        const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
        const cov = COV[a] * w00 + COV[a + 1] * w10 + COV[b] * w01 + COV[b + 1] * w11;
        seed = (seed * 1664525 + 1013904223) >>> 0;
        if (cov < SEA - E) continue;
        const v = V[a] * w00 + V[a + 1] * w10 + V[b] * w01 + V[b + 1] * w11, sh = SH[a] * w00 + SH[a + 1] * w10 + SH[b] * w01 + SH[b + 1] * w11;
        const band = v / step, fl = Math.floor(band), fr = band - fl;                 // terraces: each band is one field of color, stepping at its line
        const vq = (fl + 0.5 + (fr - 0.5) * 0.3) * step;
        const kk = sh * (0.95 + 0.07 * fr) * (1 + ((seed >>> 8) / 16777216 - 0.5) * 0.13);
        const ix = Math.max(0, Math.min(LUT_N - 1, Math.round(((vq - lo) / (hi - lo)) * (LUT_N - 1)))) * 3, q = (py * W + px) * 4;
        d[q] = Math.min(255, LUT[ix] * kk); d[q + 1] = Math.min(255, LUT[ix + 1] * kk); d[q + 2] = Math.min(255, LUT[ix + 2] * kk);
        d[q + 3] = cov >= SEA + E ? 255 : Math.round((255 * (cov - (SEA - E))) / (2 * E));
      }
    }
    cx.putImageData(img, 0, 0);
  }

  let first = o.intro !== false, lastW = 0;
  function layout() {
    const w = Math.round(plot.clientWidth), hgt = Math.round(plot.clientHeight);
    if (!w || !hgt || w === lastW) return;
    lastW = w;
    paint(w, hgt);
    const sx = w / (C * K), sy = hgt / (R * K);
    const path = lines => { let dd = ""; for (const pts of lines) { if (pts.length < 3) continue; dd += "M" + pts.map(p => `${(p[0] * sx).toFixed(1)} ${(p[1] * sy).toFixed(1)}`).join("L"); } return dd; };
    svg.setAttribute("viewBox", `0 0 ${w} ${hgt}`); svgFine.setAttribute("viewBox", `0 0 ${w} ${hgt}`);
    const kids = [], fine = [];
    for (const { L, lines } of levels) {
      const dd = path(lines); if (!dd) continue;
      const index = L % (step * 2) === 0;
      if (index) kids.push(s("path", { class: "thermal__case", d: dd }));
      (index ? kids : fine).push(s("path", { class: "thermal__line" + (index ? " is-index" : ""), d: dd }));
    }
    kids.push(s("path", { class: "thermal__coast", d: path(coast) }));
    const labels = [], spots = [];
    for (const { L, lines } of levels) {                                               // index lines carry their value, like a real map
      if (L % (step * 2) || !lines.length || lines[0].length < 46) continue;
      // walk along the line from its middle until the value sits well clear of every value already printed (nested peaks crowd)
      const pts = lines[0], clear = i => !spots.some(q => Math.hypot(q[0] - pts[i][0] * sx, q[1] - pts[i][1] * sy) < 60);
      const m = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9].map(t => Math.floor(pts.length * t)).find(clear);
      if (m === undefined) continue;                                                   // two values on neighbouring lines never touch
      const p0 = pts[Math.max(0, m - 4)], p1 = pts[Math.min(pts.length - 1, m + 4)];
      let ang = (Math.atan2((p1[1] - p0[1]) * sy, (p1[0] - p0[0]) * sx) * 180) / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
      const X = pts[m][0] * sx, Y = pts[m][1] * sy;
      spots.push([X, Y]);
      labels.push(s("text", { class: "thermal__num", transform: `translate(${(pts[m][0] * sx).toFixed(1)} ${(pts[m][1] * sy).toFixed(1)}) rotate(${ang.toFixed(1)})`, "text-anchor": "middle", dy: "0.35em" }, L));
    }
    const lab = s("g", { class: "thermal__nums" }, labels);
    kids.push(lab);
    svg.replaceChildren(...kids); svgFine.replaceChildren(...fine);
    if (first) { first = false; intro(lab); }
  }

  // entrance: the color prints across, the coast and index lines follow it, then the fine lines, then the marker lands.
  // Each layer is a curtain: the outer box slides in from the edge while its content slides the opposite way by the same
  // amount, so the content stays still and is uncovered. Transforms only, so the compositor does all of it.
  function intro(lab) {
    if (motion.reduced) return;
    el.classList.add("is-arriving");
    const from = T ? ["translateY(-100%)", "translateY(100%)"] : ["translateX(-100%)", "translateX(100%)"];
    const curtain = (outer, inner, delay, duration) => {
      const opts = { duration, delay, easing: "cubic-bezier(0.65, 0, 0.2, 1)" };
      animate(outer, [{ transform: from[0] }, { transform: "none" }], opts);
      animate(inner, [{ transform: from[1] }, { transform: "none" }], opts);
    };
    curtain(landCurtain, land, 80, 1050);
    curtain(lineCurtain, svg, 300, 1150);
    curtain(fineCurtain, svgFine, 520, 1250);
    animate(lab, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 1500, easing: "ease" });
    for (const g of plot.querySelectorAll(".thermal__gap")) animate(g, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 1500, easing: "ease" });
    if (mark) animate(mark, [{ opacity: 0, transform: "scale(0.4)" }, { opacity: 1, transform: "scale(1)" }], { duration: 520, delay: 2050, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" });
    setTimeout(() => el.classList.remove("is-arriving"), 2300);
  }

  // readout under the pointer or the arrow keys
  let cur = null;
  function select(r, c, clientX, clientY) {
    r = Math.max(0, Math.min(o.grid.length - 1, r)); c = Math.max(0, Math.min(o.grid[0].length - 1, c));
    cur = { r, c };
    const p = toView(r, c), v = o.grid[r][c], dsc = o.describe ? o.describe(r, c, has(v) ? v : null) : { title: has(v) ? String(v) : "No reading", line: "", say: "" };
    cursor.hidden = false; cursor.style.left = `${(p.x / C) * 100}%`; cursor.style.top = `${(p.y / R) * 100}%`;
    if (clientX === undefined) { const b = cursor.getBoundingClientRect(); clientX = b.left + b.width / 2; clientY = b.top; }
    tip.show([h("b", {}, dsc.title), h("br"), dsc.line], clientX, clientY);
    live.textContent = dsc.say || `${dsc.line}: ${dsc.title}.`;
  }
  const clear = () => { cursor.hidden = true; tip.hide(); };
  const at = e => { const b = hit.getBoundingClientRect(), d = toData(Math.floor(((e.clientY - b.top) / b.height) * R), Math.floor(((e.clientX - b.left) / b.width) * C)); select(d.r, d.c, e.clientX, e.clientY); };
  hit.addEventListener("pointermove", at);
  hit.addEventListener("pointerdown", at);
  hit.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") clear(); });
  hit.addEventListener("blur", clear);
  hit.addEventListener("pointercancel", clear);                                     // a touch that turns into a scroll
  const onScroll = () => { if (!cursor.hidden && !hit.contains(document.activeElement)) clear(); };
  window.addEventListener("scroll", onScroll, { passive: true });
  hit.addEventListener("keydown", e => {
    const mv = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (e.key === "Escape") return clear();
    if (!mv) return;
    e.preventDefault();
    const start = cur || (o.mark ? { r: o.mark.r, c: o.mark.c } : { r: 0, c: 0 }), p = toView(start.r, start.c);
    const d = toData(p.y + (cur ? mv[0] : 0), p.x + (cur ? mv[1] : 0));
    select(d.r, d.c);
  });

  const ro = new ResizeObserver(layout); ro.observe(plot);
  const io = "IntersectionObserver" in window ? new IntersectionObserver(es => { for (const e of es) el.classList.toggle("is-resting", !e.isIntersecting); }) : null;
  if (io) io.observe(el);
  let timer = 0;
  if (o.select) timer = setTimeout(() => select(o.select.r, o.select.c), motion.reduced ? 60 : 2400);
  return { el, select, destroy() { ro.disconnect(); if (io) io.disconnect(); clearTimeout(timer); window.removeEventListener("scroll", onScroll); tip.hide(); } };
}
