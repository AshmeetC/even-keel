// THERMAL MAP: a grid of readings (rows = days, columns = hours) as a lit heat field with true contour lines.
// The grid is smoothed into a continuous field (a Gaussian average of the readings that exist), colored with the heat ramp,
// shaded like terrain, and crossed by contour lines found by marching squares. Where there are no readings the field
// fades into the night instead of inventing any. The pointer and the arrow keys read back the real, unsmoothed cell.
import { h } from "./dom.js";
import { fmt } from "./format.js";
import { heatAt, heatRGB, HEAT_DOMAIN } from "./heat.js";
import { contourSegments } from "./contour.js";
import { motion, animate, run } from "./motion.js";
import { tip } from "./tooltip.js";

const K = 8;                 // field nodes per grid cell
const SIGMA = 0.54;          // smoothing radius, in cells
const COVER = 0.22;          // contour lines stop where less than this share of the neighborhood has readings
const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** rows[r][c] (number | null) -> {fw, fh, V (value), Cov (0..1 share of neighborhood with readings), S (shade)} on a (C*K+1) x (R*K+1) lattice */
function buildField(rows) {
  const R = rows.length, C = rows[0].length, fw = C * K + 1, fh = R * K + 1, rad = Math.ceil(SIGMA * 3);
  const g = d => Math.exp(-(d * d) / (2 * SIGMA * SIGMA));
  const A = new Float32Array(R * fw), B = new Float32Array(R * fw), WX = new Float32Array(fw);
  for (let j = 0; j < fw; j++) {
    const x = j / K;
    for (let c = Math.max(0, Math.floor(x - 0.5 - rad)); c <= Math.min(C - 1, Math.ceil(x - 0.5 + rad)); c++) {
      const w = g(x - (c + 0.5)); WX[j] += w;
      for (let r = 0; r < R; r++) { const v = rows[r][c]; if (has(v)) { A[r * fw + j] += w * v; B[r * fw + j] += w; } }
    }
  }
  const V = new Float32Array(fw * fh), Cov = new Float32Array(fw * fh), S = new Float32Array(fw * fh);
  for (let i = 0; i < fh; i++) {
    const y = i / K, r0 = Math.max(0, Math.floor(y - 0.5 - rad)), r1 = Math.min(R - 1, Math.ceil(y - 0.5 + rad)), ws = [];
    let wy = 0;
    for (let r = r0; r <= r1; r++) { const w = g(y - (r + 0.5)); ws.push(w); wy += w; }
    for (let j = 0; j < fw; j++) {
      let num = 0, den = 0;
      for (let r = r0; r <= r1; r++) { const w = ws[r - r0]; num += w * A[r * fw + j]; den += w * B[r * fw + j]; }
      V[i * fw + j] = den > 1e-6 ? num / den : 0;
      Cov[i * fw + j] = den / (WX[j] * wy);
    }
  }
  const LX = -0.55, LY = -0.68, LZ = 0.48, SL = 0.42;      // light from the upper left
  for (let i = 0; i < fh; i++) for (let j = 0; j < fw; j++) {
    const o = i * fw + j, at = (ii, jj) => { const q = Math.max(0, Math.min(fh - 1, ii)) * fw + Math.max(0, Math.min(fw - 1, jj)); return Cov[q] > 0.03 ? V[q] : V[o]; };
    if (Cov[o] <= 0.03) { S[o] = LZ; continue; }
    const nx = -(at(i, j + 1) - at(i, j - 1)) * SL, ny = -(at(i + 1, j) - at(i - 1, j)) * SL;
    S[o] = (nx * LX + ny * LY + LZ) / Math.hypot(nx, ny, 1);
  }
  return { R, C, fw, fh, V, Cov, S };
}

/** join marching-squares segments into polylines so each contour can be drawn as one stroke */
function chain(segs) {
  const key = (x, y) => Math.round(x * 64) * 100003 + Math.round(y * 64), ends = new Map();
  segs.forEach((sg, i) => { for (const e of [0, 2]) { const k = key(sg[e], sg[e + 1]); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); } });
  const used = new Uint8Array(segs.length), lines = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const head = [[segs[i][0], segs[i][1]]], tail = [[segs[i][2], segs[i][3]]];
    for (const list of [tail, head]) for (;;) {
      const p = list[list.length - 1], k = key(p[0], p[1]), n = (ends.get(k) || []).find(q => !used[q]);
      if (n === undefined) break;
      used[n] = 1;
      const sg = segs[n];
      list.push(key(sg[0], sg[1]) === k ? [sg[2], sg[3]] : [sg[0], sg[1]]);
    }
    lines.push(head.reverse().concat(tail));
  }
  return lines;
}

