// LAB: why you can believe the rest. A short story in five posters:
//   wall (every feature as a receipt, intervals drawn to scale) > failed (what we tested and cut) > method (the program in
//   numbers) > path (band to screen) > signature (a mark drawn from the wearer's own data, beside the fingerprint result).
// Every number is read at runtime from data/evidence.json, data/program.json or data/state.json; nothing is typed in.
// URL states: #/lab?section=wall|failed|method|path|signature   #/lab?receipt=<key> (opens it and brings its wall copy into view)
//             #/lab?motion=reduce   #/lab?t=1200
// Later chapters (signed cards, privacy study, how the long view was checked) plug in through js/screens/lab/ext.js.
// The failed chapter also reads data/beats_stopped.json (the newest idea stopped by its own rule) when it is there.
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { receiptEntries, receiptTab, findReceipt, openReceipt, sayEvidence, cardHeadcount } from "../ui/receipt.js";
import { gradeFor, stamp, pendingTag, GRADE_LABEL, GRADES } from "../ui/grades.js";
import { loadCardCheck, cardStateFor, stampFor } from "../ui/cardcheck.js";
import { reveal } from "../ui/reveal.js";
import { countUp } from "../ui/countup.js";
import { motion } from "../ui/motion.js";
import { has, isResult, headcount, domains, metricBlock, metricInfo, intervalRow, intervalAxis } from "./lab/interval.js";
import { signatureMark } from "./lab/signature.js";
import { signalPath } from "./lab/path.js";
import { EXTENSIONS, loadExtensionData } from "./lab/ext.js";

const CHAPTERS = [
  { id: "wall", label: "The evidence wall" },
  { id: "failed", label: "What failed" },
  { id: "method", label: "The method" },
  { id: "path", label: "The signal path" },
  { id: "signature", label: "The signature" },
];
// plain names for the research tracks in program.json; an unknown track shows its own key
const TRACK_NAMES = { twin: "Personal baseline", breath: "Breathing rate", arousal: "Arousal step", pacecheck: "Pacer check", rhythm: "Irregular rhythm", nightbreath: "Night breathing events" };

const hash32 = str => { let x = 2166136261; for (const ch of String(str)) x = Math.imul(x ^ ch.charCodeAt(0), 16777619); return x >>> 0; };
const chapter = (id, cls, ...kids) => h("section", { class: `section ${cls}`, id: `lab-${id}`, dataset: { chapter: id } }, kids);
/** a numeral that holds its true value from first paint and runs up to it once, when it scrolls into view */
function counted(value, off, { decimals = 0, cls = "" } = {}) {
  const el = h("span", { class: `num ${cls}` }, has(value) ? fmt.num(value, decimals).replace(/\B(?=(\d{3})+(?!\d))/g, ",") : "n/a");
  if (has(value)) off.push(reveal(el, { threshold: 0.6, onIn: () => {
    const c = countUp(el, value, { decimals, duration: 900, format: decimals ? undefined : v => fmt.int(v) });
    // the run-up is decoration: if frames stop (a capture, a hidden tab) or it overruns, the true value goes straight back
    const settle = motion.onSettle(c.cancel), late = setTimeout(c.cancel, 1400);
    off.push(c.cancel, settle, () => clearTimeout(late));
  } }));
  return el;
}

