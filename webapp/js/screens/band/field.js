// YOUR BAND: the rhythm field for a dropped file. The verdict rule is the Rhythm screen's, word for word
// (js/screens/rhythm.js analyse(): two readings above the line inside WINDOW_H hours, and only that, makes
// "worth a second look"). It is copied here because rhythm.js exports only its screen.
import { h, s } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";
import { wipe } from "../../ui/motion.js";
import { tip } from "../../ui/tooltip.js";

const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const HOUR = 3600000;
export const WINDOW_H = 3;      // the app's own rule of thumb (as on Rhythm). Not a tested number, and the screen says so.
const GAP_H = 6;                // a silence this long is drawn as a break in the field, never bridged
const CREAM = "#FBF5E6";
export const span = hours => (hours < 1 ? `${fmt.num(hours * 60)} minutes` : hours < 100 ? `${fmt.num(hours, hours < 10 ? 1 : 0)} hours` : `${fmt.num(hours / 24, 1)} days`);
const dayTime = ms => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** The Rhythm screen's count, from a result's readings and thresholds. */
export function analyse(out) {
  const r = out.readings || {}, t = r.t_ms || [], sc = r.rhythm_learned || [], th = out.thresholds || {};
  const thr = has(th.rhythm_learned) ? th.rhythm_learned : null;
  const m = /in\s+([\d,]+)/.exec(String(th.rhythm_budget || ""));
  const budgetN = m ? Number(m[1].replace(/,/g, "")) : null;
  const scored = [], crossed = [];
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < t.length; i++) {
    const v = sc[i];
    if (!has(v) || !has(t[i])) continue;
    scored.push(i);
    if (v < min) min = v;
    if (v > max) max = v;
    if (thr !== null && v > thr) crossed.push(i);
  }
  let closest = null;
  for (let k = 1; k < crossed.length; k++) {
    const hours = (t[crossed[k]] - t[crossed[k - 1]]) / HOUR;
    if (!closest || hours < closest.hours) closest = { a: crossed[k - 1], b: crossed[k], hours };
  }
  return { thr, budgetN, scored, crossed, crossedSet: new Set(crossed), min, max,
    expected: budgetN ? scored.length / budgetN : null, closest, persistent: !!closest && closest.hours <= WINDOW_H };
}

