// TRIALS: one habit, 14 nights, a coin each evening, a verdict about this one body. The long-term use of
// the app: the ledger of verdicts fills over months. Engine and rules: js/trials/engine.js (calibrated by
// features/tests/test_trials_engine.mjs -> data/trials_calibration.json). Storage: js/trials/store.js.
// URL:  #/trials                      the wearer's own state (start form, or tonight + progress, or a fresh verdict)
//       ?section=start|tonight|ledger|sample|engine     scroll to that part
//       ?habit=breathe|earlier|caffeine|screens|own  ?measure=fixed_hr|fixed_rmssd|hours|sleep_score  ?direction=lower|higher
//       ?demo=running                 a SAMPLE running trial with made-up nights (never saved), to show the running state
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { screenHead } from "../ui/screenhead.js";
import { buildNights, clockAt } from "./nights/model.js";
import * as E from "../trials/engine.js";
import * as store from "../trials/store.js";
import { tonight, todayLocal, eveningLocal, verdictDate, breathsOnEvening, verifiedBreaths } from "../trials/today.js";

const CAL_URL = new URL("../../data/trials_calibration.json", import.meta.url);
let calP = null;
const loadCal = () => (calP ||= fetch(CAL_URL, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).catch(() => null));

const STAMP = { moved: "held", none: "none", short: "weak", stopped: "stopped" };
const habitName = t => (t.habit === "own" && t.habit_text ? t.habit_text : E.HABITS[t.habit].label);
const dirWord = (m, dir) => `${dir === "lower" ? "lower" : "higher"} ${E.MEASURES[m].short.toLowerCase()}`;
const val = (m, v) => (v === null || v === undefined ? "none" : `${fmt.num(v, E.MEASURES[m].d)} ${E.MEASURES[m].unit}`);
const signed = (m, v) => (v === null || v === undefined ? "none" : `${v > 0 ? "+" : ""}${fmt.num(v, E.MEASURES[m].d)} ${E.MEASURES[m].unit}`);
/** an interval end: one more decimal when it would otherwise round to zero, so a bound clear of zero never prints as 0 */
const bound = (m, v) => {
  if (v === null || v === undefined) return "none";
  const d0 = E.MEASURES[m].d, d = v !== 0 && Math.abs(v) < 0.5 * 10 ** -d0 ? d0 + 1 : d0;
  return `${v > 0 ? "+" : ""}${fmt.num(v, d)} ${E.MEASURES[m].unit}`;
};
/** "today" for the analysis, held back to the day after the newest synced night: an unsynced night waits, it is not missing */
const syncedToday = rows => {
  const t = todayLocal(), last = rows.reduce((m, r) => (r.date > m ? r.date : m), "");
  if (!last) return t;
  const cap = E.addDays(last, 1);
  return cap < t ? cap : t;
};
/** when the interval and the coin-flip check disagree, say so: both must agree for MOVED IT */
function split(t, res) {
  if (res.lo === null || res.lo === undefined || res.p === null || res.p === undefined) return "";
  const ci = t.direction === "lower" ? res.hi < 0 : res.lo > 0, p = res.p <= E.ALPHA;
  if (ci && !p) return ` The interval stayed clear of zero but the coin-flip check did not agree (p above ${E.ALPHA}). The rules need both.`;
  if (p && !ci) return ` The coin-flip check passed but the interval touched zero. The rules need both.`;
  return "";
}

/* ---------- made-up nights for the SAMPLE: a fixed sequence, the same every time ---------- */
function sampleRows(trial, upto, { effect, base, spread, missing = [], seed = 11 }) {
  const r = E.rng(seed), g = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const rows = [];
  for (let k = 0; k < upto; k++) {
    const x = base + spread * g() + (trial.order[k] === "ON" ? effect : 0);
    rows.push({ date: E.bandDateOf(trial, k), n: { nightly: missing.includes(k) ? { matched_hr_bpm: null, matched_reason: "night under 4 h, not scored" } : { matched_hr_bpm: Math.round(x * 10) / 10 } } });
  }
  return rows;
}
function sampleFinished() {
  const t = E.createTrial({ id: "sample-finished", habit: "screens", measure: "fixed_hr", direction: "lower", start_date: "2026-10-04", seed: 4172, created_ms: Date.UTC(2026, 9, 4, 18) });
  t.skipped = [9]; t.sample = true; t.spread = { sd: 1.3, n: 12 };
  const rows = sampleRows(t, 14, { effect: -3.2, base: 52.4, spread: 1.1, missing: [5] });
  return { t, a: E.analyse(t, rows, { today: "2026-12-01" }), rows };
}
function sampleRunning() {
  const start = E.addDays(eveningLocal(), -6);
  const t = E.createTrial({ id: "sample-running", habit: "breathe", measure: "fixed_hr", direction: "lower", start_date: start, seed: 90210, created_ms: Date.now() - 6 * 86400000 });
  t.sample = true; t.skipped = [2]; t.spread = { sd: 1.3, n: 10 };
  const rows = sampleRows(t, 6, { effect: -1.5, base: 52.4, spread: 1.1, missing: [4], seed: 5 });
  return { t, rows };
}

