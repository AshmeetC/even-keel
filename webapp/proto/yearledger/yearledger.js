// ONE YEAR, 26 FORTNIGHTS: a made-up sample year in the Even Keel trial ledger.
// Pure ES module, zero network requests, zero libraries. Every number is an obviously round made-up figure.

const MEASURES = {
  hr: {
    name: "Sleeping heart rate",
    full: "sleeping heart rate, fixed window",
    unit: "bpm",
    step: 1,
    d: 0,
    dir: "lower",
  },
  rmssd: {
    name: "Beat-to-beat variation",
    full: "beat-to-beat variation, fixed window",
    unit: "ms",
    step: 5,
    d: 0,
    dir: "higher",
  },
  hours: {
    name: "Hours asleep",
    full: "hours asleep",
    unit: "h",
    step: 0.5,
    d: 1,
    dir: "higher",
  },
  score: {
    name: "Sleep score",
    full: "sleep score",
    unit: "points",
    step: 5,
    d: 0,
    dir: "higher",
  },
};

const VERDICT_LABEL = {
  moved: "MOVED IT",
  none: "NO CLEAR CHANGE",
  short: "NOT ENOUGH NIGHTS",
};

// 26 consecutive 14-night fortnights covering one year (364 days, Jan 1 to Dec 30).
// Plausible mix: 4 MOVED IT, 19 NO CLEAR CHANGE, 3 NOT ENOUGH NIGHTS.
// Every figure is intentionally round and clearly marked SAMPLE.
const RAW_TRIALS = [
  {
    n: 1, dates: "Jan 1 to 14", habit: "No screens in the last hour", measure: "hours", verdict: "none",
    onMed: 7.0, offMed: 7.0, lo: -0.5, hi: 0.5, p: "0.50",
    drops: [[9, "not followed"]], seed: 101,
  },
  {
    n: 2, dates: "Jan 15 to 28", habit: "No alcohol in the evening", measure: "hr", verdict: "moved",
    onMed: 50, offMed: 53, lo: -5, hi: -1, p: "0.01",
    drops: [[11, "no band reading"]], seed: 202,
  },
  {
    n: 3, dates: "Jan 29 to Feb 11", habit: "Bedroom window cracked open", measure: "hr", verdict: "none",
    onMed: 52, offMed: 52, lo: -2, hi: 2, p: "0.50",
    drops: [], seed: 303,
  },
  {
    n: 4, dates: "Feb 12 to 25", habit: "Warm shower before bed", measure: "rmssd", verdict: "none",
    onMed: 50, offMed: 50, lo: -5, hi: 5, p: "0.50",
    drops: [[5, "no band reading"]], seed: 404,
  },
  {
    n: 5, dates: "Feb 26 to Mar 11", habit: "No heavy meal after 8 PM", measure: "hr", verdict: "none",
    onMed: 51, offMed: 52, lo: -3, hi: 1, p: "0.25",
    drops: [[12, "not followed"]], seed: 505,
  },
  {
    n: 6, dates: "Mar 12 to 25", habit: "Morning walk outside", measure: "hours", verdict: "short",
    onMed: 7.0, offMed: 7.0,
    drops: [[2, "no band reading"], [5, "no band reading"], [6, "no band reading"], [9, "not followed"], [12, "no band reading"]],
    seed: 606,
  },
  {
    n: 7, dates: "Mar 26 to Apr 8", habit: "In bed 45 minutes earlier", measure: "hours", verdict: "moved",
    onMed: 8.0, offMed: 7.0, lo: 0.5, hi: 1.5, p: "0.01",
    drops: [[6, "not followed"]], seed: 707,
  },
  {
    n: 8, dates: "Apr 9 to 22", habit: "Herbal tea after dinner", measure: "score", verdict: "none",
    onMed: 75, offMed: 75, lo: -5, hi: 5, p: "0.50",
    drops: [], seed: 808,
  },
  {
    n: 9, dates: "Apr 23 to May 6", habit: "No work email after 7 PM", measure: "hr", verdict: "none",
    onMed: 52, offMed: 52, lo: -2, hi: 2, p: "0.50",
    drops: [[3, "not followed"], [10, "no band reading"]], seed: 909,
  },
  {
    n: 10, dates: "May 7 to 20", habit: "Blackout curtains closed", measure: "hours", verdict: "none",
    onMed: 7.5, offMed: 7.5, lo: -0.5, hi: 0.5, p: "0.50",
    drops: [], seed: 1010,
  },
  {
    n: 11, dates: "May 21 to Jun 3", habit: "Ten minutes of reading in bed", measure: "score", verdict: "none",
    onMed: 80, offMed: 80, lo: -5, hi: 5, p: "0.50",
    drops: [[8, "no band reading"]], seed: 1111,
  },
  {
    n: 12, dates: "Jun 4 to 17", habit: "Evening run finished by 6 PM", measure: "rmssd", verdict: "none",
    onMed: 55, offMed: 55, lo: -5, hi: 5, p: "0.50",
    drops: [[1, "not followed"]], seed: 1212,
  },
  {
    n: 13, dates: "Jun 18 to Jul 1", habit: "Phone left outside bedroom", measure: "hours", verdict: "none",
    onMed: 7.5, offMed: 7.0, lo: -0.5, hi: 1.0, p: "0.30",
    drops: [[13, "no band reading"]], seed: 1313,
  },
  {
    n: 14, dates: "Jul 2 to 15", habit: "Room fan on all night", measure: "hr", verdict: "short",
    onMed: 52, offMed: 52,
    drops: [[0, "no band reading"], [3, "no band reading"], [4, "no band reading"], [7, "no band reading"], [8, "no band reading"], [11, "no band reading"]],
    seed: 1414,
  },
  {
    n: 15, dates: "Jul 16 to 29", habit: "Paced breathing before bed", measure: "hr", verdict: "moved",
    onMed: 50, offMed: 52, lo: -4, hi: -1, p: "0.02",
    drops: [], seed: 1515,
  },
  {
    n: 16, dates: "Jul 30 to Aug 12", habit: "Short afternoon walk", measure: "rmssd", verdict: "none",
    onMed: 50, offMed: 50, lo: -5, hi: 5, p: "0.50",
    drops: [[4, "not followed"]], seed: 1616,
  },
  {
    n: 17, dates: "Aug 13 to 26", habit: "No dessert on weeknights", measure: "hr", verdict: "none",
    onMed: 52, offMed: 52, lo: -2, hi: 2, p: "0.50",
    drops: [[9, "no band reading"]], seed: 1717,
  },
  {
    n: 18, dates: "Aug 27 to Sep 9", habit: "Same wake time on weekends", measure: "score", verdict: "none",
    onMed: 80, offMed: 75, lo: -5, hi: 10, p: "0.25",
    drops: [[6, "not followed"]], seed: 1818,
  },
  {
    n: 19, dates: "Sep 10 to 23", habit: "Ten minutes of stretching", measure: "rmssd", verdict: "none",
    onMed: 55, offMed: 50, lo: -5, hi: 10, p: "0.30",
    drops: [], seed: 1919,
  },
  {
    n: 20, dates: "Sep 24 to Oct 7", habit: "Dim lamps after 9 PM", measure: "hours", verdict: "none",
    onMed: 7.0, offMed: 7.0, lo: -0.5, hi: 0.5, p: "0.50",
    drops: [[2, "no band reading"]], seed: 2020,
  },
  {
    n: 21, dates: "Oct 8 to 21", habit: "Lighter blanket at night", measure: "hr", verdict: "none",
    onMed: 53, offMed: 52, lo: -1, hi: 3, p: "0.80", otherWay: true,
    drops: [[10, "no band reading"]], seed: 2121,
  },
  {
    n: 22, dates: "Oct 22 to Nov 4", habit: "No caffeine after 2 PM", measure: "score", verdict: "moved",
    onMed: 85, offMed: 75, lo: 5, hi: 15, p: "0.01",
    drops: [[5, "not followed"]], seed: 2222,
  },
  {
    n: 23, dates: "Nov 5 to 18", habit: "No background audio at night", measure: "score", verdict: "none",
    onMed: 75, offMed: 75, lo: -5, hi: 5, p: "0.50",
    drops: [], seed: 2323,
  },
  {
    n: 24, dates: "Nov 19 to Dec 2", habit: "No late snacks after 9 PM", measure: "hr", verdict: "short",
    onMed: 52, offMed: 52,
    drops: [[1, "not followed"], [2, "no band reading"], [5, "no band reading"], [6, "no band reading"], [9, "not followed"], [10, "no band reading"], [13, "no band reading"]],
    seed: 2424,
  },
  {
    n: 25, dates: "Dec 3 to 16", habit: "Write tomorrow's list at 8 PM", measure: "hours", verdict: "none",
    onMed: 7.0, offMed: 7.0, lo: -0.5, hi: 0.5, p: "0.50",
    drops: [[7, "not followed"]], seed: 2525,
  },
  {
    n: 26, dates: "Dec 17 to 30", habit: "Extra glass of water at dinner", measure: "rmssd", verdict: "none",
    onMed: 50, offMed: 50, lo: -5, hi: 5, p: "0.50",
    drops: [[3, "no band reading"]], seed: 2626,
  },
];

