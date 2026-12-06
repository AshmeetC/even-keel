// CHECKS FROM THE PHONE: 3-minute still recordings sent by the phone app, cut into 45-second windows the way the
// app's readings are prepared, and scored in this browser with the learned rhythm model against the app's own line.
// Route: GET /api/live/sessions -> {"sessions":[{session, kind, t_ms, dur_s, beats:[{t_ms, rr_ms}], stopped, simulated, source}]}
// Only kind "rhythm" (the phone's still checks, id ek-rhythm-...) is a check. "replay" is a saved recording played back,
// not a check, and is left out. A session marked simulated:true is a stand-in and is labelled SIMULATED, never the band.
// Demo state: #/rhythm?checks=replay stands in the wearer's own band recordings (state.recordings) for phone checks,
// labelled SIMULATED. Not linked from the screen.
import { h } from "../../ui/dom.js";
import { fmt } from "../../ui/format.js";
import { reveal } from "../../ui/reveal.js";
import { PUBLIC } from "../../ui/publicmode.js";

const WIN_MS = 45000, MIN_N = 20, RR_LO = 300, RR_HI = 2000, POLL_MS = 20000;
const URL_SESSIONS = "api/live/sessions";
const has = v => v !== null && v !== undefined && Number.isFinite(v);
const dayTime = ms => new Date(ms).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const clock = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

let MODEL = null;
const model = () => (MODEL ||= import("../../sb/rhythm_learned.js").then(m => m.rhythm_score_learned));

/** Consecutive 45 s windows from the first beat's onset; intervals 300 to 2000 ms; at least 20 per window to score. */
export function windowsOf(beats) {
  const b = (beats || []).filter(x => x && has(Number(x.t_ms)) && has(Number(x.rr_ms))).map(x => ({ t: Number(x.t_ms), rr: Number(x.rr_ms) })).sort((p, q) => p.t - q.t);
  if (!b.length) return [];
  const onset = b[0].t - b[0].rr, nWin = Math.floor((b[b.length - 1].t - onset) / WIN_MS), out = [];
  for (let k = 0; k < nWin; k++) {
    const a = onset + k * WIN_MS, e = a + WIN_MS;
    out.push({ k, from_s: k * 45, rr: b.filter(x => x.t >= a && x.t < e && x.rr >= RR_LO && x.rr <= RR_HI).map(x => x.rr) });
  }
  return out;
}

function scoreSession(sess, score, thr) {
  const wins = windowsOf(sess.beats).map(w => {
    let v = null;
    if (w.rr.length >= MIN_N) { try { v = score(w.rr); } catch { v = null; } }
    return { ...w, n: w.rr.length, score: has(v) ? v : null, over: has(v) && v > thr };
  });
  const scored = wins.filter(w => w.score !== null), over = scored.filter(w => w.over);
  return { ...sess, wins, scored: scored.length, over: over.length };
}

function verdictOf(c) {
  if (!c.scored) return { cls: "is-none", head: "Too few clean beats to score.", say: `No 45-second window held ${MIN_N} or more usable beats, so nothing was set against the line.` };
  if (c.over >= 2) return { cls: "is-look", head: "Worth a second look.", say: `${fmt.int(c.over)} of ${fmt.plural(c.scored, "window")} crossed the line in one sitting. That flags a candidate irregular-rhythm episode, nothing more: no alarm and no diagnosis.` };
  if (c.over === 1) return { cls: "is-one", head: "One window crossed the line.", say: `1 of ${fmt.plural(c.scored, "window")}. A single window is a candidate, not a finding, and this screen does not alert on one.` };
  return { cls: "is-quiet", head: "Nothing above the line.", say: `None of ${fmt.plural(c.scored, "window")} crossed the line. A low score is not an all-clear.` };
}

/** state.recordings (the wearer's own band recordings) recast as sessions, for the labelled SIMULATED demo state. */
function replaySessions(state) {
  return (state.recordings || []).slice(-3).reverse().map((rec, k) => {
    const t0 = rec.t_ms - (rec.beat_s?.[0] || 0) * 1000;
    return { session: `replay-${k}`, kind: "rhythm", t_ms: rec.t_ms, dur_s: rec.dur_s, beats: (rec.beat_s || []).map((s, i) => ({ t_ms: Math.round(t0 + s * 1000), rr_ms: rec.rr_ms[i] })) };
  });
}

