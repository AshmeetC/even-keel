// THE NIGHT CARD: the first thing on Now, and the first three seconds of the pitch.
// One real night from state.json read back in the shape of the opening line:
//   the night's date (the weekday only when it ended today), hours asleep, what the night check said, the five measures
//   it read, then "That is all this check is allowed to say." with its own receipt.
// The night: the newest one the off-usual check could judge (enough earlier nights to compare), or the one in the URL.
// URL:  #/?night=latest           opens on the card full screen (for the pitch)
//       #/?night=2026-11-27       the same, for that night (any date in state.nights)
//       #/?proof=nightly          the card's receipt open
// Every number is read from state.json; the receipt is data/nightly_evidence.json's off_usual_flag_rate (how often the
// rule fires among band wearers) plus this night's own five measures from state.nightly.
import { h } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";
import { sayEvidence } from "../../ui/receipt.js";
import { wordStamp, openPaper } from "../nights/receipts.js";

const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const EVIDENCE = new URL("../../../data/nightly_evidence.json", import.meta.url);
const NIGHTS_CSS = "css/screens/nights.css";   // the receipt's own print styles (owned by the Nights screen)
const DAY_MS = 86400000;
let evP = null;
const loadEvidence = () => (evP ||= fetch(EVIDENCE, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).catch(() => null));

// the five night measures, in the words the card uses (data/SCHEMA.md, nightly.summary.definitions.off_usual)
const MEASURE = {
  hr_bpm: { name: "heart rate", fixed: true },
  ln_rmssd: { name: "beat-to-beat variation", fixed: true },
  breath_per_min: { name: "breathing" },
  skin_temp_c: { name: "skin temperature" },
  spo2_pct: { name: "blood oxygen" },
};
const ORDER = Object.keys(MEASURE);

/** The night to read back: ?night=YYYY-MM-DD if it is on file, else the newest night the check could judge, else the newest. */
export function pickCardNight(nights, want) {
  if (!nights.length) return null;
  if (want && want !== "latest") { const hit = nights.find(n => n.date === want); if (hit) return hit; }
  for (let i = nights.length - 1; i >= 0; i--) if (typeof nights[i].nightly?.off_usual_flag === "boolean") return nights[i];
  return nights[nights.length - 1];
}

const clock = ms => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
/** whole days from the night's wake date to today (0 = the night ended this morning) */
const ageOf = ymd => { const now = new Date(); return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - fmt.ymd(ymd).getTime()) / DAY_MS); };
const joinAnd = xs => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** "heart rate and beat-to-beat variation over the same fixed stretch of the night, breathing, skin temperature and blood oxygen" */
function measureWords(channels) {
  const keys = ORDER.filter(k => channels[k] && !channels[k].reason);
  const fixed = keys.filter(k => MEASURE[k].fixed).map(k => MEASURE[k].name), rest = keys.filter(k => !MEASURE[k].fixed).map(k => MEASURE[k].name);
  const parts = [];
  if (fixed.length) parts.push(`${joinAnd(fixed)} over the same fixed stretch of the night`);
  return parts.length && rest.length ? `${parts[0]}, ${joinAnd(rest)}` : joinAnd([...parts, ...rest]);
}