export default {
  title: "Lab",
  css: "css/screens/lab.css",
  render(root, ctx) {
    const off = [];
    root.classList.add("lab");
    const entries = receiptEntries(), doms = domains(ctx.evidence);
    // data/beats_stopped.json: an idea stopped in open development, before any sealed test (read once, by the hero and the failed chapter)
    const beats = fetch("data/beats_stopped.json", { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).then(d => (d && d.status === "STOPPED" ? d : null)).catch(() => null);
    const index = h("nav", { class: "lab-index", "aria-label": "Chapters of the Lab" });
    const sections = {
      wall: wall(ctx, off, entries, doms),
      failed: failed(ctx, off, entries, beats),
      method: method(ctx, off),
      path: path(ctx, off),
      signature: signature(ctx, off),
    };
    const wallEl = sections.wall;                     // sections[] is reused below as the anchor for extension chapters
    root.append(hero(ctx, off, entries, index, beats));
    for (const c of CHAPTERS) root.append(sections[c.id]);
    wallEl.hang();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (root.isConnected) wallEl.hang(); });

    /* ---------- chapters as URL state ---------- */
    const chapters = () => [...root.querySelectorAll("[data-chapter]:not([hidden])")];
    const drawIndex = () => index.replaceChildren(...chapters().map(sec => {
      const id = sec.dataset.chapter, label = sec.dataset.label || (CHAPTERS.find(c => c.id === id) || {}).label || id;
      return h("a", { class: "lab-index__item", href: `#/lab?section=${id}`, dataset: { to: id }, onclick: e => { e.preventDefault(); jump(id, true); } }, label);
    }));
    let spy = false;
    const jump = (id, smooth) => {
      const el = root.querySelector(`[data-chapter="${CSS.escape(id)}"]:not([hidden])`);
      if (!el) return false;
      el.scrollIntoView({ block: "start", behavior: smooth && !motion.reduced ? "smooth" : "instant" });
      if (smooth) { ctx.setQuery({ section: id }); const head = el.querySelector("h2"); if (head) { head.setAttribute("tabindex", "-1"); head.focus({ preventScroll: true }); } }
      return true;
    };
    const mark = id => { for (const a of index.children) a.dataset.to === id ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"); };
    drawIndex();

    // extension chapters: hidden and unfetched until they have both a renderer and their data (see lab/ext.js)
    for (const ext of EXTENSIONS) {
      const sec = h("section", { class: "section lab-ext", id: `lab-${ext.id}`, hidden: true, dataset: { chapter: ext.id, label: ext.title } });
      (sections[ext.after] || root.lastElementChild).after(sec);
      sections[ext.after] = sec;                                             // keep extensions of the same anchor in their listed order
      if (typeof ext.render !== "function") continue;
      (ext.data ? loadExtensionData(ext.data) : Promise.resolve({})).then(data => {
        if (!data || !sec.isConnected) return;
        sec.hidden = false;
        const stop = ext.render(sec, data, ctx);
        if (typeof stop === "function") off.push(stop);
        drawIndex();
        // a chapter that arrives late moves everything under it: put a linked chapter back in view unless the reader has moved
        if (ctx.query.section === ext.id || (ctx.query.section && !moved)) target();
      }).catch(err => console.error(err));
    }

    // the shell scrolls to the top after render, so the first positioning waits a tick; once more when the fonts have settled
    const target = () => {
      if (ctx.query.section && jump(ctx.query.section, false)) return mark(ctx.query.section);
      if (ctx.query.receipt) {
        const el = root.querySelector(`[data-key="${CSS.escape(ctx.query.receipt)}"]`);
        if (el) { el.classList.add("is-target"); el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }); }
      }
    };
    const timers = [setTimeout(target, 0), setTimeout(() => { spy = true; }, 900), setTimeout(() => { if (!moved && ctx.query.section) target(); }, 1600)];
    let moved = false;
    const onMove = () => { moved = true; };
    window.addEventListener("wheel", onMove, { passive: true, once: true });
    window.addEventListener("touchmove", onMove, { passive: true, once: true });
    window.addEventListener("keydown", onMove, { once: true });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!moved && root.isConnected) target(); });
    off.push(() => { timers.forEach(clearTimeout); window.removeEventListener("wheel", onMove); window.removeEventListener("touchmove", onMove); window.removeEventListener("keydown", onMove); });

    // the chapter in view is always in the URL, so the presenter can copy a link to exactly what is on screen
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(list => {
        for (const e of list) if (e.isIntersecting) { mark(e.target.dataset.chapter); if (spy && moved) ctx.setQuery({ section: e.target.dataset.chapter }); }
      }, { rootMargin: "-45% 0px -50% 0px" });
      for (const sec of root.querySelectorAll("[data-chapter]")) io.observe(sec);
      off.push(() => io.disconnect());
    }
    return () => off.forEach(fn => { try { fn(); } catch (err) { console.error(err); } });
  },
};

/* =====================================================================================
   HERO: the verdicts, counted, and the till roll that lists every receipt
   ===================================================================================== */
function hero(ctx, off, entries, index, beats) {
  const p = ctx.program, built = ctx.state.meta?.generated_local;
  const tally = { held: 0, weak: 0, stopped: 0, none: 0 };
  for (const e of entries) tally[gradeFor(e.key).grade]++;

  const verdict = h("ul", { class: "lab-verdict", "aria-label": "How every tested idea was graded" },
    ["held", "weak", "stopped"].map((g, i) => {
      const st = stamp(g); st.classList.add("stamp--xl");
      return h("li", { class: "lab-verdict__row", style: { "--i": i } },
        h("span", { class: "lab-verdict__clip" }, h("span", { class: "num lab-verdict__n" }, fmt.int(tally[g]))), st);
    }));

  // the roll counts graded ideas only; one more was stopped in open development, before any sealed test (see What failed).
  // A stopped idea whose result says "open-split" was also stopped before any sealed test: count it, never imply it was sealed.
  const openStopped = entries.filter(e => gradeFor(e.key).grade === "stopped" && OPEN_SPLIT.test(String(e.entry?.result || ""))).length;
  const beatsFoot = h("p", { class: "lab-roll__foot", hidden: true });
  beats.then(doc => { if (!doc) return; beatsFoot.textContent = `+1 more stopped. ${fmt.int(openStopped + 1)} of the stopped never reached a sealed test: see What failed.`; beatsFoot.hidden = false; });
  const roll = h("div", { class: "lab-roll" }, h("div", { class: "lab-roll__paper" },
    h("p", { class: "lab-roll__head" }, h("b", {}, "Even Keel"), h("span", {}, "lab tally")),
    h("p", { class: "lab-roll__meta" }, built ? `Printed from data built ${built}` : "Printed from the sealed results"),
    h("ul", { class: "lab-roll__rows" }, entries.map(e => {
      const g = gradeFor(e.key);
      return h("li", {}, h("button", { class: "lab-roll__row", type: "button", "aria-label": `${e.name}: ${g.label}. Opens the receipt.`, onclick: () => openReceipt(e.key) },
        h("span", { class: "lab-roll__name" }, e.name),
        h("span", { class: "lab-roll__grade", dataset: { grade: g.grade } }, g.label, g.pending ? "*" : "")));
    })),
    h("dl", { class: "lab-roll__total" }, ["held", "weak", "stopped", "none"].filter(g => tally[g]).map(g => h("div", {}, h("dt", {}, GRADE_LABEL[g]), h("dd", {}, fmt.int(tally[g]))))),
    entries.some(e => gradeFor(e.key).pending) ? h("p", { class: "lab-roll__foot" }, "* validated only: the final test is pending.") : null,
    tally.held && GRADES.fingerprint && GRADES.fingerprint.grade === "held" && entries.some(e => e.key === "fingerprint")
      ? h("p", { class: "lab-roll__foot" }, `Held up: ${fmt.plural(tally.held - 1, "feature")} + 1 privacy risk (Fingerprint).`) : null,
    beatsFoot,
    h("p", { class: "lab-roll__foot" }, "Tap a line to open its receipt.")));

  return h("header", { class: "screen__head lab-hero" },
    h("div", { class: "lab-hero__words" },
      h("h1", { tabindex: "-1" }, "Tested on strangers. Graded on paper."),
      verdict,
      h("p", { class: "lab-hero__lede" },
        `${fmt.int(p.candidates)} competing methods, ${fmt.int(p.sealed_validation_runs)} validation checks on held-back people, ${fmt.int(p.one_time_final_runs)} one-time final tests. Every result kept its receipt, including the ones that did not hold up.`,
        tally.none ? ` ${fmt.int(tally.none)} more ${tally.none === 1 ? "is a fixed rule" : "are fixed rules"} with nothing to test.` : "",
        (() => { const n = entries.filter(e => gradeFor(e.key).grade === "held" && GRADES[e.key] && GRADES[e.key].pending).length;
          return n ? ` ${fmt.int(n)} of the ${fmt.int(tally.held)} that held up ${n === 1 ? "is" : "are"} still waiting for ${n === 1 ? "its" : "their"} one-time final test.` : ""; })()),
      index),
    h("div", { class: "lab-hero__block" }, roll));
}

