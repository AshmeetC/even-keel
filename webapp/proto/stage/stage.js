// STAGE MODE: the live breathing demonstration, built for a projector. PROTOTYPE.
// The engine, the sources and the scoring are the Breathe screen's own (js/screens/breathe/engine.js, live.js, js/sb pacer).
//
// URL: proto/stage/?source=live|replay|sim  &follow=0|1 (sim)  &rec=<i> (replay)  &speed=1|10  &rate=5|6|10
//      &state=idle|running|locked|broken|done  &at=<seconds>  &rehearse=1  &motion=reduce
// Keys: Space start / pause / resume, R restart, F full screen, Esc back to Breathe.
//       Hidden for the presenter: 1 live, 2 replay, 3 simulated follows, 4 simulated off-pace, X fast mode.
import { h } from "../../js/ui/dom.js";
import { fmt } from "../../js/ui/format.js";
import { heatFromRR } from "../../js/ui/heat.js";
import { initReceipts, buildReceipt } from "../../js/ui/receipt.js";
import { pacer_session } from "../../js/sb/index.js";
import { createSession, createReplay, createSim, RR_MIN, RR_MAX, THIN_BEATS, THIN_WINDOWS, INHALE, breathPos } from "../../js/screens/breathe/engine.js";
import { createLive } from "../../js/screens/breathe/live.js";
import { testSender } from "../../js/screens/breathe/log.js";

const root = document.getElementById("stage");
const query = Object.fromEntries(new URLSearchParams(location.search));
const setQuery = patch => {
  const q = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(patch)) (v === null || v === undefined || v === "") ? q.delete(k) : q.set(k, String(v));
  const qs = q.toString();
  history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
};
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const frac = v => ((v % 1) + 1) % 1;
const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = n => WORDS[n] ?? String(n);
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);

async function load(url) { const r = await fetch(url, { cache: "no-store" }); if (!r.ok) throw new Error(url); return r.json(); }

boot().catch(err => { console.error(err); root.replaceChildren(h("p", { class: "boot" }, "Could not load the wearer's data. Is server.py running?")); });