export default {
  title: "Trials",
  css: "css/screens/trials.css",
  render(root, ctx) {
    const q = ctx.query, off = [];
    const rows = buildNights(ctx.state || {});
    root.classList.add("tr");
    const demo = q.demo === "running";

    // a running trial whose last night is in: freeze its verdict into the ledger, once
    // only nights up to the newest synced one can count as missing; a changed coin order never prints a verdict
    for (const live of store.all().filter(t => !t.ended_ms && !t.abandoned_ms && !t.sample)) {   // normally one; more only after a merge
      const a = E.analyse(live, rows, { today: syncedToday(rows) });
      if (a.complete && E.orderIntact(live)) store.update(live.id, t => { t.ended_ms = Date.now(); t.result = freeze(t, a); return t; });
    }
    const running = demo ? null : store.running();
    const finished = store.finished(), stopped = store.all().filter(t => t.abandoned_ms);
    const fresh = finished[0] && Date.now() - finished[0].ended_ms < 7 * 86400000 ? finished[0] : null;

    root.append(screenHead({
      title: "Trials",
      kicker: "One habit, 14 nights, a coin each evening",
      lede: "Pick one habit. Each evening a coin says ON or OFF. The band measures every night anyway. After 14 nights you get a verdict about your own body, with the evidence.",
      stat: { value: String(finished.length), unit: finished.length === 1 ? "verdict" : "verdicts", label: "in your ledger so far", tone: finished.length ? "yellow" : "ink" },
    }));
    root.append(h("p", { class: "tr-why" }, h("b", {}, "Why a coin. "), "Comparing before and after mixes the habit up with everything else that changed that fortnight: the weather, work, a cold. A coin spreads those over both sides, so what is left is the habit. That is a randomised trial, on one person."));

    if (demo) {
      const { t, rows: sr } = sampleRunning();
      root.append(runningSection(ctx, t, sr, { sample: true }));
    } else if (running) root.append(runningSection(ctx, running, rows, {}));
    else {
      if (fresh) root.append(freshVerdict(fresh));
      root.append(startSection(ctx, rows, off));
    }
    root.append(ledgerSection(finished, stopped), sampleSection(), engineSection(ctx, rows));

    if (q.section) setTimeout(() => root.querySelector(`[data-part="${q.section}"]`)?.scrollIntoView({ block: "start" }), 60);
    return () => off.forEach(fn => fn());
  },
};

/** what the ledger keeps: the analysis at the moment the verdict printed (so later syncs cannot rewrite it) */
function freeze(t, a) {
  return { verdict: a.verdict, effect: a.effect, lo: a.lo, hi: a.hi, p: a.p, n_orders: a.n_orders, n_on: a.on.length, n_off: a.off.length,
    med_on: E.median(a.on), med_off: E.median(a.off), otherWay: !!a.otherWay,
    nights: a.nights.map(n => ({ k: n.k, date: n.date, arm: n.arm, status: n.status, value: n.value, reason: n.reason })) };
}

/* =====================================================================================
   START A TRIAL
   ===================================================================================== */
