// THE TILL ROLL: the wearer's last two weeks as a paper receipt to hold, hand over or pin up.
// Every number is read from data/state.json and data/evidence.json, or computed from them with the app's own code:
//   nights and the 7-day window  -> js/screens/nights/model.js (buildNights, debtWindow), the same rule as the Nights ledger
//   the total short of the line  -> state.nightly.summary.regularity.sleep_debt, exactly what the Nights ledger prints
//   the refusals                 -> evidence.json completed_negative_results graded "stopped", through sayEvidence()
// URL: ?width=80|58 (roll width, default 80)  ?paper=letter|roll (default letter)
import { h, s } from "../../js/ui/dom.js";
import { fmt } from "../../js/ui/format.js";
import { has, buildNights, debtWindow, dateMs } from "../../js/screens/nights/model.js";
import { initReceipts, receiptEntries, sayEvidence } from "../../js/ui/receipt.js";
import { gradeFor } from "../../js/ui/grades.js";

const q = new URLSearchParams(location.search);
const WIDTH = q.get("width") === "58" ? 58 : 80;
const PAPER = q.get("paper") === "roll" ? "roll" : "letter";
const PRINTABLE = { 80: 72, 58: 48 };                 // what an 80 / 58 mm thermal head actually prints across
const DAY = 86400000;
const root = document.documentElement;
root.dataset.width = WIDTH; root.dataset.paper = PAPER;
// letter: the full roll width, with cut marks to trim along; roll: the printable width, edge to edge
root.style.setProperty("--col", `${PAPER === "roll" ? PRINTABLE[WIDTH] : WIDTH}mm`);
document.getElementById("page-rule").textContent = "@page { margin: 0; }";

const status = document.getElementById("status");
const rc = document.getElementById("rc");

/* ---------- controls ---------- */
for (const a of document.querySelectorAll(".pr-seg__opt")) {
  const p = new URLSearchParams(location.search);
  if (a.dataset.width) p.set("width", a.dataset.width);
  if (a.dataset.paper) p.set("paper", a.dataset.paper);
  a.href = "?" + p.toString();
  const on = a.dataset.width ? Number(a.dataset.width) === WIDTH : a.dataset.paper === PAPER;
  if (on) a.setAttribute("aria-current", "true");
}
document.getElementById("print").addEventListener("click", () => window.print());

const HOW = {
  letter: [
    "Press PRINT (or Ctrl+P). Destination: your printer, or Save as PDF.",
    "More settings: Paper size Letter, Scale Default (100), Margins None.",
    "Untick Headers and footers. Background graphics can stay off: the receipt is black ink on white.",
    `It prints as one ${WIDTH} mm strip down the middle of the page. Cut along the dashed lines.`,
  ],
  roll: [
    "Press PRINT (or Ctrl+P). Destination: the receipt printer.",
    `More settings: Paper size the ${WIDTH} mm roll (the longest length it offers), Scale Default (100), Margins None.`,
    "Untick Headers and footers. Background graphics can stay off.",
    `Prints ${PRINTABLE[WIDTH]} mm wide, the area a${WIDTH === 80 ? "n" : ""} ${WIDTH} mm head reaches, in one piece.`,
  ],
};
document.getElementById("how").replaceChildren(...HOW[PAPER].map(t => h("li", {}, t)));

/* ---------- helpers ---------- */
const day = d => fmt.day(d, { weekday: "short", month: "short", day: "numeric" });
const ymdOf = ms => new Date(ms).toLocaleDateString("en-CA");          // the viewer's local calendar date
const addDays = (ymd, n) => new Date(dateMs(ymd) + n * DAY).toISOString().slice(0, 10);
const row = (k, v, cls = "") => h("p", { class: "rc-row " + cls }, h("span", {}, k), h("span", {}, v));
const rule = (cls = "") => h("hr", { class: "rc-rule " + cls });
const NUMBER_WORD = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = n => NUMBER_WORD[n] ?? fmt.int(n);
const vsLine = (target, hours) => {
  if (!has(hours)) return "no reading";
  const d = target - hours;
  return Math.abs(d) < 0.05 ? "on the line" : d > 0 ? `short ${fmt.num(d, 1)}` : `over ${fmt.num(-d, 1)}`;
};

