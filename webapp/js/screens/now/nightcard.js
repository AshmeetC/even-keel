// THE NIGHT CARD: the first thing on Now, and the first three seconds of the pitch.
// One real night from state.json read back in the shape of the opening line:
//   the day, hours asleep, whether it sat off the usual range (state.nights[].nightly.off_usual_text, verbatim),
//   then "That is all we are allowed to say." with its receipt.
// The night: the newest one the off-usual check could judge (enough earlier nights to compare), or the one in the URL.
// URL:  #/?night=latest           opens on the card full screen (for the pitch)
//       #/?night=2026-11-27       the same, for that night (any date in state.nights)
// Every number is read from state.json; the receipt is data/nightly_evidence.json (the rule's own firing rate).
import { h } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";
import { nightlyReceipt, wordStamp, openPaper } from "../nights/receipts.js";

const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const EVIDENCE = new URL("../../../data/nightly_evidence.json", import.meta.url);
const NIGHTS_CSS = "css/screens/nights.css";   // the receipt's own print styles (owned by the Nights screen)
let evP = null;
const loadEvidence = () => (evP ||= fetch(EVIDENCE, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).catch(() => null));

/** The night to read back: ?night=YYYY-MM-DD if it is on file, else the newest night the check could judge, else the newest. */
export function pickCardNight(nights, want) {
  if (!nights.length) return null;
  if (want && want !== "latest") { const hit = nights.find(n => n.date === want); if (hit) return hit; }
  for (let i = nights.length - 1; i >= 0; i--) if (typeof nights[i].nightly?.off_usual_flag === "boolean") return nights[i];
  return nights[nights.length - 1];
}

const clock = ms => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export function nightCard(ctx, off) {
  const { state } = ctx, nights = state.nights || [];
  const night = pickCardNight(nights, ctx.query.night);
  if (!night) return null;
  const stage = !!ctx.query.night;
  const nn = night.nightly || {}, full = (state.nightly?.nights || []).find(x => x.date === night.date) || null;
  const ou = full?.off_usual || {}, flag = nn.off_usual_flag;
  const text = nn.off_usual_text || (nn.off_usual_reason ? `Not judged: ${nn.off_usual_reason}.` : "Not judged.");
  // the data's sentence, split at its colon: the claim set large, the count beneath it, word for word
  const cut = text.indexOf(":");
  const claim = cut > 0 ? text.slice(0, cut) + "." : text, detail = cut > 0 ? text.slice(cut + 1).trim() : "";
  const weekday = fmt.day(night.date, { weekday: "long" });
  const idx = nights.indexOf(night), prev = nights[idx - 1], next = nights[idx + 1];

  // the till slip: the night's own lines, then the debt line, then the stamp
  const row = (k, v) => h("span", { class: "now-card__row" }, h("span", {}, k), h("span", {}, v));
  const earlier = Object.values(ou.channels || {}).map(c => c.n_earlier).filter(has);
  const debt = has(nn.debt_7d_h)
    ? h("p", { class: "now-card__debt" }, h("b", {}, `${fmt.num(nn.debt_7d_h, 1)} h`), ` short of the 7 h reference line over the last ${fmt.plural(nn.debt_nights, "recorded night")}.`)
    : h("p", { class: "now-card__debt" }, h("b", {}, "Sleep debt: not available."), ` ${nn.debt_reason ? nn.debt_reason[0].toUpperCase() + nn.debt_reason.slice(1) + "." : ""}`);
  const stampWord = flag === true ? "Not an alert" : flag === false ? "Not an all-clear" : "Too early to say";
  const stampEl = wordStamp(stampWord, { cls: "now-card__stamp" });
  const tab = h("button", { class: "receipt-tab", type: "button", "aria-label": "Receipt: how often the off-your-usual-range rule fires. Descriptive. Opens the evidence." },
    h("span", {}, "Receipt"), h("span", { class: "receipt-tab__grade" }, "Descriptive"));
  let sheet = null;
  tab.addEventListener("click", async () => {
    const ev = await loadEvidence();
    if (!ev || !tab.isConnected) return;
    if (!document.querySelector(`link[href="${NIGHTS_CSS}"]`)) document.head.append(h("link", { rel: "stylesheet", href: NIGHTS_CSS }));
    const el = nightlyReceipt(ev, state.meta?.generated_local);
    ctx.setQuery({ proof: "nightly" });
    sheet = openPaper(el, "Receipt for the off-your-usual-range check", () => { sheet = null; ctx.setQuery({ proof: null }); });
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
    h("p", { class: "now-card__kicker" }, stage ? `A real night, read back. ${fmt.day(night.date)}` : `Your newest night we can read back. ${fmt.day(night.date)}`),
    h("p", { class: "now-card__line now-card__line--day" }, `${weekday}.`),
    has(night.hours_asleep) ? h("p", { class: "now-card__line" }, `Slept ${fmt.hours(night.hours_asleep)}.`) : null,
    h("p", { class: "now-card__line now-card__line--claim" + (claim.length > 34 ? " is-long" : ""), dataset: { flag: String(flag) } }, h("span", {}, claim)),
    detail ? h("p", { class: "now-card__detail" }, detail) : null,
    h("p", { class: "now-card__allowed" }, "That is all we are allowed to say."),
    h("div", { class: "now-card__proof" },
      tab,
      h("p", { class: "micro" }, flag === false ? "A quiet night is not proof you are well." : flag === true ? "It describes the night. It never says why, and it is not a diagnosis." : "The check needs earlier nights to compare against.")),
    h("nav", { class: "now-card__step", "aria-label": "Other nights" },
      prev ? h("a", { href: `#/?night=${prev.date}` }, `Earlier: ${fmt.day(prev.date)}`) : null,
      next ? h("a", { href: `#/?night=${next.date}` }, `Later: ${fmt.day(next.date)}`) : null));

  return h("section", { class: "now-card" + (stage ? " is-stage" : ""), "aria-label": `${weekday}, ${fmt.day(night.date)}: the night read back` }, lines, slip);
}