/* =====================================================================================
   1. THE EVIDENCE WALL: every feature as a till receipt, results drawn to scale
   ===================================================================================== */
// the wall hangs only what the app shows; everything else stays one tap away on the hero's till roll
const ON_SCREEN = ["pacer", "breath", "rhythm", "baseline", "arousal"];
// the methods kept off the wall, in a few plain words each
const REST_SAY = [["breath-learned", "the learned breathing rate (not in this app)"], ["bursts", "the burst cutter (a fixed rule that cuts every reading)"]];
const firstSentence = s => { const m = String(s || "").match(/^.*?[.!?](?=\s|$)/); return m ? m[0] : String(s || ""); };

function wallReceipt(rec, doms, ctx, off) {
  const e = rec.entry, g = gradeFor(rec.key), nums = e.numbers || [], shown = nums.slice(0, 2);
  const tilt = ((hash32(rec.key) % 280) / 100 - 1.4).toFixed(2);
  const st = stamp(g.grade);
  // never-seen people: the signed card's head count for the first result (never the whole-split size), final first
  const tested = h("p", { class: "lab-rcpt__n" });
  const fillTested = () => {
    const n = cardHeadcount(rec.key);
    if (n.final === null && n.val === null) { tested.remove(); return; }
    // when the first result covers a subgroup ("23 slow breathers of 67 val / 64 final"), lead with the whole group the card carries
    const sub = nums[0] && String(nums[0].people || "").match(/^(\d+)\s+(.+?)\s+of\s+\d+/), all = cardHeadcount(rec.key, { widest: true });
    const wide = sub && (all.final > n.final || all.val > n.val);
    const F = wide ? all.final : n.final, V = wide ? all.val : n.val;
    tested.replaceChildren(...["People it had never seen: ", F !== null ? h("b", {}, `${fmt.int(F)} final`) : null, F !== null && V !== null ? ", " : null,
      V !== null ? h("b", {}, `${fmt.int(V)} validation`) : null,
      wide && n.final === n.val ? ` (${fmt.int(n.final)} of them ${sub[2]})` : wide ? ` (${fmt.int(n.final)} and ${fmt.int(n.val)} of them ${sub[2]})` : null,
      nums[0] && typeof nums[0].final === "string" ? `; final ${nums[0].final.replace(/^final /, "")}` : null].filter(x => x !== null));
  };
  loadCardCheck(ctx.state).then(() => { if (tested.isConnected || tested.parentNode) fillTested(); });
  const sig = h("div", { class: "lab-rcpt__sig" });
  loadCardCheck(ctx.state).then(() => { const s = stampFor(cardStateFor(rec.key)); if (s) sig.replaceChildren(s); else sig.remove(); });
  return h("article", { class: "lab-rcpt", id: `lab-r-${rec.key}`, dataset: { key: rec.key, grade: g.grade, weight: String(330 + 128 * shown.length + 0.55 * firstSentence(e.caveat).length) }, style: { "--tilt": `${tilt}deg` } },
    h("div", { class: "lab-rcpt__paper" },
      h("header", { class: "lab-rcpt__head" },
        h("h3", {}, rec.name), st, pendingTag(rec.key),
        h("p", { class: "lab-rcpt__meta" }, `Method ${(nums[0] && nums[0].candidate) || String(e.candidate || "").split(" ")[0]}`)),
      tested,
      shown.length ? h("dl", { class: "lab-rcpt__items" }, shown.map((n, i) => metricBlock(n, doms, {
        showWho: i === 0 || n.people !== shown[i - 1].people,                                   // the same people as the line above: say it once
        showAxis: i === 0 || metricInfo(n.metric).unit !== metricInfo(shown[i - 1].metric).unit, // the scale is printed when it starts or changes
      }))) : h("p", { class: "lab-rcpt__does" }, sayEvidence(e.does || e.result)),
      nums.length > shown.length ? h("p", { class: "lab-rcpt__more" }, `${fmt.plural(nums.length - shown.length, "more result")} on the full receipt.`) : null,
      h("hr", { class: "lab-rcpt__cut" }),
      e.caveat && h("div", { class: "lab-rcpt__cannot" }, h("h4", {}, "What it cannot tell you"), h("p", {}, sayEvidence(firstSentence(e.caveat)))),
      sig,
      h("div", { class: "lab-rcpt__foot" }, receiptTab(rec.key, { label: g.pending ? "Receipt" : "Full receipt" }))));
}