function startSection(ctx, rows, off) {
  const q = ctx.query;
  // from the Sleep window (#/schedule): ?habit=window&bed=HH:MM&wake=HH:MM arrives as your own habit, already named
  const clock = v => /^\d{1,2}:\d{2}$/.test(String(v || ""));
  const win = q.habit === "window" && clock(q.bed) && clock(q.wake);
  const named = q.habit === "own" && q.text ? String(q.text).slice(0, 60) : "";      // the Sleep window's own hand-off: ?habit=own&text=...
  const st = { habit: win ? "own" : E.HABITS[q.habit] ? q.habit : "breathe", measure: E.MEASURES[q.measure] ? q.measure : "fixed_hr", direction: null, text: win ? `In bed by ${q.bed}, up at ${q.wake}` : named };
  st.direction = q.direction === "lower" || q.direction === "higher" ? q.direction : E.MEASURES[st.measure].better;
  const sec = h("section", { class: "section tr-start", "data-part": "start", "aria-labelledby": "tr-start-h" });
  const body = h("div", { class: "tr-start__body" });
  sec.append(h("h2", { id: "tr-start-h" }, "Start a trial"), h("p", { class: "section__lede" }, "Three choices, made before the first night and never changed after."),
    h("p", { class: "small tr-start__from" }, "Not sure which habit? ", h("a", { href: "#/schedule?section=proposal" }, "The sleep window"), " proposes one from your nights."), body);

  const draw = () => {
    const M = E.MEASURES[st.measure], sp = E.spread(rows, st.measure);
    const radio = (name, value, cur, label, sub, on) => h("label", { class: "tr-pick" + (value === cur ? " is-on" : "") },
      h("input", { type: "radio", name, value, checked: value === cur, onchange: () => { on(value); ctx.setQuery(name === "measure" ? { measure: value, direction: st.direction } : { [name]: value }); draw(); } }),
      h("span", { class: "tr-pick__label" }, label), sub && h("span", { class: "tr-pick__sub" }, sub));
    const habits = h("fieldset", { class: "tr-step" }, h("legend", {}, h("span", { class: "tr-step__n" }, "1"), " The habit"),
      h("div", { class: "tr-picks" }, ...Object.entries(E.HABITS).map(([k, H]) => radio("habit", k, st.habit, H.label,
        k === "breathe" ? "The Breathe check confirms it from your heartbeat timing" : k === "earlier" ? "The band records when your sleep began" : k === "own" ? "You name it" : "You say if you kept it", v => (st.habit = v)))),
      st.habit === "own" && h("input", { class: "tr-own", type: "text", maxlength: 60, placeholder: "For example: a warm shower before bed", value: st.text, "aria-label": "Your own habit", oninput: e => { st.text = e.target.value; } }));
    const measures = h("fieldset", { class: "tr-step" }, h("legend", {}, h("span", { class: "tr-step__n" }, "2"), " The one measure"),
      h("div", { class: "tr-picks" }, ...Object.entries(E.MEASURES).map(([k, X]) => radio("measure", k, st.measure, X.label, X.src, v => { st.measure = v; st.direction = E.MEASURES[v].better; }))));
    const dirs = h("fieldset", { class: "tr-step" }, h("legend", {}, h("span", { class: "tr-step__n" }, "3"), " The direction you expect"),
      h("div", { class: "tr-picks tr-picks--two" }, ...["lower", "higher"].map(d => radio("direction", d, st.direction, `${d === "lower" ? "Lower" : "Higher"} on ON nights`, null, v => (st.direction = v)))));

    const mde = sp.sd ? E.smallestVisible(sp.sd, cal) : null;
    const see = h("div", { class: "tr-see" + (mde ? "" : " is-missing") },
      h("p", { class: "tr-see__lead" }, "What this trial can see"),
      mde ? h("p", { class: "tr-see__big" }, h("span", { class: "num" }, fmt.num(mde.value, M.d)), h("span", { class: "unit" }, M.unit))
        : h("p", { class: "tr-see__big" }, h("span", { class: "num" }, `${sp.n}/${sp.need}`)),
      h("p", {}, mde
        ? `With 14 nights this trial can only reliably see a change bigger than about ${fmt.num(mde.value, M.d)} ${M.unitWords}: it catches a change that size 4 times in 5. That is ${fmt.num(mde.k, 1)} times your own night-to-night spread (${fmt.num(sp.sd, M.d)} ${M.unit}, from ${sp.n} nights). Smaller changes will usually read NO CLEAR CHANGE.`
        : rows.length >= sp.need && sp.n === 0
          ? `Your band has ${fmt.plural(rows.length, "night")}, but none has a ${M.short.toLowerCase()} figure, so the spread is unknown. Pick another measure, or start anyway and the receipt will say what it could see.`
          : `Not enough nights to know your spread yet: ${sp.n} of ${sp.need} nights have a ${M.short.toLowerCase()}. Wear the band a few more nights first, or start anyway and the receipt will say what it could see.`));

    const rules = h("div", { class: "tr-rules" }, h("p", { class: "tr-rules__head" }, "The rules, fixed before the first night"), h("ol", {}, ...E.RULES.map(r => h("li", {}, r))));
    const msg = h("p", { class: "small tr-start__msg", "aria-live": "polite" });
    const go = h("button", { class: "btn tr-go", type: "button", onclick: () => {
      if (st.habit === "own" && !st.text.trim()) { msg.textContent = "Name your habit first."; return; }
      const seed = (crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(1))[0] : Math.floor(Math.random() * 2 ** 32));
      const t = E.createTrial({ id: "t" + Date.now().toString(36), habit: st.habit, habit_text: st.text.trim(), measure: st.measure, direction: st.direction, start_date: eveningLocal(), seed, created_ms: Date.now() });
      t.spread = { sd: sp.sd, n: sp.n }; t.mde = mde ? mde.value : null;
      store.add(t);
      if (!store.isPersistent()) msg.textContent = "This browser would not store the trial, so it lasts only while this page is open.";
      ctx.navigate("/trials", { section: "tonight" });
    } }, "Start. Flip the coins");
    body.replaceChildren(h("div", { class: "tr-start__form" }, habits, measures, dirs), h("div", { class: "tr-start__side" }, see, rules, go,
      h("p", { class: "small" }, "Pressing START draws all 14 coins at once, in blocks of four (two ON, two OFF), and seals the order with a fingerprint printed on your receipt. You see one coin each evening."), msg));
  };
  let cal = null;
  draw();
  loadCal().then(c => { cal = c; draw(); });
  return sec;
}