export function checks(ctx, A, off) {
  const thr = A.thr, sim = ctx.query.checks === "replay";
  const list = h("div", { class: "rh-checks__list", "aria-live": "polite" }, h("p", { class: "rh-checks__empty" }, "Looking for checks from the phone…"));
  const sec = h("section", { class: "rh-checks", id: "rh-checks" },
    h("div", { class: "rh-head" },
      h("h2", {}, "Checks from the phone"),
      h("p", { class: "section__lede" }, "A still, seated 3-minute recording sent from the phone app. Each one is cut into 45-second windows, the same length as a reading, and every window is scored here, in this browser, by the same learned model and against the same line.")),
    sim && h("p", { class: "rh-checks__sim" }, h("span", { class: "chip chip--sim" }, "Simulated"), " Stand-ins: the wearer's own band recordings replayed as if the phone had sent them. Not phone checks."),
    list,
    h("p", { class: "micro rh-checks__fine" }, `Windows need ${MIN_N} or more beats between ${RR_LO} and ${RR_HI} ms. These beats arrive by the live stream, not the raw export the line was set on, so a window above it is a candidate, never a finding. A wellness screen, not a diagnosis.`));

  let lastKey = null, alive = true, timer = null;
  const paint = (sessions, note) => {
    const rh = (sessions || []).filter(s => s && s.kind === "rhythm" && Array.isArray(s.beats));
    const key = JSON.stringify(rh.map(s => [s.session, s.t_ms, s.beats.length, s.stopped, s.simulated])) + (note || "");
    if (key === lastKey) return;
    lastKey = key;
    if (!rh.length) {
      list.replaceChildren(h("div", { class: "rh-checks__none" },
        h("p", { class: "rh-checks__nonehead" }, "No checks from the phone yet."),
        h("p", {}, note || "When the phone app sends a still 3-minute rhythm check, it is scored here, window by window.")));
      return;
    }
    model().then(score => {
      if (!alive) return;
      const done = rh.map(s => scoreSession(s, score, thr)).sort((a, b) => b.t_ms - a.t_ms);
      list.replaceChildren(...done.map(c => card(c, sim ? "replay" : c.simulated === true ? "sim" : null)));
    }).catch(() => {
      if (!alive) return;
      list.replaceChildren(h("div", { class: "rh-checks__none" }, h("p", { class: "rh-checks__nonehead" }, "The scoring model did not load."), h("p", {}, "The checks are here but could not be scored in this browser.")));
    });
  };
  const load = async () => {
    if (sim) return paint(replaySessions(ctx.state));
    if (PUBLIC.on) return paint([], "This is a public copy with no server behind it. Checks sent from the phone reach the presenter's laptop only.");
    try {
      const r = await fetch(URL_SESSIONS, { cache: "no-store" });
      if (!alive) return;
      if (!r.ok) return paint([], r.status === 404 ? "The phone link is not running on this server yet, so there is nothing to show." : null);
      const j = await r.json().catch(() => null);
      paint(j && Array.isArray(j.sessions) ? j.sessions : []);
    } catch { if (alive) paint([], "The phone link could not be reached."); }
  };
  load();
  if (!sim && !PUBLIC.on) timer = setInterval(load, POLL_MS);
  off.push(() => { alive = false; if (timer) clearInterval(timer); }, reveal(sec, { threshold: 0.15 }));
  return sec;
}

function card(c, simKind) {
  const v = verdictOf(c), dur = has(Number(c.dur_s)) ? Number(c.dur_s) : null, sim = !!simKind;
  const live = !sim && c.stopped === false && c.source === "memory";   // no stop push yet: beats may still be arriving
  const cells = c.wins.map(w => h("li", { class: "rh-win" + (w.score === null ? " is-thin" : w.over ? " is-over" : "") },
    h("span", { class: "rh-win__t" }, `${clock(w.from_s)} to ${clock(w.from_s + 45)}`),
    h("b", { class: "num rh-win__v" }, w.score === null ? "–" : fmt.num(w.score, 2)),
    h("span", { class: "rh-win__k" }, w.score === null ? `${fmt.int(w.n)} beats, too few` : w.over ? "above the line" : "below the line")));
  return h("article", { class: "rh-check " + v.cls },
    h("header", { class: "rh-check__head" },
      h("b", {}, dayTime(c.t_ms)),
      h("span", {}, [simKind === "replay" ? "band recording, replayed" : simKind === "sim" ? "stand-in beats, not the band" : dur !== null ? `${clock(dur)} still check` : "still check", `${fmt.int(c.beats.length)} beats`, live ? "still arriving" : null].filter(Boolean).join(", ")),
      sim && h("span", { class: "chip chip--sim" }, "Simulated")),
    h("div", { class: "rh-check__body" },
      h("p", { class: "rh-check__count" }, h("b", { class: "num" }, fmt.int(c.over)), h("span", {}, `of ${fmt.plural(c.scored, "window")} above the line`)),
      h("ol", { class: "rh-check__wins", style: { "--n": Math.max(1, c.wins.length) }, "aria-label": `${fmt.plural(c.wins.length, "window")} of 45 seconds` }, cells),
      h("div", { class: "rh-check__say" }, h("h3", {}, v.head), h("p", {}, v.say))));
}
