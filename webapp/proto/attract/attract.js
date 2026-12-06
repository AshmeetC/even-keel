// ATTRACT: a silent, self-running loop of six posters for the projector while teams set up (5:30 to 6:00).
// Each poster is one line of enormous type over one real visual drawn from the app's own files, read at load:
//   1 the wearer's fortnight as the thermal map (js/ui/thermal.js, the same code as Now)
//   2 the irregular-rhythm field: how many readings crossed the line, and that the app raised nothing
//   3 the night breathing-events screen, stopped by its own rule (data/evidence.json)
//   4 a till receipt printing the counts behind the app (data/state.json, data/cards.json)
//   5 the bench: N of M tested (proto/manifest.json)
//   6 the name
// Any key (not a modifier, a shortcut or F1 to F12) or any click opens the app's first screen (#/). The cursor hides
// after 3 s still. Off-screen posters are display:none, so their CSS loops stop; the map is destroyed when it leaves
// and rebuilt when it returns, so nothing piles up over an hour. Reduced motion (system, or ?motion=reduce): hard cuts.
// Review URLs: ?p=3 starts on poster 3, ?still=1 holds it, ?hold=8000 sets the time per poster.
import { h, s } from "../../js/ui/dom.js";
import { fmt } from "../../js/ui/format.js";
import { HEAT_DOMAIN } from "../../js/ui/heat.js";
import { thermalMap } from "../../js/ui/thermal.js";
import { motion, animate, typewriter } from "../../js/ui/motion.js";

const q = new URLSearchParams(location.search);
if (q.get("motion") === "reduce" || q.get("motion") === "full") motion.force(q.get("motion"));
const HOLD = Math.max(3000, Number(q.get("hold")) || 8000), STILL = q.get("still") === "1";
const APP = new URL("../../#/", location.href).href;
const file = p => new URL(p, import.meta.url).href;
const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const CURTAIN = { duration: 1050, easing: "cubic-bezier(0.65, 0, 0.2, 1)" };   // the map's own curtain (thermal.js intro)
const WINDOW_H = 3;   // js/screens/rhythm.js: the screen speaks up only when two readings cross within this many hours

const root = document.getElementById("at");

/* ---------- leaving: any key or click opens the app ---------- */
let gone = false;
const go = () => { if (gone) return; gone = true; location.assign(APP); };
addEventListener("click", go);
addEventListener("pageshow", e => { if (e.persisted) gone = false; });           // back from the app: the loop listens again
addEventListener("keydown", e => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;                               // Ctrl+1 and friends switch tabs on stage
  if (/^(F\d{1,2}|Control|Shift|Alt|AltGraph|Meta|OS|Escape|Fn|CapsLock|NumLock|ScrollLock)$/.test(e.key)) return;   // F11 is full screen
  go();
});
/* ---------- the cursor leaves after 3 s still ---------- */
let idle = 0;
const wake = () => { document.documentElement.classList.remove("is-idle"); clearTimeout(idle); idle = setTimeout(() => document.documentElement.classList.add("is-idle"), 3000); };
addEventListener("pointermove", wake, { passive: true });
wake();
/* ---------- keep the projector awake (localhost is a secure context; silently skipped if refused) ---------- */
let lock = null;
const keepAwake = async () => { try { if ("wakeLock" in navigator && !document.hidden && !lock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } } catch { lock = null; } };
document.addEventListener("visibilitychange", keepAwake);
keepAwake();

/* ---------- pieces ---------- */
// a line of display type that rises out of its own mask (the app's num-rise)
const line = (text, cls = "", i = 0) => h("span", { class: `ln ${cls}`, style: { "--i": i } }, h("span", {}, text));
const brandMark = cls => s("svg", { class: cls, viewBox: "0 0 32 32", "aria-hidden": "true" },
  s("rect", { width: 32, height: 32, fill: "currentColor" }),
  s("path", { d: "M6 13h20", stroke: "var(--paper)", "stroke-width": 2.5, "stroke-linecap": "round" }),
  s("path", { d: "M9 18c2 5 12 5 14 0", fill: "none", stroke: "var(--heat-red)", "stroke-width": 2.5, "stroke-linecap": "round" }));