/* =====================================================================================
   TONIGHT + PROGRESS
   ===================================================================================== */
function runningSection(ctx, t, rows, { sample = false }) {
  const n = sample ? { ...tonight(t), revealed: true, word: t.order[6], k: 6, inTrial: true } : tonight(t);
  const H = n.habit, M = E.MEASURES[t.measure];
  const a = E.analyse(t, rows, { today: sample ? todayLocal() : syncedToday(rows) });
  const sec = h("section", { class: "section tr-run" + (sample ? " is-sample" : ""), "data-part": "tonight", "aria-labelledby": "tr-run-h" });
  if (sample) sec.append(h("p", { class: "tr-sample-tag" }, "SAMPLE"), h("p", { class: "tr-sample-note" }, "A made-up trial, to show what a running one looks like. Nothing here is your data and nothing is saved."));
  const intact = E.orderIntact(t);
  const word = n.revealed ? n.word : n.inTrial ? "?" : "END";
  const block = h("div", { class: "tr-word", dataset: { word: n.revealed ? n.word : "wait" } },
    h("p", { class: "tr-word__when" }, n.inTrial ? `Tonight, night ${n.k + 1} of ${t.nights}` : n.k < 0 ? "Your trial starts tonight" : "The trial is over"),
    h("p", { class: "tr-word__word", "aria-live": "polite" }, word),
    h("p", { class: "tr-word__do" }, n.revealed ? (n.word === "ON" ? (t.habit === "own" && t.habit_text ? `Do it tonight: ${t.habit_text}.` : H.on) : (t.habit === "own" && t.habit_text ? `Skip it tonight: ${t.habit_text}.` : H.off))
      : n.inTrial ? `Tonight's coin shows at ${n.revealAt}. Future nights stay hidden, so you cannot plan around them.` : `The verdict prints on ${fmt.day(verdictDate(t))}, once the last night is synced.`));
  const skipped = new Set(t.skipped || []);
  // once the band has filed tonight's night, its numbers are in, so the night can no longer be marked
  const canMark = !sample && n.revealed && !rows.some(r => r.date === E.bandDateOf(t, n.k));
  const mark = canMark && h("button", { class: "btn btn--quiet tr-skip" + (skipped.has(n.k) ? " is-on" : ""), type: "button", "aria-pressed": String(skipped.has(n.k)),
    onclick: () => { store.toggleSkip(t.id, n.k); ctx.navigate("/trials", { section: "tonight" }); } },
    skipped.has(n.k) ? "Marked: I did not follow it tonight. Undo" : "I did not follow it tonight");

  sec.append(h("h2", { id: "tr-run-h" }, habitName(t)),
    h("p", { class: "section__lede" }, `Measure: ${M.label.toLowerCase()}, expected ${t.direction} on ON nights. Started ${fmt.day(t.start_date)}.`),
    h("div", { class: "tr-run__grid" }, h("div", {}, block, mark, canMark && h("p", { class: "small tr-skip__why" }, "Mark it tonight if you did not follow the coin. The night is dropped and listed on the receipt, never hidden. Only tonight can be marked, so the choice is made before the band's numbers come in.")),
      progress(t, a, rows, { sample, tonightK: n.k, shownK: n.revealed ? n.k : n.k - 1 })));
  if (!intact) sec.append(h("p", { class: "tr-alarm" }, "The stored coin order no longer matches its fingerprint. This trial cannot print a fair verdict."));
  if (!sample) {
    let armed = false;
    const stop = h("button", { class: "btn btn--quiet tr-stop", type: "button", "aria-live": "polite", onclick: () => {
      if (!armed) { armed = true; stop.textContent = "Press again to stop. A stopped trial stays in your ledger as stopped."; return; }
      store.update(t.id, x => { x.abandoned_ms = Date.now(); return x; }); ctx.navigate("/trials", { section: "ledger" });
    } }, "Stop this trial");
    sec.append(stop);
  }
  return sec;
}