/* ---------- deterministic helpers ---------- */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, r) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Balanced block-of-4 coin schedule (4, 4, 4, 2 -> 7 ON, 7 OFF). */
function makeSchedule(seed) {
  const r = rng(seed);
  const out = [];
  for (const b of [4, 4, 4, 2]) {
    const half = b / 2;
    const blk = [...Array(half).fill("ON"), ...Array(half).fill("OFF")];
    out.push(...shuffle(blk, r));
  }
  return out;
}

/** Symmetric round values around med so the median of usable nights equals med exactly. */
function makeArmValues(count, med, step, r) {
  if (count <= 0) return [];
  const vals = Array(count).fill(med);
  if (count >= 3) {
    vals[0] = med - step;
    vals[count - 1] = med + step;
  }
  return shuffle(vals, r);
}

const fmtNum = (v, d) => (d > 0 ? Number(v).toFixed(d) : String(Math.round(v)));
const fmtVal = (m, v) => `${fmtNum(v, m.d)} ${m.unit}`;
const fmtSignedNum = (m, v) => {
  const zero = Math.abs(v) < 1e-9;
  const sign = zero ? "" : v > 0 ? "+" : "-";
  return `${sign}${fmtNum(Math.abs(v), m.d)}`;
};
const fmtSigned = (m, v) => `${fmtSignedNum(m, v)} ${m.unit}`;
const fmtRange = (m, lo, hi) => `${fmtSignedNum(m, lo)} to ${fmtSignedNum(m, hi)} ${m.unit}`;