function poster(id, tone, label, kids, foot) {
  const inner = h("div", { class: "ap__in" }, kids, h("footer", { class: "ap__foot" }, h("p", {}, foot), h("ol", { class: "ap__pager", "aria-hidden": "true" })));
  const el = h("section", { class: `ap ap--${id}`, dataset: { tone }, "aria-label": label, hidden: true }, inner);
  return { id, el, inner };
}

/* ---------- 1. the fortnight, as the map ---------- */
function mapPoster(state) {
  const g = state && state.hr_grid;
  if (!g || !Array.isArray(g.days) || g.days.length < 2) return null;
  const first = g.days[0], last = g.days[g.days.length - 1], byDay = new Map(g.days.map((d, i) => [d, g.bpm[i]]));
  const days = fmt.daysBetween(first, last).slice(-16);                              // Now's window: the newest 16 calendar days
  const rows = days.map(d => byDay.get(d) || new Array(24).fill(null));
  if (!rows.some(r => r.some(has))) return null;
  // the widest run of empty days, lettered like a sea, with its dates (as Now does)
  let sea = null; for (let r = 0, run = 0; r <= rows.length; r++) { if (r < rows.length && rows[r].every(v => !has(v))) run++; else { if (run && (!sea || run > sea.n)) sea = { at: r - run, n: run }; run = 0; } }
  let seaNote = null;
  if (sea) {
    let a = sea.at, b = sea.at + sea.n - 1;
    if (a > 0 && !has(rows[a - 1][23])) a--;
    if (b < rows.length - 1 && !has(rows[b + 1][0])) b++;
    const endA = rows[a].reduce((k, v, i) => (has(v) ? i : k), -1), startB = rows[b].findIndex(v => has(v));
    const from = endA >= 0 ? `${fmt.dayShort(days[a])}, ${fmt.hourOfDay(endA + 1)}` : fmt.dayShort(days[a]);
    const to = startB >= 0 ? `${fmt.dayShort(days[b])}, ${fmt.hourOfDay(startB)}` : fmt.dayShort(days[b]);
    seaNote = from === to ? from : `${from} to ${to}`;
  }
  const latest = state.latest || {};
  let mark = null;
  if (has(latest.t_ms) && has(latest.bpm) && latest.bpm > 0) {
    const d = new Date(latest.t_ms), ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, r = days.indexOf(ymd);
    if (r >= 0) mark = { r, c: d.getHours(), label: `${latest.partial === false ? "Latest full reading" : "Latest reading"} · ${fmt.num(latest.bpm)} bpm` };
  }
  const [d0, d1] = HEAT_DOMAIN;
  const legend = h("div", { class: "legend-heat ap-map__legend", "aria-hidden": "true" },
    h("span", {}, "Heart rate, beats a minute"), h("div", { class: "legend-heat__bar" }),
    h("div", { class: "legend-heat__ticks" }, [0, 1, 2, 3, 4].map(i => h("span", { style: { left: `${i * 25}%` } }, Math.round(d0 + (i * (d1 - d0)) / 4)))));
  const slot = h("div", { class: "ap-map__slot" });
  const p = poster("map", "paper", "One heart, every hour: a fortnight of heart rate drawn as a relief map.", [
    h("div", { class: "ap-map__words" },
      h("h1", { class: "ap-h ap-h--map" }, line("One heart,", "", 0), line("every", "", 1), line("hour.", "", 2)),
      h("p", { class: "ap-cap" }, `Heart rate by day and hour, ${fmt.dayShort(days[0])} to ${fmt.dayShort(days[days.length - 1])}. Blue valleys are mostly sleep. Striped paper: no readings.`),
      legend),
    h("div", { class: "ap-map__plot" }, slot),
  ], "From the band: the median of its 5-minute heart rate, hour by hour.");
  let map = null, t = 0;
  const build = () => {
    map = thermalMap({ grid: rows, step: 5, mark, intro: true, gapLabel: "no readings", gapNote: seaNote, gapAt: 0.3,
      rowLabel: r => fmt.dayShort(days[r]), colLabel: c => fmt.hourOfDay(c),
      rowTicks: days.map((_, i) => i).filter(i => i % 3 === 0), colTicks: [0, 3, 6, 9, 12, 15, 18, 21],
      label: "Heart rate by day and hour." });
    map.el.querySelector(".thermal__hit")?.removeAttribute("tabindex");
    slot.replaceChildren(map.el);
  };
  p.enter = () => { t = setTimeout(build, motion.reduced ? 0 : 650); };          // the words arrive with the curtain; then the land prints across
  p.leave = () => { clearTimeout(t); if (map) map.destroy(); map = null; slot.replaceChildren(); };
  return p;
}