function progress(t, a, rows, { sample, tonightK, shownK }) {
  const used = a.nights.filter(x => x.status === "used").length, gone = a.nights.filter(x => x.status === "missing" || x.status === "dropped").length;
  const byDate = new Map(rows.map(r => [r.date, r]));
  const cells = a.nights.map(x => {
    const arm = x.k <= shownK ? x.arm : null;     // a coin shows once its evening has come and its reveal hour has passed
    const label = x.status === "pending" ? (arm ? `${arm}, waiting for the band` : "still to come") : x.status === "used" ? `${arm || "hidden"}, measured` : x.status === "dropped" ? `${arm || "hidden"}, not followed` : `${arm || "hidden"}, no reading`;
    let check = null;
    if (!sample && t.habit === "breathe" && arm) check = breathsOnEvening(t, x.k) ? (arm === "ON" ? "B" : "B-OFF") : null;
    if (t.habit === "earlier" && byDate.get(x.date)?.start !== null && byDate.get(x.date)?.start !== undefined) check = clockAt(byDate.get(x.date).start);
    return h("li", { class: "tr-cell", dataset: { arm: arm || "hidden", status: x.status }, title: `Night ${x.k + 1}: ${label}` },
      h("span", { class: "tr-cell__n" }, String(x.k + 1)), h("span", { class: "tr-cell__arm" }, arm || "?"),
      h("span", { class: "tr-cell__st" }, x.status === "used" ? "measured" : x.status === "dropped" ? "not kept" : x.status === "missing" ? "no reading" : arm ? "waiting" : ""),
      check && h("span", { class: "tr-cell__chk" }, check === "B" ? "breath ok" : check === "B-OFF" ? "breathed on OFF" : check),
      h("span", { class: "sr-only" }, label));
  });
  return h("div", { class: "tr-prog", "data-part": "progress" },
    h("p", { class: "tr-prog__head" }, h("span", { class: "num" }, String(Math.max(0, Math.min(t.nights, tonightK + 1)))), h("span", { class: "unit" }, `of ${t.nights}`), h("span", { class: "tr-prog__lab" }, "nights")),
    h("ol", { class: "tr-cells" }, ...cells),
    h("p", { class: "small" }, `${fmt.plural(used, "night")} measured so far, ${fmt.plural(gone, "night")} dropped or missing. You need at least ${E.MIN_PER_ARM} measured ON nights and ${E.MIN_PER_ARM} measured OFF nights.`),
    t.habit === "breathe" && !sample && h("p", { class: "small" }, `${fmt.plural(verifiedBreaths().filter(e => e.when >= new Date(`${t.start_date}T17:00`).getTime()).length, "breathing session")} confirmed by the Breathe check since the trial began. "breath ok" marks an ON evening with one.`),
    h("div", { class: "tr-nopeek" }, h("p", { class: "tr-nopeek__head" }, "No peeking"),
      h("p", {}, "This screen holds back the ON and OFF difference until the last night is in. Looking early and stopping when it looks good is how people fool themselves: check often enough and chance alone will hand you a good-looking fortnight.")));
}

/* =====================================================================================
   VERDICT RECEIPT
   ===================================================================================== */