function buildTrial(raw) {
  const m = MEASURES[raw.measure];
  const order = makeSchedule(raw.seed);
  const dropMap = new Map(raw.drops);
  const r = rng(raw.seed + 999);

  // For short trials, guarantee at least one arm drops below 5 usable nights
  const onIdx = [];
  const offIdx = [];
  order.forEach((arm, k) => {
    if (!dropMap.has(k)) (arm === "ON" ? onIdx : offIdx).push(k);
  });

  const onVals = makeArmValues(onIdx.length, raw.onMed, m.step, r);
  const offVals = makeArmValues(offIdx.length, raw.offMed, m.step, r);
  let oi = 0;
  let fi = 0;

  const nights = order.map((arm, k) => {
    if (dropMap.has(k)) {
      return { k, arm, status: "miss", value: null, reason: dropMap.get(k) };
    }
    const value = arm === "ON" ? onVals[oi++] : offVals[fi++];
    return { k, arm, status: "used", value, reason: null };
  });

  const nOn = onIdx.length;
  const nOff = offIdx.length;
  const diff = raw.onMed - raw.offMed;
  // Subtle physical tilt (-0.75 to +0.75 deg) per slip so the wall feels pinned, never mechanical
  const rot = (((raw.seed % 11) - 5) * 0.14).toFixed(2) + "deg";

  return { ...raw, m, nights, nOn, nOff, diff, rot };
}

const TRIALS = RAW_TRIALS.map(buildTrial);

/* ---------- DOM helper ---------- */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k === "style" && typeof v === "object") {
      for (const [sk, sv] of Object.entries(v)) el.style.setProperty(sk, sv);
    } else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(typeof kid === "string" ? document.createTextNode(kid) : kid);
  }
  return el;
}

