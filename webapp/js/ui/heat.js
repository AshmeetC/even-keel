// HEAT: the one data color scale in the app. It encodes heart rate (bpm) and nothing else.
// The stops sit at fixed heart rates (not evenly spaced) so the whole thermal ramp is used inside a body's real range:
// sleep is blue, the waking day is magenta to orange, exertion is yellow. A color means the same heart rate on every screen.
export const HEAT_DOMAIN = [40, 120];
export const HEAT_STOPS = [[40, "#101C7A"], [50, "#1F3FE0"], [58, "#8A2BD1"], [65, "#E0218A"], [73, "#FF3D2E"], [82, "#FF8A1F"], [95, "#FFD21F"], [120, "#FFF8D6"]];
const RGB = HEAT_STOPS.map(([b, hex]) => [b, [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))]);

/** bpm -> [r, g, b] (clamped to the domain) */
export function heatRGB(bpm) {
  if (!(bpm > RGB[0][0])) return RGB[0][1].slice();
  for (let i = 1; i < RGB.length; i++) if (bpm <= RGB[i][0]) {
    const [b0, c0] = RGB[i - 1], [b1, c1] = RGB[i], f = (bpm - b0) / (b1 - b0);
    return c0.map((c, k) => Math.round(c + (c1[k] - c) * f));
  }
  return RGB[RGB.length - 1][1].slice();
}
/** bpm -> "rgb(r g b)" or "rgb(r g b / a)" */
export function heat(bpm, alpha = 1) { const [r, g, b] = heatRGB(bpm); return alpha === 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha})`; }
/** beat-to-beat interval (ms) -> the same scale, via instantaneous heart rate */
export function heatFromRR(rr_ms, alpha = 1) { return heat(60000 / rr_ms, alpha); }
/** n colors across the domain as a flat Uint8Array [r, g, b, r, g, b, ...] for per-pixel work */
export function heatLUT(n = 512) {
  const out = new Uint8Array(n * 3), [lo, hi] = HEAT_DOMAIN;
  for (let i = 0; i < n; i++) out.set(heatRGB(lo + ((hi - lo) * i) / (n - 1)), i * 3);
  return out;
}
/** CSS gradient with every stop at its true place on a linear bpm axis: element.style.background = heatGradient("90deg") */
export function heatGradient(dir = "90deg") {
  const [lo, hi] = HEAT_DOMAIN;
  return `linear-gradient(${dir}, ${HEAT_STOPS.map(([b, hex]) => `${hex} ${(((b - lo) / (hi - lo)) * 100).toFixed(1)}%`).join(", ")})`;
}
/** ink that reads on top of heat(bpm): whichever of black ink and cream has the higher WCAG contrast on that color */
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const L_INK = lum([12, 10, 8]), L_CREAM = lum([255, 248, 230]);
export function inkOn(bpm) { const L = lum(heatRGB(bpm)); return (L + 0.05) / (L_INK + 0.05) >= (L_CREAM + 0.05) / (L + 0.05) ? "#0C0A08" : "#FFF8E6"; }