function wall(ctx, off, entries, doms) {
  const hung = ON_SCREEN.map(k => entries.find(e => e.key === k)).filter(Boolean);
  const items = hung.map(rec => wallReceipt(rec, doms, ctx, off));
  items.forEach(it => off.push(reveal(it, { threshold: 0.08 })));
  const rest = entries.filter(e => e.kind === "feature" && !ON_SCREEN.includes(e.key));

  const rail = h("div", { class: "lab-wall__rail" });
  const pager = h("p", { class: "lab-wall__pager micro", "aria-hidden": "true" });
  const mqs = ["(min-width: 1300px)", "(min-width: 1000px)", "(min-width: 720px)"].map(q => window.matchMedia(q));
  const layout = () => {
    const n = mqs[0].matches ? Math.min(5, items.length) : mqs[1].matches ? 3 : mqs[2].matches ? 2 : 0;
    rail.dataset.cols = String(n);
    if (!n) {                                                                // phone: one row of hanging receipts you swipe through
      rail.setAttribute("tabindex", "0"); rail.setAttribute("role", "group");
      rail.setAttribute("aria-label", `${fmt.plural(items.length, "receipt")}, side by side. Swipe or use the arrow keys.`);
      rail.replaceChildren(...items);
      pager.textContent = `1 of ${items.length}. Swipe for the next receipt.`;
      return;
    }
    rail.removeAttribute("tabindex"); rail.removeAttribute("role"); rail.removeAttribute("aria-label");
    // hang the receipts so the columns come out as even as they can: measure each at its real width, longest first onto the shortest column
    const cols = Array.from({ length: n }, () => ({ el: h("div", { class: "lab-wall__col" }), w: 0, items: [] }));
    rail.replaceChildren(...cols.map(c => c.el));
    cols[0].el.append(...items);
    const tall = items.map(it => it.offsetHeight || Number(it.dataset.weight));
    const order = items.map((_, i) => i).sort((a, b) => tall[b] - tall[a] || a - b);
    for (const i of order) { const c = cols.reduce((a, b) => (b.w < a.w ? b : a)); c.items.push(i); c.w += tall[i] + 48; }
    cols.sort((a, b) => Math.min(...a.items, Infinity) - Math.min(...b.items, Infinity));
    for (const c of cols) c.el.append(...c.items.sort((a, b) => a - b).map(i => items[i]));
    rail.replaceChildren(...cols.map(c => c.el));
    pager.textContent = "";
  };
  mqs.forEach(mq => mq.addEventListener("change", layout));
  off.push(() => mqs.forEach(mq => mq.removeEventListener("change", layout)));
  layout();                                                                  // by estimate now; again by measurement once the wall is in the page
  let ticking = false;
  rail.addEventListener("scroll", () => {
    if (ticking || rail.dataset.cols !== "0") return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const mid = rail.scrollLeft + rail.clientWidth / 2;
      let best = 0, bd = Infinity;
      items.forEach((it, i) => { const d = Math.abs(it.offsetLeft + it.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = i; } });
      pager.textContent = `${best + 1} of ${items.length}. ${hung[best].name}.`;
    });
  }, { passive: true });

  const key = h("div", { class: "lab-key", role: "img", "aria-label": "How to read a result: the dot is the result, the bar is the 95% interval over people. The outlined bar is the sealed validation; the yellow bar is the one-time final test. A wider bar means less is known." },
    h("p", { class: "lab-key__t" }, "How to read a result"),
    h("div", { class: "lab-key__demo", "aria-hidden": "true" },
      intervalRow({ kind: "val", label: "sealed validation", result: { value: 0.62, ci95: [0.5, 0.74] }, domain: [0, 1] }),
      intervalRow({ kind: "final", label: "one-time final test", result: { value: 0.52, ci95: [0.2, 0.84] }, domain: [0, 1] })),
    h("p", { class: "lab-key__say" }, "Dot: the result. Bar: its 95% interval over people. A wide bar means we know less. The bars in this key are examples, not results."));

  const el = chapter("wall", "lab-wall",
    h("div", { class: "lab-head" },
      h("h2", {}, "The evidence wall"),
      h("div", { class: "lab-head__side" },
        h("p", { class: "section__lede" }, `${fmt.plural(hung.length, "receipt")}, one for each tested method this app shows you. Each result is drawn to scale: validation first, then the one-time final test where it has been run.`,
          rest.length ? ` ${fmt.int(rest.length)} more ${rest.length === 1 ? "is" : "are"} not on this wall${REST_SAY.length ? `: ${REST_SAY.filter(([k]) => rest.some(e => e.key === k)).map(([, w]) => w).join(" and ")}` : ""}; ${rest.length === 1 ? "its receipt is" : "their receipts are"} on the till roll above.` : ""),
        key)),
    pager, rail);
  el.hang = layout;
  return el;
}

/* =====================================================================================
   2. WE TESTED THIS. IT MISSED ITS OWN RULE. SO THE APP DOES NOT SHOW IT.
   ===================================================================================== */