function buildContours(f, step) {
  const { fw, fh, V, Cov } = f, grid = [];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < fh; i++) {
    const row = new Array(fw);
    for (let j = 0; j < fw; j++) { const o = i * fw + j; if (Cov[o] >= COVER) { row[j] = V[o]; if (V[o] < lo) lo = V[o]; if (V[o] > hi) hi = V[o]; } else row[j] = null; }
    grid.push(row);
  }
  const out = [];
  if (lo === Infinity) return out;
  for (let L = Math.ceil(lo / step) * step; L <= hi; L += step) {
    const lines = chain(contourSegments(grid, L)).filter(p => p.length > 4);
    if (lines.length) out.push({ level: L, lines });
  }
  return out;
}

function paintHeat(cv, f, step) {
  const W = cv.width, H = cv.height, ctx = cv.getContext("2d"), img = ctx.createImageData(W, H), d = img.data;
  const { fw, fh, V, Cov, S } = f, sx = (fw - 1) / W, sy = (fh - 1) / H, N = 512, lut = new Uint8Array(N * 3);
  for (let i = 0; i < N; i++) { const c = heatAt(i / (N - 1)); lut[i * 3] = c[0]; lut[i * 3 + 1] = c[1]; lut[i * 3 + 2] = c[2]; }
  const lo = HEAT_DOMAIN[0], span = HEAT_DOMAIN[1] - HEAT_DOMAIN[0];
  for (let py = 0; py < H; py++) {
    const gy = (py + 0.5) * sy, i0 = Math.min(fh - 2, gy | 0), fy = gy - i0;
    for (let px = 0; px < W; px++) {
      const gx = (px + 0.5) * sx, j0 = Math.min(fw - 2, gx | 0), fx = gx - j0, o = i0 * fw + j0;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const c00 = Cov[o] * w00, c10 = Cov[o + 1] * w10, c01 = Cov[o + fw] * w01, c11 = Cov[o + fw + 1] * w11, cov = c00 + c10 + c01 + c11;
      if (cov < 0.03) continue;
      const v = (V[o] * c00 + V[o + 1] * c10 + V[o + fw] * c01 + V[o + fw + 1] * c11) / cov;
      const sh = S[o] * w00 + S[o + 1] * w10 + S[o + fw] * w01 + S[o + fw + 1] * w11;
      const t = v / step, terrace = 0.76 + 0.24 * (t - Math.floor(t));          // each band brightens toward its upper contour
      const m = terrace * Math.min(1.5, Math.max(0.62, 1 + 1.05 * (sh - 0.48)));   // shade, never to black
      const q = (Math.min(N - 1, Math.max(0, ((v - lo) / span) * (N - 1))) | 0) * 3, p = (py * W + px) * 4;
      d[p] = Math.min(255, lut[q] * m); d[p + 1] = Math.min(255, lut[q + 1] * m); d[p + 2] = Math.min(255, lut[q + 2] * m);
      d[p + 3] = 255 * smooth(0.1, 0.36, cov);
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * thermalMap({
 *   rows,            // rows[r][c]: number | null. One row per day, one column per hour.
 *   days,            // ["2026-11-19", ...] one per row
 *   step: 5,         // contour interval, in the unit of the readings
 *   unit: "bpm",
 *   latest,          // {r, x, value} | null: where the newest reading sits (x is a fractional column)
 *   select,          // {r, c} | null: a cell to open the readout on once the map has drawn
 * }) -> {el, destroy(), select(r, c)}
 */
export function thermalMap({ rows, days, step = 5, unit = "bpm", latest = null, select: preselect = null }) {
  const R = rows.length, C = rows[0] ? rows[0].length : 0;
  const el = h("div", { class: "thermal", style: { "--rows": R, "--cols": C } });
  if (R < 2 || !rows.some(row => row.some(has))) {
    el.append(h("p", { class: "thermal__none" }, "Not enough readings yet to draw the map. Sync the band to fill it in."));
    return { el, destroy() {}, select() {} };
  }
  const field = buildField(rows), levels = buildContours(field, step);
  const bloom = h("canvas", { class: "thermal__bloom", "aria-hidden": "true" }), heatCv = h("canvas", { class: "thermal__heat", "aria-hidden": "true" });
  const glow = h("canvas", { class: "thermal__glow", "aria-hidden": "true" }), linesCv = h("canvas", { class: "thermal__lines", "aria-hidden": "true" });
  const crossH = h("i", { class: "thermal__cross thermal__cross--h" }), crossV = h("i", { class: "thermal__cross thermal__cross--v" }), pin = h("i", { class: "thermal__pin" });
  const live = h("p", { class: "sr-only", "aria-live": "polite" });
  const hit = h("div", { class: "thermal__hit", tabindex: "0", role: "group", "aria-label": `Heart rate by day and hour. Arrow keys move through the hours; the reading is announced.` });
  const labels = h("div", { "aria-hidden": "true" });
  const plot = h("div", { class: "thermal__plot" }, h("div", { class: "thermal__void" }), bloom, heatCv, glow, linesCv, h("div", { class: "thermal__sweep" }), h("div", { class: "thermal__grain" }), h("div", { class: "thermal__shade" }), labels, crossH, crossV, pin);
  if (latest) plot.append(h("div", { class: "thermal__now", style: { left: `${(latest.x / C) * 100}%`, top: `${((latest.r + 0.5) / R) * 100}%` } }, h("b"), h("b"), h("b"), h("i"), h("span", {}, "latest")));
  plot.append(hit);
  const axis = h("div", { class: "thermal__axis", "aria-hidden": "true" }, [0, 6, 12, 18].filter(x => x < C).map(hr => h("span", { style: { left: `${(hr / C) * 100}%` } }, fmt.hourOfDay(hr))));
  el.append(plot, axis, live);

  // day labels down the right edge; a note on every run of days with nothing at all
  days.forEach((d, r) => labels.append(h("span", { class: "thermal__lab thermal__lab--day", style: { top: `${((r + 0.5) / R) * 100}%` } }, fmt.dayShort(d))));
  for (let r = 0; r < R; r++) {
    if (rows[r].some(has)) continue;
    let e = r; while (e + 1 < R && !rows[e + 1].some(has)) e++;
    labels.append(h("span", { class: "thermal__lab thermal__lab--gap", style: { top: `${((r + e + 1) / 2 / R) * 100}%` } }, e > r ? `no readings ${fmt.dayShort(days[r])} to ${fmt.dayShort(days[e])}` : `no readings ${fmt.dayShort(days[r])}`));
    r = e;
  }

  let paths = [], stopDraw = () => {}, drawn = false, W = 0, H = 0;
  const major = L => Math.round(L / step) % 2 === 0;
  function layout() {
    const w = plot.clientWidth, hh = plot.clientHeight;
    if (!w || !hh || (w === W && hh === H)) return;
    W = w; H = hh;
    const dpr = Math.min(2, window.devicePixelRatio || 1), cap = Math.min(1, Math.sqrt(1.5e6 / (W * H * dpr * dpr)));
    heatCv.width = Math.round(W * dpr * cap); heatCv.height = Math.round(H * dpr * cap);
    paintHeat(heatCv, field, step);
    for (const cv of [bloom, glow]) { cv.width = Math.round(W / 4); cv.height = Math.round(H / 4); cv.getContext("2d").drawImage(heatCv, 0, 0, cv.width, cv.height); }
    linesCv.width = Math.round(W * dpr); linesCv.height = Math.round(H * dpr);
    const kx = W / (field.fw - 1), ky = H / (field.fh - 1), n = Math.max(1, levels.length - 1);
    paths = [];
    for (const lab of labels.querySelectorAll(".thermal__lab--level")) lab.remove();
    levels.forEach(({ level, lines }, li) => {
      const [r, g, b] = heatRGB(level).map(c => Math.round(c + (255 - c) * 0.62)), big = major(level);
      let longest = null;
      for (const pts of lines) {
        const p = new Path2D(), X = i => pts[i][0] * kx, Y = i => pts[i][1] * ky;
        let len = 0;
        p.moveTo(X(0), Y(0));
        for (let i = 1; i < pts.length - 1; i++) p.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2);
        p.lineTo(X(pts.length - 1), Y(pts.length - 1));
        for (let i = 1; i < pts.length; i++) len += Math.hypot(X(i) - X(i - 1), Y(i) - Y(i - 1));
        const ln = { path: p, len, color: `rgba(${r},${g},${b},${big ? 0.85 : 0.42})`, width: big ? 1.6 : 1, delay: 320 + (li / n) * 900, dur: 800 + Math.min(900, len * 0.9), mid: [X(pts.length >> 1), Y(pts.length >> 1)] };
        paths.push(ln);
        if (big && (!longest || len > longest.len)) longest = ln;
      }
      if (longest && longest.len > 220) labels.append(h("span", { class: "thermal__lab thermal__lab--level", style: { left: `${Math.min(96, Math.max(4, (longest.mid[0] / W) * 100))}%`, top: `${Math.min(95, Math.max(5, (longest.mid[1] / H) * 100))}%` } }, level));
    });
    const ctx = linesCv.getContext("2d"), total = Math.max(0, ...paths.map(p => p.delay + p.dur));
    const frame = ms => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H); ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const ln of paths) {
        const q = ms === Infinity ? 1 : (ms - ln.delay) / ln.dur;
        if (q <= 0) continue;
        const e = q >= 1 ? 1 : 1 - Math.pow(1 - q, 3);
        ctx.setLineDash(e < 1 ? [ln.len * e, ln.len + 8] : []);
        ctx.strokeStyle = ln.color; ctx.lineWidth = ln.width; ctx.stroke(ln.path);
      }
    };
    stopDraw();
    if (drawn || motion.reduced) frame(Infinity); else { drawn = true; stopDraw = run(frame, total); }
  }
  const ro = new ResizeObserver(layout);
  ro.observe(plot);
  queueMicrotask(layout);

  // entrance: the heat spreads out from the newest reading; the lines then draw themselves over it
  const ox = latest ? `${(latest.x / C) * 100}%` : "50%", oy = latest ? `${((latest.r + 0.5) / R) * 100}%` : "50%";
  animate(heatCv, [{ clipPath: `circle(0% at ${ox} ${oy})` }, { clipPath: `circle(150% at ${ox} ${oy})` }], { duration: 1500, easing: "cubic-bezier(0.3, 0.7, 0.2, 1)" });
  animate(glow, [{ opacity: 0 }, { opacity: 0.18 }], { duration: 1200, delay: 500, easing: "ease" });
  animate(bloom, [{ opacity: 0, transform: "scale(0.9)" }, { opacity: 0.7, transform: "scale(1.04)" }], { duration: 1600, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });

  // depth: the lines and the glow drift a little against the field as the pointer moves (fine pointers only)
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
  let raf = 0;
  const drift = () => {
    ptr.x += (ptr.tx - ptr.x) * 0.1; ptr.y += (ptr.ty - ptr.y) * 0.1;
    linesCv.style.transform = `translate3d(${(ptr.x * -5).toFixed(2)}px, ${(ptr.y * -4).toFixed(2)}px, 0)`;
    glow.style.transform = `translate3d(${(ptr.x * 9).toFixed(2)}px, ${(ptr.y * 7).toFixed(2)}px, 0)`;
    raf = Math.abs(ptr.tx - ptr.x) + Math.abs(ptr.ty - ptr.y) > 0.002 ? requestAnimationFrame(drift) : 0;
  };
  const nudge = (x, y) => { if (!finePointer || motion.reduced) return; ptr.tx = x; ptr.ty = y; if (!raf) raf = requestAnimationFrame(drift); };

  // the reading under the pointer or the arrow keys: always the real cell, never the smoothed field
  let cur = null;
  function select(r, c, clientX, clientY) {
    r = Math.max(0, Math.min(R - 1, r)); c = Math.max(0, Math.min(C - 1, c));
    cur = { r, c };
    const v = rows[r][c], b = plot.getBoundingClientRect(), x = ((c + 0.5) / C) * b.width, y = ((r + 0.5) / R) * b.height;
    el.classList.add("is-probing");
    crossH.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`; crossV.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
    pin.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    const what = has(v) ? `${fmt.num(v)} ${unit}` : "No reading";
    if (clientX === undefined) { clientX = b.left + x; clientY = b.top + y - 12; }
    tip.show([h("b", {}, what), h("br"), `${fmt.day(days[r])}, ${fmt.hourOfDay(c)} to ${fmt.hourOfDay(c + 1)}`], clientX, clientY);
    live.textContent = `${fmt.day(days[r])}, ${fmt.hourOfDay(c)}: ${has(v) ? `${fmt.num(v)} beats a minute` : "no reading"}.`;
  }
  const clear = () => { el.classList.remove("is-probing"); tip.hide(); nudge(0, 0); };
  const at = e => { const b = hit.getBoundingClientRect(); return [Math.floor(((e.clientY - b.top) / b.height) * R), Math.floor(((e.clientX - b.left) / b.width) * C), b]; };
  hit.addEventListener("pointermove", e => { const [r, c, b] = at(e); select(r, c, e.clientX, e.clientY); nudge(((e.clientX - b.left) / b.width - 0.5) * 2, ((e.clientY - b.top) / b.height - 0.5) * 2); });
  hit.addEventListener("pointerdown", e => { const [r, c] = at(e); select(r, c, e.clientX, e.clientY); });
  hit.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") clear(); });
  hit.addEventListener("blur", clear);
  hit.addEventListener("keydown", e => {
    const mv = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (e.key === "Escape") return clear();
    if (!mv) return;
    e.preventDefault();
    const from = cur || (latest ? { r: latest.r, c: Math.floor(latest.x) } : { r: 0, c: 0 });
    select(from.r + (cur ? mv[0] : 0), from.c + (cur ? mv[1] : 0));
  });
  let pre = 0;
  if (preselect) pre = setTimeout(() => select(preselect.r, preselect.c), motion.reduced ? 60 : 2300);

  return { el, select, destroy() { ro.disconnect(); stopDraw(); cancelAnimationFrame(raf); clearTimeout(pre); tip.hide(); } };
}
