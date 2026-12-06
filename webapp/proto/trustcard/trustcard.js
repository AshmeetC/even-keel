// TRUST CARD (prototype): a weekly card the wearer can send to one person they trust.
// Built in this browser from data/state.json. It carries only how each night sat against the wearer's own usual
// (inside / off / too early to judge, shorter than usual, which measure moved) and never a raw value. Nothing is sent.
//
// URL: ?view=send|get  &demo=off (SIMULATED off week)  &to=  &from=  &note=  &c=<card payload, from a copied link>  &at=preview|why
import { h, s } from "../../js/ui/dom.js";
import { fmt } from "../../js/ui/format.js";
import { median } from "../../js/ui/chart.js";
import { initReceipts, receiptTab, openReceipt } from "../../js/ui/receipt.js";
import { motion } from "../../js/ui/motion.js";

const Q = new URLSearchParams(location.search);
if (Q.get("motion") === "reduce") motion.force("reduce");
const main = document.getElementById("main");

const SHORT_H = 1.5;                       // a night counts as "shorter than usual" at 1.5 h or more under the wearer's own median
const MIN_PRIOR = 3;                       // earlier nights needed before a night's sleep can be compared
const CH = { hr_bpm: ["heart rate", "h"], ln_rmssd: ["beat-to-beat variation", "v"], breath_per_min: ["breathing", "b"], skin_temp_c: ["skin temperature", "t"], spo2_pct: ["blood oxygen", "o"] };
const CODE2CH = Object.fromEntries(Object.entries(CH).map(([k, [, c]]) => [c, k]));
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven"];
const word = n => WORDS[n] ?? String(n);
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const plural = (n, one, many) => (n === 1 ? one : many);
const listAnd = a => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);

/* ---------------- the card, as data ---------------- */
function buildWeek(state) {
  const all = state.nights || [];
  const byDate = new Map((state.nightly?.nights || []).map(n => [n.date, n]));
  const week = all.slice(-7);
  const first = all.length - week.length;
  return week.map((n, k) => {
    const gi = first + k;
    const flag = n.nightly?.off_usual_flag;
    const status = flag === true ? "o" : flag === false ? "i" : "e";
    const moved = (byDate.get(n.date)?.off_usual?.off_channels || []).filter(c => CH[c]).map(c => CH[c][1]).join("");
    const prior = all.slice(0, gi).map(m => m.hours_asleep).filter(has);
    const short = has(n.hours_asleep) && prior.length >= MIN_PRIOR ? n.hours_asleep - median(prior) <= -SHORT_H : null;
    const dow = (fmt.ymd(n.date).getUTCDay() + 6) % 7;
    return { status, moved, short, dow, _date: n.date };   // _date never leaves: it is not in the payload
  });
}