/* ---------- 2. the rhythm field: N of M readings crossed the line ---------- */
function fieldPoster(state) {
  const r = state && state.readings, thr = state && state.thresholds && state.thresholds.rhythm_learned;
  if (!r || !Array.isArray(r.t_ms) || !Array.isArray(r.rhythm_learned) || !has(thr)) return null;
  const scored = [], crossed = [];
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < r.t_ms.length; i++) {
    const v = r.rhythm_learned[i];
    if (!has(v) || !has(r.t_ms[i])) continue;
    scored.push(i); if (v < lo) lo = v; if (v > hi) hi = v;
    if (v > thr) crossed.push(i);
  }
  if (scored.length < 10) return null;
  let closest = Infinity;
  for (let k = 1; k < crossed.length; k++) closest = Math.min(closest, (r.t_ms[crossed[k]] - r.t_ms[crossed[k - 1]]) / 3600000);
  const persistent = closest <= WINDOW_H;
  const n = scored.length, nx = crossed.length;
  hi = Math.max(hi, thr); const padV = (hi - lo) * 0.08; lo -= padV; hi += padV;
  const t0 = r.t_ms[scored[0]], t1 = r.t_ms[scored[n - 1]];

  const canvas = h("canvas", { class: "ap-field__dots", "aria-hidden": "true" });
  const thrLine = h("div", { class: "ap-field__line", "aria-hidden": "true" }, h("span", {}, "The line"));
  const hot = crossed.map((i, k) => h("i", { class: "ap-field__hot", style: { "--k": k }, "aria-hidden": "true" }));
  const plot = h("div", { class: "ap-field__plot" }, canvas, thrLine, hot);
  const R = 2.4, PAD = 14;
  function draw() {
    const w = plot.clientWidth, hh = plot.clientHeight;
    if (!w || !hh) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr);
    const cx = canvas.getContext("2d"); cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, hh);
    const X = t => PAD + ((t - t0) / (t1 - t0 || 1)) * (w - 2 * PAD), Y = v => PAD + ((hi - v) / (hi - lo)) * (hh - 2 * PAD);
    cx.fillStyle = "#CFC3AA";                                                       // --on-ink-2: every reading under the line
    cx.beginPath();
    for (const i of scored) { const v = r.rhythm_learned[i]; if (v > thr) continue; const x = X(r.t_ms[i]), y = Y(v); cx.moveTo(x + R, y); cx.arc(x, y, R, 0, 6.2832); }
    cx.fill();
    thrLine.style.top = `${Y(thr)}px`;
    crossed.forEach((i, k) => { hot[k].style.left = `${X(r.t_ms[i])}px`; hot[k].style.top = `${Y(r.rhythm_learned[i])}px`; });
  }
  const ro = new ResizeObserver(draw); ro.observe(plot);

  const p = poster("field", "ink", `${fmt.int(nx)} of ${fmt.int(n)} readings crossed the line.`, [
    h("div", { class: "ap-field__head" },
      h("span", { class: "num ap-field__n" }, line(fmt.int(nx), "", 0)),
      h("h1", { class: "ap-h ap-h--field" },
        line(`of ${fmt.int(n)} ${n === 1 ? "reading" : "readings"}`, "", 1), line("crossed the line.", "", 2),
        line(persistent ? "Two, close together." : "We said nothing.", "ap-said", 3))),
    plot,
    h("div", { class: "ap-field__axis", "aria-hidden": "true" }, h("span", {}, fmt.dateOf(t0)),
      h("span", {}, `Each dot is one 45-second reading, scored for an irregular rhythm. One reading above the line is a candidate, never an alert.`),
      h("span", {}, fmt.dateOf(t1))),
  ], persistent ? "From the band's raw beats. Two crossings close together flag a candidate episode, not a finding." : "From the band's raw beats, scored in this browser. A wellness screen, never a diagnosis.");
  return p;
}