/** one night's hours against the reference line: a black bar, a tall tick at the line */
function nightBar(hours, target, max) {
  const x = v => (v / max) * 100;
  return s("svg", { class: "rc-bar", viewBox: "0 0 100 10", preserveAspectRatio: "none", "aria-hidden": "true" },
    s("rect", { x: 0, y: 3.5, width: 100, height: 3, class: "rc-bar__track" }),
    has(hours) && s("rect", { x: 0, y: 1.5, width: x(Math.min(hours, max)), height: 7, class: "rc-bar__fill" }),
    s("rect", { x: x(target) - 0.9, y: 0, width: 1.8, height: 10, class: "rc-bar__line" }));
}

/** a small barcode drawn from the receipt's own data: each character sets one bar and one gap */
function barcode(text) {
  const bars = []; let x = 0;
  for (const ch of text) {
    const c = ch.charCodeAt(0), bar = (c % 3) + 1, gap = ((c >> 2) % 3) + 1;
    bars.push([x, bar]); x += bar + gap;
  }
  return s("svg", { class: "rc-code__bars", viewBox: `0 0 ${x} 20`, preserveAspectRatio: "none", "aria-hidden": "true" },
    bars.map(([bx, w]) => s("rect", { x: bx, y: 0, width: w, height: 20 })));
}

