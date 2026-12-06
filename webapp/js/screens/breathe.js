// BREATHE: a paced-breathing coach that checks, from heartbeat timing alone, whether you are following.
// One engine (js/screens/breathe/engine.js), four sources: a SIMULATED heart rhythm, a band recording replayed, the band live
// through the phone app, and (experimental) a Bluetooth chest strap. Every score is the tested pacer_score from js/sb.
//
// Live: the phone app's first push of a Breathe session carries "event":"start" and an "ek-breathe-..." id. On the live source
// the screen starts by itself on that push, pins the six windows to the session's start (the beat before the session's first
// beat, on the phone's clock) rather than to this page's button, and checks against the phone's pacer_bpm. Sessions from the
// stand-in phone (tools\fake_phone.py, "fake-...") or a debug build ("ek-sim-...") are labelled SIMULATED and never counted.
//
// URL: #/breathe?source=sim|replay|live|ble &rate=5|6|10 &speed=1|10 &rec=<index in state.recordings>
//      &state=idle|running|locked|broken|done   running: jump in and keep going; locked, broken: held at that moment; done: the verdict
//      &at=<seconds> (where to jump)  &hold=1 (stay put)  &follow=0|1 and &seed=<n> (simulated only)  &receipt=pacer|breath
import { h, s } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { heatFromRR } from "../ui/heat.js";
import { linePath, quantile, median } from "../ui/chart.js";
import { reveal } from "../ui/reveal.js";
import { receiptTab, findReceipt } from "../ui/receipt.js";
import { stamp } from "../ui/grades.js";
import { createSession, createReplay, createSim, RR_MIN, RR_MAX, BREATH_S, BREATH_MIN_N, THIN_BEATS, TESTED_MIN_PASS, INHALE, breathPos } from "./breathe/engine.js";
import { createLive, createStrap } from "./breathe/live.js";
import { loadLog, saveSession, clearLog, streak, counts, testSender } from "./breathe/log.js";
import { createPacerSound } from "./breathe/sound.js";

const RATES = [5, 6, 10], SPEEDS = [1, 10];
const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const word = n => WORDS[n] ?? fmt.int(n);
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const has = v => v !== null && v !== undefined && !Number.isNaN(v);
const frac = v => ((v % 1) + 1) % 1;
const rateTxt = r => fmt.num(r, r % 1 ? 1 : 0);
const sc = v => fmt.num(v, 3);                                       // window scores and the pass line, always 3 decimals
const AUTO = new Set(["breathe", "sim", "replay", "fake"]);          // relay sessions that carry a pacer and start by themselves
const PHONE_SEEN = "evenkeel.phone.seen";
const VERDICT_WORD = { following: "Following.", not_following: "Not picked up.", no_signal: "Not enough signal." };