function toPayload(week, extra) {
  return {
    v: 1,
    d: week[0]?.dow ?? 0,                                        // weekday of the first night (no calendar date)
    n: week.map(w => w.status).join(""),                         // i inside, o off, e too early to judge
    s: week.map(w => (w.short === null ? "-" : w.short ? "1" : "0")).join(""),
    m: week.map(w => w.moved || ".").join(" "),                  // which measure moved, by letter; never by how much
    to: extra.to, from: extra.from, ...(extra.note ? { note: extra.note } : {}), ...(extra.sim ? { sim: 1 } : {}),
  };
}
const b64 = str => btoa(unescape(encodeURIComponent(str))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = str => decodeURIComponent(escape(atob(str.replace(/-/g, "+").replace(/_/g, "/"))));
function fromPayload(p) {
  const n = String(p.n || ""), sh = String(p.s || ""), mv = String(p.m || "").split(" ");
  return [...n].map((st, k) => ({ status: "ioe".includes(st) ? st : "e", short: sh[k] === "1" ? true : sh[k] === "0" ? false : null,
    moved: mv[k] && mv[k] !== "." ? mv[k] : "", dow: ((Number(p.d) || 0) + k) % 7 }));
}

function summarise(week) {
  const c = { i: 0, o: 0, e: 0 };
  for (const w of week) c[w.status]++;
  const short = week.filter(w => w.short === true).length;
  const shortKnown = week.filter(w => w.short !== null).length;
  const alone = week.filter(w => w.status !== "o" && w.moved);      // a measure moved, but one measure alone does not make a flag
  const offNights = week.filter(w => w.status === "o");
  return { ...c, total: week.length, short, shortKnown, alone, offNights };
}
const chNames = codes => [...codes].map(c => CH[CODE2CH[c]]?.[0]).filter(Boolean);

/** The card as plain text: exactly what "Copy as text" puts on the clipboard. */
function cardText(card, link) {
  const { sum, week, to, from, note, sim } = card;
  const L = [];
  L.push("EVEN KEEL · WEEKLY CARD" + (sim ? " · SIMULATED" : ""));
  L.push(`For ${to}, from ${from}`);
  L.push(`${sum.total} nights, ${DAYS[week[0].dow]} to ${DAYS[week[week.length - 1].dow]}`);
  L.push("");
  L.push(`Off my usual range: ${sum.o} ${plural(sum.o, "night", "nights")}${sum.o ? " (" + sum.offNights.map(w => DAYS[w.dow]).join(", ") + ")" : ""}`);
  L.push(`Inside my usual range: ${sum.i} of ${sum.total}`);
  if (sum.e) L.push(`Too early to judge: ${sum.e}`);
  L.push(`Shorter than my usual: ${sum.short} ${plural(sum.short, "night", "nights")}`);
  for (const w of sum.alone) L.push(`${DAYS[w.dow]}: ${listAnd(chNames(w.moved))} moved alone (not enough for a flag)`);
  if (note) L.push("", `"${note}"`);
  L.push("");
  L.push("Only changes from my own usual. No heart rate, no times, no dates.");
  L.push(sum.o ? "Off the usual range describes a night. It never says why, and it is not a medical finding." :
    "A quiet card is not proof I'm well. Call anyway.");
  L.push("Even Keel prototype. Not yet tested on people it has never seen. Wellness, not diagnosis.");
  if (link) L.push("", link);
  return L.join("\n");
}

/* ---------------- the card, as paper ---------------- */
function nightStrip(week, { big = false } = {}) {
  return h("ol", { class: "tc-strip" + (big ? " tc-strip--big" : ""), "aria-label": "One square per night" },
    week.map(w => h("li", { class: "tc-night", dataset: { st: w.status, short: w.short ? "1" : "0" },
      title: `${DAYS_LONG[w.dow]}: ${w.status === "i" ? "inside the usual range" : w.status === "o" ? "off the usual range" : "too early to judge"}${w.short ? ", shorter than usual" : ""}` },
      h("span", { class: "tc-night__sq" }, w.status === "o" ? "off" : ""),
      h("span", { class: "tc-night__day" }, DAYS[w.dow].slice(0, 2)),
      h("span", { class: "tc-night__short" }, w.short ? "short" : ""))));
}

function row(k, v) { return h("div", { class: "receipt__row" }, h("span", {}, k), h("span", {}, v)); }

function cardEl(card, { received = false } = {}) {
  const { sum, week, to, from, note, sim } = card;
  const quiet = sum.o === 0;
  return h("article", { class: "receipt tc-card" + (received ? " tc-card--got" : ""), "aria-label": "The weekly card" },
    h("div", { class: "tc-card__roll" },
      h("div", { class: "tc-card__top" }, h("span", { class: "receipt__brand" }, "Even Keel"), h("span", { class: "tc-card__kind" }, "Weekly card")),
      h("p", { class: "tc-card__who" }, `For ${to} · from ${from}`),
      sim && h("span", { class: "chip chip--sim tc-card__sim" }, "Simulated week"),
      h("hr", { class: "receipt__cut" }),
      h("div", { class: "tc-card__hero" },
        h("span", { class: "num tc-card__num" }, String(sum.o)),
        h("span", { class: "tc-card__numlab" }, `${plural(sum.o, "night", "nights")} off my usual range`)),
      nightStrip(week),
      h("div", { class: "tc-legend", "aria-hidden": "true" },
        h("span", { dataset: { st: "i" } }, "inside"), h("span", { dataset: { st: "o" } }, "off"), h("span", { dataset: { st: "e" } }, "too early")),
      h("hr", { class: "receipt__cut" }),
      h("div", { class: "tc-card__rows" },
        row("Inside my usual range", `${sum.i} of ${sum.total}`),
        row("Off my usual range", sum.o ? sum.offNights.map(w => DAYS[w.dow]).join(", ") : "none"),
        sum.e ? row("Too early to judge", String(sum.e)) : null,
        row("Shorter than my usual", `${sum.short} ${plural(sum.short, "night", "nights")}`),
        sum.alone.map(w => row(`${DAYS[w.dow]}: moved alone`, chNames(w.moved).join(", ")))),
      note && h("p", { class: "receipt__quote tc-card__note" }, `"${note}"`),
      h("hr", { class: "receipt__cut" }),
      h("div", { class: "tc-card__foot" },
        h("p", {}, "Only changes from my own usual. No heart rate, no times, no dates."),
        h("span", { class: "stamp tc-card__stamp", dataset: { kind: quiet ? "quiet" : "off" } }, quiet ? "Not an all-clear" : "Off usual range"),
        h("p", { class: "tc-card__caveat" }, quiet ? "A quiet card is not proof I'm well. Call anyway." : "Off the usual range describes a night. It never says why, and it is not a medical finding.")),
      h("p", { class: "tc-card__fine" }, "Even Keel prototype · not yet tested on people it has never seen · wellness, not diagnosis")));
}

/* ---------------- save as picture: the card drawn again on a canvas ---------------- */
async function savePicture(card, { show = false } = {}) {
  await document.fonts.ready;
  const { sum, week, to, from, note, sim } = card;
  const W = 640, P = 40, sc = 2;
  const lines = [["Inside my usual range", `${sum.i} of ${sum.total}`], ["Off my usual range", sum.o ? sum.offNights.map(w => DAYS[w.dow]).join(", ") : "none"]];
  if (sum.e) lines.push(["Too early to judge", String(sum.e)]);
  lines.push(["Shorter than my usual", `${sum.short} ${plural(sum.short, "night", "nights")}`]);
  for (const w of sum.alone) lines.push([`${DAYS[w.dow]}: moved alone`, chNames(w.moved).join(", ")]);
  const Hh = 640 + lines.length * 34 + (note ? 70 : 0) + (sim ? 30 : 0);
  const cv = document.createElement("canvas"); cv.width = W * sc; cv.height = Hh * sc;
  const g = cv.getContext("2d"); g.scale(sc, sc);
  const INK = "#0C0A08", RC = "#FFFCF2";
  g.fillStyle = "#F2E8D3"; g.fillRect(0, 0, W, Hh);
  // the slip, with torn top and bottom edges
  g.fillStyle = RC; g.beginPath(); const z = 8;
  g.moveTo(16, 20); for (let x = 16; x < W - 16; x += 2 * z) { g.lineTo(x + z, 20 - z); g.lineTo(x + 2 * z, 20); }
  g.lineTo(W - 16, Hh - 20); for (let x = W - 16; x > 16; x -= 2 * z) { g.lineTo(x - z, Hh - 20 + z); g.lineTo(x - 2 * z, Hh - 20); }
  g.closePath(); g.shadowColor = "rgba(12,10,8,.9)"; g.shadowOffsetX = 5; g.shadowOffsetY = 5; g.fill(); g.shadowColor = "transparent";
  const mono = (wt, px) => `${wt} ${px}px Inconsolata, Consolas, monospace`;
  const disp = px => `900 extra-condensed ${px}px Archivo, Bahnschrift, sans-serif`;
  let y = 64;
  g.fillStyle = INK; g.font = disp(30); g.fillText("EVEN KEEL", P, y);
  g.font = mono(800, 15); g.textAlign = "right"; g.fillText("WEEKLY CARD", W - P, y); g.textAlign = "left";
  y += 28; g.font = mono(600, 16); g.fillText(`For ${to} · from ${from}`, P, y);
  if (sim) { y += 26; g.fillStyle = "#FFD21F"; g.fillRect(P, y - 16, 150, 22); g.fillStyle = INK; g.font = mono(800, 13); g.fillText("SIMULATED WEEK", P + 8, y); }
  const dash = yy => { g.save(); g.setLineDash([6, 5]); g.lineWidth = 2; g.globalAlpha = .55; g.beginPath(); g.moveTo(P, yy); g.lineTo(W - P, yy); g.stroke(); g.restore(); };
  y += 22; dash(y);
  y += 118; g.font = disp(130); g.fillText(String(sum.o), P - 4, y);
  g.font = `800 26px Archivo, Bahnschrift, sans-serif`; const nw = g.measureText(String(sum.o)).width;
  g.font = disp(28); g.fillText(`${plural(sum.o, "NIGHT", "NIGHTS")} OFF`, P + 90, y - 50); g.fillText("MY USUAL RANGE", P + 90, y - 18);
  void nw;
  y += 26; const sq = 62, gap = (W - 2 * P - 7 * sq) / 6;
  week.forEach((w, k) => {
    const x = P + k * (sq + gap);
    if (w.status === "e") { g.fillStyle = "#E6D9BE"; g.fillRect(x, y, sq, sq); g.save(); g.beginPath(); g.rect(x, y, sq, sq); g.clip(); g.strokeStyle = "rgba(12,10,8,.3)"; g.lineWidth = 1.2; for (let d = -sq; d < sq; d += 7) { g.beginPath(); g.moveTo(x + d, y + sq); g.lineTo(x + d + sq, y); g.stroke(); } g.restore(); }
    else { g.fillStyle = w.status === "o" ? "#FF3D2E" : "#1F3FE0"; g.fillRect(x, y, sq, sq); }
    g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(x, y, sq, sq);
    if (w.status === "o") { g.fillStyle = INK; g.font = disp(40); g.textAlign = "center"; g.font = mono(800, 18); g.fillText("OFF", x + sq / 2, y + 38); g.textAlign = "left"; }
    g.fillStyle = INK; g.font = mono(800, 14); g.textAlign = "center"; g.fillText(DAYS[w.dow].toUpperCase(), x + sq / 2, y + sq + 20);
    if (w.short) { g.fillRect(x, y + sq + 28, sq, 18); g.fillStyle = RC; g.font = mono(800, 12); g.fillText("SHORT", x + sq / 2, y + sq + 41); }
    g.textAlign = "left";
  });
  y += sq + 74; dash(y); y += 14;
  for (const [k, v] of lines) {
    y += 32; g.fillStyle = INK; g.font = mono(500, 17); g.fillText(k, P, y);
    g.font = mono(800, 17); g.textAlign = "right"; g.fillText(v, W - P, y); g.textAlign = "left";
    const kw = (g.font = mono(500, 17), g.measureText(k).width), vw = (g.font = mono(800, 17), g.measureText(v).width);
    g.save(); g.setLineDash([2, 4]); g.lineWidth = 2; g.globalAlpha = .5; g.beginPath(); g.moveTo(P + kw + 8, y - 3); g.lineTo(W - P - vw - 8, y - 3); g.stroke(); g.restore();
  }
  if (note) { y += 26; g.fillStyle = "#FFD21F"; g.fillRect(P, y, W - 2 * P, 44); g.fillStyle = INK; g.font = mono(700, 16); g.fillText(`"${note}"`.slice(0, 60), P + 12, y + 28); y += 44; }
  y += 26; dash(y);
  y += 32; g.font = mono(600, 15); g.fillText("Only changes from my own usual.", P, y); g.fillText("No heart rate, no times, no dates.", P, y + 21);
  // stamp
  g.save(); g.translate(W - P - 112, y + 4); g.rotate(-0.12); g.strokeStyle = g.fillStyle = INK; g.lineWidth = 4;
  g.strokeRect(-108, -26, 216, 50); g.font = disp(26); g.textAlign = "center"; g.fillText(sum.o ? "OFF USUAL RANGE" : "NOT AN ALL-CLEAR", 0, 9); g.restore();
  y += 62; g.font = mono(800, 15); g.fillText(sum.o ? "It never says why. Not a medical finding." : "A quiet card is not proof I'm well. Call anyway.", P, y);
  y += 34; g.fillStyle = "#5F5444"; g.font = mono(600, 12.5);
  g.fillText("Even Keel prototype · not yet tested on people it has never seen", P, y); g.fillText("Wellness, not diagnosis. Made in the browser; nothing was uploaded.", P, y + 18);
  if (show) { const img = h("img", { src: cv.toDataURL("image/png"), alt: "The card as a picture", class: "tc-pic" }); document.body.append(h("div", { class: "tc-picwrap" }, img)); return; }
  const a = document.createElement("a"); a.download = `even-keel-weekly-card${sim ? "-SIMULATED" : ""}.png`; a.href = cv.toDataURL("image/png"); a.click();
}

/* ---------------- page ---------------- */
function prototypeBadge() {
  return h("div", { class: "tc-proto" },
    h("span", { class: "stamp tc-proto__stamp" }, "Prototype"),
    h("p", {}, h("b", {}, "Not yet tested on people it has never seen."), " Built on one wearer's own nights. Nothing on this page is sent anywhere."));
}

function renderSend(ctx) {
  const { state, privacy, card, setQ } = ctx;
  const { sum, week, sim } = card;
  const payload = toPayload(week, card);
  const encoded = b64(JSON.stringify(payload));
  const link = `${location.origin}${location.pathname}?view=get&c=${encoded}`;
  const page = h("div", { class: "tc-send" });

  /* --- hero: the ask on paper, the card on one loud block --- */
  const toIn = h("input", { class: "tc-field__in", id: "tc-to", value: card.to, maxlength: 24, autocomplete: "off" });
  const fromIn = h("input", { class: "tc-field__in", id: "tc-from", value: card.from, maxlength: 24, autocomplete: "off" });
  const noteIn = h("input", { class: "tc-field__in tc-field__in--note", id: "tc-note", value: card.note || "", maxlength: 60, placeholder: "Optional: one line in your own words", autocomplete: "off" });
  const said = h("p", { class: "tc-said", "aria-live": "polite" }, "Nothing has left this page.");
  const copyBtn = h("button", { class: "btn tc-btn", type: "button" }, "Copy as text");
  const picBtn = h("button", { class: "btn btn--quiet tc-btn", type: "button" }, "Save as picture");
  copyBtn.addEventListener("click", async () => {
    const txt = cardText(card, link);
    try { await navigator.clipboard.writeText(txt); said.textContent = "Copied to your clipboard. Nothing was sent: paste it where you choose."; }
    catch { const ta = h("textarea", {}, txt); document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); said.textContent = "Copied. Nothing was sent: paste it where you choose."; }
  });
  picBtn.addEventListener("click", async () => { await savePicture(card); said.textContent = "Saved a picture to your downloads. Nothing was sent."; });
  const reflow = () => setQ({ to: toIn.value.trim() || "Mum", from: fromIn.value.trim() || "Alex", note: noteIn.value.trim() || null });
  for (const el of [toIn, fromIn, noteIn]) el.addEventListener("change", reflow);

  page.append(h("section", { class: "tc-hero" },
    h("div", { class: "tc-hero__words" },
      prototypeBadge(),
      h("h1", { class: "tc-h1" }, "For someone who worries about you."),
      h("p", { class: "tc-lede" }, "Once a week, send one person a card that says only how your nights sat against ", h("b", {}, "your own usual"), ". No heart rate, no bedtimes, no dates. Raw nightly numbers identify a person like a fingerprint; changes from your own usual made that much harder in our test."),
      h("div", { class: "tc-fields" },
        h("label", { class: "tc-field", for: "tc-to" }, h("span", {}, "To"), toIn),
        h("label", { class: "tc-field", for: "tc-from" }, h("span", {}, "From"), fromIn),
        h("label", { class: "tc-field tc-field--wide", for: "tc-note" }, h("span", {}, "A line"), noteIn)),
      h("div", { class: "tc-acts" }, copyBtn, picBtn, h("a", { class: "btn btn--quiet tc-btn", href: `?view=get&c=${encoded}` }, "See it as they will")),
      said),
    h("div", { class: "tc-hero__block", dataset: { tone: sum.o ? "red" : "blue" } }, cardEl(card))));

  /* --- what leaves, what stays --- */
  const fields = [
    ["d", payload.d, `first night is a ${DAYS_LONG[payload.d]}; no calendar date`],
    ["n", payload.n, "one letter a night: i inside, o off, e too early"],
    ["s", payload.s, `1 = at least ${SHORT_H} h under my own usual sleep`],
    ["m", payload.m, "which measure moved (t = skin temperature), never by how much"],
    ["to", payload.to, "what you typed"], ["from", payload.from, "what you typed"],
    ...(payload.note ? [["note", payload.note, "what you typed"]] : []),
    ...(payload.sim ? [["sim", payload.sim, "marks a simulated week"]] : []),
  ];
  const wk = state.nights.slice(-7);
  const held = [
    ["Resting heart rate", wk.map(n => n.resting_hr)], ["Heart rate variability", wk.map(n => n.resting_hrv)],
    ["Sleep score", wk.map(n => n.sleep_score)], ["Hours asleep", wk.map(n => n.hours_asleep)],
    ["Bedtime", wk.map(n => n.bedtime_h)], ["Night breathing rate", wk.map(n => n.night_breath_band)],
    ["Fixed-window night heart rate", wk.map(n => n.nightly?.matched_hr_bpm)], ["Skin temperature", wk.map(n => n.nightly?.skin_temp_c)],
    ["Mid-sleep clock", wk.map(n => n.nightly?.mid_sleep_clock)],
  ].map(([k, vals]) => [k, vals.filter(has).length]);
  const heldN = held.reduce((a, [, n]) => a + n, 0);
  const bytes = new TextEncoder().encode(JSON.stringify(payload)).length;

  page.append(h("section", { class: "tc-split", id: "preview" },
    h("div", { class: "tc-split__go" },
      h("p", { class: "tc-k" }, "What leaves · every field"),
      h("h2", {}, h("span", { class: "num" }, fmt.int(bytes)), h("span", { class: "unit" }, "bytes"), h("br"), "That is the whole card."),
      h("dl", { class: "tc-fieldlist" }, fields.map(([k, v, why]) =>
        h("div", {}, h("dt", {}, k), h("dd", {}, h("code", {}, JSON.stringify(v)), h("span", {}, why))))),
      h("p", { class: "tc-small" }, "The link you copy carries these fields and nothing else. Opening it reads them back in the browser; there is no server copy.")),
    h("div", { class: "tc-split__stay" },
      h("p", { class: "tc-k" }, "What stays off the card · this week"),
      h("h2", {}, h("span", { class: "num" }, fmt.int(heldN)), h("span", { class: "unit" }, "numbers"), h("br"), "Never on the card."),
      h("ul", { class: "tc-redact" }, held.map(([k, n]) => h("li", {}, h("span", {}, k), h("i", { "aria-label": "withheld", style: { "--n": Math.max(1, n) } }), h("b", {}, `${n} ${plural(n, "night", "nights")}`)))),
      h("p", { class: "tc-small" }, "Also never on the card: calendar dates, times, your name on the band, the device and account ids, and how far any measure moved."))));

  /* --- why only changes --- */
  const hc = privacy.headline.confirmed, bef = hc.before_worst_attacker, aft = hc.after_worst_attacker;
  const tab = receiptTab("fingerprint", { label: "Fingerprint receipt" });
  page.append(h("section", { class: "tc-why", id: "why" },
    h("div", { class: "tc-why__head" },
      h("p", { class: "tc-k" }, "Why only changes"),
      h("h2", {}, "Raw nights are a fingerprint."),
      h("p", { class: "tc-lede" }, "In our own research, the best of three attackers picked the right person from a handful of raw nights. Shared only as each night's change from that person's own running average, it mostly could not.")),
    h("div", { class: "tc-why__nums" },
      h("div", { class: "tc-big", dataset: { tone: "red" } }, h("span", { class: "num" }, `${bef.correct}/${bef.of}`), h("span", {}, "picked out from raw nights")),
      h("div", { class: "tc-big", dataset: { tone: "paper" } }, h("span", { class: "num" }, `${aft.correct}/${aft.of}`), h("span", {}, `from changes only (chance is ${Math.round(hc.chance * aft.of)}/${aft.of})`))),
    h("div", { class: "tc-why__claim claim" }, h("p", {}, privacy.statement.safe_wording), tab),
    h("p", { class: "tc-status" }, privacy.status.replace(/\s*Show this line next to anything taken from this file\.?\s*$/i, "")),
    h("div", { class: "tc-why__gap" },
      h("h3", {}, "What the card adds that was not tested"),
      h("ul", {},
        h("li", {}, "The weekly card itself. The test shared night-by-night changes; the card shares even less (inside, off, or too early), but no attacker has been run on it."),
        h("li", {}, "Short nights. Only heart, breathing and skin-temperature features were tested; sleep hours were not."),
        h("li", {}, "Weekday names and the day a card is sent. Linkage by dates was not tested."),
        h("li", {}, `Months of cards. Real data cover about two and a half weeks; on invented data with a slow personal trend, the protection failed. After the change, the exact upper end of the attack rate is still ${fmt.num(aft.exact_hi * 100, 0)}%: harder to pick out, not anonymous.`)))));
  return page;
}