/** Deterministic till barcode mask from receipt text, matching webapp/js/ui/receipt.js */
function barcode(text) {
  const stops = [];
  let x = 0;
  for (const ch of String(text)) {
    const c = ch.charCodeAt(0);
    const bar = (c % 3) + 1;
    const gap = ((c >> 2) % 3) + 1;
    stops.push(`#000 ${x}px ${x + bar}px`, `#0000 ${x + bar}px ${x + bar + gap}px`);
    x += bar + gap;
  }
  const mask = `linear-gradient(90deg, ${stops.join(", ")}) 0 0 / ${x}px 100% repeat-x`;
  return h("div", {
    class: "yl-rc__barcode",
    "aria-hidden": "true",
    style: { "-webkit-mask": mask, mask },
  });
}

/* ---------- STATE & URL ---------- */
const params = new URLSearchParams(location.search);
if (params.get("motion") === "reduce") {
  document.documentElement.dataset.motion = "reduce";
}

const counts = {
  all: TRIALS.length,
  moved: TRIALS.filter(t => t.verdict === "moved").length,
  none: TRIALS.filter(t => t.verdict === "none").length,
  short: TRIALS.filter(t => t.verdict === "short").length,
};

let activeFilter = ["moved", "none", "short"].includes(params.get("filter")) ? params.get("filter") : "all";
let openIndex = null;
let lastTrigger = null;

const tallyEl = document.getElementById("tally");
const slipsEl = document.getElementById("slips");
const sheetEl = document.getElementById("sheet");
const rcEl = document.getElementById("rc");

/* ---------- RENDER TALLY / FILTER BAR ---------- */
const FILTERS = [
  { key: "all", label: "All slips", n: counts.all },
  { key: "moved", label: "Moved it", n: counts.moved },
  { key: "none", label: "No clear change", n: counts.none },
  { key: "short", label: "Not enough nights", n: counts.short },
];

function renderTally() {
  tallyEl.replaceChildren(
    ...FILTERS.map(f =>
      h("button", {
        class: "yl-tally__btn",
        type: "button",
        dataset: { filter: f.key },
        "aria-pressed": String(activeFilter === f.key),
        onclick: () => {
          activeFilter = activeFilter === f.key && f.key !== "all" ? "all" : f.key;
          syncFilter();
        },
      },
      h("span", { class: "yl-tally__n" }, String(f.n)),
      h("span", {}, f.label))
    )
  );
}

function syncFilter() {
  for (const btn of tallyEl.querySelectorAll(".yl-tally__btn")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.filter === activeFilter));
  }
  for (const slot of slipsEl.querySelectorAll(".yl-slot")) {
    const match = activeFilter === "all" || slot.dataset.verdict === activeFilter;
    slot.classList.toggle("is-dim", !match);
  }
}

/* ---------- RENDER THE 26-SLIP WALL ---------- */
function renderWall() {
  const items = TRIALS.map((t, idx) => {
    const num = String(t.n).padStart(2, "0");
    const usedOn = t.nOn;
    const usedOff = t.nOff;
    const missed = 14 - usedOn - usedOff;
    const markSummary = `14 nights: ${usedOn} ON, ${usedOff} OFF${missed ? `, ${missed} missing or not kept` : ""}.`;

    const slip = h("button", {
      class: "slip",
      type: "button",
      dataset: { verdict: t.verdict, n: String(t.n) },
      style: { "--rot": t.rot },
      "aria-label": `Sample fortnight ${t.n}, ${t.dates}. ${t.habit}. Measure: ${t.m.name}. ${VERDICT_LABEL[t.verdict]}. ${markSummary} Open full sample slip.`,
      onclick: e => openSlip(idx, e.currentTarget, { fromKeyboard: e.detail === 0 }),
    },
      h("span", { class: "slip__paper" },
        h("span", { class: "slip__top" },
          h("span", { class: "slip__num" }, `F${num}`),
          h("span", { class: "slip__dates" }, t.dates)),
        h("span", { class: "slip__body" },
          h("span", { class: "slip__habit" }, t.habit),
          h("span", { class: "slip__measure" }, t.m.name)),
        h("span", { class: "slip__nights", "aria-hidden": "true" },
          ...t.nights.map(x => h("span", {
            class: "slip__mark",
            dataset: { arm: x.arm, status: x.status },
          }))),
        h("span", { class: "slip__foot" },
          h("span", { class: "yl-stamp", dataset: { verdict: t.verdict } }, VERDICT_LABEL[t.verdict]))));

    return h("li", { class: "yl-slot", dataset: { verdict: t.verdict } }, slip);
  });

  // Closing poster block occupies the final 2 cells of the 7x4 wall on a 1440x900 projector
  const closing = h("li", { class: "yl-close" },
    h("p", { class: "yl-close__line" },
      h("span", { class: "yl-close__keep" }, "Keep what moves your nights,"),
      h("span", { class: "yl-close__drop" }, "drop what does not.")),
    h("p", { class: "yl-close__sub" },
      h("span", { class: "yl-close__count" }, `${counts.moved} of ${counts.all} moved it`),
      h("span", {}, "Sample year")));

  slipsEl.replaceChildren(...items, closing);
  syncFilter();
}