/** field(out, A, off) -> figure: every scored reading against the line. The block's top edge is the line. */
export function field(out, A, off) {
  const r = out.readings, T = r.t_ms, S = r.rhythm_learned, thr = A.thr;
  const box = h("div", { class: "bd-field__box" });
  const read = h("p", { class: "small bd-field__read", "aria-live": "polite" }, "Point at a mark, or focus the field and use the arrow keys, to read any reading.");
  const segs = [];
  for (const i of A.scored) {
    const last = segs[segs.length - 1];
    if (last && T[i] - last.t1 <= GAP_H * HOUR) last.t1 = T[i];
    else segs.push({ t0: T[i], t1: T[i], gap: last ? (T[i] - last.t1) / HOUR : 0 });
  }
  const segOf = new Int32Array(T.length);
  { let k = 0; for (const i of A.scored) { while (k < segs.length - 1 && T[i] > segs[k].t1) k++; segOf[i] = k; } }
  const describe = i => `${fmt.stamp(T[i])}${has(r.hr[i]) ? `, ${fmt.num(r.hr[i])} bpm` : ""}. Score ${fmt.num(S[i], 2)}, ${S[i] > thr ? "above" : "below"} the line.`;
  let played = false, cur = -1, px, py, cursor;

  const draw = W => {
    const phone = W < 640, ax = phone ? 30 : 44, shadow = 7, bw = phone ? 14 : 30, plotW = W - ax - shadow;
    const skyH = A.crossed.length ? (phone ? 96 : 84) : 34, blockH = phone ? 280 : 360, H = skyH + blockH, axisH = 30;
    const minW = phone ? 10 : 22, avail = plotW - bw * (segs.length - 1), durs = segs.map(sg => Math.max(sg.t1 - sg.t0, HOUR));
    const tot = durs.reduce((a, b) => a + b, 0), raw = durs.map(d => (avail * d) / tot), short = raw.filter(w => w < minW).length;
    const free = avail - short * minW, big = durs.reduce((a, d, k) => a + (raw[k] < minW ? 0 : d), 0);
    let x0 = 0;
    segs.forEach((sg, k) => { sg.w = raw[k] < minW ? minW : (free * durs[k]) / (big || 1); sg.x0 = x0; x0 += sg.w + bw; });
    let k = blockH / (thr - (A.min - 0.45));
    if (A.max > thr && (A.max - thr) * k > skyH - 30) k = (skyH - 30) / (A.max - thr);
    const y = v => skyH - (v - thr) * k, lo = thr - blockH / k;
    px = new Float32Array(T.length); py = new Float32Array(T.length);
    for (const i of A.scored) { const sg = segs[segOf[i]]; px[i] = sg.x0 + (sg.t1 === sg.t0 ? sg.w / 2 : ((T[i] - sg.t0) / (sg.t1 - sg.t0)) * sg.w); py[i] = y(S[i]); }

    const uid = "bdf" + Math.random().toString(36).slice(2, 7);
    const svg = s("svg", { class: "bd-field__svg", width: W, height: H + axisH, viewBox: `0 0 ${W} ${H + axisH}`, "aria-hidden": "true" },
      s("defs", {}, s("pattern", { id: uid, width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
        s("rect", { width: 7, height: 7, fill: "var(--paper-lo)" }), s("line", { x1: 0, y1: 0, x2: 0, y2: 7, stroke: "var(--ink)", "stroke-width": 1.5, opacity: 0.34 }))),
      s("rect", { x: ax + shadow, y: skyH + shadow, width: plotW, height: blockH, fill: "var(--ink)" }),
      s("rect", { class: "bd-field__water", x: ax, y: skyH, width: plotW, height: blockH }));
    segs.forEach((sg, kk) => {
      if (!kk) return;
      const bx = ax + sg.x0 - bw;
      svg.append(s("rect", { x: bx, y: skyH, width: bw, height: blockH, fill: `url(#${uid})` }),
        s("line", { class: "bd-field__cut", x1: bx, x2: bx, y1: skyH, y2: skyH + blockH }), s("line", { class: "bd-field__cut", x1: bx + bw, x2: bx + bw, y1: skyH, y2: skyH + blockH }));
      if (bw >= 26) svg.append(s("text", { class: "bd-field__gap", transform: `translate(${bx + bw / 2 + 4} ${skyH + blockH / 2}) rotate(-90)`, "text-anchor": "middle" }, `no readings, ${span(sg.gap)}`));
    });
    // the side axis in words, not numbers, as on the Rhythm screen: up is more scattered, down is steadier
    const axX = ax - (phone ? 9 : 14);
    svg.append(
      s("text", { class: "chart__tick bd-field__axisword", transform: `translate(${axX} ${skyH + 8}) rotate(-90)`, "text-anchor": "end" }, blockH < 230 ? "scattered ↑" : "more scattered ↑"),
      s("text", { class: "chart__tick bd-field__axisword", transform: `translate(${axX} ${skyH + blockH - 8}) rotate(-90)`, "text-anchor": "start" }, "↓ steadier"));
    let lastLabel = -Infinity;
    segs.forEach(sg => {
      const d = new Date(sg.t0); d.setHours(24, 0, 0, 0);
      const ticks = [];
      for (; d.getTime() <= sg.t1; d.setDate(d.getDate() + 1)) ticks.push(d.getTime());
      if (!ticks.length) ticks.push(sg.t0);
      for (const ms of ticks) {
        const xx = ax + sg.x0 + (sg.t1 === sg.t0 ? sg.w / 2 : ((ms - sg.t0) / (sg.t1 - sg.t0)) * sg.w);
        svg.append(s("line", { class: "bd-field__tick", x1: xx, x2: xx, y1: H, y2: H + 7 }));
        if (xx - lastLabel >= (phone ? 50 : 70) && xx < ax + plotW - 20) { lastLabel = xx; svg.append(s("text", { class: "chart__tick", x: xx, y: H + 23, "text-anchor": "middle" }, fmt.dateOf(ms))); }
      }
    });
    svg.append(s("rect", { class: "bd-field__frame", x: ax, y: skyH, width: plotW, height: blockH }),
      s("line", { class: "bd-field__line", x1: 0, x2: ax + plotW + shadow, y1: skyH, y2: skyH }));

    // the marks: one kind of ring for every reading, because a file alone does not say asleep or awake
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cv = h("canvas", { class: "bd-field__dots", width: Math.round(plotW * dpr), height: Math.round(H * dpr), "aria-hidden": "true", style: { left: `${ax}px`, width: `${plotW}px`, height: `${H}px` } });
    const g = cv.getContext("2d");
    g.scale(dpr, dpr); g.strokeStyle = CREAM; g.lineWidth = phone ? 1.3 : 1.7;
    const rw = phone ? 2.4 : 3.2;
    for (const i of A.scored) if (!A.crossedSet.has(i)) { g.beginPath(); g.arc(px[i], py[i], rw, 0, 6.2832); g.stroke(); }

    cursor = h("i", { class: "bd-field__cursor", hidden: true });
    const layer = h("div", { class: "bd-field__layer" + (played ? "" : " is-arriving"), tabindex: "0", role: "group", style: { left: `${ax}px`, width: `${plotW}px`, height: `${H}px` },
      "aria-label": `Field of ${fmt.int(A.scored.length)} readings against the line, ${fmt.plural(A.crossed.length, "reading")} above it. Left and right arrows step through readings.` },
      h("p", { class: "bd-field__label", style: { bottom: `${blockH + 8}px` } }, h("b", {}, "The line"), A.budgetN ? ` 1 reading in ${fmt.int(A.budgetN)} from band wearers the model never saw lands above it.` : ""),
      cursor);
    const tagW = phone ? 70 : 140, rights = [-Infinity, -Infinity];
    A.crossed.forEach((i, kk) => {
      const left = Math.max(0, Math.min(plotW - tagW, px[i] - tagW / 2)), lvl = left > rights[0] + 6 ? 0 : 1;
      rights[lvl] = left + tagW;
      const top = lvl * 32;
      layer.append(h("i", { class: "bd-flag__stem", style: { left: `${px[i]}px`, top: `${top + 28}px`, height: `${Math.max(0, py[i] - top - 28)}px`, "--i": kk } }),
        h("i", { class: "bd-flag__dot", style: { left: `${px[i]}px`, top: `${py[i]}px`, "--i": kk } }),
        h("span", { class: "bd-flag", style: { left: `${left}px`, top: `${top}px`, width: `${tagW}px`, "--i": kk } }, phone ? fmt.dateOf(T[i]) : dayTime(T[i])));
    });
    const point = i => { cursor.hidden = false; cursor.style.transform = `translate(${px[i].toFixed(1)}px, ${py[i].toFixed(1)}px)`; read.textContent = describe(i); };
    const nearest = e => {
      const b = layer.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top;
      let best = -1, bd = (e.pointerType === "mouse" ? 22 : 30) ** 2;
      for (const i of A.scored) { const dx = px[i] - mx, dy = py[i] - my, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
      return best;
    };
    layer.addEventListener("pointermove", e => {
      const i = nearest(e);
      if (i < 0) return tip.hide();
      cur = A.scored.indexOf(i); point(i);
      tip.show([h("b", {}, fmt.num(S[i], 2)), h("div", {}, `${S[i] > thr ? "above" : "below"} the line (${fmt.num(thr, 2)})`), h("div", {}, dayTime(T[i]))], e.clientX, e.clientY);
    });
    const clear = () => { tip.hide(); cursor.hidden = true; };
    layer.addEventListener("pointerleave", clear);
    layer.addEventListener("pointercancel", clear);     // a finger that starts a scroll on the field must not leave the readout stuck
    layer.addEventListener("keydown", e => {
      const N = A.scored.length;
      let nxt = cur;
      if (e.key === "ArrowRight") nxt = Math.min(N - 1, cur + 1);
      else if (e.key === "ArrowLeft") nxt = cur < 0 ? N - 1 : Math.max(0, cur - 1);
      else if (e.key === "Home") nxt = 0;
      else if (e.key === "End") nxt = N - 1;
      else if (e.key === "Escape") { cursor.hidden = true; return; }
      else return;
      e.preventDefault(); cur = nxt; point(A.scored[cur]);
    });
    if (!played) { played = true; wipe(cv, { duration: 1050 }); const tm = setTimeout(() => layer.classList.remove("is-arriving"), 2400); off.push(() => clearTimeout(tm)); }
    return h("div", { class: "bd-field__stage", style: { height: `${H + axisH}px` } }, svg, cv, layer);
  };
  let lastW = -1;
  const run = () => { const W = Math.round(box.clientWidth); if (!W || W === lastW) return; lastW = W; tip.hide(); box.replaceChildren(draw(W)); };
  const ro = new ResizeObserver(run);
  ro.observe(box);
  const onScroll = () => { if (cursor && !cursor.hidden) { tip.hide(); cursor.hidden = true; } };
  window.addEventListener("scroll", onScroll, { passive: true });
  off.push(() => { ro.disconnect(); tip.hide(); window.removeEventListener("scroll", onScroll); });

  const table = h("ul", { class: "sr-only" }, A.crossed.map(i => h("li", {}, `Above the line: ${describe(i)}`)));
  return h("figure", { class: "bd-field" }, box,
    h("figcaption", { class: "bd-field__foot" }, read,
      h("p", { class: "micro" }, "Up the side: how uneven the gaps between beats looked to the model. Along the bottom: time, with pauses between recordings left out. Every reading is the same ring, because an export file alone doesn't say when you slept.")), table);
}