function renderGet(ctx) {
  const { card } = ctx;
  const { sum, from, sim } = card;
  const quiet = sum.o === 0;
  const tone = quiet ? "blue" : "red";
  const head = quiet ? "Nothing off the usual range." : `${cap(word(sum.o))} ${plural(sum.o, "night", "nights")} off the usual range.`;
  const page = h("div", { class: "tc-get" });
  page.append(h("section", { class: "tc-got" },
    h("div", { class: "tc-got__block", dataset: { tone } },
      h("p", { class: "tc-k" }, `A card from ${from}${card.fromLink ? " · opened from a link, read in this browser" : ""}`),
      sim && h("span", { class: "chip chip--sim" }, "Simulated week"),
      h("h1", { class: "tc-h1 tc-h1--got" }, head),
      quiet
        ? h("p", { class: "tc-got__line" }, "Not an all-clear. A quiet card is not proof someone is well. ", h("b", {}, "It is a reason to call, not a reason not to."))
        : h("p", { class: "tc-got__line" }, `${listAnd(sum.offNights.map(w => DAYS_LONG[w.dow]))}: two or more of ${from}'s night measures moved away from ${from}'s own usual at the same time. `, h("b", {}, "Off the usual range, not an alarm."), " It describes the nights. It never says why, and it is not a medical finding."),
      prototypeBadge()),
    h("div", { class: "tc-got__paper" }, cardEl(card, { received: true }),
      h("div", { class: "tc-got__read" },
        h("h3", {}, "Reading this card"),
        h("ul", {},
          h("li", {}, h("b", {}, "Inside"), " means the night sat within ", from, "'s own usual range, judged against ", from, "'s earlier nights only. It is not compared with anyone else."),
          h("li", {}, h("b", {}, "Off"), " needs two measures to move together. One measure moving alone is shown, but is not a flag."),
          h("li", {}, h("b", {}, "Too early"), " means there were not yet enough earlier nights to judge."),
          h("li", {}, "No heart rates, times or dates were sent. The card holds nothing more than what you see here."))))));
  return page;
}