/* ---------- OPENED SAMPLE SLIP ---------- */
function verdictSentence(t) {
  if (t.verdict === "moved") {
    return `On these made-up nights, ${t.m.name.toLowerCase()} ran ${t.m.dir} on ON nights than on OFF nights by ${fmtVal(t.m, Math.abs(t.diff))}, clear of zero and past the coin-flip check. Worth keeping.`;
  }
  if (t.verdict === "short") {
    return `Only ${t.nOn} ON and ${t.nOff} OFF nights had usable readings, under the 5 on each side the rules ask for. No verdict either way.`;
  }
  return `No change clear enough to call on these made-up nights. Either the habit does little here, or any shift is smaller than 14 nights can see.${t.otherWay ? " The nights leaned the other way from the direction named at the start, which is noted in words and never stamped." : ""} Safe to drop.`;
}

function buildReceiptContent(idx, { animateStamp = true } = {}) {
  const t = TRIALS[idx];
  const prevIdx = (idx + TRIALS.length - 1) % TRIALS.length;
  const nextIdx = (idx + 1) % TRIALS.length;
  const dropped = t.nights.filter(x => x.status === "miss");
  const row = (k, v) => h("p", { class: "yl-rc__row" }, h("span", {}, k), h("span", {}, v));
  const code = `SAMPLE YEAR-LEDGER F${String(t.n).padStart(2, "0")}/26 ${t.verdict.toUpperCase()}`;

  const summaryRows = t.verdict === "short"
    ? [
        row("Usable ON nights (need 5)", `${t.nOn} of 7`),
        row("Usable OFF nights (need 5)", `${t.nOff} of 7`),
        row("Difference, ON minus OFF", "Not computed"),
      ]
    : [
        row(`ON nights, round median (${t.nOn})`, fmtVal(t.m, t.onMed)),
        row(`OFF nights, round median (${t.nOff})`, fmtVal(t.m, t.offMed)),
        row("Difference, ON minus OFF", fmtSigned(t.m, t.diff)),
        row("90% range, round sample", fmtRange(t.m, t.lo, t.hi)),
        row("Coin-flip check, round sample", `p = ${t.p}`),
      ];

  rcEl.replaceChildren(
    h("header", { class: "yl-rc__sample" },
      h("div", { class: "yl-rc__sample-left" },
        h("span", { class: "yl-rc__sample-word" }, "SAMPLE"),
        h("span", { class: "yl-rc__sample-sub" }, "Made-up trial, round figures only")),
      h("button", { class: "yl-rc__close", type: "button", onclick: () => closeSlip() }, "Close")),
    h("div", { class: "yl-rc__roll", tabindex: "0" },
      h("p", { class: "yl-rc__topmeta" },
        h("span", { class: "yl-rc__brand" }, "Even Keel"),
        h("span", {}, `Fortnight ${t.n} of 26 · ${t.dates}`)),
      h("h2", { class: "yl-rc__habit", id: "rc-habit" }, t.habit),
      h("p", { class: "yl-rc__measure" }, `Measure: ${t.m.full}. Named at the start: ${t.m.dir} on ON nights.`),
      h("div", { class: "yl-rc__stampbox" },
        h("span", {
          class: "yl-stamp yl-rc__stamp" + (animateStamp ? " is-fresh" : ""),
          dataset: { verdict: t.verdict },
        }, VERDICT_LABEL[t.verdict])),
      h("hr", { class: "yl-rc__cut" }),
      h("p", { class: "yl-rc__h" }, "14 made-up nights, coin order"),
      h("ol", { class: "yl-rc__cells", "aria-label": "14 nights in coin order" },
        ...t.nights.map(x => h("li", { class: "yl-rc__cell", dataset: { arm: x.arm, status: x.status } },
          h("span", { class: "yl-rc__cell-n" }, String(x.k + 1)),
          h("span", { class: "yl-rc__cell-arm" }, x.arm),
          h("span", { class: "yl-rc__cell-val" }, x.status === "used" ? fmtNum(x.value, t.m.d) : x.reason === "not followed" ? "skip" : "none")))),
      h("hr", { class: "yl-rc__cut" }),
      h("p", { class: "yl-rc__h" }, "Round sample summary"),
      h("div", { class: "yl-rc__rows" }, ...summaryRows),
      h("p", { class: "yl-rc__say", dataset: { verdict: t.verdict } }, verdictSentence(t)),
      h("hr", { class: "yl-rc__cut" }),
      h("p", { class: "yl-rc__h" }, `Nights dropped (${dropped.length})`),
      dropped.length
        ? h("ul", { class: "yl-rc__drops" },
            ...dropped.map(x => h("li", {}, `Night ${x.k + 1} (${x.arm}): ${x.reason}.`)))
        : h("p", { class: "yl-rc__measure" }, "None. All 14 made-up nights counted."),
      barcode(code),
      h("p", { class: "yl-rc__code" }, code),
      h("p", { class: "yl-rc__foot" }, "SAMPLE ONLY. Made-up round figures to show what a year in the ledger looks like. Not from any band or person. Even Keel is a wellness tool, never a medical test."),
      h("div", { class: "yl-rc__nav" },
        h("button", { class: "yl-rc__navbtn", type: "button", onclick: () => openSlip(prevIdx) }, `Previous (F${String(TRIALS[prevIdx].n).padStart(2, "0")})`),
        h("button", { class: "yl-rc__navbtn", type: "button", onclick: () => openSlip(nextIdx) }, `Next (F${String(TRIALS[nextIdx].n).padStart(2, "0")})`)))
  );
}