// a result sentence that says it was scored on the open split was never sealed (cards.json: split "development", sealed_split false)
const OPEN_SPLIT = /open[- ]split/i;
function failFigure(rec, evidence) {
  const text = String(rec.entry.result || "");
  if (rec.key === "neg-heart-whatif") {                                      // the sealed number itself lives with the baseline feature
    const base = (evidence.features || []).find(f => /personal_baseline/.test(f.py || ""));
    const n = base && (base.numbers || []).find(x => /skill_resting_hr/i.test(x.metric));
    if (n && isResult(n.val)) return { num: fmt.num(n.val.value, 3), words: `skill over a person's own average${has(n.val.n_subjects) ? `, on ${fmt.int(n.val.n_subjects)} people and ${fmt.int(n.val.n_nights)} nights` : ""}. Zero means the forecast added nothing.` };
  }
  const iv = text.match(/(\d\.\d+)\s*\[(\d\.\d+),\s*(\d\.\d+)\]/), need = text.match(/must reach (\d\.\d+)/);
  if (iv) {
    const marks = [{ x: 0.5, label: null }, need ? { x: Number(need[1]), label: `needed ${need[1]}` } : null].filter(Boolean), d = (iv[1].split(".")[1] || "").length;
    return {
      num: iv[1], lo: Number(iv[2]), hi: Number(iv[3]), need: need ? need[1] : null,
      words: `on a scale where 0.5 is a coin flip and 1 is perfect.${need ? ` The rule, written down first, asked for ${need[1]}.` : ""} The interval runs from ${iv[2]} to ${iv[3]}.`,
      plot: h("div", { class: "lab-fail__plot" }, intervalRow({ kind: "final", label: "what came back", result: { value: Number(iv[1]), ci95: [Number(iv[2]), Number(iv[3])] }, domain: [0, 1], marks, decimals: d }), intervalAxis({ domain: [0, 1], unit: "fraction", marks })),
    };
  }
  const ps = [...text.matchAll(/\bp (\d\.\d+)/g)].map(m => m[1]);
  if (ps.length >= 2) return { num: ps[1], pre: "p", words: `once the same stretch of every night was compared, the rise could no longer be told from chance. On the band's own number it had been p ${ps[0]}.` };
  const any = text.match(/\d+\.\d+/);
  return any ? { num: any[0], words: "" } : null;
}
// what each stopped idea was, in one plain question (the raw result sentence stays inside its receipt)
const ASKED = {
  "neg-heart-whatif": "Could a model forecast a night's resting heart rate and heart rate variability?",
  "neg-life-events": "Do short nights raise resting heart rate?",
};

/** The one we wanted most: the night breathing-events screen, as the largest STOPPED receipt on the page. */
function leadReceipt(rec, ctx, off) {
  const fig = failFigure(rec, ctx.evidence) || {};
  const text = String(rec.entry.result || ""), who = text.match(/\((\d+) severe vs (\d+) clear\)/), open = OPEN_SPLIT.test(text);
  const coin = has(fig.lo) && fig.lo < 0.5 && fig.hi > 0.5;
  const sig = h("div", { class: "lab-lead__sig" });
  loadCardCheck(ctx.state).then(() => { const s = stampFor(cardStateFor(rec.key)); if (s) sig.replaceChildren(s); else sig.remove(); });
  const big = stamp("stopped"); big.classList.add("stamp--xl", "lab-lead__stamp");
  const el = h("article", { class: "lab-lead", dataset: { key: rec.key } },
    h("p", { class: "lab-lead__poster" }, "We wanted this one to work."),
    h("div", { class: "lab-lead__paper" },
      h("header", { class: "lab-lead__head" },
        h("p", { class: "lab-lead__brand" }, h("b", {}, "Even Keel"), h("span", {}, "stopped by rule")),
        h("h3", {}, rec.name),
        h("p", { class: "lab-lead__idea" }, "The idea: a nightly screen that flags nights worth a second look for breathing events, from the band alone.")),
      h("div", { class: "lab-lead__body" },
        h("div", { class: "lab-lead__fig" },
          h("span", { class: "num" }, fig.num || "n/a"),
          h("p", {}, fig.words || ""),
          fig.plot || null,
          coin ? h("p", { class: "lab-lead__coin" }, "The range includes a coin flip.") : null),
        h("div", { class: "lab-lead__words" },
          who ? h("p", { class: "lab-lead__who" }, `Scored on ${fmt.int(Number(who[1]) + Number(who[2]))} people: ${who[1]} with a high breathing-events index, ${who[2]} with a low one.${open ? " On open development data; the rule stopped it before any sealed test." : ""}`) : null,
          h("p", { class: "lab-lead__cost" }, `At ${fig.num || "that level"} it could not tell the two groups apart well enough to show anyone.`),
          h("p", { class: "lab-lead__rule" }, "Stopped by its own go/no-go rule, written down before the result existed. Stopped by rule is not the same as shown never to work; it is why the app has no such screen."),
          sig,
          h("div", { class: "lab-lead__foot" }, receiptTab(rec.key), h("span", { class: "micro" }, "Wellness, not diagnosis.")))),
      big));
  off.push(reveal(el, { threshold: 0.2 }));
  // the result falls short of its own rule: the dot starts on the "needed" mark and slides back to what came back (CSS)
  if (fig.plot && fig.need && fig.num && Number.isFinite(Number(fig.need) - Number(fig.num))) {
    fig.plot.style.setProperty("--dn", (Number(fig.need) - Number(fig.num)).toFixed(3));
    fig.plot.classList.add("is-short");
    off.push(reveal(fig.plot, { threshold: 0.75 }));
  }
  return el;
}