/* ---------- the receipt ---------- */
function build(state, evidence) {
  const rows = buildNights(state);
  if (!rows.length) throw new Error("state.json has no nights");

  // the last two weeks: 14 calendar days ending with the newest day of readings
  const lastDay = state.days?.length ? state.days[state.days.length - 1].local_date : rows[rows.length - 1].date;
  const firstDay = addDays(lastDay, -13);
  const inRange = d => d >= firstDay && d <= lastDay;
  const nights = rows.filter(r => inRange(r.date));

  // the Nights ledger's 7-day tab, computed the same way (js/screens/nights.js ledger())
  const debt = state.nightly?.summary?.regularity?.sleep_debt || {};
  const target = has(debt.target_h) ? debt.target_h : 7;
  const last = rows[rows.length - 1];
  const win = has(debt.target_h) ? debtWindow(rows, last, debt.window_days || 7) : [];
  const inWin = new Set(win.map(r => r.date));
  let mainShort = 0;
  for (const r of win) if (has(r.hours)) mainShort += target - r.hours;
  const other = has(debt.value_h) ? (debt.value_h > 0 ? mainShort - debt.value_h : null) : null;

  // readings that crossed the rhythm line
  const R = state.readings || {}, line = state.thresholds?.rhythm_learned;
  const flagged = (R.t_ms || []).map((t, i) => i).filter(i => R.rhythm_flag[i] === 1 && inRange(ymdOf(R.t_ms[i])));
  const nReadings = (R.t_ms || []).filter(t => inRange(ymdOf(t))).length;

  // what the app refused to say: the completed negative results it grades "stopped"
  initReceipts({ evidence, state });
  const refused = receiptEntries().filter(e => e.kind === "negative" && gradeFor(e.key).grade === "stopped");

  /* header */
  const head = h("header", { class: "rc-head" },
    h("p", { class: "rc-brand" }, "Even Keel"),
    h("p", { class: "rc-sub" }, "The wearer's last two weeks"),
    h("p", { class: "rc-range" }, `${day(firstDay)} to ${day(lastDay)}, ${firstDay.slice(0, 4)}`),
    h("p", { class: "rc-meta" }, `${fmt.plural(nights.length, "recorded night")} · ${fmt.int(nReadings)} readings`),
    h("p", { class: "rc-meta" }, `From the band's records, built ${state.meta?.generated_local ?? "not available"}. Not live.`));

  /* nights */
  const maxH = Math.max(9, Math.ceil(Math.max(...nights.map(r => r.hours).filter(has), 0)));
  const list = [];
  let prev = null, winOpened = false;
  const gap = (a, b) => {           // calendar days between two dates with no night on file
    const from = addDays(a, 1), to = addDays(b, -1);
    if (from > to) return null;
    return h("p", { class: "rc-night rc-night--gap" },
      h("span", { class: "rc-night__date" }, from === to ? day(from) : `${fmt.dayShort(from)} to ${fmt.dayShort(to)}`),
      h("span", { class: "rc-night__vs" }, "no night on file"));
  };
  for (const r of nights) {
    if (prev) list.push(gap(prev, r.date));
    if (!winOpened && inWin.has(r.date)) {
      winOpened = true;
      list.push(h("p", { class: "rc-wintag" }, h("span", {}, `the ${fmt.int(debt.window_days || 7)}-day tab starts here`)));
    }
    list.push(h("p", { class: "rc-night" + (inWin.has(r.date) ? " is-win" : "") },
      h("span", { class: "rc-night__date" }, day(r.date)),
      nightBar(r.hours, target, maxH),
      h("span", { class: "rc-night__h" }, has(r.hours) ? `${fmt.num(r.hours, 1)} h` : "—"),
      h("span", { class: "rc-night__vs" }, vsLine(target, r.hours))));
    prev = r.date;
  }
  if (prev && prev < lastDay) list.push(gap(prev, addDays(lastDay, 1)));

  const sleep = h("section", { class: "rc-sec" },
    h("p", { class: "rc-h" }, h("span", {}, "Night"), h("span", {}, `asleep · against ${fmt.num(target, 0)} h`)),
    h("p", { class: "rc-scale", "aria-hidden": "true" }, h("span", {}, "0"), h("span", { style: { left: `${(target / maxH) * 100}%` } }, `${fmt.num(target, 0)} h`)),
    list);

  /* the 7-day total, as the Nights ledger prints it */
  const total = h("section", { class: "rc-sec rc-total" },
    win.length > 0 && row("main sleeps, net", mainShort >= 0 ? `short ${fmt.num(mainShort, 1)}` : `over ${fmt.num(-mainShort, 1)}`),
    has(other) && Math.abs(other) >= 0.05 && row("other sleep in those days", `${other > 0 ? "covers" : "adds"} ${fmt.num(Math.abs(other), 1)}`),
    has(debt.value_h) && debt.value_h === 0 && mainShort > 0 && row("other sleep in those days", `covers ${fmt.num(mainShort, 1)} or more`),
    rule("rc-rule--thin"),
    h("p", { class: "rc-big" }, h("span", {}, "Short of the line"), h("b", {}, has(debt.value_h) ? `${fmt.num(debt.value_h, 1)} h` : "n/a")),
    h("p", { class: "rc-say" }, has(debt.value_h)
      ? `${fmt.num(debt.value_h, 1)} h short of the ${fmt.num(target, 0)} h reference line over the last ${fmt.plural(debt.nights, "recorded night")}, ${fmt.int(debt.window_days || 7)} days to ${day(last.date)}, other sleep counted. Missing nights are not filled in. ${fmt.num(target, 0)} h is a line to measure against, not your sleep need.`
      : `Not available: ${debt.reason || "too few nights"}.`));

  /* rhythm */
  const rhythm = h("section", { class: "rc-sec rc-rhythm" },
    h("p", { class: "rc-h" }, h("span", {}, `${word(flagged.length)} reading${flagged.length === 1 ? "" : "s"} crossed the rhythm line`)),
    h("p", { class: "rc-meta" }, `Learned rhythm score above ${fmt.num(line, 3)}, the app's line. Each one flags a candidate irregular-rhythm episode.`),
    flagged.map(i => h("p", { class: "rc-flag" },
      h("span", {}, fmt.stamp(R.t_ms[i])),
      h("span", {}, `${R.asleep[i] ? "asleep" : "awake"} · ${fmt.num(R.hr[i], 0)} bpm · score ${fmt.num(R.rhythm_learned[i], 3)}`))),
    h("div", { class: "rc-held" },
      h("span", { class: "stamp rc-stamp", dataset: { grade: "stopped" } }, "Held back"),
      h("p", {}, h("b", {}, "Held back: one reading is not a finding."), " No alert was raised. A low score is not reassurance.")));

  /* refusals */
  const refusals = h("section", { class: "rc-sec rc-refused" },
    h("p", { class: "rc-h" }, h("span", {}, `${word(refused.length)} things it refused to say`)),
    h("ol", {}, refused.map(e => h("li", {},
      h("b", {}, e.name),
      h("span", {}, sayEvidence(e.entry.result))))),
    h("span", { class: "stamp rc-stamp rc-stamp--refused", dataset: { grade: "stopped" } }, "Not shown"));

  /* footer: the barcode is the data itself, one character per bar */
  const code = [
    "EK", firstDay.slice(5).replace("-", "") + "-" + lastDay.slice(5).replace("-", ""),
    nights.map(r => (has(r.hours) ? Math.round(r.hours * 10) : "x")).join("."),
    "D" + (has(debt.value_h) ? fmt.num(debt.value_h, 1) : "x") + "/" + (debt.nights ?? "x"),
    "R" + flagged.length, "N" + refused.length,
  ].join(" ");
  const foot = h("footer", { class: "rc-foot" },
    h("p", { class: "rc-close" }, "It does not say why, and it does not tell you what to do. A wellness tool, not a diagnosis."),
    h("div", { class: "rc-code" }, barcode(code), h("p", {}, code)),
    h("p", { class: "rc-last" }, "We would rather tell you three true things than ten comforting ones."));

  rc.replaceChildren(h("div", { class: "rc-paper" }, head, rule(), sleep, rule(), total, rule(), rhythm, rule(), refusals, rule(), foot));
  return { nights: nights.length, flagged: flagged.length, refused: refused.length, code };
}