async function boot() {
  const [state, evidence] = await Promise.all([load("data/state.json"), load("data/evidence.json")]);
  initReceipts({ evidence, state });
  const TH = state.thresholds;
  const W = TH.pacer_window_s, N = TH.pacer_windows, CUT = TH.pacer_window_score, MIN = TH.pacer_min_pass, TOTAL = W * N;
  const recs = state.recordings || [];
  const calm = query.motion === "reduce" || (query.motion !== "full" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const rehearse = query.rehearse === "1";

  /* ---------- settings ---------- */
  const fullest = recs.map((r, i) => [i, r.beat_s.filter(t => t < TOTAL).length]).sort((a, b) => b[1] - a[1])[0];
  const S = {
    source: ["live", "replay", "sim"].includes(query.source) && (query.source !== "replay" || recs.length) ? query.source : "sim",
    rec: recs[Number(query.rec)] && query.rec !== "" && query.rec !== undefined ? Number(query.rec) : fullest ? fullest[0] : 0,
    rate: [5, 6, 10].includes(Number(query.rate)) ? Number(query.rate) : 6,
    speed: query.source !== "live" && Number(query.speed) === 10 ? 10 : 1,      // a live clock never runs fast
    follow: query.follow !== "0", seed: Number(query.seed) || 18, script: null,
  };
  let userChose = !!query.source;
  const push = () => S.source === "live";

  /* ---------- session ---------- */
  let session, feed, clock = 0, running = false, finished = false, held = false, perf0 = 0, clock0 = 0, anchor = null, idle0 = performance.now();
  let verdictShown = false;
  const clockNow = () => (running ? Math.min(session.total + session.grace, clock0 + ((performance.now() - perf0) / 1000) * S.speed) : clock);
  function fresh() {
    session = createSession({ rate: S.rate, windowS: W, nWindows: N, threshold: CUT, minPass: MIN, grace: push() ? 2.5 : 0 });
    feed = S.source === "replay" && recs[S.rec] ? createReplay(recs[S.rec]) : S.source === "sim" ? createSim({ rate: S.rate, seed: S.seed, follow: S.follow, script: S.script }) : null;
    clock = 0; running = false; finished = false; held = false; anchor = null; verdictShown = false;
  }
  function seek(t) {
    if (!feed) return;
    t = Math.max(0, Math.min(TOTAL, t));
    for (const b of feed.pull(t)) session.add(b.t, b.rr);
    session.advance(t); clock = t;
    if (t >= TOTAL) finished = true; else held = t > 0;
  }
  function momentFor(kind) {
    if (!feed) return 0;
    const scratch = createSession({ rate: S.rate, windowS: W, nWindows: N, threshold: CUT, minPass: MIN });
    const f = S.source === "replay" ? createReplay(recs[S.rec]) : createSim({ rate: S.rate, seed: S.seed, follow: S.follow, script: S.script });
    for (const b of f.pull(TOTAL)) scratch.add(b.t, b.rr);
    scratch.advance(TOTAL);
    const ws = scratch.windows.map(w => w.passed);
    let k = -1;
    if (kind === "locked") { const hits = ws.map((p, i) => (p ? i : -1)).filter(i => i >= 0 && i < N - 1); k = hits.length ? hits[Math.min(hits.length, Math.ceil(N / 2)) - 1] : -1; }
    else { k = ws.findIndex((p, i) => !p && ws.slice(0, i).some(Boolean)); }
    return k < 0 ? W * 1.45 : Math.min(TOTAL - 1, (k + 1) * W + W * 0.45);
  }

  /* =====================================================================================
     LEFT: the water (the Breathe screen's pacer, at room size)
     ===================================================================================== */
  const disc = h("div", { class: "br-disc" }, h("i", {}));
  const ripples = [0, 1, 2].map(() => h("i", { class: "br-ripple" }));
  const cueWord = h("span", { class: "br-cue__word" }, "In"), cueCount = h("span", { class: "br-cue__count num" }, "");
  const srcChip = h("span", { class: "chip st-src" }, "");
  const water = h("div", { class: "br-water st-water", dataset: { lock: "0" } },
    h("div", { class: "br-water__rings", "aria-hidden": "true" }, [1.3, 1.72, 2.2, 2.75].map(k => h("i", { class: "br-still", style: { "--k": k } })), ripples, disc),
    h("div", { class: "br-water__top" }, srcChip, h("span", { class: "st-rate" }, h("b", { class: "num" }, String(S.rate)), " breaths a minute")),
    h("p", { class: "br-cue st-cue", "aria-hidden": "true" }, cueWord, cueCount));
  let shownCue = "", shownCount = "";
  function paintPacer(t) {
    const T = 60 / S.rate, ph = frac(t / T), fast = running && S.speed > 1;
    if (!calm && !fast) {
      disc.style.transform = `scale(${(0.42 + 0.58 * (1 - Math.cos(2 * Math.PI * breathPos(ph))) / 2).toFixed(4)})`;
      ripples.forEach((el, k) => {
        const p = frac((t - INHALE * T) / (3 * T) + k / 3);
        el.style.transform = `scale(${(0.36 + 0.64 * p).toFixed(4)})`;
        el.style.opacity = t < INHALE * T && k === 0 ? "0" : Math.pow(1 - p, 1.4).toFixed(3);
      });
    }
    water.dataset.pose = calm ? "still" : fast ? "fast" : "breathing";
    const cue = fast ? `${S.speed}×` : ph < INHALE ? "In" : "Out", left = (ph < INHALE ? INHALE - ph : 1 - ph) * T;
    const count = fast ? "" : String(Math.max(1, Math.ceil(left - 1e-6)));
    if (cue !== shownCue) { shownCue = cue; cueWord.textContent = cue; }
    if (count !== shownCount) { shownCount = count; cueCount.textContent = count; }
  }

  /* =====================================================================================
     RIGHT: clock, the one status line, the tape (heart against pacer), six blocks
     ===================================================================================== */
  const clockEl = h("b", { class: "num st-clock__now" }, "0:00");
  const connEl = h("p", { class: "st-conn", dataset: { s: "none" } }, "");
  const sayEl = h("p", { class: "st-say" }, ""), subEl = h("p", { class: "st-sub" }, "");
  const cv = h("canvas", { class: "st-trace__cv", "aria-hidden": "true" });
  const trace = h("div", { class: "st-trace", role: "img", "aria-label": "Heart rhythm drawn against the pacer wave." }, cv,
    h("span", { class: "st-trace__key st-trace__key--pacer" }, "Pacer"), h("span", { class: "st-trace__key st-trace__key--heart" }, "Heart rhythm, beat to beat"));
  const blocks = Array.from({ length: N }, (_, k) => {
    const fill = h("em", { class: "st-win__fill", "aria-hidden": "true" }), wd = h("span", { class: "st-win__word" }, ""), sc = h("span", { class: "st-win__score" }, "");
    return { fill, wd, sc, el: h("li", { class: "st-win", dataset: { s: "open" } }, fill, h("b", { class: "num" }, String(k + 1)), wd, sc) };
  });
  // the stamp is for this screen, not for the check inside it: the scoring is the pacer check graded on people it had never seen
  const proto = () => h("div", { class: "st-proto" }, h("span", { class: "stamp st-proto__stamp" }, "Prototype"), h("p", {}, "Not yet tested. The screen is new; its check held up on one public study, not on this band."));
  const backHref = () => new URL("#/breathe", document.baseURI).href;
  const touch = matchMedia("(pointer: coarse)").matches;
  // on a laptop "Esc back" is itself the link back to Breathe; a phone, with no keys line, gets a plain button instead
  const keys = h("p", { class: "st-keys" }, h("kbd", {}, "Space"), " start, pause  ", h("kbd", {}, "R"), " restart  ", h("kbd", {}, "F"), " full screen  ",
    h("a", { class: "st-keys__back", href: backHref(), title: "Back to Breathe" }, h("kbd", {}, "Esc"), " back"));
  const back = h("a", { class: "st-back st-back--phone", href: backHref() }, "← Breathe");
  const side = h("div", { class: "st-side" },
    h("div", { class: "st-top" }, h("div", { class: "st-top__l" }, connEl, sayEl, subEl), h("p", { class: "st-clock" }, clockEl, h("span", {}, `of ${mmss(TOTAL)}`))),
    trace,
    h("ol", { class: "st-wins", style: { "--n": N }, "aria-label": `${N} windows of ${W} seconds` }, blocks.map(b => b.el)),
    h("div", { class: "st-foot" }, proto(), keys, back));

  /* ---------- the verdict, stamped across the screen, then the receipt prints ---------- */
  const verdict = h("section", { class: "sv", hidden: true, role: "status" });

  /* ---------- rehearsal checklist (?rehearse=1) ---------- */
  const rh = h("aside", { class: "st-rh", hidden: !rehearse, "aria-label": "Rehearsal checklist" });

  root.replaceChildren(water, side, verdict, rh);
  root.classList.toggle("is-calm", calm);

  /* =====================================================================================
     LIVE
     ===================================================================================== */
  const AUTO = ["breathe", "fake", "sim", "replay"];                     // relay sessions that carry a pacer and start by themselves
  const live = createLive({ backfill: true, onBeats: (beats, st, meta) => onPush(beats, meta), onChange: onLiveChange, onEvent: onLiveEvent });
  const flowing = () => live.state.available === true && live.state.lastBeatAt > 0 && performance.now() - live.state.lastBeatAt < 4000;
  /** Where windows may be sealed up to. During a stall the windows wait at the newest beat plus the grace, so a window is never
   *  scored on the beats that happened to arrive before the stall; the beats the phone sends after it fill the window first. */
  const sealAt = t => {
    if (!push() || flowing() || live.state.stopped) return t;
    const bs = session.beats;
    return Math.min(t, (bs.length ? bs[bs.length - 1].t : 0) + 0.8 + session.grace);
  };
  /** The server marked the relay session as made up (the stand-in phone), or its id says so: label it SIMULATED everywhere. */
  const relaySim = () => live.state.simulated || ["fake", "sim"].includes(live.state.kind);
  const simLive = () => S.source === "live" && relaySim();
  const replayLive = () => S.source === "live" && !relaySim() && live.state.kind === "replay";
  /** The relay session id names a test sender (mock, test, fake, sim): never the real band. */
  const testLive = () => S.source === "live" && !relaySim() && !replayLive() && testSender({ session: live.state.session });
  /** Live source, no run on screen, and no phone session under way (none, ended, or gone quiet): nothing is connected to speak of. */
  const liveIdle = () => S.source === "live" && !running && !held && !finished && (!live.state.session || live.state.stopped || !flowing());
  let buf = [];                                                          // the current relay session's beats, for joining mid-session
  /** Window 1 starts where the phone's session started: just after the beat before its first one (as on the Breathe screen). */
  const pinned = () => AUTO.includes(live.state.kind);
  function pin(beats) {
    if (anchor !== null) return true;
    const f = live.state.firstBeat;
    if (pinned() && f) { anchor = f.t_ms - f.rr_ms; return true; }
    // a stream with no session start to pin to (started by hand): the newest beat of the first batch is "now"
    if (!pinned() && beats && beats.length) { anchor = beats[beats.length - 1].t_ms - clockNow() * 1000; return true; }
    return false;
  }
  function onPush(beats, meta) {
    if (meta && meta.session !== undefined && buf.session !== meta.session) buf = Object.assign([], { session: meta.session });
    buf.push(...beats);
    if (S.source !== "live" || !running || !beats.length) return;
    if (!pin(beats)) return;
    for (const b of beats) session.add((b.t_ms - anchor) / 1000, b.rr_ms);
    if (!pinned()) return;
    // keep the clock just behind the newest beat, so a window is scored once its beats are in
    const lead = (live.state.newestMs - anchor) / 1000 + 0.8;
    if (lead > clockNow() + 0.3) { clock0 = lead; perf0 = performance.now(); clock = lead; }
  }
  function adoptPacer() {
    const p = Number(live.state.pacerBpm);
    if (p > 0 && p <= 60) { S.rate = p; water.querySelector(".st-rate b").textContent = fmt.num(p, p % 1 ? 1 : 0); }
  }
  /** Start pinned to the relay session under way (from its start push, or joined part way through). */
  function beginLive() {
    adoptPacer(); fresh(); hideVerdict(); liveNote = "";
    running = true; clock0 = 0; perf0 = performance.now(); held = false;
    pin();
    if (buf.session === live.state.session && buf.length) {
      for (const b of buf) session.add((b.t_ms - anchor) / 1000, b.rr_ms);
      const lead = (live.state.newestMs - anchor) / 1000 + 0.8;
      if (lead > 0) { clock0 = lead; clock = lead; }
    }
    setQuery({ state: null, at: null });
    paintAll();
  }
  function onLiveEvent(type, st) {
    if (type === "start" && S.source === "live" && AUTO.includes(st.kind)) beginLive();
    else if (type === "backfill" && S.source === "live" && !running && !finished && AUTO.includes(st.kind) && !st.stopped && st.firstBeat
      && (st.newestMs - (st.firstBeat.t_ms - st.firstBeat.rr_ms)) / 1000 + 0.8 < TOTAL) beginLive();
    else if (type === "stop" && running && S.source === "live" && clockNow() < TOTAL) {
      const at = clockNow(); restart();
      liveNote = `The phone ended the session at ${mmss(at)}, before the ${word(N)} windows were done, so there is no verdict.`;
      paintWords();
    }
  }
  let autoLive = false, liveNote = "";
  function onLiveChange(st) {
    if (autoLive && S.source === "live" && !running && flowing()) { autoLive = false; start(); return; }
    // beats from the phone switch an untouched screen to live by themselves, but never beats the server marks as made up
    if (!userChose && S.source !== "live" && !running && clock === 0 && !relaySim() && st.available && st.lastBeatAt > 0 && performance.now() - st.lastBeatAt < 4000) setSource("live", false);
  }
  function connText() {
    const st = live.state, quiet = st.lastBeatAt ? (performance.now() - st.lastBeatAt) / 1000 : null;
    if (S.source === "sim") return ["sim", `Simulated heart rhythm, not a person${S.speed > 1 ? `. ${S.speed}× speed` : ""}`];
    if (S.source === "replay") { const r = recs[S.rec]; return ["sim", `Replay of a real band recording, ${r ? fmt.stamp(r.t_ms) : ""}${r && !has(r.paced_bpm) ? ", pacing not recorded" : ""}${S.speed > 1 ? `. ${S.speed}× speed` : ""}`]; }
    if (st.available === null) return ["wait", "Looking for the live relay"];
    if (st.available === false) return ["off", "No live relay on this server"];
    if (relaySim() && live.state.session) {
      if (quiet !== null && quiet >= 4 && running) return ["stall", `Stalled. No beat for ${Math.round(quiet)} s`];
      if (st.stopped && liveIdle()) return ["wait", "Waiting for the phone. The last session was a stand-in's made-up beats; no band is connected"];
      return ["sim", "Simulated. A stand-in phone is sending made-up beats; no band is connected"];
    }
    if (st.stopped && liveIdle()) return ["wait", "Waiting for the phone"];
    if (quiet !== null && quiet < 4) return ["live", `${replayLive() ? "Replay sent by the phone" : testLive() ? "A test sender, not the band" : "Live from the band"}. Last beat ${fmt.num(quiet, 1)} s ago`];
    if (quiet !== null) return ["stall", `Stalled. No beat for ${Math.round(quiet)} s`];
    if (st.connected) return ["wait", "Phone connected. Waiting for beats"];
    return ["wait", "Waiting for the phone"];
  }
  let shownConn = "";
  function paintConn() {
    const [k, t] = connText();
    if (t !== shownConn) { shownConn = t; connEl.textContent = t; connEl.dataset.s = k; }
    // "Band, live" only for the real band, and only while its beats arrive or a run of them is on screen
    const idle = liveIdle(), band = S.source === "live" && !idle && !simLive() && !replayLive() && !testLive();
    srcChip.textContent = S.source === "sim" ? "Simulated" : S.source === "replay" ? "Replay" : idle ? "Waiting for the phone"
      : simLive() ? "Simulated" : replayLive() ? "Replay" : testLive() ? "Test sender" : "Band, live";
    srcChip.className = "chip st-src" + (band ? "" : " chip--sim");
  }
  function paintRehearse() {
    if (!rehearse) return;
    const st = live.state, quiet = st.lastBeatAt ? (performance.now() - st.lastBeatAt) / 1000 : null;
    const row = (ok, k, v) => h("li", { dataset: { ok: ok === null ? "na" : ok ? "1" : "0" } }, h("i", { "aria-hidden": "true" }, ok === null ? "–" : ok ? "✓" : "✗"), h("span", {}, k), h("b", {}, v));
    rh.replaceChildren(
      h("p", { class: "st-rh__head" }, "Rehearsal. Not shown on stage."),
      h("ul", {},
        row(st.available === true, "Live relay on this server", st.available === null ? "asking" : st.available ? "yes" : "no"),
        row(!!st.connected, "Phone connected", st.connected ? "yes" : "no"),
        row(quiet !== null && quiet < 4, "Beats arriving", quiet !== null && quiet < 4 ? "yes" : "no"),
        row(quiet !== null && quiet < 4, "Last beat", quiet === null ? "none yet" : `${fmt.num(quiet, 1)} s ago`),
        row(null, "Beats seen this visit", fmt.int(st.beatsSeen)),
        row(has(st.pacerBpm) ? Number(st.pacerBpm) === S.rate : null, "Phone pacer / this screen", `${has(st.pacerBpm) ? fmt.num(st.pacerBpm) : "not sent"} / ${S.rate}`),
        row(null, "Source now", S.source + (S.source === "sim" ? (S.follow ? ", follows" : ", off-pace") : "") + (S.speed > 1 ? `, ${S.speed}×` : ""))),
      h("p", { class: "st-rh__keys" }, "1 live · 2 replay · 3 sim follows · 4 sim off-pace · X fast · Space · R · F"));
  }

  /* =====================================================================================
     PAINT
     ===================================================================================== */
  function phaseWords() {
    const sm = session.summary();
    if (finished || sm.complete) return sm.verdict === "no_signal" ? ["Not enough signal.", ""] : [sm.following ? "Followed." : "Not this time.", ""];
    if (running && S.source === "live" && !flowing()) return ["Signal paused.", "Nothing is arriving from the phone. The windows wait for its beats; check that the band is snug."];
    if (!running && !held && clock === 0) {
      if (liveNote) return ["No verdict.", liveNote];
      if (S.source === "live" && !flowing()) return ["Waiting for the band.", "Start a Breathe session on the phone and this screen starts with it."];
      return [`${cap(word(N))} windows. ${cap(word(MIN))} in step.`, `Breathe with the water: in as it swells, out as it sinks. ${touch ? "Tap anywhere" : "Space"} to start.`];
    }
    const k = Math.min(N, sm.nDone + 1), left = Math.max(0, k * W - clock);
    const tail = held && !running ? `Paused. ${touch ? "Tap" : "Space"} to resume.` : left <= 0 ? `Window ${k} of ${N} is being scored.` : `Window ${k} of ${N} closes in ${mmss(Math.ceil(left))}.`;
    if (sm.phase === "listening") return ["Listening.", tail];
    if (sm.phase === "locked") return ["In step.", `${sm.nPass} of ${sm.nDone} in step so far. ${tail}`];
    if (sm.phase === "broken") return ["Drifted off the pace.", `${sm.nPass} of ${sm.nDone} in step so far. ${tail}`];
    return ["Still settling in.", `${sm.nPass} of ${sm.nDone} in step so far. ${tail}`];
  }
  let shownSay = "", shownSub = "", shownSec = -1;
  function paintWords() {
    const [a, b] = phaseWords();
    if (a !== shownSay) { shownSay = a; sayEl.textContent = a; if (!calm) sayEl.animate([{ transform: "translateY(14px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 320, easing: "cubic-bezier(0.23, 1, 0.32, 1)" }); }
    if (b !== shownSub) { shownSub = b; subEl.textContent = b; }
    const sec = Math.floor(Math.min(clock, TOTAL));
    if (sec !== shownSec) { shownSec = sec; clockEl.textContent = mmss(sec); }
    const sm = session.summary(), started = clock > 0;
    const stall = running && S.source === "live" && !flowing();
    const lock = started && !stall && (finished ? sm.following : session.rolling ? session.rolling.passed : !!(sm.last && sm.last.passed));
    water.dataset.lock = lock ? "1" : "0";
  }
  function paintBlocks(sealed = []) {
    const started = clock > 0 && !finished, open = Math.min(N - 1, Math.floor(Math.min(clock, TOTAL) / W));
    blocks.forEach((b, k) => {
      const r = session.windows[k], st = r ? (r.passed ? "pass" : "miss") : started && k === open ? "live" : "open";
      b.el.dataset.s = st;
      b.wd.textContent = st === "pass" ? "In step" : st === "miss" ? "Not picked up" : st === "live" ? "Listening" : started && k < open ? "Waiting for beats" : "";
      b.sc.textContent = r ? (r.n < 6 ? "few beats" : `score ${fmt.num(r.score, 2)}`) : st === "live" && session.rolling ? `now ${fmt.num(session.rolling.score, 2)}` : "";
      if (st === "live") b.fill.style.transform = `scaleY(${((Math.min(clock, TOTAL) - k * W) / W).toFixed(4)})`;
      else b.fill.style.transform = "";
      if (sealed.includes(k) && !calm) b.el.animate([{ transform: "scale(1.12) rotate(-2deg)" }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" });
    });
    side.querySelector(".st-wins").dataset.pass = String(session.summary().nPass);
  }

  /* ---------- the tape: a moving window of the last ~40 s, the pacer ahead of the cursor ---------- */
  let ctx2d = null, cw = 0, ch = 0, dpr = 1;
  function sizeCanvas() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = Math.round(cv.clientWidth); ch = Math.round(cv.clientHeight);
    if (!cw || !ch) return;
    cv.width = cw * dpr; cv.height = ch * dpr; ctx2d = cv.getContext("2d"); ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const css = getComputedStyle(document.documentElement), col = n => css.getPropertyValue(n).trim();
  const C = { ink: col("--ink"), paper: col("--paper"), hi: col("--paper-hi"), lo: col("--paper-lo"), blue: col("--heat-blue"), deep: col("--heat-deep"), yellow: col("--heat-yellow"), red: col("--heat-red") };
  function drawTrace(now) {
    if (!ctx2d) return;
    const g = ctx2d, SPAN = 42, LEAD = 7, t1 = now + LEAD, t0 = t1 - SPAN;
    const L = 0, R = cw, top = 8, bot = ch - 30, plotH = bot - top, mid = top + plotH / 2, amp = plotH * 0.33;
    const x = t => L + ((t - t0) / SPAN) * (R - L);
    g.clearRect(0, 0, cw, ch);
    // windows: sealed ones are printed in their result
    for (let k = 0; k < N; k++) {
      const a = Math.max(t0, k * W), b = Math.min(t1, (k + 1) * W);
      if (b <= a) continue;
      const w = session.windows[k];
      g.fillStyle = w ? (w.passed ? C.yellow : C.lo) : C.paper;
      g.fillRect(x(a), top, x(b) - x(a), plotH);
    }
    // the future, still to come, sits on lifted paper
    if (now < TOTAL) { const a = Math.max(t0, now); g.fillStyle = C.hi; g.fillRect(x(a), top, R - x(a), plotH); }
    // window rules and labels
    g.font = `700 13px ${col("--font-mono")}`; g.textBaseline = "alphabetic";
    for (let k = 0; k <= N; k++) {
      const t = k * W; if (t < t0 || t > t1) continue;
      g.fillStyle = C.ink; g.fillRect(x(t) - 1.5, top, 3, plotH);
      g.fillText(mmss(t), Math.min(R - 40, x(t) + 6), ch - 9);
    }
    // the pacer: a thick blue ribbon, up is breathing in
    const T = 60 / S.rate, wave = t => mid + amp * Math.cos(2 * Math.PI * breathPos(frac(t / T))), th = Math.max(14, plotH * 0.075);
    g.beginPath();
    for (let t = t0; t <= t1 + 0.1; t += 0.1) g.lineTo(x(t), wave(t) - th / 2);
    for (let t = t1 + 0.1; t >= t0; t -= 0.1) g.lineTo(x(t), wave(t) + th / 2);
    g.closePath(); g.fillStyle = C.blue; g.fill();
    // the heart: beat-to-beat intervals, short intervals (a faster heart) up
    const bs = session.beats, recent = [];
    for (const b of bs) if (b.t > now - 60 && b.t <= now + 0.01 && b.rr >= RR_MIN && b.rr <= RR_MAX) recent.push(b.rr);
    if (recent.length > 3) {
      const sorted = [...recent].sort((p, q) => p - q), q = f => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(f * (sorted.length - 1))))];
      const med = q(0.5), spread = Math.max(60, Math.max(q(0.95) - med, med - q(0.05)));
      const y = rr => Math.max(top + 4, Math.min(bot - 4, mid + ((rr - med) / spread) * amp));
      g.lineJoin = "round"; g.lineCap = "round";
      let prev = null, last = null, pathOpen = false;
      g.beginPath();
      for (const b of bs) {
        if (b.t < t0 - 3) continue; if (b.t > now + 0.01) break;
        if (b.rr < RR_MIN || b.rr > RR_MAX) { prev = null; continue; }
        const gap = prev && b.t - prev.t > Math.max(2.5, (2.2 * b.rr) / 1000);
        if (!prev || gap) g.moveTo(x(b.t), y(b.rr)); else g.lineTo(x(b.t), y(b.rr));
        prev = b; last = b; pathOpen = true;
      }
      if (pathOpen) { g.strokeStyle = C.hi; g.lineWidth = 11; g.stroke(); g.strokeStyle = C.ink; g.lineWidth = 5; g.stroke(); }
      if (last) {
        g.beginPath(); g.arc(x(last.t), y(last.rr), 11, 0, Math.PI * 2); g.fillStyle = heatFromRR(last.rr); g.fill();
        g.lineWidth = 4; g.strokeStyle = C.ink; g.stroke();
      }
    }
    // the cursor: now
    if (now > 0 && now <= TOTAL) { g.fillStyle = C.red; g.fillRect(x(now) - 2.5, top - 6, 5, plotH + 12); }
    g.lineWidth = 3; g.strokeStyle = C.ink; g.strokeRect(L + 1.5, top, R - L - 3, plotH);
    if (!bs.length) {
      g.fillStyle = C.ink; g.font = `800 15px ${col("--font-mono")}`;
      const msg = running ? "Waiting for the first beats." : cw < 520 ? "Heart line draws here." : "The heart line draws here once the session starts.";
      const tw = g.measureText(msg).width; g.fillStyle = C.hi; g.fillRect(20, top + 16, tw + 24, 30); g.fillStyle = C.ink; g.fillText(msg.toUpperCase(), 32, top + 36);
    }
  }

  /* =====================================================================================
     THE VERDICT
     ===================================================================================== */
  function showVerdict() {
    verdictShown = true;
    // the verdict is pacer_session's, on the same windows of beats, with the strict pass count from state.thresholds
    const wins = Array.from({ length: N }, (_, k) => session.beats.filter(b => b.t >= k * W && b.t < (k + 1) * W && b.rr >= RR_MIN && b.rr <= RR_MAX).map(b => b.rr));
    const res = pacer_session(wins, S.rate, W, MIN), rec = recs[S.rec];
    // the phone app's rule: 3 or more windows with fewer than 15 clean beats is not enough signal, never a "not this time"
    const thin = wins.filter(w => w.length < THIN_BEATS).length, noSig = thin >= THIN_WINDOWS, yes = res.following && !noSig;
    const sim = S.source === "sim" || simLive() || testLive(), replay = S.source === "replay" || replayLive();
    const who = sim ? "The simulated heartbeat" : replay ? "The recorded heartbeat" : "Your heartbeat";
    const words = noSig ? ["Not enough", "signal."] : !yes ? ["Not", "this time."]
      : who === "Your heartbeat" ? [who, "followed", "the pacer."] : [who.replace(/ heartbeat$/, ""), "heartbeat followed", "the pacer."];
    const srcLine = S.source === "sim" ? "Simulated heart rhythm. Not a person." : simLive() ? "Simulated stand-in. Not a person." : S.source === "replay" ? "Replay of a real band recording." : replayLive() ? "A recording the phone sent again." : testLive() ? "A test sender. Not the band." : "Live from the band.";
    const calmLine = noSig ? `${cap(word(thin))} of ${N} windows had fewer than ${THIN_BEATS} usable beats, so there is nothing fair to judge. The phone app uses the same rule.`
      : simLive() ? "Simulated beats from a stand-in phone, not a person. The scoring is the real check."
      : testLive() ? "Beats from a test sender, not the band. The scoring is the real check."
      : S.source === "live" && !replayLive() ? "Live from the band, just now. One session on one person is a demonstration, not a test."
      : "This check has not yet been tried on a paced session recorded with this band.";
    const extra = noSig ? "" : S.source === "replay" && rec && !has(rec.paced_bpm) ? "No pacer rate was saved with this recording, so nobody knows whether the wearer was pacing; this is neither a hit nor a miss." : S.source === "sim" ? "The beats were generated in the browser; the scoring is the real check." : "";
    const receipt = buildReceipt("pacer");
    if (receipt) { receipt.classList.add("sv-receipt"); receipt.querySelector(".receipt__close")?.remove(); }
    verdict.dataset.tone = yes ? "yes" : "no"; verdict.dataset.sig = noSig ? "0" : "1";
    verdict.replaceChildren(
      h("div", { class: "sv-main" },
        h("p", { class: "sv-kicker" }, h("span", { class: "chip" + (S.source === "live" && !simLive() && !replayLive() && !testLive() ? "" : " chip--sim") }, srcLine),
          h("span", {}, `${cap(word(N))} windows of ${W} seconds. ${cap(word(MIN))} in step needed.`)),
        h("div", { class: "sv-count" }, h("b", { class: "num" }, String(res.n_pass)), h("span", {}, `of ${N} windows`, h("br"), "rose and fell", h("br"), `at ${S.rate} a minute`)),
        h("h1", { class: "sv-stamp", "aria-label": words.join(" "), style: { "--len": Math.max(...words.map(w => w.length)) } }, words.map(w => h("span", {}, w))),
        h("ol", { class: "sv-wins", "aria-hidden": "true" }, res.passed.map((p, k) => h("li", { dataset: { s: p ? "pass" : "miss" } }, h("b", { class: "num" }, String(k + 1)), h("span", {}, wins[k].length < 6 ? "few beats" : fmt.num(res.scores[k], 2))))),
        h("p", { class: "sv-calm" }, calmLine, extra && h("span", {}, " " + extra)),
        h("div", { class: "sv-foot" }, proto(), h("p", { class: "st-keys" }, h("kbd", {}, "R"), " run again"), h("a", { class: "st-back", href: backHref() }, "← Breathe"))),
      h("div", { class: "sv-roll" }, receipt));
    verdict.hidden = false;
    root.dataset.done = "1";
  }
  function hideVerdict() { verdict.hidden = true; root.dataset.done = "0"; }

  /* =====================================================================================
     CONTROL
     ===================================================================================== */
  function setSource(v, chosen = true) {
    S.source = v; userChose = userChose || chosen; S.script = null;
    if (push()) S.speed = 1;
    setQuery({ source: v, state: null, at: null, speed: S.speed === 1 ? null : S.speed, follow: v === "sim" && !S.follow ? "0" : null });
    restart();
  }
  function restart() { fresh(); hideVerdict(); liveNote = ""; idle0 = performance.now(); paintAll(); }
  function start() {
    if (running) return;
    if (finished) { fresh(); hideVerdict(); }
    if (S.source === "live" && AUTO.includes(live.state.kind) && !live.state.stopped && live.state.firstBeat && flowing()) { beginLive(); return; }
    if (S.source === "live" && !flowing()) { connEl.animate?.([{ transform: "translateX(-8px)" }, { transform: "translateX(8px)" }, { transform: "none" }], { duration: 240 }); return; }
    held = false; running = true; clock0 = clock; perf0 = performance.now(); anchor = null; liveNote = "";
    setQuery({ state: null, at: null });
    paintAll();
  }
  function pause() { if (!running) return; clock = clockNow(); running = false; held = true; paintAll(); }
  function finish() { running = false; finished = true; clock = TOTAL; paintAll(); showVerdict(); }
  function paintAll(sealed = []) { paintWords(); paintBlocks(sealed); paintConn(); paintRehearse(); }

  addEventListener("keydown", e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === " ") { e.preventDefault(); running ? pause() : start(); }
    else if (k === "r") { setQuery({ state: null, at: null }); restart(); }
    else if (k === "escape" && !document.fullscreenElement) location.href = backHref();
    else if (k === "f") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }
    else if (k === "1") setSource("live");
    else if (k === "2" && recs.length) setSource("replay");
    else if (k === "3") { S.follow = true; setSource("sim"); }
    else if (k === "4") { S.follow = false; setSource("sim"); }
    else if (k === "x" && !push()) { const t = clockNow(); S.speed = S.speed === 1 ? 10 : 1; if (running) { clock0 = t; perf0 = performance.now(); } setQuery({ speed: S.speed === 1 ? null : S.speed }); paintConn(); paintRehearse(); }
  });
  root.addEventListener("click", e => { if (e.target.closest(".sv-roll, a, button")) return; if (!running && !finished) start(); });

  /* ---------- the one frame loop ---------- */
  let shownRev = -1;
  function frame(now) {
    requestAnimationFrame(frame);
    if (running) {
      clock = clockNow();
      if (feed) for (const b of feed.pull(clock)) session.add(b.t, b.rr);
      const sealed = session.advance(sealAt(clock));
      if (session.rev !== shownRev || sealed.length) { shownRev = session.rev; paintBlocks(sealed); }
      else paintBlocks();
      paintWords(); paintPacer(clock); drawTrace(clock);
      if (clock >= session.total + session.grace && session.summary().complete) finish();
    } else {
      const t = held || finished ? clock : (now - idle0) / 1000;
      paintPacer(held ? clock : t);
      const key = `${cw}x${ch}|${held || finished ? clock : 0}|${session.rev}|${verdictShown}`;
      if (key !== drawnKey) { drawnKey = key; drawTrace(held || finished ? clock : 0); paintBlocks(); }       // nothing moves on the tape at rest
    }
  }
  let drawnKey = "";
  setInterval(() => { paintConn(); paintRehearse(); if (!running) paintWords(); }, 500);

  const ro = new ResizeObserver(() => { sizeCanvas(); drawTrace(clock); });
  ro.observe(cv);

  /* ---------- first state, from the URL ---------- */
  const want = ["running", "locked", "broken", "done"].includes(query.state) ? query.state : "idle";
  if (S.source === "sim" && want === "broken" && query.follow === undefined) S.script = t => t < Math.floor(N / 2) * W;
  fresh();
  if (feed && want !== "idle") {
    const at = query.at !== undefined && query.at !== "" && has(Number(query.at)) ? Number(query.at) : want === "done" ? TOTAL : want === "running" ? TOTAL * 0.42 : momentFor(want);
    seek(at);
  }
  sizeCanvas();
  paintAll(); paintPacer(held ? clock : (60 / S.rate) * 0.36); drawTrace(clock);
  if (finished) showVerdict();
  if (want === "running" && feed && !finished) { held = false; start(); }
  if (want === "running" && S.source === "live") autoLive = true;
  live.start();
  requestAnimationFrame(frame);
}