function receipt(t, res, { sample = false } = {}) {
  const M = E.MEASURES[t.measure], v = res.verdict, V = E.VERDICTS[v];
  const dropped = res.nights.filter(x => x.status === "dropped" || x.status === "missing");
  const row = (k, x) => h("p", { class: "tr-rc__row" }, h("span", {}, k), h("span", {}, x));
  const mde = t.mde ?? (t.spread && t.spread.sd ? E.smallestVisible(t.spread.sd, null).value : null);
  return h("article", { class: "tr-rc" + (sample ? " is-sample" : ""), "aria-label": `Trial receipt: ${V.label}` },
    sample && h("p", { class: "tr-rc__sample" }, "SAMPLE"),
    h("p", { class: "tr-rc__brand" }, "Even Keel  /  Trial receipt"),
    h("p", { class: "tr-rc__meta" }, `${fmt.day(t.start_date)} to ${fmt.day(E.bandDateOf(t, t.nights - 1))}  ·  ${t.nights} nights`),
    h("h3", { class: "tr-rc__habit" }, habitName(t)),
    h("p", { class: "tr-rc__meta" }, `Measure: ${M.label.toLowerCase()}. Named at the start: ${t.direction} on ON nights.`),
    h("div", { class: "tr-rc__stamp" }, h("span", { class: "stamp stamp--xl", dataset: { grade: STAMP[v] } }, V.label)),
    h("hr", { class: "tr-rc__cut" }),
    v === "short" ? row("Nights used, ON and OFF", `${res.n_on} and ${res.n_off}`) : row(`ON nights, median (${res.n_on})`, val(t.measure, res.med_on)),
    v !== "short" && row(`OFF nights, median (${res.n_off})`, val(t.measure, res.med_off)),
    v !== "short" && row("Difference, ON minus OFF", signed(t.measure, res.effect)),
    v !== "short" && row("90% interval from resampling", `${bound(t.measure, res.lo)} to ${bound(t.measure, res.hi)}`),
    v !== "short" && res.p !== null && row(`Coin-flip check, ${res.n_orders} possible orders`, `p = ${fmt.num(res.p, 3)}`),
    mde && row("Change it catches 4 times in 5", `about ${fmt.num(mde, M.d)} ${M.unit}`),
    h("p", { class: "tr-rc__say" }, v === "moved" ? `Your ${M.short.toLowerCase()} ran ${t.direction} on ON nights than on OFF nights, by more than the coin's shuffling explains. For you, this fortnight, the habit, or something that comes with doing it, moved it.`
      : v === "short" ? `Only ${res.n_on} ON and ${res.n_off} OFF nights could be used, under the ${E.MIN_PER_ARM} each the rules ask for. No verdict either way.`
      : `No change clear enough to call. That does not mean the habit does nothing: this trial could only reliably see a change bigger than about ${mde ? fmt.num(mde, M.d) + " " + M.unit : "its noise"}.${split(t, res)}${res.otherWay ? " The nights leaned the other way from the one you named. That was not the question asked, so it is not stamped." : ""}`),
    h("hr", { class: "tr-rc__cut" }),
    h("p", { class: "tr-rc__h" }, `Nights dropped (${dropped.length})`),
    dropped.length ? h("ul", { class: "tr-rc__list" }, ...dropped.map(x => h("li", {}, `Night ${x.k + 1} (${x.arm}, ${fmt.day(x.date)}): ${x.reason}`))) : h("p", {}, "None."),
    h("p", { class: "tr-rc__h" }, "The coin order, fixed at START"),
    h("p", { class: "tr-rc__order" }, ...t.order.map((o, i) => h("span", { dataset: { arm: o }, "aria-label": `Night ${i + 1} ${o}` }, `${i + 1}${o === "ON" ? "+" : "-"}`))),
    h("p", { class: "tr-rc__hash" }, `SHA-256 ${t.hash.slice(0, 16)} ${t.hash.slice(16, 32)}`, h("br"), h("span", { class: "tr-rc__hashrest" }, `${t.hash.slice(32, 48)} ${t.hash.slice(48)}`)),
    h("p", { class: "tr-rc__ok" }, E.orderIntact(t) ? "The order matches its fingerprint." : "The order does NOT match its fingerprint."),
    h("hr", { class: "tr-rc__cut" }),
    h("p", { class: "tr-rc__h" }, "What this does not show"),
    h("ul", { class: "tr-rc__list" },
      h("li", {}, "One person, one fortnight. It may not hold next season, and it says nothing about anyone else."),
      h("li", {}, "A habit can matter in ways this one measure does not see."),
      h("li", {}, "You knew which nights were ON. Expecting a change can be part of the change."),
      h("li", {}, "A wellness record, not a medical test.")),
    h("p", { class: "tr-rc__meta" }, `Rules ${E.ENGINE_VERSION}: ${E.MIN_PER_ARM} nights a side, 90% interval, coin-flip check at ${E.ALPHA}.`));
}

