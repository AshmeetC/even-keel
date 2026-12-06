// LAB CHAPTER: THE PRIVACY STUDY. Read from data/privacy.json (confirmed once on a held-back group) and, for the scatter of
// candidate transformations only, data/privacy_open.json (the open half, where the rule was chosen). Every number is read
// from those files at runtime. Intervals are drawn from exact_lo / exact_hi (Clopper-Pearson), never from lo / hi.
// Wording follows data/SCHEMA.md section 4: harder to pick out, not anonymous.
//
// Contract (js/screens/lab/ext.js):  render(section, privacyDoc, ctx) -> cleanup   (fetches privacy_open.json itself)
// Stand-alone:                       mount(el, ctx) -> cleanup
// URL state: ?cand=<candidate id> (the candidate selected on the scatter)
import { h, s } from "../../../ui/dom.js";
import { fmt } from "../../../ui/format.js";
import { reveal } from "../../../ui/reveal.js";
import { scaleLinear, autosize, niceTicks } from "../../../ui/chart.js";
import { ensureChapterCss } from "./cards.js";

const asset = p => new URL(`../../../../${p}`, import.meta.url).href;
const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const pct = v => `${Math.round(v * 100)}%`;
const at = v => `${(Math.max(0, Math.min(1, v)) * 100).toFixed(3)}%`;
async function getJSON(p) { const r = await fetch(asset(p), { cache: "no-store" }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); }

export function mount(el, ctx) {
  let stop = null, alive = true;
  getJSON("data/privacy.json").then(doc => { if (alive) stop = render(el, doc, ctx); }).catch(err => {
    console.error(err);
    if (alive) el.replaceChildren(h("p", { class: "lc-none" }, "The privacy study could not be loaded."));
  });
  return () => { alive = false; if (stop) stop(); };
}

/** "1 of 8" when a rate is a whole count of people, else the rate itself */
function ofPeople(rate, people) {
  const n = rate * people;
  return Math.abs(n - Math.round(n)) < 0.02 ? `${fmt.int(Math.round(n))} of ${fmt.int(people)}` : fmt.num(rate, 2);
}