/* ---------- 3. stopped: the one we wanted ---------- */
function stoppedPoster(evidence) {
  const neg = (evidence && evidence.completed_negative_results) || [];
  const rec = neg.find(e => /breathing-events/i.test(e.name || "")) || neg.find(e => /stopped by/i.test(e.result || ""));
  const big = h("span", { class: "stamp stamp--xl ap-stop__stamp", dataset: { grade: "stopped" } }, "Stopped");
  const p = poster("stop", "yellow", "We wanted this one to work. Stopped.", [
    h("h1", { class: "ap-h ap-h--stop" }, line("We wanted", "", 0), line("this one", "", 1), line("to work.", "", 2)),
    h("div", { class: "ap-stop__slip" },
      h("div", { class: "ap-stop__paper" },
        h("p", { class: "ap-slip__brand" }, h("b", {}, "Even Keel"), h("span", {}, "stopped by rule")),
        rec ? h("p", { class: "ap-stop__name" }, rec.name) : null,
        h("p", { class: "ap-stop__rule" }, "Stopped by its own go/no-go rule, written down before the result existed.")),
      big),
  ], "From the Lab: what failed gets a page, not a quiet delete.");
  return p;
}

/* ---------- 4. a receipt prints ---------- */
function receiptPoster(state, cards) {
  const c = state && state.meta && state.meta.counts;
  if (!c) return null;
  const row = (k, v) => has(v) ? h("p", { class: "receipt__row" }, h("span", {}, k), h("span", {}, fmt.int(v))) : null;
  const typed = h("p", { class: "ap-rc__typed" });
  const cardN = cards && cards.manifest && has(cards.manifest.card_count) ? cards.manifest.card_count : null;
  const m = state.meta;
  const paper = h("article", { class: "receipt ap-rc", "aria-hidden": "true" },
    h("div", { class: "ap-rc__roll" },
      h("p", { class: "ap-slip__brand" }, h("b", {}, "Even Keel"), h("span", {}, "receipt")),
      h("p", { class: "receipt__meta" }, has(m.generated_ms) ? `Printed ${fmt.stamp(m.generated_ms)}` : ""),
      h("hr", { class: "receipt__cut" }),
      row("45-second readings", c.readings),
      row("nights", c.nights),
      row("days with readings", c.days),
      row("breathing recordings", c.recordings),
      row("signed result cards", cardN),
      h("hr", { class: "receipt__cut" }),
      has(m.first_reading_ms) && has(m.last_reading_ms) ? h("p", { class: "receipt__row" }, h("span", {}, "readings from"), h("span", {}, `${fmt.dateOf(m.first_reading_ms)} to ${fmt.dateOf(m.last_reading_ms)}`)) : null,
      h("div", { class: "receipt__barcode" }),
      typed));
  const p = poster("receipt", "pink", "Every claim opens to its receipt.", [
    h("h1", { class: "ap-h ap-h--rc" }, line("Every claim", "", 0), line("opens to its", "", 1), line("receipt.", "", 2)),
    h("div", { class: "ap-rc__feed" }, h("div", { class: "ap-rc__slot" }), paper),
  ], "Printed from the app's own files: the wearer's readings and the signed cards.");
  const TEXT = "Wellness, not diagnosis.";
  let tw = null, t = 0;
  p.enter = () => {
    if (motion.reduced) { typed.textContent = TEXT; return; }
    typed.textContent = "";
    t = setTimeout(() => { tw = typewriter(typed, TEXT, { cps: 22 }); }, 3300);   // after the roll has printed
  };
  p.leave = () => { clearTimeout(t); if (tw) tw.cancel(); tw = null; };
  return p;
}