function freshVerdict(t) {
  return h("section", { class: "section tr-fresh", "data-part": "verdict", "aria-labelledby": "tr-fresh-h" },
    h("h2", { id: "tr-fresh-h" }, "Your verdict printed"), h("p", { class: "section__lede" }, "It is in your ledger now. Start the next trial below."),
    receipt(t, t.result));
}

/* =====================================================================================
   LEDGER: the long-term product
   ===================================================================================== */
function ledgerSection(finished, stopped) {
  const sec = h("section", { class: "section tr-ledger", "data-part": "ledger", "aria-labelledby": "tr-ledger-h" });
  const yearAgo = Date.now() - 365 * 86400000, recent = finished.filter(t => t.ended_ms >= yearAgo).reverse();
  const slots = Array.from({ length: 26 }, (_, i) => {
    const t = recent[i];
    return h("li", { class: "tr-slot", dataset: { v: t ? t.result.verdict : "empty" }, title: t ? `${habitName(t)}: ${E.VERDICTS[t.result.verdict].label}` : "An open fortnight" },
      h("span", { "aria-hidden": "true" }, t ? { moved: "MOVED", none: "NONE", short: "FEW" }[t.result.verdict] : ""),
      h("span", { class: "sr-only" }, t ? `Fortnight ${i + 1}: ${habitName(t)}, ${E.VERDICTS[t.result.verdict].label}` : `Fortnight ${i + 1}: open`));
  });
  const lines = [...finished, ...stopped].sort((a, b) => (b.ended_ms || b.abandoned_ms) - (a.ended_ms || a.abandoned_ms)).map(t => {
    const r = t.result, M = E.MEASURES[t.measure];
    const head = h(t.abandoned_ms ? "div" : "summary", { class: "tr-line" + (t.abandoned_ms ? " tr-line--stopped" : "") },
      h("span", { class: "tr-line__date" }, fmt.day(t.start_date)),
      h("span", { class: "tr-line__habit" }, habitName(t)),
      h("span", { class: "tr-line__measure" }, M.short),
      h("span", { class: "stamp stamp--sm", dataset: { grade: t.abandoned_ms ? "stopped" : STAMP[r.verdict] } }, t.abandoned_ms ? "Stopped early" : E.VERDICTS[r.verdict].label),
      h("span", { class: "tr-line__num" }, t.abandoned_ms ? "" : r.verdict === "short" ? `${r.n_on} + ${r.n_off} nights` : signed(t.measure, r.effect)));
    return h("li", {}, t.abandoned_ms ? h("div", { class: "tr-line-wrap" }, head) : h("details", {}, head, receipt(t, r)));
  });
  sec.append(h("h2", { id: "tr-ledger-h" }, "Your ledger"),
    h("p", { class: "section__lede" }, "A year holds 26 fortnights. Each one can answer one question about your body, with the evidence attached. Nobody else has this list: what works for you, and what does not."),
    h("ol", { class: "tr-year", "aria-label": `${recent.length} of 26 fortnights this year have a verdict` }, ...slots),
    h("p", { class: "micro tr-year__key" }, `${fmt.plural(finished.length, "verdict")} so far${stopped.length ? `, ${stopped.length} stopped early` : ""}. MOVED (green): moved it. NONE (outlined): no clear change. FEW (amber): not enough nights.`),
    lines.length ? h("ol", { class: "tr-lines" }, ...lines)
      : h("div", { class: "empty tr-empty" }, h("p", {}, "No verdicts yet. Your first one prints 14 nights after you press START. The sample below shows where it leads.")));
  return sec;
}

/* =====================================================================================
   SAMPLE: one finished trial from made-up nights, so people can see where it leads
   ===================================================================================== */