export default {
  title: "Breathe",
  css: "css/screens/breathe.css",
  render(root, ctx) {
    const off = [];
    const { state, query } = ctx, TH = state.thresholds;
    const W = TH.pacer_window_s, N = TH.pacer_windows, CUT = TH.pacer_window_score, MIN = TH.pacer_min_pass, TOTAL = W * N;
    const recs = state.recordings || [];
    // Reduced motion is the visitor's setting or ?motion=reduce. (motion.reduced also latches when a tab loads in the background,
    // which must not stop a breathing pacer, so this screen reads the setting itself and lets its own frame loop prove frames exist.)
    const calm = query.motion === "reduce" || (query.motion !== "full" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const pop = (el, frames, opts) => (calm || !el.animate ? null : el.animate(frames, { duration: 280, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)", ...opts }));
    root.classList.add("br");
    root.dataset.calm = calm ? "1" : "0";
    root.style.setProperty("--n", N);

    /* ---------- settings, from the URL ---------- */
    const paced = recs.map((r, i) => i).filter(i => has(recs[i].paced_bpm));
    const fullest = recs.map((r, i) => [i, r.beat_s.filter(t => t < TOTAL).length]).sort((a, b) => b[1] - a[1])[0];
    const recOrder = [...paced, ...recs.map((r, i) => i).filter(i => !paced.includes(i))];      // real paced sessions are featured first
    const strapOK = typeof navigator !== "undefined" && !!navigator.bluetooth;
    const S = {
      source: ["live", "replay", "sim", "ble"].includes(query.source) && (query.source !== "ble" || strapOK) && (query.source !== "replay" || recs.length) ? query.source : paced.length ? "replay" : "sim",
      rec: recs[Number(query.rec)] && query.rec !== undefined && query.rec !== "" ? Number(query.rec) : paced.length ? paced[0] : fullest ? fullest[0] : 0,
      rate: 6, speed: SPEEDS.includes(Number(query.speed)) ? Number(query.speed) : 1,
      follow: query.follow !== "0", seed: Number(query.seed) || 18, script: null,
    };
    const pacedRate = () => (S.source === "replay" && recs[S.rec] && has(recs[S.rec].paced_bpm) ? recs[S.rec].paced_bpm : null);
    S.rate = RATES.includes(Number(query.rate)) ? Number(query.rate) : pacedRate() || 6;
    let userChose = !!query.source;
    const push = () => S.source === "live" || S.source === "ble";
    if (push()) S.speed = 1;                                             // a live clock never runs fast, whatever the URL says
    // the phone route counts as tried only if this browser's session log holds a real one (counts() in breathe/log.js), or the real
    // band's beats arrive while this page is open. The storage flag alone is not trusted: a test sender once set it.
    let phoneSeen = loadLog().some(counts);

    /* ---------- the session ---------- */
    let session = null, feed = null, clock = 0, running = false, finished = false, held = false, watched = false;
    let perf0 = 0, clock0 = 0, anchor = null, autoRun = false, shownRev = -1, tr = null, logNote = "";
    let liveRun = null, liveNote = "", buf = null, landing = false;      // liveRun: {session, kind, anchor}: the phone session this run follows
    const clockNow = () => (running ? Math.min(session.total + session.grace, clock0 + ((performance.now() - perf0) / 1000) * S.speed) : clock);

    function fresh() {
      session = createSession({ rate: S.rate, windowS: W, nWindows: N, threshold: CUT, minPass: MIN, grace: push() ? 2.5 : 0 });
      feed = S.source === "replay" && recs[S.rec] ? createReplay(recs[S.rec]) : S.source === "sim" ? createSim({ rate: S.rate, seed: S.seed, follow: S.follow, script: S.script }) : null;
      clock = 0; running = false; finished = false; held = false; watched = false; anchor = null; shownRev = -1; liveRun = null;
    }
    function seek(t) {
      if (!feed) return;
      t = Math.max(0, Math.min(TOTAL, t));
      for (const b of feed.pull(t)) session.add(b.t, b.rr);
      session.advance(t); clock = t;
      if (t >= TOTAL) finished = true; else held = t > 0;
    }
    /** Where a held picture of "locked" or "broken" sits for this source and rate: found by running the same beats through a scratch session. */
    function momentFor(kind) {
      if (!feed) return 0;
      const scratch = createSession({ rate: S.rate, windowS: W, nWindows: N, threshold: CUT, minPass: MIN });
      const f = S.source === "replay" ? createReplay(recs[S.rec]) : createSim({ rate: S.rate, seed: S.seed, follow: S.follow, script: S.script });
      for (const b of f.pull(TOTAL)) scratch.add(b.t, b.rr);
      scratch.advance(TOTAL);
      const ws = scratch.windows.map(w => w.passed);
      let k = -1;
      if (kind === "locked") { const hits = ws.map((p, i) => (p ? i : -1)).filter(i => i >= 0 && i < N - 1); k = hits.length ? hits[Math.min(hits.length, Math.ceil(N / 2)) - 1] : -1; }
      else { k = ws.findIndex((p, i) => !p && ws.slice(0, i).some(Boolean)); if (k >= 0 && k + 1 < N - 1 && !ws[k + 1]) k++; }
      return k < 0 ? W * 1.45 : Math.min(TOTAL - 1, (k + 1) * W + W * 0.45);
    }

    /* ---------- who the beats come from: every label on the screen reads from here ---------- */
    const relayKind = () => (S.source === "live" ? (liveRun ? liveRun.kind : live.state.kind) : null);
    /** The server marked this relay session as made up (the stand-in phone, whatever id it was given), or its id says so. */
    const relaySim = () => S.source === "live" && (live.state.simulated || !!(liveRun && liveRun.simulated) || ["fake", "sim"].includes(relayKind()));
    /** The relay session id names a test sender (mock, test, fake, sim): never the real band. */
    const relayTest = () => S.source === "live" && testSender({ session: liveRun ? liveRun.session : live.state.session });
    /** Live source, no run here, and no phone session under way (none, ended, or gone quiet): nothing is connected to speak of. */
    const liveIdle = () => S.source === "live" && !liveRun && !running && !finished && !held && (!live.state.session || live.state.stopped || !flowing());
    function srcInfo() {
      if (S.source === "sim") return { chip: "Simulated", stripe: true, tag: true, who: "The simulated heartbeat", from: "the simulated rhythm" };
      if (S.source === "replay") return { chip: "Replay", stripe: true, tag: true, who: "The recorded heartbeat", from: "the replayed recording" };
      if (S.source === "ble") return { chip: "Chest strap", stripe: false, tag: true, who: "The heartbeat", from: "the chest strap" };
      if (liveIdle()) return { chip: "Waiting for the phone", stripe: true, tag: false, who: "The heartbeat", from: "the phone" };
      const k = relayKind();
      if (live.state.simulated || (liveRun && liveRun.simulated)) return { chip: "Simulated", stripe: true, tag: true, who: "The simulated heartbeat", from: "made-up beats from a stand-in" };
      if (k === "fake") return { chip: "Simulated", stripe: true, tag: true, who: "The simulated heartbeat", from: "the stand-in phone's made-up beats" };
      if (k === "sim") return { chip: "Simulated", stripe: true, tag: true, who: "The simulated heartbeat", from: "the phone's simulated beats" };
      if (k === "replay") return { chip: "Replay", stripe: true, tag: true, who: "The recorded heartbeat", from: "a recording the phone sent again" };
      if (k === "direct") return { chip: "Bluetooth direct", stripe: false, tag: true, who: "The heartbeat", from: "a Bluetooth heart sensor, read directly" };
      if (k === "unknown") return { chip: "Live, unknown sender", stripe: true, tag: true, who: "The heartbeat", from: "an unknown sender" };
      if (relayTest()) return { chip: "Test sender", stripe: true, tag: true, who: "The test sender's heartbeat", from: "a test sender" };
      return { chip: "Band, live", stripe: false, tag: false, who: "Your heartbeat", from: "the band, live" };
    }
    /** The real band through the real phone app: not simulated, not a replay, not a stranger. Only then do the band's own counts print. */
    const bandLive = () => S.source === "live" && !!live.state.session && srcInfo().chip === "Band, live";
    /** Beats received from the phone in this relay session (buf holds them, backfilled ones included). */
    const beatsIn = () => (buf && buf.session === live.state.session ? buf.beats.length : 0);

    /* =====================================================================================
       THE WATER: the pacer. One blue field, ripples cut square by its edge.
       ===================================================================================== */
    const disc = h("div", { class: "br-disc" }, h("i", {}));
    const ripples = [0, 1, 2].map(() => h("i", { class: "br-ripple" }));
    const cueWord = h("span", { class: "br-cue__word" }, "In"), cueCount = h("span", { class: "br-cue__count num" }, "");
    const clockEl = h("b", { class: "br-time__now num" }, "0:00");
    const tag = h("span", { class: "chip" }, "");
    // the heart's tick: on every beat that arrives from the phone relay or the strap, a red dot flashes and the newest interval prints,
    // beside the chip that says where the beats come from (so a stand-in's beats still read "Simulated")
    const tickMs = h("b", { class: "num" }, ""), tick = h("span", { class: "br-tick", hidden: true, "aria-hidden": "true" }, h("i", { class: "br-tick__dot" }), tickMs);
    let tickFlip = false;
    const tickTimers = new Set();
    function tickOne(rr) {
      if (!push()) return;
      tickMs.textContent = `${fmt.int(rr)} ms`;
      tick.hidden = false;
      tickFlip = !tickFlip; tick.dataset.beat = tickFlip ? "a" : "b";      // two identical keyframes, swapped, restart the flash without a reflow
    }
    /** The phone seals its beats into one push a second, so a push can hold two beats: they tick at their own spacing, not together. */
    function tickBeat(beats) {
      const ok = (beats || []).filter(b => Number(b.rr_ms) >= RR_MIN && Number(b.rr_ms) <= RR_MAX);
      if (!ok.length) return;
      const lastT = ok[ok.length - 1].t_ms, play = ok.filter(b => lastT - b.t_ms < 2500), t0 = play[0].t_ms;
      for (const b of play) {
        const d = b.t_ms - t0, rr = Number(b.rr_ms);
        if (d < 1) { tickOne(rr); continue; }
        const id = setTimeout(() => { tickTimers.delete(id); tickOne(rr); }, d);
        tickTimers.add(id);
      }
    }
    off.push(() => tickTimers.forEach(clearTimeout));
    const go = h("button", { class: "br-go", type: "button" }, "Start");
    const water = h("div", { class: "br-water", dataset: { lock: "0", done: "0" } },
      h("div", { class: "br-water__rings", "aria-hidden": "true" }, [1.3, 1.72, 2.2, 2.75].map(k => h("i", { class: "br-still", style: { "--k": k } })), ripples, disc),
      h("div", { class: "br-water__top" }, h("span", { class: "br-water__src" }, tag, tick), h("p", { class: "br-time" }, clockEl, h("span", {}, ` of ${mmss(TOTAL)}`))),
      h("p", { class: "br-cue", "aria-hidden": "true" }, cueWord, cueCount),
      go);
    let shownCue = "", shownCount = "", shownSec = -1;
    function paintPacer(t) {
      const T = 60 / S.rate, ph = frac(t / T), fast = running && S.speed > 1;
      if (!calm && !fast) {
        disc.style.transform = `scale(${(0.42 + 0.58 * (1 - Math.cos(2 * Math.PI * breathPos(ph))) / 2).toFixed(4)})`;
        ripples.forEach((el, k) => {        // one ring leaves the disc at the top of each breath in, and takes three breaths to cross the field
          const p = frac((t - INHALE * T) / (3 * T) + k / 3);
          el.style.transform = `scale(${(0.36 + 0.64 * p).toFixed(4)})`;
          el.style.opacity = t < INHALE * T && k === 0 ? "0" : (Math.pow(1 - p, 1.4)).toFixed(3);
        });
      }
      water.dataset.pose = calm ? "still" : fast ? "fast" : "breathing";
      const cue = fast ? `${S.speed}×` : ph < INHALE ? "In" : "Out", left = (ph < INHALE ? INHALE - ph : 1 - ph) * T;
      const count = fast ? "" : String(Math.max(1, Math.ceil(left - 1e-6)));
      if (cue !== shownCue) { shownCue = cue; cueWord.textContent = cue; }
      if (count !== shownCount) { shownCount = count; cueCount.textContent = count; }
    }
    function paintClock() {
      const sec = Math.floor(Math.min(clock, TOTAL));
      if (sec !== shownSec) { shownSec = sec; clockEl.textContent = mmss(sec); }
    }

    /* =====================================================================================
       THE TAPE: beat-to-beat intervals as they arrive, the pacer's rhythm behind them, one column per window
       ===================================================================================== */
    const traceSvg = h("div", { class: "br-trace__svg" }), cursor = h("i", { class: "br-cursor", "aria-hidden": "true" });
    const trace = h("div", { class: "br-trace chart", role: "img", "aria-label": "Beat-to-beat intervals across the session." }, traceSvg, cursor);
    const wins = Array.from({ length: N }, (_, k) => {
      const fill = h("em", { class: "br-win__fill", "aria-hidden": "true" }), wordEl = h("span", { class: "br-win__word" }, ""), score = h("i", { class: "br-win__score" }, "");
      return { fill, wordEl, score, el: h("li", { class: "br-win", dataset: { s: "open" } }, fill, h("b", { class: "num" }, String(k + 1)), wordEl, score) };
    });
    const winTable = h("tbody", {});
    const tapeNote = h("figcaption", { class: "micro br-tape__note" }, "");

    function buildTrace(width) {
      const H = Math.round(traceSvg.clientHeight) || 200, narrow = width < 520, m = { l: narrow ? 6 : 50, r: 3, t: 5, b: 24 }, plotH = H - m.t - m.b;
      const x = t => m.l + (t / TOTAL) * (width - m.l - m.r);
      const svg = s("svg", { width, height: H, viewBox: `0 0 ${width} ${H}`, "aria-hidden": "true" });
      const T = 60 / S.rate, mid = m.t + plotH / 2, amp = plotH * 0.3, th = Math.max(10, plotH * 0.09);
      const wave = t => mid + amp * Math.cos(2 * Math.PI * breathPos(frac(t / T)));   // up is breathing in (4 parts in, 6 out)
      const cols = [], ribs = [];
      for (let k = 0; k < N; k++) {
        const col = s("rect", { class: "br-col", x: x(k * W), y: m.t, width: x((k + 1) * W) - x(k * W), height: plotH });
        const up = [], dn = [];
        for (let t = k * W; t <= (k + 1) * W + 1e-9; t += 0.25) { up.push([x(t), wave(t) - th / 2]); dn.push([x(t), wave(t) + th / 2]); }
        const rib = s("path", { class: "br-rib", d: linePath(up) + dn.reverse().map(([px, py]) => `L${px.toFixed(2)} ${py.toFixed(2)}`).join("") + "Z" });
        cols.push(col); ribs.push(rib);
      }
      const crest = [];                                                   // the pacer's own line, dashed blue, so the wave reads from the back row
      for (let t = 0; t <= TOTAL + 1e-9; t += 0.25) crest.push([x(t), wave(t)]);
      svg.append(...cols, ...ribs, s("path", { class: "br-crest", d: linePath(crest) }));
      for (let k = 1; k < N; k++) svg.append(s("line", { class: "br-rule", x1: x(k * W), x2: x(k * W), y1: m.t, y2: m.t + plotH }));
      svg.append(s("rect", { class: "br-frame", x: m.l, y: m.t, width: width - m.l - m.r, height: plotH }));
      for (let k = 0; k <= N; k++) svg.append(s("text", { class: "chart__tick", x: x(k * W), y: H - 6, "text-anchor": k === 0 ? "start" : k === N ? "end" : "middle" }, mmss(k * W)));
      const top = s("text", { class: "chart__tick", x: m.l - 8, y: m.t + 12, "text-anchor": "end" }, ""), bot = s("text", { class: "chart__tick", x: m.l - 8, y: m.t + plotH - 3, "text-anchor": "end" }, "");
      if (!narrow) svg.append(top, bot, s("text", { class: "chart__label", x: m.l - 8, y: m.t + 28, "text-anchor": "end" }, "faster"), s("text", { class: "chart__label", x: m.l - 8, y: m.t + plotH - 19, "text-anchor": "end" }, "slower"));
      const line = s("path", { class: "br-line" }), clip = s("path", { class: "br-clip" }), head = s("circle", { class: "br-head", r: narrow ? 5.5 : 7.5, visibility: "hidden" });
      svg.append(line, clip, head);
      return { svg, x, m, plotH, cols, ribs, line, clip, head, top, bot, width, height: H };
    }
    function paintTrace() {
      if (!tr) return;
      const bs = session.beats, vals = bs.map(b => b.rr);
      const med = vals.length ? median(vals) : 950, span = vals.length ? Math.max(110, 1.35 * Math.max(quantile(vals, 0.97) - med, med - quantile(vals, 0.03))) : 150;
      const lo = med - span, hi = med + span;
      const y = rr => tr.m.t + Math.min(1, Math.max(0, (rr - lo) / (2 * span))) * tr.plotH;     // short intervals (a faster heart) at the top
      const pts = []; let prev = null, last = null, rings = "";
      for (const b of bs) {
        if (prev && b.t - prev.t > Math.max(2.5, (2.2 * b.rr) / 1000)) pts.push([0, null]);           // a gap in the beats stays a gap on the paper
        const px = tr.x(b.t), py = y(b.rr);
        pts.push([px, py]); prev = b; last = b;
        if (b.rr < lo || b.rr > hi) rings += `M${(px - 4).toFixed(1)} ${py.toFixed(1)}a4 4 0 1 0 8 0a4 4 0 1 0 -8 0`;   // off the scale: an open mark on the edge, not a value
      }
      tr.line.setAttribute("d", linePath(pts));
      tr.clip.setAttribute("d", rings);
      if (last) { tr.head.setAttribute("cx", tr.x(last.t)); tr.head.setAttribute("cy", y(last.rr)); tr.head.style.fill = heatFromRR(last.rr); tr.head.setAttribute("visibility", "visible"); }
      else tr.head.setAttribute("visibility", "hidden");
      tr.top.textContent = vals.length ? `${fmt.num(lo)} ms` : ""; tr.bot.textContent = vals.length ? `${fmt.num(hi)} ms` : "";
      session.windows.forEach((w, k) => { const st = w ? (w.passed ? "pass" : "miss") : "open"; tr.cols[k].dataset.s = st; tr.ribs[k].dataset.s = st; });
    }
    function paintCursor() {
      if (!tr) return;
      const started = clock > 0 && !finished, t = Math.min(clock, TOTAL);
      cursor.style.transform = `translateX(${tr.x(t).toFixed(1)}px)`;
      cursor.style.opacity = started ? "1" : "0";
      const k = Math.min(N - 1, Math.floor(t / W));
      wins.forEach((w, i) => { if (i === k && started && !session.windows[i]) w.fill.style.transform = `scaleX(${((t - k * W) / W).toFixed(4)})`; });
    }
    function paintWins(sealed = []) {
      const started = clock > 0 && !finished, open = Math.min(N - 1, Math.floor(Math.min(clock, TOTAL) / W));
      wins.forEach((w, k) => {
        const r = session.windows[k], st = r ? (r.passed ? "pass" : "miss") : started && k === open ? "live" : "open";
        w.el.dataset.s = st;
        w.wordEl.textContent = st === "pass" ? "In step" : st === "miss" ? "Not picked up" : st === "live" ? "Listening" : started && k < open ? "Waiting for beats" : "";
        w.score.textContent = r ? (r.n < 6 ? "few beats" : sc(r.score)) : "";
        w.el.setAttribute("aria-label", `Window ${k + 1}: ${r ? (r.passed ? "in step" : "not picked up") + (r.n < 6 ? ", too few beats to score" : `, score ${sc(r.score)}`) : st === "live" ? "open now" : "not reached"}.`);
        if (st !== "live") w.fill.style.transform = "";
        if (sealed.includes(k)) pop(w.el, [{ transform: "scale(1.14)" }, { transform: "none" }], { duration: 260 });
      });
      winTable.replaceChildren(...session.windows.map((r, k) => h("tr", {}, h("th", {}, `Window ${k + 1}`), h("td", {}, r ? (r.passed ? "in step" : "not picked up") : "not finished"), h("td", {}, r && r.n >= 6 ? sc(r.score) : "no score"))));
      const sm = session.summary(), roll = session.rolling;
      trace.setAttribute("aria-label", `Beat-to-beat intervals across a session of ${N} windows of ${W} seconds, with the pacer's rhythm behind. ${fmt.plural(session.beats.length, "beat")} so far. ${sm.nPass} of ${sm.nDone} finished windows were in step with the pacer.`);
      tapeNote.textContent = `A window counts as in step when its score is above ${sc(CUT)}.` + (roll && !finished && clock > 0 ? ` Last ${W} seconds: ${sc(roll.score)}.`
        : ` ${cap(word(MIN))} of ${N} in step counts as following here; the research protocol's rule is ${word(TESTED_MIN_PASS)}. Only single ${W}-second windows were scored on people it had never seen.`);
    }

    /* =====================================================================================
       THE VERDICT: at the end it lands as a stamp, the same size whichever way it falls, then the receipt prints
       ===================================================================================== */
    const vNum = h("span", { class: "num br-verdict__num" }, "0"), vOf = h("p", { class: "br-verdict__of" }, "");
    const vWord = h("p", { class: "br-verdict__word" }, ""), vLine = h("p", { class: "br-verdict__line" }, ""), vTag = h("span", { class: "chip chip--sim" }, "");
    const CALM_UNTRIED = "No paced session recorded with this band yet.";
    const CALM_LIVE = "First paced session from this band: the check's numbers come from one public study, not from this band.";
    const calmLine = h("p", { class: "br-verdict__calm" }, CALM_UNTRIED);
    const verdict = h("div", { class: "br-verdict", role: "status", dataset: { tone: "idle", done: "0" } },
      h("div", { class: "br-verdict__count" }, vNum, vOf),
      h("div", { class: "br-verdict__say" }, vWord),
      h("div", { class: "br-verdict__words" }, vTag, vLine, h("div", { class: "claim" }, calmLine, receiptTab("pacer"))));
    let shownWord = "";
    function paintVerdict(land = false) {
      const sm = session.summary(), started = clock > 0 || running, rec = recs[S.rec], info = srcInfo();
      const unpaced = S.source === "replay" && !has(rec?.paced_bpm);
      let text, tone = "idle", line;
      if (!started) {
        text = `${cap(word(N))} windows. ${cap(word(MIN))} in step.`;
        line = S.source === "sim" ? "A simulated heart rhythm, not a person. Start it, then switch between following and off-pace and watch the check answer."
          : S.source === "replay" ? (has(rec?.paced_bpm) ? `A real session from the band, paced at ${rateTxt(rec.paced_bpm)} breaths a minute.` : "A real recording from the band. No pacer rate was recorded with it, so nobody knows whether the wearer was pacing.")
          : S.source === "live" ? (liveIdle() ? (live.state.session && (relaySim() || relayTest()) ? "The last session here came from a stand-in phone, with made-up beats; no band is connected. A Breathe session on the phone starts this screen." : "The band's beats, relayed by the Even Keel phone app. It starts here when a Breathe session starts on the phone.")
            : relaySim() ? "SIMULATED. A stand-in phone is sending made-up beats; no band is connected." : relayTest() ? "A test sender is sending beats; no band is connected."
            : relayKind() === "direct" ? "Beats from a Bluetooth heart sensor, read directly, not through the Even Keel phone app. They are scored here, but the session does not count toward the run."
            : relayKind() === "unknown" ? "Beats from a sender that is not the Even Keel phone app. Nothing from it is counted." : "The band's beats, relayed by the Even Keel phone app. It starts here when a Breathe session starts on the phone.")
          : "A Bluetooth chest strap, read in this browser. Connect one, start, then breathe with the water.";
      } else if (sm.complete || finished) {
        const v = sm.verdict || (sm.following ? "following" : "not_following");
        tone = v === "following" ? "yes" : "no"; text = VERDICT_WORD[v];
        line = v === "no_signal" ? `${cap(word(sm.thin))} of ${N} windows had fewer than ${THIN_BEATS} usable beats, so there is nothing fair to judge. The phone app uses the same rule.`
          : v === "following" ? `${info.who} swung in step with the pacer in ${sm.nPass} of ${N} windows. Measured from the gaps between beats; this screen looks for ${MIN}.`
          : `${info.who} was in step with the pacer in ${sm.nPass} of ${N} windows; this screen looks for ${MIN}.`
            + (S.source === "sim" ? (!S.follow || S.script ? " The simulated breathing was set off-pace for at least part of the session." : "")
              : " Gentler swings do not register, and a loose strap or a restless minute can hide them.")
            + (S.source === "live" && !relaySim() && !relayTest() || S.source === "ble" ? " It says nothing about your health or how hard you tried. Take an easy breath and try again whenever you like." : "");
        if (unpaced) line += " No pacer rate was recorded with this one, so there is no right answer to check it against.";
      } else {
        const openNo = Math.min(N, sm.nDone + 1);
        if (sm.phase === "listening") { text = "Listening."; line = `Window 1 of ${N} is open. It closes at ${mmss(W)}.`; }
        else if (sm.phase === "locked") {
          tone = sm.out ? "no" : "yes"; text = sm.nPass === sm.nDone ? "In step so far." : "In step again.";
          line = `Window ${sm.nDone} was in step with the pacer. ${sm.nPass} of ${sm.nDone} so far; ${sm.following ? "that is already enough for this session." : sm.out ? `this round will not reach ${MIN}, so breathe at whatever pace feels easy.` : `aiming for ${MIN}.`}`;
        }
        else if (sm.phase === "broken") { tone = "no"; text = "Drifted off the pace."; line = `Window ${sm.nDone} did not line up with the pacer. ${sm.nPass} of ${sm.nDone} in step so far; ${sm.following ? "the earlier ones are already enough." : sm.out ? `this round will not reach ${MIN}, so breathe at whatever pace feels easy.` : `aiming for ${MIN}.`}`; }
        else { tone = "no"; text = "Still settling in."; line = `No window has lined up with the pacer yet${S.source === "sim" ? "" : "; it often takes a minute to settle"}. Window ${openNo} of ${N} is open.`; }
        if (held) line += " Held here for a look: press resume.";
      }
      const stall = running && push() && !flowing();
      if (stall && !(sm.complete || finished)) {
        const src = S.source === "live" ? live.state : strap ? strap.state : null, gap = src && src.lastBeatAt ? Math.round((performance.now() - src.lastBeatAt) / 1000) : null;
        tone = "idle"; text = "Signal paused.";
        const from = S.source === "live" ? "the phone" : "the strap";
        line = `${gap !== null ? `Nothing has arrived from ${from} for ${fmt.plural(gap, "second")}.` : `Nothing has arrived from ${from} yet.`} The windows wait for its beats; check that the band is snug.`;
      }
      water.dataset.stall = stall ? "1" : "0";
      const done = started && (sm.complete || finished);
      vNum.textContent = fmt.int(sm.nPass);
      vOf.textContent = `of ${N} windows in step`;
      vLine.textContent = line;
      vTag.textContent = info.chip; vTag.className = "chip" + (info.stripe ? " chip--sim" : ""); vTag.hidden = !info.tag;
      const calmText = started && bandLive() ? CALM_LIVE : CALM_UNTRIED;
      if (calmLine.textContent !== calmText) calmLine.textContent = calmText;
      verdict.dataset.tone = tone; verdict.dataset.done = done ? "1" : "0";
      if (text !== shownWord) {
        shownWord = text; vWord.replaceChildren(...text.split(/(?<=\.)\s+/).map(part => h("span", {}, part)));
        if (done && land) pop(vWord, [{ transform: "scale(1.8) rotate(-7deg)", opacity: 0 }, { transform: "rotate(-2.5deg)", opacity: 1 }], { duration: 300 });
        else if (land) pop(vWord, [{ transform: "scale(1.45) rotate(-2deg)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 300 });
      }
      const lock = started && !stall && (finished ? sm.verdict === "following" || (!sm.verdict && sm.following) : session.rolling ? session.rolling.passed : !!(sm.last && sm.last.passed));
      water.dataset.lock = lock ? "1" : "0";
    }

    /* the session receipt: printed when the six windows are done, every line from this session */
    const ticket = h("div", { class: "br-ticket", hidden: true, role: "group", "aria-label": "This session's receipt" });
    let ticketFor = "";
    function paintTicket() {
      const sm = session.summary(), show = finished && sm.complete;
      water.dataset.done = show ? "1" : "0";
      if (!show) { ticket.hidden = true; ticketFor = ""; return; }
      const key = `${session.rev}|${S.source}|${S.rate}`;
      if (key === ticketFor) { ticket.hidden = false; return; }
      ticketFor = key;
      const info = srcInfo(), rec = recs[S.rec], v = sm.verdict || (sm.following ? "following" : "not_following");
      const row = (k, val) => h("span", { class: "br-slip__row" }, h("span", {}, k), h("span", {}, val));
      // the real band names its path: the phone app is built on SensorBioSDK 7.0.0 (app\ios\BUILD_ON_MAC.md), the session id is the relay's own
      const from = S.source === "replay" && rec ? `Replay of ${fmt.stamp(rec.t_ms)}`
        : bandLive() ? `Band, live: Even Keel phone app on SensorBioSDK 7.0.0, session ${live.state.session}, ${fmt.plural(beatsIn(), "beat")} relayed`
        : info.chip;
      const paper = h("div", { class: "br-slip__paper br-ticket__paper" },
        h("span", { class: "br-slip__row br-slip__row--head" }, h("b", {}, "Even Keel"), h("span", {}, "breathe")),
        row("printed", fmt.stamp(Date.now())),
        row("heart rhythm from", from),
        row("pacer", `${rateTxt(S.rate)} a minute${liveRun && has(live.state.pacerBpm) ? ", set by the phone" : ""}`),
        session.windows.map((r, k) => row(`window ${k + 1}  ${mmss(k * W)}`, r ? (r.n < 6 ? "few beats" : `${r.passed ? "in step" : "not picked up"} ${sc(r.score)}`) : "not scored")),
        row("pass line", sc(CUT)),
        row("this screen asks for", `${MIN} of ${N}`),
        row("protocol rule", `${TESTED_MIN_PASS} of ${N}`),
        row("in step", `${sm.nPass} of ${N}`),
        h("span", { class: "br-ticket__stamp", dataset: { v } }, VERDICT_WORD[v].replace(/\.$/, "")),
        h("div", { class: "br-ticket__foot" },
          h("span", {}, "Measured from the gaps between beats."),
          h("span", {}, "No claim about anxiety."),
          h("span", {}, "Wellness, not diagnosis.")));
      ticket.replaceChildren(paper);
      ticket.hidden = false;
      if (landing && !calm && paper.animate) {
        paper.animate([{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0 0)" }], { duration: 760, delay: 380, easing: "steps(16, end)", fill: "backwards" });
        const st = paper.querySelector(".br-ticket__stamp");
        st.animate([{ transform: "scale(1.8) rotate(-12deg)", opacity: 0 }, { transform: "rotate(-8deg)", opacity: 1 }], { duration: 280, delay: 1220, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)", fill: "backwards" });
      }
    }

    /* =====================================================================================
       CONTROLS and the four sources
       ===================================================================================== */
    function seg(name, label, options, value, onPick) {
      const inputs = [];
      const el = h("fieldset", { class: "br-seg", dataset: { seg: name } }, h("legend", {}, label),
        h("div", { class: "br-seg__row" }, options.map(o => {
          const input = h("input", { type: "radio", name: `br-${name}`, value: String(o.value), checked: String(o.value) === String(value), onchange: () => onPick(o.value) });
          inputs.push(input);
          return h("label", { class: "br-seg__opt" }, input, h("span", {}, o.label, o.sub && h("small", {}, o.sub)));
        })));
      return { el, set(v) { for (const i of inputs) i.checked = i.value === String(v); }, disable(v, yes) { for (const i of inputs) if (v === null || i.value === String(v)) i.disabled = yes; } };
    }
    const sourceSeg = seg("source", "Heart rhythm from", [["sim", "Simulated"], ["replay", "Recording"], ["live", "Band live"], ...(strapOK ? [["ble", "Strap", "Bluetooth"]] : [])]
      .filter(([v]) => v !== "replay" || recs.length).map(([value, label, sub]) => ({ value, label, sub })), S.source, v => { userChose = true; setSource(v); });
    const rateSeg = seg("rate", "Breaths a minute", RATES.map(r => ({ value: r, label: fmt.num(r) })), S.rate, v => { S.rate = Number(v); ctx.setQuery({ rate: String(S.rate), state: null, at: null }); restart(); });
    const speedSeg = seg("speed", "Speed", SPEEDS.map(v => ({ value: v, label: `${v}×` })), S.speed, v => {
      const t = clockNow(); S.speed = Number(v); if (running) { clock0 = t; perf0 = performance.now(); }
      ctx.setQuery({ speed: S.speed === 1 ? null : String(S.speed) }); paintPacer(clock); syncSound();
    });
    const followSeg = seg("follow", "Simulated breathing", [{ value: 1, label: "Follows the pacer" }, { value: 0, label: "Off-pace" }], S.follow ? 1 : 0, v => {
      S.follow = Number(v) === 1; S.script = null; if (feed && feed.kind === "sim") feed.setFollow(S.follow);
      ctx.setQuery({ follow: S.follow ? null : "0" });
    });
    const recLabel = i => { const r = recs[i]; return `${fmt.stamp(r.t_ms)}, ${fmt.num(Math.min(r.dur_s, TOTAL))} s, ${has(r.paced_bpm) ? `paced at ${rateTxt(r.paced_bpm)}` : "pacing not recorded"}`; };
    const recPick = h("select", { class: "br-select", id: "br-rec", onchange: e => { S.rec = Number(e.target.value); const p = pacedRate(); if (p) { S.rate = p; rateSeg.set(p); } ctx.setQuery({ rec: String(S.rec), rate: String(S.rate), state: null, at: null }); restart(); } },
      recOrder.map(i => h("option", { value: String(i), selected: i === S.rec }, recLabel(i))));
    const srcStatus = h("p", { class: "br-src__status", role: "status" }, ""), srcExtra = h("div", { class: "br-src__extra" });
    const strapBtn = h("button", { class: "btn btn--quiet", type: "button", onclick: () => strap && strap.connect() }, "Connect a strap");

    /* the optional pacer sound (GRAFT_PLAN.md, graft C): off by default, made only after a click, in time with the disc */
    let audio = null, sound = null, soundOn = false;
    const soundBtn = h("button", { class: "btn btn--quiet br-sound", type: "button", "aria-pressed": "false", "aria-label": "Pacer sound", title: "A soft tone that rises as the disc swells. Off until pressed." }, "Off");
    soundBtn.addEventListener("click", () => {
      if (!audio) {
        try { audio = new (window.AudioContext || window.webkitAudioContext)(); sound = createPacerSound(audio, { rate: S.rate, volume: 0.35, preset: "warm-tide" }); }
        catch { audio = null; sound = null; soundBtn.disabled = true; soundBtn.textContent = "None"; return; }
      }
      soundOn = !soundOn; soundBtn.textContent = soundOn ? "On" : "Off"; soundBtn.setAttribute("aria-pressed", String(soundOn)); syncSound();
    });
    function syncSound(resync = false) {
      if (!sound) return;
      sound.setRate(S.rate);
      const want = soundOn && running && S.speed === 1 && !document.hidden, on = sound.getState().running;
      if (on && (!want || resync)) sound.stop();
      if (want && (!on || resync)) sound.start(frac(clockNow() / (60 / S.rate)));
    }
    const onVis = () => syncSound();
    document.addEventListener("visibilitychange", onVis);
    off.push(() => { document.removeEventListener("visibilitychange", onVis); if (sound) sound.dispose(); if (audio) audio.close().catch(() => {}); });

    /* ---------- live: the phone ---------- */
    const live = createLive({ backfill: true, onBeats: (beats, st, meta) => onLiveBeats(beats, meta), onChange: onLiveChange, onEvent: onLiveEvent });
    const strap = strapOK ? createStrap({ onBeats: beats => onStrapBeats(beats), onChange: () => { paintSource(); paintGo(); } }) : null;
    off.push(() => live.stop(), () => strap && strap.stop());
    const flowing = () => (S.source === "live" ? live.state.available === true && live.state.lastBeatAt > 0 && performance.now() - live.state.lastBeatAt < 4000
      : S.source === "ble" ? !!strap && strap.state.status === "live" && strap.state.lastBeatAt > 0 && performance.now() - strap.state.lastBeatAt < 4000 : true);
    /** Where windows may be sealed up to. During a stall the windows wait at the newest beat plus the grace, so a window is never
     *  scored on the beats that happened to arrive before the stall; the beats the phone sends after it fill the window first. */
    const sealAt = t => {
      if (!push() || flowing() || (S.source === "live" && live.state.stopped)) return t;
      const bs = session.beats;
      return Math.min(t, (bs.length ? bs[bs.length - 1].t : 0) + 0.8 + session.grace);
    };

    function adoptPacer() {
      const p = Number(live.state.pacerBpm);
      if (p > 0 && p <= 60) { S.rate = p; rateSeg.set(p); }
    }
    /** Keep the session clock just behind the newest beat, so a window is scored once its beats are in (the phone's 2.5 s grace on top). */
    function follow(newestS) {
      const lead = newestS + 0.8;
      if (running && lead > clockNow() + 0.3) { clock0 = lead; perf0 = performance.now(); clock = lead; syncSound(true); }
    }
    function place(beats) {
      if (liveRun.anchor === null) { const f = live.state.firstBeat; if (!f) return; liveRun.anchor = f.t_ms - f.rr_ms; }    // the moment the session began: just after the beat before its first one
      for (const b of beats) session.add((b.t_ms - liveRun.anchor) / 1000, b.rr_ms);
      follow((live.state.newestMs - liveRun.anchor) / 1000);
    }
    function onLiveBeats(beats, meta) {
      const st = live.state;
      if (!buf || buf.session !== st.session) buf = { session: st.session, beats: [] };
      buf.beats.push(...beats);
      // only the real band through the real phone app marks the route as tried: not simulated, not a test sender, not a stranger
      if (st.kind === "breathe" && !st.simulated && !testSender({ session: st.session }) && !phoneSeen) {
        phoneSeen = true; try { localStorage.setItem(PHONE_SEEN, "1"); } catch { /* private mode */ }
        sourceSeg.el.querySelector('input[value="live"] + span small')?.remove();      // a real phone session has now been heard here
      }
      if (S.source === "live" && !st.stopped && !(meta && meta.backfill)) tickBeat(beats);          // beats fetched after the fact do not tick
      if (S.source !== "live" || !running) return;
      if (liveRun) { if (liveRun.session === st.session) place(beats); return; }
      // started by hand on a stream with no session start to pin to: the newest beat of the first batch is "now"
      if (anchor === null) anchor = beats[beats.length - 1].t_ms - clockNow() * 1000;
      for (const b of beats) session.add((b.t_ms - anchor) / 1000, b.rr_ms);
    }
    function onStrapBeats(beats) {
      if (S.source === "ble") tickBeat(beats);
      if (S.source !== "ble" || !running || !beats.length) return;
      if (anchor === null) anchor = beats[beats.length - 1].t_ms - clockNow() * 1000;
      for (const b of beats) session.add((b.t_ms - anchor) / 1000, b.rr_ms);
    }
    /** A Breathe session has just started on the phone: start here too, pinned to it. */
    function beginLive() {
      adoptPacer(); fresh();
      liveRun = { session: live.state.session, kind: live.state.kind, simulated: live.state.simulated, anchor: null };
      watched = true; running = true; clock0 = 0; perf0 = performance.now(); idle0 = null; liveNote = "";
      if (buf && buf.session === liveRun.session && buf.beats.length) place(buf.beats);
      ctx.setQuery({ state: null, at: null, hold: null });
      tr = null; drawTrace(); paintAll(); syncSound();
    }
    /** The page opened (or the button was pressed) while a phone session was already under way: join it where it is. */
    function joinLive() {
      const st = live.state;
      if (!st.firstBeat || !buf || buf.session !== st.session || st.stopped) return false;
      const a = st.firstBeat.t_ms - st.firstBeat.rr_ms, lead = (st.newestMs - a) / 1000;
      if (lead + 0.8 >= TOTAL) return false;                                       // too late to join: its six windows are nearly over
      adoptPacer(); fresh();
      liveRun = { session: st.session, kind: st.kind, simulated: st.simulated, anchor: a };
      watched = true; running = true; clock0 = 0; perf0 = performance.now(); idle0 = null; liveNote = "";
      place(buf.beats);
      ctx.setQuery({ state: null, at: null, hold: null });
      tr = null; drawTrace(); paintAll(); syncSound();
      return true;
    }
    function onLiveEvent(type, st) {
      if (type === "start" && AUTO.has(st.kind)) {
        if (S.source !== "live") {
          // the phone app's own Breathe session takes over the screen, unless someone chose a source or a run is under way
          if (userChose || st.kind !== "breathe" || running || held) return;
          S.source = "live"; sourceSeg.set("live"); if (S.speed !== 1) { S.speed = 1; speedSeg.set(1); }
          ctx.setQuery({ source: "live", state: null, at: null, speed: null });
        }
        beginLive();
      } else if (type === "backfill" && S.source === "live" && !running && !held && AUTO.has(st.kind)) {
        joinLive();
      } else if ((type === "backfill" || type === "session") && S.source !== "live" && !userChose && !running && !held && st.kind === "breathe" && !st.stopped && st.firstBeat) {
        // the page connected after the phone's start push (or was re-rendered by the nav): join the session already under way
        S.source = "live"; sourceSeg.set("live"); if (S.speed !== 1) { S.speed = 1; speedSeg.set(1); }
        ctx.setQuery({ source: "live", state: null, at: null, speed: null });
        restart(); if (!joinLive()) paintAll();
      } else if (type === "stop" && running && liveRun && liveRun.session === st.session && clockNow() < TOTAL) {
        const at = clockNow();
        restart();
        liveNote = `The phone ended this session at ${mmss(at)}, before the ${word(N)} windows were done, so there is no verdict.`;
        paintSource();
      }
    }
    function onLiveChange(st) {
      if (S.source === "live") { paintSource(); paintGo(); paintTag(); if (!running) paintVerdict(); }
    }
    function paintSource() {
      const kids = [];
      let text = "";
      if (S.source === "live") {
        const st = live.state, k = relayKind(), quiet = st.lastBeatAt ? Math.round((performance.now() - st.lastBeatAt) / 1000) : null;
        if (st.available === null) text = "Looking for the live relay on this server.";
        else if (st.available === false) text = "The live relay is not running on this server, so the phone cannot be heard here. The simulated rhythm and the recordings still work.";
        else if (!st.session || (st.stopped && !liveRun && !running)) text = "Waiting for the phone. Start a Breathe session in the Even Keel phone app and this screen starts with it.";
        else {
          text = st.simulated && k !== "sim" ? "SIMULATED. Made-up beats from a stand-in phone; no band is connected."
            : k === "fake" ? "SIMULATED. A stand-in phone is sending made-up beats; no band is connected."
            : k === "sim" ? "SIMULATED. The phone app is sending simulated beats; no band is connected."
            : k === "replay" ? "REPLAY. The phone is sending a saved band recording again, not live beats."
            : k === "direct" ? "Beats from a Bluetooth heart sensor, read directly, not through the Even Keel phone app. Scored here, not counted toward the run."
            : k === "unknown" ? "Beats from a sender that is not the Even Keel phone app. Nothing from it is counted."
            : relayTest() ? "A test sender, not the band: nothing from it is counted."
            : k === "stream" ? "The phone is streaming the band, but not a Breathe session."
            : "Live from the band, through the phone app.";
          text += st.stopped && !running ? (liveNote ? "" : " The phone has ended that session.")
            : quiet !== null && quiet < 4 ? ` Beats are arriving${has(st.hr) && !relaySim() ? `, near ${fmt.num(st.hr)} beats a minute` : ""}.${st.worn === false ? " The band says it is not on the wrist; try it a little snugger." : ""}`
            : quiet !== null ? ` Signal paused for ${fmt.plural(quiet, "second")}, waiting for the next beats; the chart leaves a gap until they come.` : " Waiting for its first beats.";
          if (has(st.pacerBpm)) text += ` Pacer ${rateTxt(st.pacerBpm)} a minute, set by the phone.`;
          else if (k === "stream" && !running) text += ` Press Start to check it against ${rateTxt(S.rate)} a minute.`;
        }
        if (liveNote) text = `${liveNote} ${text}`;
      } else if (S.source === "replay") {
        const r = recs[S.rec];
        kids.push(h("label", { class: "br-src__label", for: "br-rec" }, "Recording"), recPick);
        text = r ? (has(r.paced_bpm) ? `A real paced session from the band: ${fmt.plural(r.rr_ms.length, "beat")}.` : `A recording from the band with no pacer rate on file: ${fmt.plural(r.rr_ms.length, "beat")} over ${fmt.num(r.dur_s)} seconds.`) : "No recordings in this snapshot.";
      } else if (S.source === "sim") {
        kids.push(followSeg.el);
        text = "SIMULATED. These intervals are generated in the browser; the scoring is the real check.";
      } else if (strap) {
        const st = strap.state, quiet = st.lastBeatAt ? Math.round((performance.now() - st.lastBeatAt) / 1000) : null;
        strapBtn.textContent = st.status === "live" ? "Connect another" : "Connect a strap";
        kids.push(strapBtn);
        text = (st.status === "asking" ? "Choose the strap in the browser's list."
          : st.status === "connecting" ? `Connecting to ${st.name}.`
          : st.status === "live" ? (st.hasRR === false ? `${st.name} is sending heart rate but no beat intervals, so there is nothing to check.` : quiet !== null && quiet < 4 ? `Live from ${st.name}${has(st.hr) ? `, near ${fmt.num(st.hr)} beats a minute` : ""}. Never counted in the log's run.` : quiet !== null ? `Signal paused for ${fmt.plural(quiet, "second")}; check that the strap is snug.` : `${st.name} is connected. Waiting for its first beats.`)
          : st.status === "lost" ? "Lost the connection to the strap. Press Connect a strap whenever you are ready." : st.status === "failed" ? `Could not connect to the strap just now.${st.error ? " " + st.error : ""} Check that it is awake and nearby.` : "Any strap with the standard Heart Rate service that sends beat intervals.");
      }
      if (srcStatus.textContent !== text) srcStatus.textContent = text;
      if (srcExtra.dataset.for !== S.source) { srcExtra.dataset.for = S.source; srcExtra.replaceChildren(...kids); }
      speedSeg.disable(null, push());
      rateSeg.disable(null, !!liveRun && has(live.state.pacerBpm));
      if (S.source === "sim" && feed && feed.kind === "sim") followSeg.set(feed.follow ? 1 : 0);
    }
    function paintTag() {
      const info = srcInfo();
      const n = bandLive() ? beatsIn() : 0;                                              // only the real band's beats are counted on the chip
      tag.textContent = info.chip + (n > 0 ? ` · ${fmt.plural(n, "beat")}` : "") + (water.dataset.stall === "1" ? ", signal paused" : ""); tag.className = "chip" + (info.stripe ? " chip--sim" : "");
      if (!push() || !flowing()) tick.hidden = true;                                     // the tick only stands while beats are really arriving
    }
    function paintGo() {
      let label = "Start", disabled = false;
      if (running) label = "Stop";
      else if (finished && S.source === "live") { label = "Done. Start again on the phone"; disabled = true; }
      else if (push() && !flowing()) { label = S.source === "live" ? "Waiting for the phone" : "Connect first"; disabled = true; }
      else if (finished) label = "Again";
      else if (held) label = "Resume";
      else if (S.source === "replay" && !recs[S.rec]) { label = "No recording"; disabled = true; }
      go.textContent = label; go.disabled = disabled; go.dataset.act = running ? "stop" : "start";
      water.dataset.run = running ? "1" : held ? "held" : finished ? "done" : "0";
      paintTag(); paintLinks(); syncSound();
    }
    function paintAll(sealed = []) { shownRev = session.rev; paintTrace(); paintWins(sealed); paintVerdict(landing); paintCursor(); paintClock(); paintGo(); paintSource(); paintBreath(); paintTicket(); }

    function setSource(v) {
      S.source = v; S.script = null; sourceSeg.set(v); liveNote = "";
      if (push() && S.speed !== 1) { S.speed = 1; speedSeg.set(1); }
      const p = pacedRate(); if (p) { S.rate = p; rateSeg.set(p); }
      ctx.setQuery({ source: v, state: null, at: null, speed: S.speed === 1 ? null : String(S.speed), rate: String(S.rate) });
      restart();
      if (v === "live" && AUTO.has(live.state.kind)) joinLive();            // a phone session already under way
    }
    function restart() { fresh(); tr = null; drawTrace(); paintAll(); paintPacer(0); }
    function start() {
      if (running) return;
      if (S.source === "live" && AUTO.has(live.state.kind) && joinLive()) return;   // pinned to the phone's session, not to this button
      if (finished) { fresh(); watched = true; }
      else if (!held) watched = true;
      held = false; running = true; clock0 = clock; perf0 = performance.now(); idle0 = null;
      ctx.setQuery({ state: null, at: null, hold: null });
      paintAll();
    }
    function stop() { ctx.setQuery({ state: null, at: null, hold: null }); restart(); }
    function finish() {
      running = false; finished = true; clock = TOTAL;
      const sm = session.summary(), v = sm.verdict || (sm.following ? "following" : "not_following"), k = relayKind();
      if (watched) {
        const simulated = S.source === "sim" || (S.source === "live" && relaySim());
        const source = S.source === "live" && k === "replay" ? "replay" : S.source;
        const saved = saveSession({ when: Date.now(), source, simulated, relay: S.source === "live" ? k : null, session: liveRun ? liveRun.session : null,
          rate: S.rate, passed: sm.nPass, windows: N, min_pass: MIN, following: v === "following", verdict: v, speed: S.speed, rec_t_ms: S.source === "replay" && recs[S.rec] ? recs[S.rec].t_ms : null });
        logNote = saved ? "" : "This browser would not store the session, so it is not in the log.";
        paintLog();
      }
      if (sound && soundOn && S.speed === 1) sound.mark(v === "following" ? "following" : "not_following");
      landing = true; shownWord = ""; paintAll(); landing = false;
      pop(water, [{ transform: "translate(3px, 3px)" }, { transform: "none" }], { duration: 220 });
    }
    go.addEventListener("click", () => (running ? stop() : start()));

    /* ---------- the one frame loop. It only starts moving things once frames are really being drawn. ---------- */
    let raf = 0, alive = false, quick = 0, lastFrame = 0, idle0 = null;
    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (!alive) { quick = now - lastFrame < 120 ? quick + 1 : 0; lastFrame = now; if (quick < 10) return; alive = true; if (autoRun) { autoRun = false; start(); } }
      if (running) {
        clock = clockNow();
        if (feed) for (const b of feed.pull(clock)) session.add(b.t, b.rr);
        const sealed = session.advance(sealAt(clock));
        if (sealed.length && sound && soundOn && S.speed === 1 && clock < session.total) sound.mark("window");
        if (session.rev !== shownRev) { shownRev = session.rev; paintTrace(); paintWins(sealed); paintVerdict(sealed.length > 0); paintBreath(); if (S.source === "sim") followSeg.set(feed.follow ? 1 : 0); }
        paintPacer(clock); paintCursor(); paintClock();
        if (clock >= session.total + session.grace && session.summary().complete) finish();
      } else {
        if (idle0 === null) idle0 = now;
        paintPacer((now - idle0) / 1000);        // at rest the water keeps breathing, so anyone can settle into the rhythm before starting
      }
    }
    const beat = setInterval(() => { if (push()) { paintSource(); paintGo(); if (running) paintWins(); paintVerdict(); } }, 1000);       // "stalled for n seconds" has to count
    off.push(() => { cancelAnimationFrame(raf); clearInterval(beat); });

    /* =====================================================================================
       PROOF: the pacer check's receipt, in numbers from evidence.json, and what it does on this band's own recordings
       ===================================================================================== */
    function proof() {
      const rec = findReceipt("pacer"), e = rec ? rec.entry : null, nums = e ? e.numbers || [] : [];
      const pick = re => nums.find(n => re.test(n.metric)) || null, fin = n => (n && n.final && typeof n.final === "object" ? n.final : null);
      const sens = pick(/^sensitivity_w30/), wrong = pick(/^wrong_rate_flag_fraction_w30/), slow = pick(/^slow_rhythm_flag_fraction_w30/);
      const fs = fin(sens), fw = fin(wrong), fl = fin(slow), pct = v => fmt.num(v * 100);
      const finalN = sens && /(\d+) final/.exec(sens.people || "") ? /(\d+) final/.exec(sens.people)[1] : null;
      // the same check on the band's own recordings at 6 a minute, counted here from state.recordings
      const own = recs.map(r => r.pacer && r.pacer["6"] && Array.isArray(r.pacer["6"].passed) ? r.pacer["6"].passed : null).filter(Boolean);
      const ownN = own.reduce((a, p) => a + p.length, 0), ownPass = own.reduce((a, p) => a + p.filter(Boolean).length, 0);
      const ownUnpaced = recs.every(r => !has(r.paced_bpm));
      const held = stamp("pacer"); held.classList.add("br-slip__stamp");
      const row = (k, v) => h("span", { class: "br-slip__row" }, h("span", {}, k), h("span", {}, v));
      const block = h("div", { class: "br-proof__block reveal" },
        h("span", { class: "num br-proof__num" }, fs ? pct(fs.value) : "n/a", fs && h("span", { class: "unit" }, "%")),
        h("p", {}, fs ? `of ${W}-second paced windows were recognized on the one-time final test (95% interval ${pct(fs.ci95[0])} to ${pct(fs.ci95[1])}%).` : "No sealed result is loaded for this check."),
        sens && h("p", { class: "br-proof__who" }, sens.people));
      off.push(reveal(block, { threshold: 0.3 }));
      const slip = h("div", { class: "br-slip", role: "group", "aria-label": "Pacer check, short receipt" },
        h("div", { class: "br-slip__paper" },
          h("span", { class: "br-slip__row br-slip__row--head" }, h("b", {}, "Even Keel"), h("span", {}, "pacer check")),
          sens && row("tested on", sens.people),
          fs && row("paced, recognized", fmt.interval(fs.value, fs.ci95[0], fs.ci95[1])),
          fw && row("off-pace, passed anyway", fmt.interval(fw.value, fw.ci95[0], fw.ci95[1])),
          fl && row("natural slow rhythm, passed", fmt.interval(fl.value, fl.ci95[0], fl.ci95[1])),
          row("window, pass line", `${W} s, ${sc(CUT)}`),
          row("session rule here", `${MIN} of ${N} (protocol rule ${TESTED_MIN_PASS})`),
          ownN > 0 && row("band recordings, passed at 6", `${ownPass} of ${ownN} windows`),
          row("on this band, paced", "none recorded yet"),
          h("span", { class: "br-slip__foot" }, held, h("span", {}, "One-time final test. Value [95% interval over people]."))));
      return h("section", { class: "section br-proof" },
        h("div", { class: "br-head" },
          h("h2", {}, "The check on people it had never seen"),
          h("p", { class: "section__lede" }, fs && fw
            ? `On held-out recordings from one public study, a ${W}-second window recognized paced breathing in ${pct(fs.value)}% of final-test cases (${finalN ? `${finalN} people, ` : ""}95% interval ${pct(fs.ci95[0])} to ${pct(fs.ci95[1])}%) and let through about ${pct(fw.value)}% of windows breathed 1 a minute off the pacer.`
            : "The check was frozen before it met the sealed data.")),
        h("div", { class: "br-proof__grid" },
          block, slip,
          h("div", { class: "br-proof__words" },
            h("h3", {}, "No paced session recorded with this band yet."),
            h("p", {}, fl ? `Every paced example so far comes from one public study. It also passes about ${pct(fl.value)}% of people whose heart rhythm naturally rises and falls near six times a minute, and it cannot grade partial following.` : (e ? e.caveat : "")),
            ownN > 0 && h("p", {}, `On this band's own ${fmt.plural(own.length, "recording")}${ownUnpaced ? ", with no pacer rate on file" : ""}, ${ownPass} of ${ownN} windows passed at 6 a minute. Nobody knows whether the wearer was pacing in them, so that is neither a hit rate nor a false-alarm rate.`),
            h("p", {}, `This screen uses the stricter session call, ${MIN} of ${N}; the research protocol's rule is ${TESTED_MIN_PASS}. Only single ${W}-second windows were scored on people it had never seen; the session rules are a choice made on top of that.`),
            h("div", { class: "claim" }, h("p", { class: "small" }, "The full receipt has every number and what the check never claims."), receiptTab("pacer")))));
    }

    /* =====================================================================================
       WHERE NEXT: stage mode and find your rate
       ===================================================================================== */
    const stageLink = h("a", { class: "br-poster br-poster--stage", href: "proto/stage/" },
      h("span", { class: "chip" }, "Projector"), h("b", {}, "Stage mode"), h("span", { class: "br-poster__say" }, "Full screen for the projector: the pacer, the six windows and the stamp, nothing else."));
    const rateLink = h("a", { class: "br-poster br-poster--rate", href: "proto/findrate/" },
      h("span", { class: "chip" }, "Six rates"), h("b", {}, "Find your rate"), h("span", { class: "br-poster__say" }, "A guided sweep through six slow breathing rates, one after another."));
    function paintLinks() {
      const src = S.source === "ble" ? "live" : S.source;
      const q = new URLSearchParams({ source: src, rate: String(S.rate) });
      if (S.source === "replay") q.set("rec", String(S.rec));
      if (S.source === "sim" && !S.follow) q.set("follow", "0");
      stageLink.href = `proto/stage/?${q}`;
      rateLink.href = `proto/findrate/?source=${src}${S.source === "replay" ? `&rec=${S.rec}` : ""}`;
    }
    const more = h("nav", { class: "br-more", "aria-label": "More breathing screens" }, stageLink, rateLink);

    /* =====================================================================================
       BREATHING RATE from heartbeat alone: a quiet second reading, one per 45 seconds
       ===================================================================================== */
    const bRec = findReceipt("breath"), bNums = bRec ? bRec.entry.numbers || [] : [];
    const bSlow = bNums.find(n => /^mae_slow \(/.test(n.metric)) || null, bAll = bNums.find(n => /^mae_all/.test(n.metric)) || null;
    const bNum = h("span", { class: "num br-breath__num" }, ""), bChip = h("span", { class: "chip" }, ""), bSay = h("p", { class: "br-breath__say" }, "");
    const stretches = Array.from({ length: Math.floor(TOTAL / BREATH_S) }, (_, i) => {
      const val = h("b", { class: "num" }, ""), note = h("i", {}, "");
      return { val, note, el: h("li", { class: "br-stretch", dataset: { s: "open" } }, h("span", { class: "br-stretch__when" }, `${mmss(i * BREATH_S)} to ${mmss((i + 1) * BREATH_S)}`), val, note) };
    });
    const bStrip = h("ol", { class: "br-stretches", style: { "--stretches": stretches.length }, "aria-label": `Breathing rate for each ${BREATH_S}-second stretch of the session` }, stretches.map(c => c.el));
    const setNum = v => { if (v === null) { bNum.textContent = "–"; bNum.dataset.empty = "1"; } else { bNum.textContent = fmt.num(v, 1); bNum.dataset.empty = "0"; } };
    function paintBreath() {
      const started = clock > 0 || running || finished, rec = recs[S.rec];
      const short = i => (S.source === "replay" && rec ? rec.dur_s < (i + 1) * BREATH_S : false);
      if (!started && rec) {
        // before any session: the band's own readings from the chosen recording, already in the snapshot
        const vals = rec.breath_per_45s || [];
        let last = null;
        stretches.forEach((c, i) => {
          const beyond = rec.dur_s < (i + 1) * BREATH_S, v = beyond ? null : vals[i];
          const st = has(v) ? "read" : "none";
          if (st === "read") last = v;
          c.el.dataset.s = st; c.val.textContent = st === "read" ? fmt.num(v, 1) : "";
          c.note.textContent = st === "read" ? "breaths a minute" : beyond ? "short stretch, no reading" : `no reading: under ${BREATH_MIN_N} usable beats`;
        });
        setNum(last); bChip.textContent = "Band recording"; bChip.className = "chip";
        bSay.textContent = last !== null ? `breaths a minute in the latest stretch of your band recording of ${fmt.stamp(rec.t_ms)}, read from heartbeat timing alone. Start a session and these become the session's own.`
          : `Your band recording of ${fmt.stamp(rec.t_ms)} gave no reading: the sensor did not catch enough usable beats in each stretch.`;
        return;
      }
      let last = null, done = 0;
      session.breaths.forEach((b, i) => {
        const c = stretches[i]; if (!c) return;
        const cut = b && short(i), st = !b ? "open" : !cut && has(b.value) ? "read" : "none";
        if (b) done++; if (st === "read") last = { ...b, i };
        c.el.dataset.s = st;
        c.val.textContent = st === "read" ? fmt.num(b.value, 1) : "";
        c.note.textContent = st === "read" ? "breaths a minute" : cut ? "short stretch, no reading" : st === "none" ? `no reading: ${fmt.int(b.n)} usable beats of ${BREATH_MIN_N} needed` : "not reached";
      });
      const info = srcInfo();
      setNum(last ? last.value : null); bChip.textContent = info.chip; bChip.className = "chip" + (info.stripe ? " chip--sim" : "");
      bSay.textContent = last ? `breaths a minute, read from ${info.from} in the latest finished stretch. The pacer is at ${rateTxt(S.rate)}.`
        : done ? `No reading from ${fmt.plural(done, "finished stretch", "finished stretches")}: the sensor did not catch enough usable beats in each.`
        : `No reading yet. One arrives every ${BREATH_S} seconds of a session.`;
    }
    const fin = n => (n && n.final && typeof n.final === "object" ? n.final : null), bs = fin(bSlow), ba = fin(bAll);
    const breathSec = h("section", { class: "section br-breath" },
      h("div", { class: "br-head" },
        h("h2", {}, "Breathing rate from heartbeat alone"),
        h("p", { class: "section__lede" }, bs && ba
          ? `No microphone, no chest strap. Every ${BREATH_S} seconds of beats gives one reading. At 9 breaths a minute or slower it was off by about ${fmt.num(bs.value, 1)} breaths a minute on public recordings; across all rates, about ${fmt.num(ba.value, 1)}. The 10-a-minute pacer sits above its best range.`
          : `No microphone, no chest strap. Every ${BREATH_S} seconds of beats gives one reading.`)),
      h("div", { class: "br-breath__row" }, h("div", { class: "br-breath__read" }, h("div", { class: "br-breath__top" }, bNum, bChip), bSay), bStrip),
      h("div", { class: "claim br-breath__claim" },
        h("p", { class: "small" }, bs && ba
          ? `On public recordings from people it had never seen, it was off by ${fmt.num(bs.value, 1)} breaths a minute at slow rates (95% interval ${fmt.num(bs.ci95[0], 1)} to ${fmt.num(bs.ci95[1], 1)}) and ${fmt.num(ba.value, 1)} across all rates (${fmt.num(ba.ci95[0], 1)} to ${fmt.num(ba.ci95[1], 1)}). It has never been checked against a reference on the band.`
          : "Tested on public recordings, not on the band."),
        receiptTab("breath")));

    /* =====================================================================================
       SESSION LOG: kept in this browser, printed as a till roll
       ===================================================================================== */
    const lNum = h("span", { class: "num br-log__num" }, "0"), lSay = h("p", {}, ""), lRun = h("p", { class: "br-log__run" }, ""), lRoll = h("ol", { class: "br-log__rows" }), lNote = h("p", { class: "micro br-log__note", role: "status" }, "");
    const lClear = h("button", { class: "btn btn--quiet br-log__clear", type: "button" }, "Clear the log");
    let armed = 0;
    lClear.addEventListener("click", () => {
      if (!armed) { lClear.textContent = "Tap again to erase it"; armed = setTimeout(() => { armed = 0; lClear.textContent = "Clear the log"; }, 4000); return; }
      clearTimeout(armed); armed = 0; lClear.textContent = "Clear the log";
      logNote = clearLog() ? "" : "This browser would not clear its storage."; paintLog();
    });
    off.push(() => clearTimeout(armed));
    const rowChip = e => e.simulated ? h("span", { class: "chip chip--sim" }, "Simulated")
      : testSender(e) ? h("span", { class: "chip chip--sim" }, "Test sender")
      : e.source === "replay" ? h("span", { class: "chip chip--sim" }, "Replay")
      : e.source === "ble" ? h("span", { class: "chip" }, "Strap")
      : e.relay === "direct" ? h("span", { class: "chip" }, "Bluetooth direct")
      : e.relay === "unknown" ? h("span", { class: "chip chip--sim" }, "Live, unknown sender")
      : h("span", { class: "chip" }, "Band, live");
    const rowVerdict = e => (e.verdict === "no_signal" ? "Not enough signal" : (e.verdict ? e.verdict === "following" : e.following) ? "Following" : "Not picked up");
    function paintLog() {
      const log = loadLog(), n = streak(log), liveN = log.filter(counts).length, simN = log.filter(e => e.simulated || e.source === "replay" || testSender(e)).length, otherN = log.length - liveN - simN, SHOW = 10;
      lNum.textContent = fmt.int(log.length);
      lSay.textContent = `${log.length === 1 ? "session" : "sessions"} in the log: ${fmt.int(liveN)} live, ${fmt.int(simN)} simulated, replayed or from a test sender${otherN > 0 ? `, ${fmt.int(otherN)} from another source` : ""}.`;
      lRun.textContent = `Live sessions in a row in step with the pacer: ${fmt.int(n)}.`;
      lRoll.replaceChildren(...(log.length ? log.slice(-SHOW).reverse().map(e => h("li", { class: "br-log__row", dataset: { yes: rowVerdict(e) === "Following" ? "1" : "0" } },
        h("span", { class: "br-log__when" }, fmt.stamp(e.when)),
        h("span", { class: "br-log__what" }, rowChip(e), ` ${rateTxt(e.rate)} a minute, ${fmt.int(e.passed)} of ${fmt.int(e.windows)} windows`),
        h("b", { class: "br-log__verdict" }, rowVerdict(e))))
        : [h("li", { class: "br-log__empty" }, "Nothing printed yet. Whenever you finish a session, a short line prints here.")]));
      lNote.textContent = logNote || (log.length ? `${log.length > SHOW ? `Showing the newest ${SHOW}. ` : ""}Only sessions breathed live with the band, through the phone app, count toward the run. Replays, simulated sessions, the stand-in phone, test senders, the strap and the direct Bluetooth link are printed but never counted.` : "Only sessions breathed live with the band, through the phone app, count toward the run. Replays and simulated sessions are printed but never counted.");
      lClear.hidden = !log.length;
    }
    const lBlock = h("div", { class: "br-log__block reveal" }, lNum, lSay, lRun);
    off.push(reveal(lBlock, { threshold: 0.3 }));
    const logSec = h("section", { class: "section br-log" },
      h("div", { class: "br-head" },
        h("h2", {}, "Session log"),
        h("p", { class: "section__lede" }, "Kept in this browser and nowhere else: when, from what, how fast, how many windows were in step, and the verdict.")),
      h("div", { class: "br-log__grid" }, lBlock,
        h("div", { class: "br-log__roll" }, h("div", { class: "br-log__sheet" }, h("div", { class: "br-log__paper" }, h("p", { class: "br-log__title" }, h("b", {}, "Even Keel"), h("span", {}, "sessions")), lRoll)), lNote, lClear)));

    /* =====================================================================================
       COMPOSE
       ===================================================================================== */
    const controls = h("div", { class: "br-controls" }, sourceSeg.el, rateSeg.el, speedSeg.el, h("div", { class: "br-sound__wrap" }, h("span", { class: "br-sound__legend", "aria-hidden": "true" }, "Sound"), soundBtn));
    const hero = h("section", { class: "br-hero" },
      water,
      h("div", { class: "br-side" },
        h("h1", { tabindex: "-1" }, "Breathe with the water."),
        h("p", { class: "br-lede" }, `In as it swells, out as it sinks. Your heart speeds up and slows down with each breath, and the check looks for that swing at the pacer's rate, one ${W}-second window at a time.`),
        controls,
        h("div", { class: "br-src" }, srcExtra, srcStatus),
        h("figure", { class: "br-tape" }, trace, h("ol", { class: "br-wins", "aria-label": `The ${N} windows of this session` }, wins.map(w => w.el)), tapeNote,
          h("table", { class: "sr-only" }, h("caption", {}, "Windows of this session"), h("thead", {}, h("tr", {}, h("th", {}, "Window"), h("th", {}, "Result"), h("th", {}, "Score"))), winTable))),
      verdict, ticket);
    root.append(hero, more, proof(), breathSec, logSec,
      h("footer", { class: "br-foot" }, h("p", {}, "The band is a wellness device. Nothing on this screen is a diagnosis or medical advice, and a session that does not follow says nothing about your health.")));

    function drawTrace() { tr = buildTrace(Math.round(traceSvg.clientWidth) || 600); traceSvg.replaceChildren(tr.svg); root.style.setProperty("--tl", `${tr.m.l}px`); }
    const ro = new ResizeObserver(() => {
      const w = Math.round(traceSvg.clientWidth), hh = Math.round(traceSvg.clientHeight);
      if (!w || (tr && tr.width === w && tr.height === hh)) return;
      drawTrace(); paintTrace(); paintCursor();
    });
    ro.observe(traceSvg); off.push(() => ro.disconnect());

    /* ---------- first state, from the URL ---------- */
    const want = ["running", "locked", "broken", "done"].includes(query.state) ? query.state : "idle";
    if (S.source === "sim" && want === "broken" && query.follow === undefined) S.script = t => t < Math.floor(N / 2) * W;      // follows for the first half, then drifts off
    fresh();
    if (feed && want !== "idle") {
      const at = has(Number(query.at)) && query.at !== undefined && query.at !== "" ? Number(query.at) : want === "done" ? TOTAL : want === "running" ? TOTAL * 0.42 : momentFor(want);
      seek(at);
      if (want === "running" && query.hold !== "1" && !finished) { autoRun = true; if (clock === 0) held = false; }
    }
    paintAll(); paintLog();
    paintPacer(held ? clock : (60 / S.rate) * 0.36);        // a settled pose until frames flow
    live.start();
    raf = requestAnimationFrame(frame);
    return () => off.forEach(fn => fn());
  },
};