export function nightCard(ctx, off) {
  const { state } = ctx, nights = state.nights || [];
  const night = pickCardNight(nights, ctx.query.night);
  if (!night) return null;
  const stage = !!ctx.query.night;
  const nn = night.nightly || {}, full = (state.nightly?.nights || []).find(x => x.date === night.date) || null;
  const ou = full?.off_usual || {}, flag = nn.off_usual_flag, channels = ou.channels || {};
  const text = nn.off_usual_text || (nn.off_usual_reason ? `Not judged: ${nn.off_usual_reason}.` : "Not judged.");
  // the data's sentence, split at its colon. A quiet night is set as "No night flag." so the big words name the rule,
  // not the range the This morning block uses; the data's own sentence follows beneath, word for word, with the measures named.
  const cut = text.indexOf(":");
  const head = cut > 0 ? text.slice(0, cut) + "." : text, tail = cut > 0 ? text.slice(cut + 1).trim() : "";
  const claim = flag === false ? "No night flag." : head;
  const named = measureWords(channels);
  const flagNeeds = has(ou.min_agree) ? ` A flag needs ${fmt.int(ou.min_agree)} to move together.` : "";
  // the line names its own rule (how far, in robust spreads), so it is not read as the 8-in-10 range further down the page
  const ruleLine = has(ou.n_off) && has(ou.n_available) && has(ou.deviations)
    ? `${flag ? "Flagged" : "Not flagged"}: ${fmt.int(ou.n_off)} of ${fmt.int(ou.n_available)} night measures moved ${fmt.num(ou.deviations, 1)} spreads or more past your usual`
    : null;
  const detail = typeof flag === "boolean"
    ? `${ruleLine || (flag === false ? text.replace(/\.$/, "") : tail.replace(/\.$/, ""))}${named ? ` (${named})` : ""}.${flagNeeds}`
    : tail;

  // the date: the weekday only when the night ended this morning; any older night is set with its date and its age
  const age = ageOf(night.date);
  const dayWords = age <= 0 ? fmt.day(night.date, { weekday: "long" }) : fmt.day(night.date);
  // #/?asof=night replays This morning as it read on the morning after the newest night; the card says the same thing
  // about the same night (it keeps the date, never a weekday, so a replay is not mistaken for today)
  const replayOf = ctx.query.asof === "night" ? nights[nights.length - 1].date : null;
  const rel = replayOf ? Math.round((fmt.ymd(replayOf).getTime() - fmt.ymd(night.date).getTime()) / DAY_MS) : 0;
  const ago = replayOf ? (rel <= 0 ? `Replayed as of the morning of ${fmt.day(replayOf)}` : `${fmt.plural(rel, "night")} before the replayed morning of ${fmt.day(replayOf)}`)
    : age <= 0 ? "Last night" : age === 1 ? "The night before last" : `${fmt.int(age)} nights ago`;
  const idx = nights.indexOf(night), prev = nights[idx - 1], next = nights[idx + 1];

  // the till slip: the night's own lines, then the debt line, then the stamp
  const row = (k, v) => h("span", { class: "now-card__row" }, h("span", {}, k), h("span", {}, v));
  const earlier = Object.values(channels).map(c => c.n_earlier).filter(has);
  // sleep debt counts every recorded sleep in the 7 days; the main sleeps alone are set beside it (the Nights ledger reconciles the two)
  let mainShort = null;
  if (has(nn.debt_7d_h)) {
    const end = fmt.ymd(night.date).getTime();
    const win = nights.filter(n => { const t = fmt.ymd(n.date).getTime(); return t <= end && t > end - 7 * DAY_MS && has(n.hours_asleep); });
    if (win.length) mainShort = win.reduce((a, n) => a + (7 - n.hours_asleep), 0);
  }
  const debt = has(nn.debt_7d_h)
    ? h("p", { class: "now-card__debt" }, h("b", {}, `${fmt.num(nn.debt_7d_h, 1)} h`), ` short of a 7 h reference line over the last 7 days, ${fmt.plural(nn.debt_nights, "recorded night")}`,
      has(mainShort) && Math.abs(mainShort - nn.debt_7d_h) >= 0.05 ? [", other sleep counted. ", h("a", { href: "#/nights?section=ledger" }, `Main sleeps alone: ${fmt.num(mainShort, 1)} h short.`)] : ".")
    : h("p", { class: "now-card__debt" }, h("b", {}, "Sleep debt: not available."), ` ${nn.debt_reason ? nn.debt_reason[0].toUpperCase() + nn.debt_reason.slice(1) + "." : ""}`);
  const stampWord = flag === true ? "Not an alert" : flag === false ? "Not an all-clear" : "Too early to say";
  const stampEl = wordStamp(stampWord, { cls: "now-card__stamp" });
  const tab = h("button", { class: "receipt-tab", type: "button", "aria-label": "Receipt: the off-your-usual check, how often it fires and what it read on this night. Descriptive. Opens the evidence." },
    h("span", {}, "Receipt"), h("span", { class: "receipt-tab__grade" }, "Descriptive"));
  let sheet = null;
  tab.addEventListener("click", async () => {
    const ev = await loadEvidence();
    if (!ev || !tab.isConnected) return;
    if (!document.querySelector(`link[href="${NIGHTS_CSS}"]`)) document.head.append(h("link", { rel: "stylesheet", href: NIGHTS_CSS }));
    const el = offUsualReceipt(ev, { night, full, nn, definition: state.nightly?.summary?.definitions?.off_usual, built: state.meta?.generated_local });
    ctx.setQuery({ proof: "nightly" });
    sheet = openPaper(el, "Receipt for the off-your-usual check", () => { sheet = null; ctx.setQuery({ proof: null }); });
  });
  off.push(() => { if (sheet) sheet.close(); });
  if (ctx.query.proof === "nightly") queueMicrotask(() => tab.click());

  const slip = h("div", { class: "now-card__slip" },
    h("div", { class: "now-card__paper" },
      h("span", { class: "now-card__row now-card__row--head" }, h("b", {}, "Even Keel"), h("span", {}, "night")),
      row("night ending", fmt.day(night.date)),
      full && has(full.start_ms) && has(full.end_ms) ? row("in the band", `${clock(full.start_ms)} to ${clock(full.end_ms)}`) : null,
      has(night.hours_asleep) ? row("asleep", fmt.hours(night.hours_asleep)) : null,
      has(ou.n_available) ? row("night measures judged", fmt.int(ou.n_available)) : null,
      has(ou.n_off) ? row("moved off your usual", fmt.int(ou.n_off)) : null,
      has(ou.min_agree) ? row("a flag needs", `${fmt.int(ou.min_agree)} to agree`) : null,
      earlier.length ? row("compared with", `${fmt.int(Math.min(...earlier))}${Math.max(...earlier) !== Math.min(...earlier) ? ` to ${fmt.int(Math.max(...earlier))}` : ""} earlier ${Math.max(...earlier) === 1 ? "night" : "nights"}`) : null,
      debt,
      h("div", { class: "now-card__stampwrap" }, stampEl),
      h("p", { class: "now-card__why" }, "We say what moved, not why. Only you know why.")));

  const lines = h("div", { class: "now-card__words" },
    h("p", { class: "now-card__kicker" }, stage ? `A real night, read back. ${ago}.` : `Your newest night we can read back. ${ago}.`),
    h("p", { class: "now-card__line now-card__line--day", dataset: { age: String(age) } }, `${dayWords}.`),
    has(night.hours_asleep) ? h("p", { class: "now-card__line now-card__line--slept" }, `Slept ${fmt.hours(night.hours_asleep)}.`) : null,
    h("p", { class: "now-card__line now-card__line--claim" + (claim.length > 34 ? " is-long" : ""), dataset: { flag: String(flag) } }, h("span", {}, claim)),
    detail ? h("p", { class: "now-card__detail" }, detail) : null,
    h("p", { class: "now-card__allowed" }, "That is all this check is allowed to say."),
    h("div", { class: "now-card__proof" },
      tab,
      h("p", { class: "micro" }, flag === false ? "A quiet night is not proof you are well." : flag === true ? "It describes the night. It never says why, and it is not a diagnosis." : "The check needs earlier nights to compare against.")),
    h("nav", { class: "now-card__step", "aria-label": "Other nights" },
      prev ? h("a", { href: `#/?night=${prev.date}` }, `Earlier: ${fmt.day(prev.date)}`) : null,
      next ? h("a", { href: `#/?night=${next.date}` }, `Later: ${fmt.day(next.date)}`) : null));

  return h("section", { class: "now-card" + (stage ? " is-stage" : ""), "aria-label": `${fmt.day(night.date)}: the night read back` }, lines, slip);
}