function sampleSection() {
  const { t, a } = sampleFinished();
  const res = freeze(t, a);
  return h("section", { class: "section tr-samplesec is-sample", "data-part": "sample", "aria-labelledby": "tr-sample-h" },
    h("p", { class: "tr-sample-tag" }, "SAMPLE"),
    h("h2", { id: "tr-sample-h" }, "Where a trial leads"),
    h("p", { class: "section__lede" }, "A finished trial built from made-up nights, run through the real engine and rules. It is not your data, not anyone's, and it is never counted in your ledger."),
    h("div", { class: "tr-samplesec__grid" },
      h("div", {}, h("p", { class: "small" }, "The 14 made-up nights, in the order the coin drew them:"),
        h("ol", { class: "tr-cells" }, ...a.nights.map(x => h("li", { class: "tr-cell", dataset: { arm: x.arm, status: x.status } },
          h("span", { class: "tr-cell__n" }, String(x.k + 1)), h("span", { class: "tr-cell__arm" }, x.arm),
          h("span", { class: "tr-cell__st" }, x.status === "used" ? fmt.num(x.value, 1) : x.status === "dropped" ? "not kept" : "no reading"))))),
      receipt(t, res, { sample: true })));
}

/* =====================================================================================
   THE ENGINE'S OWN RECEIPT (SIMULATION)
   ===================================================================================== */
function engineSection(ctx, rows) {
  const sec = h("section", { class: "section tr-engine", "data-part": "engine", "aria-labelledby": "tr-engine-h" });
  const body = h("div", { class: "tr-engine__body" }, h("p", { class: "small" }, "Loading the engine's receipt."));
  sec.append(h("h2", { id: "tr-engine-h" }, "Can the coin be trusted"),
    h("p", { class: "section__lede" }, "Before anyone runs a trial, we ran the engine on thousands of simulated ones, where we knew the answer."), body);
  loadCal().then(c => {
    if (!c) { body.replaceChildren(h("p", {}, "The calibration file did not load, so this page cannot show how often the engine is wrong.")); return; }
    const sp = E.spread(rows, "fixed_hr");
    const fp = c.false_moved;
    body.replaceChildren(
      h("div", { class: "tr-engine__cols" },
        h("div", { class: "tr-engine__fp" },
          h("span", { class: "chip chip--sim" }, "Simulation"),
          h("p", { class: "tr-engine__big" }, h("span", { class: "num" }, fmt.num(fp.rate * 100, 1)), h("span", { class: "unit" }, "%")),
          h("p", {}, `of ${fmt.int(fp.trials)} simulated trials with no real effect were wrongly stamped MOVED IT. The rule allows 5%. It is cautious on purpose.`)),
        h("div", { class: "tr-engine__catch" },
          h("p", { class: "tr-rc__h" }, "How often it catches a real change"),
          h("ul", { class: "tr-bars" }, ...c.catch_rate.map(x => h("li", {},
            h("span", { class: "tr-bars__lab" }, sp.sd ? `${fmt.num(x.effect_in_sd * sp.sd, 1)} bpm` : `${x.effect_in_sd} spreads`),
            h("span", { class: "tr-bars__bar" }, h("span", { style: `--w:${Math.round(x.moved * 100)}%` })),
            h("span", { class: "tr-bars__pct" }, `${Math.round(x.moved * 100)}%`)))),
          h("p", { class: "micro" }, `${sp.sd ? `Sizes in sleeping heart rate for your own night-to-night spread (${fmt.num(sp.sd, 1)} bpm, ${sp.n} nights).` : `Sizes in units of a wearer's own night-to-night spread. Yours needs at least ${sp.need} nights with a sleeping heart rate; ${sp.n} so far.`}${c.not_enough_rate ? ` About ${Math.round(c.not_enough_rate * 100)} trials in 100 end NOT ENOUGH NIGHTS when the band misses 1 night in 10 and 1 in 20 is not followed.` : ""}`))),
      c.false_moved.worst_case !== undefined && h("p", { class: "small" }, (() => {
        // also say it among the trials that printed a verdict, since many in this case end NOT ENOUGH NIGHTS
        const w = (fp.cases || []).find(x => x.case === fp.worst_case_name), given = w && w.not_enough > 0 && w.not_enough < 1 ? w.moved / (1 - w.not_enough) : null;
        return `The hardest case we tried. ${fp.worst_case_name.replace(/\s*\(.*\)$/, "")}: wrongly stamped MOVED IT ${fmt.num(fp.worst_case * 100, 1)}% of the time${given !== null ? `, or ${fmt.num(given * 100, 1)}% of the trials that printed a verdict` : ""}. So mark a night only when you truly did not follow the coin, never because the day went badly.`;
      })()),
      h("p", { class: "micro" }, `${c.script}, ${c.made_local}. Simulated nights that lean on the night before, drift, have weekends, go missing, and are sometimes not followed; shapes from a normal curve and from one wearer's real nights. Not checked: ${c.not_checked.join(" ")}`));
  });
  return sec;
}
