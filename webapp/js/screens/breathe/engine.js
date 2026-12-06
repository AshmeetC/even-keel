// BREATHE engine: one session = N consecutive windows of beat intervals, each scored with the tested pacer_score.
// Pure logic, no DOM: every source (band live, band recording, simulated, chest strap) feeds the same add()/advance().
import { pacer_score, breath_rate } from "../../sb/index.js";

// build_state.py keeps intervals of 300 to 2000 ms and wants 20 beats for a breathing reading; the browser does the same.
export const RR_MIN = 300, RR_MAX = 2000, BREATH_S = 45, BREATH_MIN_N = 20;
// The phone app's own rule (app\ios\SPEC\CONTRACTS.md 6.3): a window with fewer than 15 clean beats is thin, and a session
// with 3 or more thin windows ends as "not enough signal", so the laptop and the phone give the same verdict.
export const THIN_BEATS = 15, THIN_WINDOWS = 3;
// The reference session rule (pacer_session's default, API.md and SCHEMA.md 2.8) lets 3 of 6 windows through; this app
// uses the stricter thresholds.pacer_min_pass. Only single windows were tested.
export const TESTED_MIN_PASS = 3;
// The phone pacer (app\ios PacerClock, inhaleFraction 0.4) breathes 4 s in, 6 s out at 6 a minute; every web pacer matches it,
// scaled to the chosen rate. Scoring is by rate only, so this changes what is drawn and heard, never a score.
export const INHALE = 0.4;
/** Clock phase (0..1 of one breath) to breath position: 0 = start of the in-breath, 0.5 = top of the in-breath, 1 = end of the out-breath. */
export const breathPos = ph => ph < INHALE ? 0.5 * ph / INHALE : 0.5 + 0.5 * (ph - INHALE) / (1 - INHALE);
const isNum = v => typeof v === "number" && Number.isFinite(v);

/**
 * createSession({rate, windowS, nWindows, threshold, minPass, grace}) -> session
 * Beats are {t: seconds since the session began (the moment the interval ended), rr: interval in ms}.
 * grace: seconds to wait after a window's end before sealing it (late batches from a phone).
 */