/** data/beats_stopped.json: the newest idea stopped by its own rule, plus what building it taught us about the band */
function beatsStopped(doc, i) {
  const R = doc.results || [], gain = R.find(r => has(r.gain_over_floor)), sim = R.find(r => has(r.simulated) && has(r.real));
  const li = h("li", { class: "lab-fail lab-fail--beats", style: { "--i": i } },
    h("h3", {}, h("span", {}, doc.title)),
    h("p", { class: "lab-fail__asked" }, "Could we read the band's raw optical signal and fill in heartbeats it did not report?"),
    h("div", { class: "lab-fail__stamp" }, stamp("stopped")),
    gain ? h("p", { class: "lab-fail__fig" }, h("span", { class: "num" }, fmt.num(gain.gain_over_floor, 2)),
      h("span", {}, `more of the true intervals than simple gap-filling. The rule, written down first, asked for ${fmt.num(gain.required_gain, 2)}.`)) : null,
    sim ? h("p", { class: "lab-fail__why" }, `Our stand-in for the band's gaps covered ${fmt.num(sim.simulated, 2)} of a sleeping 45-second window; the real band, ${fmt.num(sim.real, 2)}. Too far apart by the same rule.`) : null,
    h("p", { class: "lab-fail__fine" }, "Open development data and open-half band wearers only. Nothing here was run on sealed data, and no beats were recovered on the band."));
  return li;
}
// in this app a "reading" has at least 20 intervals, so a 45-second window with none is not a reading: say window
const sayLearned = t => String(t || "").replace(/(\d+%) of awake readings have none/, "$1 of awake 45-second windows have no intervals at all")
  .replace(/cover about ([\d.]+) of a reading/, "cover about $1 of a 45-second window");
function bandLearned(doc) {
  const F = doc.what_we_learned_about_the_band || [];
  if (!F.length) return null;
  const big = f => {
    const s = String(f.finding || "");
    const ms = s.match(/within about ([\d.]+) ms/);
    if (ms) return [`${ms[1]} ms`];
    const two = s.match(/(\d\.\d+) of the time[^.]*?(\d\.\d+) of the time/);
    if (two) return [two[1], two[2]];
    const one = s.match(/\d\.\d+/);
    return one ? [one[0]] : [];
  };
  return h("div", { class: "lab-learned reveal" },
    h("div", { class: "lab-learned__head" },
      h("h3", {}, "What we learned about the band"),
      h("p", {}, "Measured while building the idea above, on open-half band wearers and public recordings. Descriptions of the band's export, not faults in it.")),
    h("ol", { class: "lab-learned__list" }, F.map(f => {
      const n = big(f);
      return h("li", {},
        n.length ? h("p", { class: "lab-learned__n" }, h("span", { class: "num" }, n[0]), n[1] ? h("span", { class: "lab-learned__to", "aria-hidden": "true" }, "vs") : null, n[1] ? h("span", { class: "num" }, n[1]) : null) : null,
        h("p", { class: "lab-learned__say" }, sayLearned(f.finding)),
        f.basis ? h("p", { class: "lab-learned__basis" }, f.basis) : null);
    })));
}