/* ---------- letter paper: keep the strip on one page ---------- */
// Chrome lays a printed page out at 96 px per inch. Letter with margins None is 11 in tall; the strip starts 0.45 in down
// and keeps 0.45 in clear at the foot (the printer's unprintable edge). If it is taller than that, the type shrinks
// (zoom) while the strip keeps its width, found by bisection; on a receipt roll it is never shrunk.
const ROOM_PX = (11 - 0.9) * 96;
function fitForPrint() {
  rc.style.removeProperty("--fit");
  if (PAPER !== "letter") return 1;
  root.classList.add("is-measuring");
  const tall = f => { rc.style.setProperty("--fit", String(f)); return rc.getBoundingClientRect().height; };
  let f = 1;
  if (tall(1) > ROOM_PX) {
    let lo = 0.4, hi = 1;
    for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (tall(mid) <= ROOM_PX) lo = mid; else hi = mid; }
    f = Math.floor(lo * 1000) / 1000;
  }
  root.classList.remove("is-measuring");
  if (f < 1) rc.style.setProperty("--fit", String(f)); else rc.style.removeProperty("--fit");
  root.dataset.fit = String(f);
  return f;
}
addEventListener("beforeprint", fitForPrint);
addEventListener("afterprint", () => rc.style.removeProperty("--fit"));

/* ---------- load ---------- */
const get = p => fetch(p, { cache: "no-store" }).then(r => { if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.json(); });
Promise.all([get("../../data/state.json"), get("../../data/evidence.json")])
  .then(([state, evidence]) => {
    const out = build(state, evidence);
    status.textContent = `${fmt.plural(out.nights, "night")}, ${word(out.flagged)} rhythm readings, ${word(out.refused)} refusals, read from state.json and evidence.json.`;
    root.dataset.ready = "1";
    const note = () => { const f = fitForPrint(); rc.style.removeProperty("--fit");
      if (PAPER === "letter") status.textContent += f < 1 ? ` On Letter the type prints at ${Math.round(f * 100)}% so the strip fits one page.` : " It fits one Letter page at full size."; };
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { root.dataset.fonts = "1"; note(); });
  })
  .catch(err => {
    rc.replaceChildren(h("div", { class: "rc-paper" }, h("p", { class: "rc-h" }, "Could not read the data"), h("p", {}, String(err.message || err))));
    status.textContent = "The data did not load. Open this page from the app's server (run_demo.ps1).";
  });