export function createSession({ rate, windowS, nWindows, threshold, minPass, grace = 0 }) {
  const total = windowS * nWindows;
  const beats = [];                                        // sorted by t
  const windows = new Array(nWindows).fill(null);          // null (open) | {score, passed, n}
  const breaths = new Array(Math.floor(total / BREATH_S)).fill(null);   // null (open) | {value: number|null, n}
  let nDone = 0, bDone = 0, rolling = null, rollAt = -Infinity, rev = 0;

  const rrBetween = (a, b) => {
    const out = [];
    for (const x of beats) { if (x.t >= b) break; if (x.t >= a && x.rr >= RR_MIN && x.rr <= RR_MAX) out.push(x.rr); }
    return out;
  };

  return {
    rate, windowS, nWindows, threshold, minPass, total, grace, beats, windows, breaths,
    get rev() { return rev; },
    get rolling() { return rolling; },
    /**
     * Add one beat. Nothing corrupt gets in, so nothing corrupt can reach pacer_score or breath_rate: a time or interval that
     * is not a finite number, an interval outside 300 to 2000 ms, a beat within 2 ms of one already held (sent twice), and a
     * beat for a window already scored (late: a sealed result never changes) are all refused. Out-of-order beats are filed
     * in their place, so the scoring always sees beats in time order.
     */
    add(t, rr) {
      if (!isNum(t) || !isNum(rr) || rr < RR_MIN || rr > RR_MAX || t < 0 || t > total + grace + 5) return false;
      if (t < nDone * windowS) return false;
      let i = beats.length;
      while (i > 0 && beats[i - 1].t > t) i--;
      if ((i > 0 && t - beats[i - 1].t < 0.002) || (i < beats.length && beats[i].t - t < 0.002)) return false;
      beats.splice(i, 0, { t, rr });
      rev++;
      return true;
    },
    /** Move the session clock. Seals every window and 45 s stretch that has ended; returns the window indexes sealed by this call. */
    advance(clock) {
      const fresh = [];
      while (nDone < nWindows && clock >= (nDone + 1) * windowS + grace) {
        const rr = rrBetween(nDone * windowS, (nDone + 1) * windowS);
        const score = pacer_score(rr, rate);
        windows[nDone] = { score, passed: score > threshold, n: rr.length };
        fresh.push(nDone); nDone++; rev++;
      }
      while (bDone < breaths.length && clock >= (bDone + 1) * BREATH_S + grace) {
        const rr = rrBetween(bDone * BREATH_S, (bDone + 1) * BREATH_S);
        let value = null;
        if (rr.length >= BREATH_MIN_N) { try { value = breath_rate(rr); } catch { value = null; } }
        breaths[bDone] = { value, n: rr.length }; bDone++; rev++;
      }
      // the last full window's worth of beats, rescored about once a second: the same score, the same threshold, a sliding view
      if (clock >= windowS && nDone < nWindows && Math.abs(clock - rollAt) >= 1) {
        const rr = rrBetween(clock - windowS, clock), score = pacer_score(rr, rate);
        // too few beats in the last window (a stall, a gap): no running score rather than one judged on stale beats
        rolling = rr.length >= THIN_BEATS ? { score, passed: score > threshold, n: rr.length, at: clock } : null; rollAt = clock; rev++;
      }
      return fresh;
    },
    /** Where the session stands. phase: listening | locked | broken | searching | done. verdict (when complete): following | not_following | no_signal */
    summary() {
      const done = windows.filter(Boolean), nPass = done.filter(w => w.passed).length, left = nWindows - done.length;
      const complete = left === 0, last = done[done.length - 1] || null, thin = done.filter(w => w.n < THIN_BEATS).length;
      const following = nPass >= minPass, out = nPass + left < minPass;
      let phase = "listening";
      if (complete) phase = "done";
      else if (last) phase = last.passed ? "locked" : nPass > 0 ? "broken" : "searching";
      const verdict = !complete ? null : thin >= THIN_WINDOWS ? "no_signal" : following ? "following" : "not_following";
      return { nDone: done.length, nPass, left, complete, following, out, last, phase, thin, verdict };
    },
  };
}

/* ---------- sources that know their beats ahead of the clock ---------- */

/** Replay of a band recording from state.recordings: {beat_s, rr_ms}. pull(clock) -> beats that have happened by then. */
export function createReplay(rec) {
  const n = Math.min(rec.beat_s.length, rec.rr_ms.length);
  let i = 0;
  return {
    kind: "replay",
    pull(clock) { const out = []; while (i < n && rec.beat_s[i] <= clock) { out.push({ t: rec.beat_s[i], rr: rec.rr_ms[i] }); i++; } return out; },
  };
}

export function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * SIMULATED heart rhythm. Not a person: intervals are a resting rate, a swing at the breathing rate, a slow drift and noise.
 * Following: the swing sits at the pacer's rate. Off-pace: a smaller swing near 14 breaths a minute, as in free breathing.
 * The real pacer_score then judges it like any other source. script(t) -> true|false overrides the switch until setFollow() is called.
 */
export function createSim({ rate, seed = 18, follow = true, script = null }) {
  const rand = mulberry32(seed);
  const gauss = () => { let u = 0; while (u === 0) u = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand()); };
  const BASE = 940;
  let t = 0, phase = 0, mode = follow, plan = script, next = null;
  const make = () => {
    const want = plan ? plan(t) : mode;
    const f = (want ? rate : 14.2 + 1.6 * Math.sin(t / 19)) / 60, amp = want ? 88 : 30;
    const rr = Math.round(BASE + amp * Math.cos(phase - 0.6) + 20 * Math.sin(2 * Math.PI * 0.021 * t + 1.1) + 15 * gauss());
    t += rr / 1000; phase += 2 * Math.PI * f * (rr / 1000);
    return { t, rr };
  };
  return {
    kind: "sim",
    get follow() { return plan ? plan(t) : mode; },
    setFollow(v) { plan = null; mode = !!v; },
    pull(clock) { const out = []; if (!next) next = make(); while (next.t <= clock) { out.push(next); next = make(); } return out; },
  };
}
