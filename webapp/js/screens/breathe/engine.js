// BREATHE engine: one session = N consecutive windows of beat intervals, each scored with the tested pacer_score.
// Pure logic, no DOM: every source (band live, band recording, simulated, chest strap) feeds the same add()/advance().
import { pacer_score, breath_rate } from "../../sb/index.js";

// build_state.py keeps intervals of 300 to 2000 ms and wants 20 beats for a breathing reading; the browser does the same.
export const RR_MIN = 300, RR_MAX = 2000, BREATH_S = 45, BREATH_MIN_N = 20;

/**
 * createSession({rate, windowS, nWindows, threshold, minPass, grace}) -> session
 * Beats are {t: seconds since the session began (the moment the interval ended), rr: interval in ms}.
 * grace: seconds to wait after a window's end before sealing it (late batches from a phone).
 */
export function createSession({ rate, windowS, nWindows, threshold, minPass, grace = 0 }) {
  const total = windowS * nWindows;
  const beats = [];                                        // sorted by t
  const seen = new Set();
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
    /** Add one beat. Duplicates (same time and interval) are dropped; out-of-order beats are filed in their place. */
    add(t, rr) {
      if (!(rr > 0) || !Number.isFinite(t) || t < 0 || t > total + grace + 5) return false;
      const key = Math.round(t * 1000) + "|" + Math.round(rr);
      if (seen.has(key)) return false;
      seen.add(key);
      let i = beats.length;
      while (i > 0 && beats[i - 1].t > t) i--;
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
        rolling = { score, passed: score > threshold, n: rr.length, at: clock }; rollAt = clock; rev++;
      }
      return fresh;
    },
    /** Where the session stands. phase: listening | locked | broken | searching | done */
    summary() {
      const done = windows.filter(Boolean), nPass = done.filter(w => w.passed).length, left = nWindows - done.length;
      const complete = left === 0, last = done[done.length - 1] || null;
      const following = nPass >= minPass, out = nPass + left < minPass;
      let phase = "listening";
      if (complete) phase = "done";
      else if (last) phase = last.passed ? "locked" : nPass > 0 ? "broken" : "searching";
      return { nDone: done.length, nPass, left, complete, following, out, last, phase };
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