/* ---------- 5. the bench: 0 of N tested ---------- */
function benchPoster(manifest) {
  const items = ((manifest && manifest.items) || []).filter(e => e && e.title && e.url);
  const UNTESTED = new Set(["PROTOTYPE", "STUDY"]);                                 // the bench's two stamps: both mean "not yet tested"
  const bench = items.filter(e => UNTESTED.has(e.status));
  if (!bench.length) return null;
  const tested = bench.filter(e => !UNTESTED.has(e.status)).length;
  const tiles = bench.map((e, i) => h("li", { class: "ap-bench__tile", dataset: { status: e.status }, style: { "--i": i } },
    e.thumb ? h("img", { src: e.thumb, alt: "", decoding: "async", loading: "eager" }) : h("span", { class: "ap-bench__blank" }),
    h("span", { class: "ap-bench__title" }, e.title),
    h("span", { class: "stamp ap-bench__stamp" }, e.status)));
  const p = poster("bench", "blue", `${tested} of ${bench.length} tested. That is why they are on the bench.`, [
    h("h1", { class: "ap-h ap-h--bench" }, line(`${fmt.int(tested)} of ${fmt.int(bench.length)} tested.`, "", 0)),
    h("p", { class: "ap-h ap-bench__why" }, line("That is why they are on the bench.", "", 1)),
    h("ol", { class: "ap-bench__wall", "aria-hidden": "true" }, tiles),
  ], "From the Bench: built and working, each stamped until it is tested on people it has never seen.");
  return p;
}

/* ---------- 6. the name ---------- */
function namePoster() {
  return poster("name", "paper", "Even Keel. Shows its receipts.", [
    h("div", { class: "ap-name" },
      h("div", { class: "ap-name__mark" }, brandMark("ap-name__svg")),
      h("h1", { class: "ap-h ap-h--name" }, line("Even Keel", "", 0)),
      h("p", { class: "ap-h ap-name__line" }, line("shows its receipts.", "", 1))),
  ], "Wellness, not diagnosis.");
}

/* ---------- the loop ---------- */
const json = p => fetch(file(p), { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).catch(() => null);
const [state, evidence, cards, manifest] = await Promise.all([json("../../data/state.json"), json("../../data/evidence.json"), json("../../data/cards.json"), json("../manifest.json")]);
const posters = [mapPoster(state), fieldPoster(state), stoppedPoster(evidence), receiptPoster(state, cards), benchPoster(manifest), namePoster()].filter(Boolean);
posters.forEach((p, i) => {
  const pager = p.el.querySelector(".ap__pager");
  posters.forEach((_, k) => pager.append(h("li", { class: k === i ? "is-on" : null })));
  root.append(p.el);
});
try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]); } catch { /* fonts are optional */ }

let cur = -1, timer = 0, sweep = 0, pending = null;
function show(i) {
  const next = posters[i], prev = cur >= 0 && cur !== i ? posters[cur] : null;
  clearTimeout(sweep); if (pending) { const f = pending; pending = null; f(); }   // never leave an old poster standing
  next.el.hidden = false;
  next.el.classList.remove("is-in"); void next.el.offsetWidth; next.el.classList.add("is-in");   // restart its entrance
  next.el.style.zIndex = "2";
  if (prev) prev.el.style.zIndex = "1";
  if (next.enter) next.enter();
  const retire = () => { if (!prev) return; prev.el.hidden = true; prev.el.classList.remove("is-in"); prev.el.style.zIndex = ""; if (prev.leave) prev.leave(); };
  if (prev && !motion.reduced) {
    // the curtain: the poster slides in from the left while its content slides the other way, so the content stands still and is uncovered
    animate(next.el, [{ transform: "translateX(-100%)" }, { transform: "none" }], CURTAIN);
    animate(next.inner, [{ transform: "translateX(100%)" }, { transform: "none" }], CURTAIN);
    pending = retire;
    sweep = setTimeout(() => { pending = null; retire(); }, CURTAIN.duration + 60);
  } else retire();
  cur = i;
  if (!STILL && posters.length > 1) timer = setTimeout(() => show((cur + 1) % posters.length), HOLD);
}
const start = Math.min(posters.length, Math.max(1, Number(q.get("p")) || 1)) - 1;
show(start);
document.addEventListener("visibilitychange", () => {
  // a hidden tab draws nothing: hold the loop, and move on a full poster's time after it comes back
  if (document.hidden) { clearTimeout(timer); return; }
  if (!STILL && !gone) { clearTimeout(timer); timer = setTimeout(() => show((cur + 1) % posters.length), HOLD); }
});
