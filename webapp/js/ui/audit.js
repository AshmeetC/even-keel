// AUDIT (#/?audit=1): measures the rendered page instead of trusting the token table.
// Writes <html data-audit="{...}"> with: every text whose contrast against its real background is under AA, every control
// smaller than 44 px (pseudo-element hit areas are not seen, so check those by eye), every control without a name, and the tab order.
// Read it with tools/shot.py --live --dom. Text over the map canvas, a gradient or an SVG shape is skipped and counted.
const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const parse = c => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const p = m[1].split(/[ ,/]+/).map(Number); return { rgb: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 }; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const visible = el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && !el.closest(".sr-only, [hidden], [aria-hidden='true']"); };
function backdrop(el) {
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.backgroundImage !== "none" && n !== document.body) return null;        // gradient or image: not measured
    const c = parse(cs.backgroundColor);
    if (c && c.a > 0.98) return c.rgb;
  }
  return [242, 232, 211];
}
export function audit() {
  setTimeout(() => {
    const fails = [], small = [], unnamed = []; let texts = 0, skipped = 0;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    while (walker.nextNode()) {
      const t = walker.currentNode, el = t.parentElement;
      if (!t.nodeValue.trim() || !el || seen.has(el) || !visible(el) || el.closest("svg, script, style")) { if (el && el.closest("svg")) skipped++; continue; }
      seen.add(el);
      const cs = getComputedStyle(el), fg = parse(cs.color), bg = backdrop(el);
      if (!fg || !bg) { skipped++; continue; }
      texts++;
      const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700, need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5, r = ratio(fg.rgb, bg);
      if (r < need) fails.push({ text: t.nodeValue.trim().slice(0, 40), ratio: +r.toFixed(2), need, size, fg: fg.rgb.join(","), bg: bg.join(",") });
    }
    const order = [];
    for (const el of document.querySelectorAll("a[href], button, input, select, textarea, [tabindex='0']")) {
      if (!visible(el) || el.disabled) continue;
      const r = el.getBoundingClientRect(), name = (el.getAttribute("aria-label") || el.textContent || el.getAttribute("title") || "").trim().replace(/\s+/g, " ").slice(0, 36);
      order.push(name || `<${el.tagName.toLowerCase()}>`);
      if ((r.width < 43.5 || r.height < 43.5) && !el.matches("[tabindex='0']")) small.push({ name, w: Math.round(r.width), h: Math.round(r.height) });
      if (!name && !(el.id && document.querySelector(`label[for="${el.id}"]`))) unnamed.push(el.outerHTML.slice(0, 80));
    }
    const out = { width: innerWidth, texts, skipped, fails, small, unnamed, scrollX: document.documentElement.scrollWidth > innerWidth + 1, order };
    document.documentElement.dataset.audit = JSON.stringify(out);
    console.info("audit", out);
  }, 1800);
}