/* ---------------- boot ---------------- */
async function boot() {
  const get = p => fetch(p, { cache: "no-store" }).then(r => { if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.json(); });
  const [state, privacy, evidence] = await Promise.all([get("../../data/state.json"), get("../../data/privacy.json"), get("../../data/evidence.json")]);
  initReceipts({ evidence, state });

  const render = () => {
    const P = new URLSearchParams(location.search);
    const view = P.get("view") === "get" ? "get" : "send";
    let card;
    const c = P.get("c");
    let decoded = null;
    if (c) { try { decoded = JSON.parse(unb64(c)); } catch { decoded = null; } }
    if (view === "get" && decoded) {
      const week = fromPayload(decoded);
      card = { week, sum: summarise(week), to: decoded.to || "you", from: decoded.from || "someone", note: decoded.note || "", sim: !!decoded.sim, fromLink: true };
    } else {
      let week = buildWeek(state);
      const sim = P.get("demo") === "off";
      if (sim) {   // SIMULATED: two nights where heart rate went up and variation went down together. Labelled on screen and on the card.
        week = week.map((w, k) => (k === 3 || k === 6 ? { ...w, status: "o", moved: "hv" } : w));
      }
      card = { week, sum: summarise(week), to: P.get("to") || "Mum", from: P.get("from") || "Alex", note: P.get("note") || "", sim };
    }
    const setQ = patch => {
      const U = new URLSearchParams(location.search);
      for (const [k, v] of Object.entries(patch)) (v === null || v === undefined || v === "" ? U.delete(k) : U.set(k, v));
      history.replaceState(null, "", "?" + U.toString());
      render();
    };
    main.replaceChildren(view === "get" ? renderGet({ card }) : renderSend({ state, privacy, card, setQ }));
    document.body.dataset.view = view;
    for (const a of document.querySelectorAll(".tc-bar__views a")) {
      const U = new URLSearchParams(location.search); U.set("view", a.dataset.view);
      if (a.dataset.view === "send") U.delete("c");
      a.href = "?" + U.toString();
      a.toggleAttribute("aria-current", a.dataset.view === view);
      if (a.dataset.view === view) a.setAttribute("aria-current", "page");
    }
    const simA = document.querySelector("[data-sim]");
    const U = new URLSearchParams(location.search); U.delete("c");
    if (card.sim) { U.delete("demo"); simA.textContent = "Back to the real week"; } else { U.set("demo", "off"); simA.textContent = "Simulate an off week"; }
    simA.href = "?" + U.toString();
    const at = P.get("at"); if (at) document.getElementById(at)?.scrollIntoView({ block: "start" });
    if (P.get("receipt")) openReceipt(P.get("receipt"));
    if (P.get("pic") === "1") savePicture(card, { show: true });   // review aid: show the saved picture on the page
  };
  render();
}
boot().catch(err => { console.error(err); main.textContent = `Could not load the wearer's data: ${err.message}`; });
void s;