function failed(ctx, off, entries, beats) {
  const cut = entries.filter(e => e.kind === "negative" && gradeFor(e.key).grade === "stopped");
  const lead = cut.find(e => e.key === "neg-night-breathing") || null, others = cut.filter(e => e !== lead);
  const big = stamp("stopped"); big.classList.add("stamp--xl", "lab-failed__slam");
  const items = others.map((rec, i) => {
    const g = gradeFor(rec.key), fig = failFigure(rec, ctx.evidence);
    const li = h("li", { class: "lab-fail", dataset: { key: rec.key }, style: { "--i": i } },
      h("h3", {}, h("span", {}, rec.name)),
      ASKED[rec.key] ? h("p", { class: "lab-fail__asked" }, ASKED[rec.key]) : null,
      h("div", { class: "lab-fail__stamp" }, stamp("stopped")),
      fig && h("p", { class: "lab-fail__fig" }, h("span", { class: "num" }, fig.pre ? h("small", {}, fig.pre) : null, fig.num), h("span", {}, fig.words)),
      fig && fig.plot,
      h("p", { class: "lab-fail__why" }, g.why),
      receiptTab(rec.key));
    off.push(reveal(li, { threshold: 0.25 }));
    return li;
  });
  const head = h("div", { class: "lab-failed__head" },
    h("h2", {}, h("span", {}, "We tested this."), " ", h("span", {}, "It missed its own rule."), " ", h("span", {}, "So the app does not show it.")),
    big);
  off.push(reveal(head, { threshold: 0.4 }));
  const lede = h("p", { class: "section__lede lab-failed__lede" });
  // only the night breathing-events screen had a go/no-go rule written before its result (program.json, README step 3);
  // the others were stopped when the sealed test came back empty. Never "stopped by their own rule" for all of them.
  const WORD = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  const word = (n, cap) => { const w = WORD[n] ?? fmt.int(n); return cap ? w[0].toUpperCase() + w.slice(1) : w; };
  const say = (n, early = 0) => {
    const ruled = cut.some(e => e.key === "neg-night-breathing") ? 1 : 0, empty = n - ruled;
    const parts = [];
    const ruledOpen = OPEN_SPLIT.test(String(cut.find(e => e.key === "neg-night-breathing")?.entry?.result || ""));
    if (ruled) parts.push(ruledOpen ? "one idea was stopped on open development data by a rule written before its result" : "one tested idea was stopped by a rule written before its result");
    if (empty) parts.push(`${word(empty)} ${parts.length ? "more" : fmt.plural(empty, "tested idea").replace(/^\S+ /, "")} ${empty === 1 ? "was" : "were"} stopped when the test came back empty`);
    if (early) parts.push(`${word(early)} ${parts.length ? "more" : early === 1 ? "idea" : "ideas"} ${early === 1 ? "was" : "were"} stopped in open development${ruledOpen ? " too" : ""}, before any sealed test`);
    const s = parts.length > 1 ? parts.slice(0, -1).join(", ") + ", and " + parts[parts.length - 1] : parts[0] || "";
    lede.textContent = s
      ? `${s[0].toUpperCase()}${s.slice(1)}. ${n + early === 1 ? "It gets" : "They get"} as much room here as the ones that held up, because what a wrist band cannot tell you is part of the product. Saying "we don't know" is part of looking after the person who trusts it.`
      : "No idea has been stopped yet. When one is, it is written up here."; };
  say(cut.length);
  const list = h("ol", { class: "lab-failed__list" }, items);
  const learnedSlot = h("div", { class: "lab-learned__slot" });
  const sec = chapter("failed", "lab-failed", head, lede, lead ? leadReceipt(lead, ctx, off) : null, list, learnedSlot);
  // the newest stopped idea, when its file is there (data/beats_stopped.json, copied by build_state.py)
  beats.then(doc => {
    if (!doc || !sec.isConnected && !sec.parentNode) return;
    const li = beatsStopped(doc, items.length);
    list.append(li); off.push(reveal(li, { threshold: 0.25 }));
    say(cut.length, 1);
    const poster = bandLearned(doc);
    if (poster) { learnedSlot.replaceWith(poster); off.push(reveal(poster, { threshold: 0.15 })); }
  }).catch(() => {});
  return sec;
}

/* =====================================================================================
   3. THE METHOD IN NUMBERS
   ===================================================================================== */
// a short poster lead for each rule in program.json, read from its words; a rule this does not know prints without one
const RULE_LEADS = [[/frozen/i, "Frozen first"], [/never seen|splits are by person/i, "Strangers only"], [/exactly one run|one run/i, "One final shot"],
  [/stop rules/i, "Stop rules first"], [/verifier|tried to break/i, "Try to break it"]];
// the verifier was another agent in the team's own harness: never let "independent" read as an outside party (SCHEMA.md)
const sayRule = r => String(r).replace(/^An independent verifier tried/i, "A separate verifier agent, which did not build the method, tried");
const ruleLead = r => (RULE_LEADS.find(([re]) => re.test(r)) || [])[1] || null;
function method(ctx, off) {
  const p = ctx.program, tracks = Object.entries(p.tracks || {});
  const STAGES = [["final", "got the one-time final test"], ["val", "reached sealed validation"], ["dev", "open development only"], ["none", "entered, not run"]];
  const seen = new Set();
  const rows = tracks.map(([key, t]) => {
    const n = t.candidates || 0, fin = Math.min(n, t.final || 0), val = Math.min(n, Math.max(fin, t.val || 0)), dev = Math.min(n, Math.max(val, t.dev || 0));
    const units = Array.from({ length: n }, (_, i) => { const st = i < fin ? "final" : i < val ? "val" : i < dev ? "dev" : "none"; seen.add(st); return h("i", { class: "lab-unit", dataset: { stage: st }, style: { "--i": i } }); });
    return h("li", { class: "lab-track" },
      h("span", { class: "lab-track__label" },
        h("span", { class: "lab-track__name" }, TRACK_NAMES[key] || key),
        h("span", { class: "lab-track__say" }, `${fmt.int(n)} entered, ${fmt.int(t.val || 0)} validated, ${fmt.int(t.final || 0)} final`)),
      h("span", { class: "lab-track__units", "aria-hidden": "true" }, units));
  });
  const chart = h("div", { class: "lab-units reveal" },
    h("ul", { class: "lab-units__rows" }, rows),
    h("p", { class: "lab-units__key", "aria-hidden": "true" }, STAGES.filter(([st]) => seen.has(st)).map(([st, words]) => h("span", {}, h("i", { class: "lab-unit", dataset: { stage: st } }), words))));
  off.push(reveal(chart, { threshold: 0.2 }));

  const stat = (value, words) => h("li", { class: "lab-stat" }, counted(value, off), h("span", {}, words));
  const lead = h("div", { class: "lab-method__lead reveal" },
    h("p", { class: "lab-method__about" }, "About"),
    counted(p.worker_agents_approx, off, { cls: "lab-method__mega" }),
    h("p", { class: "lab-method__what" }, "research agents"),
    h("p", { class: "lab-method__more" },
      "proposed methods, built them and tried to break each other's work",
      has(p.tasks) ? `, over ${fmt.plural(p.tasks, "task")}` : "",
      has(p.ledger_entries) ? ` and ${fmt.int(p.ledger_entries)} ledger entries` : "",
      has(p.worker_tokens_approx_millions) ? `, on about ${fmt.int(p.worker_tokens_approx_millions)} million tokens.` : ".",
      " The agent and token counts are the director's tally, so they are approximate."));
  off.push(reveal(lead, { threshold: 0.3 }));

  return chapter("method", "lab-method",
    h("div", { class: "lab-head" },
      h("h2", {}, "The method, in numbers"),
      h("div", { class: "lab-head__side" }, h("p", { class: "section__lede" }, "Methods compete in the open. The best meet data they have never seen. A finalist gets one run on the final test. The app prints that number beside the validation one, and says so where the final test is still pending."))),
    h("div", { class: "lab-method__grid" },
      lead,
      h("div", { class: "lab-method__funnel" },
        h("ol", { class: "lab-stats" },
          stat(p.candidates, "methods entered"),
          stat(p.sealed_validation_runs, "sealed validation runs"),
          stat(p.one_time_final_runs, "one-time final tests")),
        h("h3", { class: "lab-units__title" }, "Each square is one method"),
        chart)),
    (p.rules || []).length ? h("div", { class: "lab-rules" },
      h("h3", {}, `The ${fmt.int(p.rules.length)} rules`),
      h("ol", {}, p.rules.map(r => { const lead = ruleLead(r); return h("li", {}, h("div", {}, lead ? h("b", { class: "lab-rules__lead" }, lead) : null, h("span", { class: "lab-rules__say" }, sayRule(r)))); }))) : null);
}

