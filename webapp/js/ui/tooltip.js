// One shared pointer-following readout (#tip in index.html). Charts call tip.show on pointermove and tip.hide on leave.
import { clear } from "./dom.js";

const el = () => document.getElementById("tip");
export const tip = {
  /** content: string or Node(s); x, y: client coordinates of the pointer or the mark */
  show(content, x, y) {
    const t = el(); if (!t) return;
    clear(t); t.append(...[].concat(content));
    t.hidden = false;
    const r = t.getBoundingClientRect(), pad = 10;
    let left = x + 14, top = y - r.height - 12;
    if (left + r.width > window.innerWidth - pad) left = x - r.width - 14;
    if (left < pad) left = pad;
    if (top < pad) top = y + 18;
    t.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  },
  hide() { const t = el(); if (t) t.hidden = true; },
};