export function render(section, doc, ctx) {
  ensureChapterCss();
  const off = [];
  section.classList.add("lc-priv");
  const H = doc && doc.headline && doc.headline.confirmed;
  if (!H || !H.before_worst_attacker || !H.after_worst_attacker) {
    section.replaceChildren(h("h2", {}, "The privacy study"), h("p", { class: "section__lede" }, "The privacy study has no confirmed result on file yet."));
    return () => {};
  }
  const B = H.before_worst_attacker, A = H.after_worst_attacker, people = H.people, chance = H.chance;
  const O = doc.headline.open || null;
  const st = doc.statement || {};
  const tf = doc.frozen_transformation || {};
  const notShown = (st.not_shown || []).join(" ");
  const weeks = (notShown.match(/about ([\d.]+ weeks)/) || [])[1] || null;
  // the status line, minus the file's note to developers about where to show it
  const status = String(doc.status || "").replace(/\s*Show this line[^.]*\./i, "").trim();

  /* ----- head ----- */
  const head = h("div", { class: "lc-head lc-priv__head" },
    h("h2", {}, h("span", {}, "Harder to pick out."), " ", h("span", {}, "Not anonymous.")),
    h("div", { class: "lc-head__side" },
      h("p", { class: "section__lede" }, doc.question || ""),
      h("p", { class: "lc-status" }, status)));

  /* ----- the red block: the line-up, before and after ----- */
  const lineup = (r, tone) => h("span", { class: "lc-lineup", dataset: { tone }, style: { "--n": r.of }, "aria-hidden": "true" },
    Array.from({ length: r.of }, (_, i) => h("i", { class: i < r.correct ? "is-hit" : "", style: { "--i": i } })));
  const side = (key, r, words, tone) => h("div", { class: `lc-bout lc-bout--${key}` },
    h("p", { class: "lc-bout__k" }, key === "before" ? "Before" : "After"),
    h("p", { class: "lc-bout__n" }, h("span", { class: "num" }, fmt.int(r.correct)), h("span", { class: "lc-bout__of" }, `of ${fmt.int(r.of)}`)),
    lineup(r, tone),
    h("p", { class: "lc-bout__say" }, words));
  // the upper bound sits inside the block, beside "1 of 8", so nobody reads the after figure as "down to chance" (GRAFT_PLAN B)
  const upper = A.exact_hi > 0 ? ` Afterwards it could still be as high as ${fmt.num(A.exact_hi, 2)}, about one in ${fmt.int(Math.round(1 / A.exact_hi))}: harder to pick out, not anonymous.` : "";
  const block = h("div", { class: "lc-priv__block reveal", role: "group", "aria-label": `Before: the strongest of three attackers picked the right person for ${B.correct} of ${B.of}. After: ${A.correct} of ${A.of}. Chance is ${ofPeople(chance, people)}.${upper}` },
    side("before", B, "Nights shared as measured: the strongest of our three test matching programs picked the right person.", "ink"),
    h("span", { class: "lc-priv__arrow", "aria-hidden": "true" }),
    side("after", A, `${tf.label || "After the change"}.`, "paper"),
    h("p", { class: "lc-priv__chance" }, `Chance is ${ofPeople(chance, people)}. ${fmt.plural(people, "person", "people")} in the held-back group.${upper}`));
  off.push(reveal(block, { threshold: 0.25 }));

  /* ----- the intervals, to scale ----- */
  const ticks = niceTicks(0, 1, 4);
  const row = (r, label, cls, callout) => h("div", { class: `lc-ivrow ${cls}` },
    h("p", { class: "lc-ivrow__k" }, h("b", {}, label), h("span", {}, `${fmt.int(r.correct)} of ${fmt.int(r.of)}, ${fmt.num(r.value, 2)}, exact 95% interval ${fmt.num(r.exact_lo, 2)} to ${fmt.num(r.exact_hi, 2)}`)),
    h("div", { class: "lc-ivrow__track" },
      h("span", { class: "lc-ivrow__bar", style: { "--lo": at(r.exact_lo), "--hi": at(r.exact_hi) } }),
      h("span", { class: "lc-ivrow__dot", style: { "--v": at(r.value) } }),
      callout ? h("span", { class: "lc-ivrow__call", style: { "--x": at(r.exact_hi) } }, callout) : null));
  const oneIn = Math.round(1 / A.exact_hi);
  const ivchart = h("figure", { class: "lc-iv reveal" },
    h("figcaption", { class: "lc-iv__cap" }, h("b", {}, "How sure we are."), ` Each bar is the exact 95% interval for the share of people picked out. With ${fmt.int(people)} people the bars are wide, and the honest reading is the right-hand end.`),
    h("div", { class: "lc-iv__plot", role: "img", "aria-label": `On a scale from 0 to 1: before, ${fmt.num(B.value, 2)} with an interval from ${fmt.num(B.exact_lo, 2)} to ${fmt.num(B.exact_hi, 2)}. After, ${fmt.num(A.value, 2)} with an interval from ${fmt.num(A.exact_lo, 2)} to ${fmt.num(A.exact_hi, 2)}. Chance is ${fmt.num(chance, 3)}.` },
      h("span", { class: "lc-iv__chance", style: { "--x": at(chance) } }, h("b", {}, `chance ${fmt.num(chance, 3)}`)),
      ticks.map(t => h("span", { class: "lc-iv__grid", style: { "--x": at(t) } })),
      row(B, "Before", "is-before"),
      row(A, "After", "is-after", `could still be ${fmt.num(A.exact_hi, 2)}: about one in ${fmt.int(oneIn)}`),
      O && O.before_worst_attacker && O.after_worst_attacker ? h("div", { class: "lc-iv__open" },
        h("p", { class: "lc-iv__openk" }, `The open half, where the change was chosen, ${fmt.plural(O.people, "person", "people")}`),
        row(O.before_worst_attacker, "Before", "is-before is-thin"),
        row(O.after_worst_attacker, "After", "is-after is-thin")) : null,
      h("div", { class: "lc-iv__axis", "aria-hidden": "true" }, ticks.map(t => h("span", { style: { "--x": at(t) } }, fmt.num(t, t === 0 || t === 1 ? 0 : 2))))));
  off.push(reveal(ivchart, { threshold: 0.2 }));

  /* ----- what was kept ----- */
  const F = H.flag_agreement;
  const kept = F && has(F.value) ? h("div", { class: "lc-kept reveal" },
    h("p", { class: "lc-kept__k" }, "What was kept"),
    h("p", { class: "num lc-kept__n" }, pct(F.value)),
    h("p", { class: "lc-kept__say" }, `The app's off-your-usual-range flags for resting heart rate and HRV agreed in ${pct(F.value)} of ${fmt.int(H.flag_cells)} checks${has(F.lo) ? ` (95% interval ${pct(F.lo)} to ${pct(F.hi)})` : ""}. Not all of them: ${pct(1 - F.value)} changed.`),
    O && O.flag_agreement ? h("p", { class: "lc-kept__fine" }, `Open half: ${pct(O.flag_agreement.value)} of ${fmt.int(O.flag_cells)} checks.`) : null) : null;
  if (kept) off.push(reveal(kept, { threshold: 0.3 }));

  /* ----- limits, in plain words ----- */
  const limits = h("div", { class: "lc-limits" },
    h("h3", {}, "What it does not show"),
    h("ol", {}, [
      weeks ? h("li", {}, h("b", {}, `About ${weeks} of nights.`), h("span", {}, "Whether it holds over months, or for a baseline that drifts, was not shown.")) : null,
      h("li", {}, h("b", {}, `With this few people, the rate afterwards could still be about one in ${fmt.int(oneIn)}.`), h("span", {}, `The exact interval after the change reaches ${fmt.num(A.exact_hi, 2)}, several times chance.`)),
      h("li", {}, h("b", {}, "Not anonymous."), h("span", {}, "It makes your nights harder to pick out, not invisible. It is not legal de-identification, and it is not a formal guarantee such as k-anonymity or differential privacy.")),
      h("li", {}, h("b", {}, "Dates, timestamps and device ids were outside this check."), h("span", {}, "So was someone who already holds the raw nights.")),
    ]));

  /* ----- the scatter (open half), filled in once privacy_open.json arrives ----- */
  const scatterHost = h("div", { class: "lc-scatter", hidden: true });

  const quote = st.safe_wording ? h("div", { class: "lc-quote" }, h("div", { class: "lc-quote__paper" },
    h("p", { class: "lc-quote__k" }, "The sentence we are allowed to say"),
    h("p", { class: "lc-quote__t" }, st.safe_wording),
    h("p", { class: "lc-quote__s" }, status))) : null;

  section.replaceChildren(head,
    h("div", { class: "lc-priv__top" }, block, h("div", { class: "lc-priv__side" }, kept, quote)),
    ivchart,
    h("div", { class: "lc-priv__bottom" }, scatterHost, limits));
  off.push(reveal(head, { threshold: 0.3 }));

  let alive = true;
  getJSON("data/privacy_open.json").then(open => {
    if (!alive || !open || !Array.isArray(open.candidates) || !open.candidates.length) return;
    off.push(scatter(scatterHost, open, status, ctx));
    scatterHost.hidden = false;
  }).catch(err => console.error(err));
  off.push(() => { alive = false; });
  return () => off.forEach(fn => { try { fn(); } catch (err) { console.error(err); } });
}

