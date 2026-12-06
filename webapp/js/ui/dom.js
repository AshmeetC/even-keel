// Tiny DOM builders. h() for HTML, s() for SVG. Strings become text nodes (never innerHTML).
const SVG_NS = "http://www.w3.org/2000/svg";

function apply(el, attrs, kids) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.setAttribute("class", v);
    else if (k === "style" && typeof v === "object") for (const [p, val] of Object.entries(v)) p.startsWith("--") ? el.style.setProperty(p, val) : (el.style[p] = val);
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k === "text") el.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

/** h("p", {class: "small"}, "text", childNode) -> HTMLElement */
export function h(tag, attrs, ...kids) { return apply(document.createElement(tag), attrs, kids); }
/** s("path", {d}) -> SVGElement */
export function s(tag, attrs, ...kids) { return apply(document.createElementNS(SVG_NS, tag), attrs, kids); }
export function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); return node; }

/** The diagonal hatch used for every "range" on paper. Call once per <svg> that uses fill: url(#hatch). */
export function hatchDefs(id = "hatch", color = "var(--ink)") {
  return s("defs", {}, s("pattern", { id, width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
    s("rect", { width: 6, height: 6, fill: color, opacity: 0.07 }),
    s("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: color, "stroke-width": 1.6, opacity: 0.5 })));
}
