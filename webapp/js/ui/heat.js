// HEAT: the one color scale in the app. Cool is less, hot is more.
// On the map it encodes heart rate on a fixed domain, so a color means the same heart rate on every screen
// (values outside the domain take the end colors; the legend says so). On a chart it runs along the value axis.
import { s } from "./dom.js";

export const HEAT_DOMAIN = [45, 105];
export const HEAT_STOPS = ["#2A2CC4", "#5F2CE0", "#B226C4", "#F2357C", "#FF6B2C", "#FFB42E", "#FFF4BE"];
const RGB = HEAT_STOPS.map(hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)));

/** position 0..1 on the ramp -> [r, g, b] */
export function heatAt(t) {
  const u = Math.min(1, Math.max(0, t)) * (RGB.length - 1), i = Math.min(RGB.length - 2, Math.floor(u)), f = u - i;
  return RGB[i].map((c, k) => Math.round(c + (RGB[i + 1][k] - c) * f));
}
/** bpm -> [r, g, b] (clamped to the domain) */
export function heatRGB(bpm) { return heatAt((bpm - HEAT_DOMAIN[0]) / (HEAT_DOMAIN[1] - HEAT_DOMAIN[0])); }
/** bpm -> "rgb(r g b)" or "rgb(r g b / a)" */
export function heat(bpm, alpha = 1) { const [r, g, b] = heatRGB(bpm); return alpha === 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha})`; }
/** beat-to-beat interval (ms) -> the same scale, via instantaneous heart rate */
export function heatFromRR(rr_ms, alpha = 1) { return heat(60000 / rr_ms, alpha); }

let uid = 0;
/**
 * heatGradient([x1, y1, x2, y2], {from: 0, to: 1}) -> {id, url, node}: an SVG <linearGradient> in user space running the ramp
 * from (x1, y1) to (x2, y2). Append node inside the <svg> (in <defs> or directly) and use fill/stroke = url.
 * from/to pick a part of the ramp (0 = indigo, 1 = yellow-white).
 */
export function heatGradient([x1, y1, x2, y2], { from = 0, to = 1 } = {}) {
  const id = `heat-g${++uid}`, n = 8;
  const node = s("linearGradient", { id, gradientUnits: "userSpaceOnUse", x1, y1, x2, y2 },
    Array.from({ length: n + 1 }, (_, i) => { const [r, g, b] = heatAt(from + ((to - from) * i) / n); return s("stop", { offset: i / n, "stop-color": `rgb(${r},${g},${b})` }); }));
  return { id, url: `url(#${id})`, node };
}
