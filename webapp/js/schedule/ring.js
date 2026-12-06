// The 24-hour clock ring: every night an arc from asleep to awake (oldest inside, newest outside), its color the band's
// resting heart rate that night, a paper dot where the heart rate read lowest, the usual window as a yellow wedge and
// the proposed window as a red arc around the outside. Midnight at the top, noon at the bottom.
import { s } from "../ui/dom.js";
import { heat } from "../ui/heat.js";
import { has } from "../screens/nights/model.js";

const TAU = Math.PI * 2;
const ang = h => ((((h % 24) + 24) % 24) / 24) * TAU - Math.PI / 2;
const pt = (cx, cy, r, h) => [cx + r * Math.cos(ang(h)), cy + r * Math.sin(ang(h))];
const f = v => v.toFixed(1);

/** arc path along radius r from clock hour a to b (clockwise; b may run past a by up to 24 h) */
export function arc(cx, cy, r, a, b) {
  const span = Math.max(0.01, Math.min(23.99, b - a));
  const [x1, y1] = pt(cx, cy, r, a), [x2, y2] = pt(cx, cy, r, a + span);
  return `M${f(x1)} ${f(y1)}A${f(r)} ${f(r)} 0 ${span > 12 ? 1 : 0} 1 ${f(x2)} ${f(y2)}`;
}
/** a ring sector between radii r0 and r1, from hour a to b */
function sector(cx, cy, r0, r1, a, b) {
  const span = Math.max(0.01, Math.min(23.99, b - a)), large = span > 12 ? 1 : 0;
  const [ax, ay] = pt(cx, cy, r1, a), [bx, by] = pt(cx, cy, r1, a + span), [cx2, cy2] = pt(cx, cy, r0, a + span), [dx, dy] = pt(cx, cy, r0, a);
  return `M${f(ax)} ${f(ay)}A${f(r1)} ${f(r1)} 0 ${large} 1 ${f(bx)} ${f(by)}L${f(cx2)} ${f(cy2)}A${f(r0)} ${f(r0)} 0 ${large} 0 ${f(dx)} ${f(dy)}Z`;
}

/**
 * ring(width, {rows, low, usual: {bed, wake}, proposed: {bed, wake} | null, centre: [big, small], onPick(i)})
 * -> <svg>. rows: nightRows(); low: lowPoints().nights (same order).
 */
export function ring(width, { rows, low, usual, proposed, centre, onPick }) {
  const size = Math.min(width, 620), cx = size / 2, cy = size / 2;
  const phone = size < 460;
  const rLabel = size / 2 - (phone ? 10 : 14);
  const rTick = rLabel - (phone ? 34 : 44);   // room for "6 AM" beside the rim
  const rProp = rTick - (phone ? 16 : 22);
  const rOut = rProp - (phone ? 14 : 20), rIn = size * (phone ? 0.2 : 0.2);
  const n = rows.length, gap = (rOut - rIn) / Math.max(1, n), sw = Math.max(3, Math.min(18, gap * 0.7));
  const svg = s("svg", { class: "sc-ring__svg", viewBox: `0 0 ${size} ${size}`, width: size, height: size, role: "img",
    "aria-label": `A 24-hour clock with ${n} nights drawn as arcs from falling asleep to waking, oldest nearest the middle.` });

  // the usual window: a yellow wedge across every track
  if (usual && has(usual.bed) && has(usual.wake)) svg.append(s("path", { class: "sc-ring__usual", d: sector(cx, cy, rIn - gap * 0.6, rOut + 4, usual.bed, usual.wake) }));
  // hour ticks and labels
  for (let hr = 0; hr < 24; hr++) {
    const major = hr % 3 === 0, [x1, y1] = pt(cx, cy, rTick - (major ? 10 : 5), hr), [x2, y2] = pt(cx, cy, rTick, hr);
    svg.append(s("line", { class: major ? "sc-ring__tick sc-ring__tick--major" : "sc-ring__tick", x1: f(x1), y1: f(y1), x2: f(x2), y2: f(y2) }));
    if (major && (!phone || hr % 6 === 0)) {
      const side = hr === 0 || hr === 12 ? "middle" : hr < 12 ? "start" : "end";      // right half reads outward to the right, left half to the left
      const [lx, ly] = pt(cx, cy, side === "middle" ? rLabel : rTick + 6, hr);
      const word = hr === 0 ? "MIDNIGHT" : hr === 12 ? "NOON" : `${hr % 12} ${hr < 12 ? "AM" : "PM"}`;
      svg.append(s("text", { class: "sc-ring__hour", x: f(lx), y: f(ly), "text-anchor": side, "dominant-baseline": "central" }, word));
    }
  }
  svg.append(s("circle", { class: "sc-ring__rim", cx, cy, r: rTick }));
  // one track per night
  rows.forEach((r, i) => {
    const rad = rIn + gap * (i + 0.5);
    svg.append(s("circle", { class: "sc-ring__track", cx, cy, r: f(rad) }));
    if (!has(r.start) || !has(r.end)) return;
    const p = s("path", { class: "sc-ring__night" + (r.wakeFrom === "estimate" ? " is-estimate" : ""), d: arc(cx, cy, rad, r.start, r.end),
      style: { stroke: has(r.rhr) ? heat(r.rhr) : "var(--heat-blue)", strokeWidth: f(sw) }, dataset: { i } });
    if (onPick) { p.addEventListener("pointerenter", () => onPick(i)); p.addEventListener("click", () => onPick(i)); }
    svg.append(p);
    const lp = low && low[i];
    if (lp && lp.source) {
      const [x, y] = pt(cx, cy, rad, lp.at);
      svg.append(s("circle", { class: "sc-ring__low", cx: f(x), cy: f(y), r: f(Math.max(3.5, Math.min(7, sw * 0.42))) }));
    }
  });
  // the proposed window
  if (proposed && has(proposed.bed) && has(proposed.wake)) {
    svg.append(s("path", { class: "sc-ring__prop-edge", d: arc(cx, cy, rProp, proposed.bed, proposed.wake), style: { strokeWidth: phone ? 15 : 21 } }));
    svg.append(s("path", { class: "sc-ring__prop", d: arc(cx, cy, rProp, proposed.bed, proposed.wake), style: { strokeWidth: phone ? 10 : 15 } }));
  }
  // the middle
  if (centre) {
    svg.append(s("text", { class: "sc-ring__big", x: cx, y: cy - (phone ? 4 : 8), "text-anchor": "middle" }, centre[0]));
    svg.append(s("text", { class: "sc-ring__small", x: cx, y: cy + (phone ? 14 : 22), "text-anchor": "middle" }, centre[1]));
  }
  return svg;
}