/* =====================================================================================
   4. THE SIGNAL PATH
   ===================================================================================== */
function path(ctx, off) {
  const diagram = signalPath(ctx);
  diagram.classList.add("reveal");
  off.push(reveal(diagram, { threshold: 0.15 }));
  return chapter("path", "lab-pathsec",
    h("div", { class: "lab-head" },
      h("h2", {}, "The signal path"),
      h("div", { class: "lab-head__side" }, h("p", { class: "section__lede" }, "From one wrist to this screen. Solid lines carried the numbers you are looking at. Dashed lines are the live route, which this screen does not use."))),
    diagram);
}

/* =====================================================================================
   5. THE SIGNATURE
   ===================================================================================== */
function signature(ctx, off) {
  const made = signatureMark(ctx.state.hr_grid);
  const rec = findReceipt("fingerprint"), text = rec ? String(rec.entry.result || "") : "";
  const top = text.match(/top-1 (\d\.\d+)\s*\[(\d\.\d+),\s*(\d\.\d+)\]/), chance = text.match(/chance (\d\.\d+)/), people = text.match(/(\d+) people/);

  const fig = h("figure", { class: "lab-sig__mark" });
  if (made) {
    const box = h("div", { class: "lab-sig__disc", role: "img", "aria-label": `A spiral drawn from ${fmt.int(made.hours)} hourly heart rates, ${fmt.dayShort(made.first)} to ${fmt.dayShort(made.last)}. One turn is one day, midnight at the top, the oldest day at the center. The line is blue where the heart was slow and yellow where it was fast, from ${fmt.num(made.lo)} to ${fmt.num(made.hi)} beats a minute. Gaps are hours with no readings.` }, made.el);
    fig.append(box, h("figcaption", { class: "micro" }, `${fmt.int(made.hours)} hourly heart rates, ${fmt.dayShort(made.first)} at the center to ${fmt.dayShort(made.last)} at the rim. One turn is one day. Color is heart rate, on the same scale as the Now map. Gaps are hours with no readings.`));
    off.push(reveal(fig, { threshold: 0.2 }));                                // the figure, not the disc: the disc starts fully clipped
  } else fig.append(h("p", { class: "lab-sig__none" }, "Not enough readings yet to draw the mark. Sync the band to fill it in."));

  let block;
  if (top) {
    const d = (top[1].split(".")[1] || "").length, marks = chance ? [{ x: Number(chance[1]), label: `chance ${chance[1]}` }] : [];
    block = h("div", { class: "lab-sig__block reveal" },
      counted(Number(top[1]), off, { decimals: d, cls: "lab-sig__num" }),
      h("p", { class: "lab-sig__say" }, `picked the right person ${top[1]} of the time: one night of physiology matched against ${people ? `${people[1]} people's` : "everyone's"} other nights.`),
      h("div", { class: "lab-sig__plot" },
        intervalRow({ kind: "final", label: "reserved half", result: { value: Number(top[1]), ci95: [Number(top[2]), Number(top[3])] }, domain: [0, 1], marks, decimals: d }),
        intervalAxis({ domain: [0, 1], unit: "fraction", marks })),
      h("p", { class: "lab-sig__exact" }, `Interval ${top[2]} to ${top[3]}.`, chance ? ` Guessing blind scores ${chance[1]}.` : ""));
    off.push(reveal(block, { threshold: 0.3 }));
  }

  return chapter("signature", "lab-sig",
    h("div", { class: "lab-head" },
      h("h2", {}, "The signature"),
      h("div", { class: "lab-head__side" }, h("p", { class: "section__lede" }, "Your fortnight, wound one turn a day. The mark is drawn from your own heart rate and nothing else, the same way every time."))),
    h("div", { class: "lab-sig__grid" },
      fig,
      h("div", { class: "lab-sig__words" },
        block,
        rec && h("div", { class: "claim lab-sig__claim" },
          h("p", {}, h("b", {}, "The fingerprint result, exactly: "), sayEvidence(text)),
          receiptTab("fingerprint")),
        h("p", { class: "small lab-sig__fine" }, "That result is from the research set, not from this band. The mark is a drawing of your data. It is not an identity check, and the app never tries to identify anyone."))));
}