function openSlip(idx, trigger, { instant = false, fromKeyboard = false } = {}) {
  if (trigger) lastTrigger = trigger;
  openIndex = idx;
  buildReceiptContent(idx, { animateStamp: !instant });
  if (!sheetEl.open) {
    sheetEl.showModal();
    if (instant) sheetEl.classList.add("is-open");
    else requestAnimationFrame(() => requestAnimationFrame(() => sheetEl.classList.add("is-open")));
  }
  const roll = rcEl.querySelector(".yl-rc__roll");
  if (roll) roll.scrollTop = 0;
  if (fromKeyboard) {
    const closeBtn = rcEl.querySelector(".yl-rc__close");
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  } else {
    rcEl.focus({ preventScroll: true });
  }
}

function closeSlip() {
  if (!sheetEl.open) return;
  sheetEl.classList.remove("is-open");
  const done = () => {
    if (sheetEl.open) sheetEl.close();
    openIndex = null;
    if (lastTrigger && lastTrigger.isConnected) lastTrigger.focus({ preventScroll: true });
  };
  if (document.documentElement.dataset.motion === "reduce") done();
  else setTimeout(done, 240);
}

sheetEl.addEventListener("cancel", e => {
  e.preventDefault();
  closeSlip();
});
sheetEl.addEventListener("click", e => {
  if (e.target.hasAttribute("data-close")) closeSlip();
});
document.addEventListener("keydown", e => {
  if (!sheetEl.open || openIndex === null) return;
  if (e.key === "ArrowLeft") {
    e.preventDefault();
    openSlip((openIndex + TRIALS.length - 1) % TRIALS.length);
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    openSlip((openIndex + 1) % TRIALS.length);
  }
});

/* ---------- INIT ---------- */
renderTally();
renderWall();

const initialSlip = Number(params.get("slip"));
if (Number.isInteger(initialSlip) && initialSlip >= 1 && initialSlip <= TRIALS.length) {
  openSlip(initialSlip - 1, null, { instant: true });
}

if (params.get("scroll") === "end") {
  requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight));
}
