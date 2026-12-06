// TODAY: the one thing to do today, as a compact band at the top of Now, plus the clock helpers the Trials screen
// shares. Tonight's ON or OFF shows only from the habit's reveal hour; future nights are never shown.
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import * as E from "./engine.js";
import * as store from "./store.js";
import { loadLog, counts } from "../screens/breathe/log.js";

const DAY = 86400000;
const ymdLocal = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** today's local date, "YYYY-MM-DD" */
export const todayLocal = (now = new Date()) => ymdLocal(now);
/** the evening a moment belongs to: before 5 AM it is still the evening before */
export const eveningLocal = (now = new Date()) => ymdLocal(new Date(now.getTime() - 5 * 3600000));
const utc = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY);

/** where a trial stands right now: {k (tonight's evening index, -1 before the start, nights when past the end), revealed, word, revealAt} */
export function tonight(trial, now = new Date()) {
  const k = daysBetween(trial.start_date, eveningLocal(now));
  const H = E.HABITS[trial.habit] || E.HABITS.own;
  const inTrial = k >= 0 && k < trial.nights;
  const sameDay = eveningLocal(now) === todayLocal(now);   // after midnight the evening's word stays shown
  const revealed = inTrial && (!sameDay || now.getHours() >= H.revealHour);
  return { k, inTrial, revealed, word: revealed ? trial.order[k] : null, revealAt: fmt.hourOfDay(H.revealHour), habit: H };
}
/** the morning the verdict prints: the band date of the last night */
export const verdictDate = trial => E.bandDateOf(trial, trial.nights - 1);

/** breathing sessions the Breathe check confirmed (live with the band, followed) */
export function verifiedBreaths(log = loadLog()) {
  return log.filter(e => counts(e) && (e.verdict ? e.verdict === "following" : e.following));
}
/** confirmed sessions on evening k of a trial (5 PM to 5 AM local) */
export function breathsOnEvening(trial, k, log = verifiedBreaths()) {
  const [y, m, d] = E.eveningOf(trial, k).split("-").map(Number);
  const from = new Date(y, m - 1, d, 17).getTime(), to = from + 12 * 3600000;
  return log.filter(e => e.when >= from && e.when < to).length;
}

/** The band on Now. Returns an element; never throws past its caller's try/catch. */
export function todayBand(ctx) {
  const t = store.running(), done = store.finished().length, breaths = verifiedBreaths().length;
  const cells = [];
  if (t) {
    const n = tonight(t), H = n.habit;
    const what = t.habit === "own" && t.habit_text ? t.habit_text : H.short;
    if (n.revealed) cells.push(h("a", { class: "tr-today__main", href: "#/trials?section=tonight", dataset: { word: n.word } },
      h("span", { class: "tr-today__word" }, n.word), h("span", { class: "tr-today__what" }, t.habit === "own" && t.habit_text ? `${n.word === "ON" ? "Do it tonight" : "Skip it tonight"}: ${t.habit_text}.` : n.word === "ON" ? H.on : H.off)));
    else cells.push(h("a", { class: "tr-today__main", href: "#/trials?section=tonight", dataset: { word: "wait" } },
      h("span", { class: "tr-today__word" }, "?"), h("span", { class: "tr-today__what" }, n.inTrial ? `${what}: tonight's coin shows at ${n.revealAt}.` : `${what}: the trial has ended. Open it for the verdict.`)));
    cells.push(h("span", { class: "tr-today__cell" }, h("b", {}, n.inTrial ? `Night ${n.k + 1} of ${t.nights},` : n.k < 0 ? "Starts tonight," : "Trial over,"), ` verdict prints ${fmt.day(verdictDate(t))}`));
  } else {
    cells.push(h("a", { class: "tr-today__main", href: "#/trials?section=start", dataset: { word: "start" } },
      h("span", { class: "tr-today__word" }, "14"), h("span", { class: "tr-today__what" }, done ? "Start your next trial: one habit, 14 nights, a coin each evening." : "Start your first trial: one habit, 14 nights, a coin each evening.")));
    cells.push(h("span", { class: "tr-today__cell" }, h("b", {}, fmt.plural(done, "verdict")), " in your ledger"));
  }
  cells.push(h("span", { class: "tr-today__cell" }, h("b", {}, fmt.plural(breaths, "breathing session")), " confirmed by the Breathe check"));
  return h("section", { class: "tr-today", "aria-label": "Today's trial" }, h("span", { class: "tr-today__tag" }, "Today"), ...cells);
}

/** mount(root, ctx): put the band first in root. Safe to call from Now inside try/catch. */
export function mountToday(root, ctx) {
  const el = todayBand(ctx);
  if (!document.querySelector('link[href="css/screens/trials.css"]')) document.head.append(h("link", { rel: "stylesheet", href: "css/screens/trials.css" }));
  const y0 = window.scrollY;
  root.prepend(el);
  // arriving from a scrolled screen, the browser's scroll anchoring can push the page down by the band's height and
  // hide it; when the page was at the top, keep it at the top
  if (y0 < 8) { const fix = () => { if (window.scrollY > 0 && window.scrollY <= el.offsetHeight + 24) window.scrollTo({ top: 0, left: 0, behavior: "instant" }); }; requestAnimationFrame(fix); setTimeout(fix, 120); }
  return el;
}