/* the 13 ways to share a night: picked out (x) against flags kept (y), open half */
function scatter(host, open, status, ctx) {
  const all = open.candidates.filter(c => c.reidentification_worst_attacker && has(c.reidentification_worst_attacker.value) && c.utility_flag_agreement && has(c.utility_flag_agreement.value));
  const pts = all.map(c => ({ c, x: c.reidentification_worst_attacker.value, y: c.utility_flag_agreement.value, frozen: !!c.frozen, raw: c.id === "raw" }));
  const order = pts.slice().sort((a, b) => a.x - b.x || b.y - a.y);
  let sel = order.find(p => p.c.id === (ctx.query || {}).cand) || order.find(p => p.frozen) || order[0];
  const chance = open.sample && has(open.sample.chance) ? open.sample.chance : null;
  const ylo = Math.floor(Math.min(...pts.map(p => p.y)) * 10) / 10;
  const read = h("p", { class: "lc-scatter__read", "aria-live": "polite" });
  const plot = h("div", { class: "lc-scatter__plot", tabindex: "0", role: "application", "aria-roledescription": "scatter plot", "aria-label": `${fmt.int(pts.length)} ways to share a night, from the open half. Left and right arrows move between them.` });
  const label = p => p.frozen ? "The change we froze" : p.raw ? "Nothing changed" : null;

  const say = p => {
    read.replaceChildren(h("b", {}, p.c.label), ` Picked out: ${fmt.num(p.x, 2)}. Flags kept: ${pct(p.y)}.`,
      p.c.meets_utility_rule && p.c.meets_much_harder_rule ? " Met both rules written down first." : p.c.meets_much_harder_rule ? " Much harder to pick out, but lost too many flags." : p.c.meets_utility_rule ? " Kept the flags, but not much harder to pick out." : " Met neither rule.",
      p.frozen ? " Chosen by the rule, then confirmed once on the held-back group." : "");
  };
  const draw = w => {
    const H = Math.round(Math.min(Math.max(w * 0.62, 300), 460)), m = { l: 58, r: 20, t: 18, b: 52 };
    const x = scaleLinear([0, 1], [m.l, w - m.r]), y = scaleLinear([ylo, 1], [H - m.b, m.t]);
    const g = [];
    for (const t of niceTicks(0, 1, 4)) g.push(s("line", { class: "chart__grid", x1: x(t), x2: x(t), y1: m.t, y2: H - m.b }), s("text", { class: "chart__tick", x: x(t), y: H - m.b + 20, "text-anchor": "middle" }, fmt.num(t, t === 0 || t === 1 ? 0 : 2)));
    for (const t of niceTicks(ylo, 1, 4)) g.push(s("line", { class: "chart__grid", x1: m.l, x2: w - m.r, y1: y(t), y2: y(t) }), s("text", { class: "chart__tick", x: m.l - 8, y: y(t) + 4, "text-anchor": "end" }, pct(t)));
    const marks = pts.map(p => {
      const lab = label(p);
      return s("g", { class: `lc-scatter__pt${p.frozen ? " is-frozen" : ""}${p.raw ? " is-raw" : ""}${p === sel ? " is-sel" : ""}${p.c.meets_utility_rule && p.c.meets_much_harder_rule ? " is-both" : ""}`, transform: `translate(${x(p.x).toFixed(1)} ${y(p.y).toFixed(1)})` },
        s("circle", { r: p.frozen ? 11 : 8 }),
        lab ? s("text", { class: "lc-scatter__lab", x: p.raw ? -16 : -8, y: p.raw ? -16 : 34, "text-anchor": p.raw ? "end" : "start" }, lab) : null);
    });
    return s("svg", { width: w, height: H, viewBox: `0 0 ${w} ${H}`, "aria-hidden": "true" },
      ...g,
      s("line", { class: "chart__axis", x1: m.l, x2: w - m.r, y1: H - m.b, y2: H - m.b }),
      s("line", { class: "chart__axis", x1: m.l, x2: m.l, y1: m.t, y2: H - m.b }),
      chance !== null ? s("line", { class: "lc-scatter__chance", x1: x(chance), x2: x(chance), y1: m.t, y2: H - m.b }) : null,
      chance !== null ? s("text", { class: "chart__label", x: x(chance) + 6, y: H - m.b - 8 }, "chance") : null,
      s("text", { class: "chart__label", x: w - m.r, y: H - 8, "text-anchor": "end" }, "Picked out correctly"),
      ...marks);
  };
  let width = 0;
  const redraw = () => { if (width) plot.replaceChildren(draw(width)); };
  const stopSize = autosize(plot, w => { width = w; return draw(w); });
  const choose = p => { sel = p; redraw(); say(p); if (ctx.setQuery) ctx.setQuery({ cand: p.c.id }); };
  plot.addEventListener("keydown", e => {
    const i = order.indexOf(sel);
    if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); choose(order[Math.min(order.length - 1, i + 1)]); }
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); choose(order[Math.max(0, i - 1)]); }
  });
  plot.addEventListener("pointermove", e => {
    if (!width) return;
    const r = plot.getBoundingClientRect(), svg = plot.querySelector("svg"); if (!svg) return;
    let best = null, bd = 30 * 30;
    for (const g of svg.querySelectorAll(".lc-scatter__pt")) {
      const b = g.getBoundingClientRect(), dx = b.left + b.width / 2 - e.clientX, dy = b.top + b.height / 2 - e.clientY, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = g; }
    }
    if (!best) return;
    const idx = [...svg.querySelectorAll(".lc-scatter__pt")].indexOf(best);
    if (pts[idx] && pts[idx] !== sel) { sel = pts[idx]; redraw(); say(sel); }
    void r;
  });
  say(sel);
  // a dot that tied with the frozen one on "picked out" and also met both rules: say why the rule chose the red one
  const fz = pts.find(p => p.frozen), twin = fz && pts.find(p => !p.frozen && p.x === fz.x && p.c.meets_utility_rule && p.c.meets_much_harder_rule);
  const tie = twin ? ` The black dot ${twin.y > fz.y ? "above" : "beside"} the red one tied with it at ${fmt.num(fz.x, 2)} picked out${twin.y > fz.y ? ` and kept more flags (${pct(twin.y)})` : ""}. The rule written down first breaks a tie on a second privacy score (how well people can be told apart), not on flags kept, and that chose the red one.` : "";
  const keyDot = cls => s("svg", { width: 18, height: 18, viewBox: "-9 -9 18 18", "aria-hidden": "true" }, s("g", { class: `lc-scatter__pt ${cls}` }, s("circle", { r: 6.5 })));
  host.replaceChildren(
    h("h3", {}, `${fmt.int(pts.length)} ways to share a night`),
    h("p", { class: "lc-scatter__lede" }, "Each dot is one way of changing the nightly numbers before sharing them, scored on the open half. Up is more of the app's flags kept; left is harder to pick out. Only the own-average family sits high and to the left." + tie),
    h("ul", { class: "lc-scatter__key" },
      h("li", {}, keyDot("is-frozen"), "The change we froze"),
      h("li", {}, keyDot("is-both"), "Met both rules"),
      h("li", {}, keyDot(""), "Missed a rule")),
    h("p", { class: "lc-status" }, status),
    h("div", { class: "lc-scatter__fig" },
      h("p", { class: "lc-scatter__ylab", "aria-hidden": "true" }, "Flags kept"),
      plot),
    read,
    h("ul", { class: "sr-only" }, order.map(p => h("li", {}, `${p.c.label}: picked out ${fmt.num(p.x, 2)}, flags kept ${pct(p.y)}.`))));
  return stopSize;
}