/* =====================================================================================
   THE CARD'S OWN RECEIPT: how often the off-your-usual check fires among band wearers, then what it read on this night.
   The same printed till receipt as js/ui/receipt.js (.receipt, .receipt__*); section styles from css/screens/nights.css.
   ===================================================================================== */
function offUsualReceipt(ev, { night, full, nn, definition, built }) {
  const fr = ev.off_usual_flag_rate || {}, rd = ev.reading || {}, ou = full?.off_usual || {}, ch = ou.channels || {};
  const cut = () => h("hr", { class: "receipt__cut" });
  const row = (k, v) => h("dd", { class: "receipt__row" }, h("span", {}, k), h("span", {}, v));
  const sec = (title, ...kids) => h("section", { class: "nr-sec" }, h("h3", {}, title), kids);
  const list = items => h("ul", { class: "nr-list" }, items.map(t => h("li", {}, sayEvidence(t))));
  const meas = fr.measures || {};

  // this night's five measures: value against the person's own earlier nights, and how far it moved in the flagged direction
  const unitOf = { hr_bpm: [" bpm", 1], breath_per_min: [" a minute", 1], skin_temp_c: [" °C", 2], spo2_pct: ["%", 1] };
  const show = (k, v) => k === "ln_rmssd" ? `${fmt.num(Math.exp(v), 0)} ms` : `${fmt.num(v, unitOf[k][1])}${unitOf[k][0]}`;
  const dir = { up: "up", down: "down" };
  const thisNight = ORDER.filter(k => ch[k]).map(k => {
    const c = ch[k];
    if (c.reason || !has(c.value)) return h("div", { class: "receipt__item" }, h("dt", {}, MEASURE[k].name), h("dd", { class: "who" }, c.reason || "not judged"));
    return h("div", { class: "receipt__item" },
      h("dt", {}, MEASURE[k].name + (MEASURE[k].fixed && nn.matched_window_h ? `, ${fmt.num(nn.matched_window_h[0], 1)} to ${fmt.num(nn.matched_window_h[1], 1)} h into the night` : "")),
      row("this night", show(k, c.value)),
      has(c.usual) && row(`usual, from ${fmt.plural(c.n_earlier, "earlier night")}`, show(k, c.usual)),
      has(c.deviation) && (c.deviation < 0
        ? row(`moved ${c.direction === "up" ? "down" : "up"} (counts only ${dir[c.direction] || ""})`, `${fmt.num(Math.abs(c.deviation), 2)}, not counted`)
        : row(`moved ${dir[c.direction] || ""}, robust deviations`, `${fmt.num(c.deviation, 2)} of ${fmt.num(ou.deviations, 1)}`)),
      row("off", c.off ? "yes" : "no"));
  });

  const body = [
    sec("What was asked", h("p", {}, "Did this night sit off your usual range? Five night measures are set against your own earlier nights; a night is flagged only when two move together.")),
    cut(),
    sec("How often it fires",
      h("p", {}, has(fr.flags) ? `It fired on ${fmt.int(fr.flags)} of ${fmt.int(fr.nights_judged)} judged nights among ${fmt.int(fr.people)} band wearers` : "Firing rate not available",
        has(fr.mean_rate_per_person) && Array.isArray(fr.ci95) ? `: a mean rate per person of ${fmt.num(fr.mean_rate_per_person, 2)} (95% interval ${fmt.num(fr.ci95[0], 2)} to ${fmt.num(fr.ci95[1], 2)}), about one night in ${fmt.int(Math.round(1 / fr.mean_rate_per_person))}.` : "."),
      h("dl", {}, h("div", { class: "receipt__item" }, h("dt", {}, "nights off, measure by measure"),
        ORDER.filter(k => meas[k]).map(k => row(MEASURE[k].name, `${fmt.int(meas[k].nights_off)} of ${fmt.int(meas[k].nights_judged)}`)),
        has(fr.flags_where_only_heart_rate_and_variation_moved) && row("flags where only heart rate and variation moved", `${fmt.int(fr.flags_where_only_heart_rate_and_variation_moved)} of ${fmt.int(fr.flags)}`))),
      fr.note && h("p", { class: "who", style: "margin-top:6px" }, sayEvidence(fr.note))),
    cut(),
    sec(`This night, ${fmt.day(night.date)}`,
      h("p", {}, nn.off_usual_text || "Not judged."),
      thisNight.length ? h("dl", {}, thisNight) : null),
    definition && sec("The rule", h("p", { class: "who" }, sayEvidence(definition))),
    cut(),
    rd.off_usual && sec("Safe to say", h("p", { class: "receipt__quote" }, sayEvidence(rd.off_usual))),
    sec("We never claim", list([
      ...(rd.do_not_claim || []).filter(t => /off your usual|reference device|sealed/i.test(t)),
      `that ${fmt.int(fr.flags)} of ${fmt.int(fr.nights_judged)} is an accuracy or a false-alarm rate`,
    ])),
    cut(),
    sec("Where the heart-rate measure comes from", h("p", {}, "Heart rate and variation are read over the same fixed stretch of every night, so a short night is not compared on a different footing. The study behind that choice is on Nights. "),
      h("p", {}, h("a", { href: "#/nights?proof=nightly" }, "Open the fixed-window study on Nights"))),
  ];
  return h("article", { class: "receipt ni-receipt", dataset: { receiptKey: "off-usual" } },
    h("header", { class: "receipt__grab", "data-sheet-grab": "" },
      h("span", { class: "receipt__brand" }, "Even Keel"),
      h("button", { class: "receipt__close", type: "button", "data-sheet-close": "" }, "Close")),
    h("div", { class: "receipt__roll", tabindex: "0", role: "document", "aria-label": "Receipt for the off-your-usual check" },
      h("div", { class: "receipt__print" },
        h("div", { class: "receipt__head" }, h("h2", {}, "Off-your-usual check"), wordStamp("Descriptive"),
          h("p", { class: "receipt__meta" }, `Firing rate among ${fmt.int(fr.people)} band wearers, not you. Printed ${ev.generated_local || ""}`, built ? [h("br"), `Your data built ${built}`] : null)),
        cut(), body,
        h("p", { class: "receipt__foot", style: "margin-top:14px" }, "A firing rate, not an accuracy: no label says which nights were truly unusual. The band is a wellness device."))));
}
