// VOID STAMP MOTION & SINGLE-DIGIT TAMPER HELPERS
// Composite-only WAAPI (transform, opacity) designed to stay under 300 ms from keystroke to stamp lock.
// Reusable directly by webapp/js/ui/receipt.js (see NOTES.md).

const _activeVoid = new WeakMap();

export function isMotionReduced(explicit) {
  if (typeof explicit === "boolean") return explicit;
  return document.documentElement.dataset.motion === "reduce"
    || (typeof window !== "undefined"
      && typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
}

/**
 * Slam the VOID stamp down onto a receipt with synchronized paper recoil and ink smear.
 * Total duration: 215 ms (composite-only: transform + opacity).
 * Returns { finished, cancel() }.
 */
export function slamVoidStamp(receiptEl, options = {}) {
  const prev = _activeVoid.get(receiptEl);
  if (prev) prev.cancel();

  const {
    reduced = isMotionReduced(options.reduced),
    duration = 215,
    restTiltDeg = -0.8,
  } = options;

  const stamp = receiptEl.querySelector("[data-void-stamp]");
  const smear = receiptEl.querySelector("[data-void-smear]");
  const paper = receiptEl.querySelector("[data-receipt-paper]") || receiptEl;

  if (!stamp || reduced || !stamp.animate) {
    receiptEl.classList.add("is-void-settled");
    const noop = { finished: Promise.resolve(), cancel() {} };
    _activeVoid.set(receiptEl, noop);
    return noop;
  }

  receiptEl.classList.remove("is-void-settled");
  const anims = [];

  // 1. Heavy rubber stamp drops onto the till paper: 0 -> 215 ms
  anims.push(stamp.animate([
    { opacity: 0, transform: "translate3d(18px, -28px, 0) rotate(-19deg) scale(2.35)", offset: 0 },
    { opacity: 1, transform: "translate3d(1px, 2px, 0) rotate(-12.2deg) scale(0.92)", offset: 0.42 },
    { opacity: 1, transform: "translate3d(-1px, -1px, 0) rotate(-10.4deg) scale(1.03)", offset: 0.72 },
    { opacity: 1, transform: "translate3d(0, 0, 0) rotate(-11deg) scale(1)", offset: 1 },
  ], {
    duration,
    easing: "cubic-bezier(0.2, 0.95, 0.32, 1)",
    fill: "forwards",
  }));

  // 2. Synchronized paper impact recoil at stamp contact (~80 ms in, 125 ms duration)
  const hitDelay = Math.round(duration * 0.36);
  anims.push(paper.animate([
    { transform: `translate3d(0, 0, 0) rotate(${restTiltDeg}deg)`, offset: 0 },
    { transform: `translate3d(2px, 5px, 0) rotate(${restTiltDeg - 0.9}deg)`, offset: 0.38 },
    { transform: `translate3d(0, 0, 0) rotate(${restTiltDeg}deg)`, offset: 1 },
  ], {
    delay: hitDelay,
    duration: 125,
    easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    fill: "none",
  }));

  // 3. Ink smear twin skids slightly off-register at impact
  if (smear) {
    anims.push(smear.animate([
      { opacity: 0, transform: "translate3d(0, 0, 0) rotate(-11deg) scaleX(1)", offset: 0 },
      { opacity: 0.46, transform: "translate3d(4px, 2px, 0) rotate(-10.2deg) scaleX(1.04)", offset: 0.35 },
      { opacity: 0.24, transform: "translate3d(7px, 3px, 0) rotate(-9.6deg) scaleX(1.06)", offset: 1 },
    ], {
      delay: hitDelay,
      duration: 135,
      easing: "cubic-bezier(0.23, 1, 0.32, 1)",
      fill: "forwards",
    }));
  }

  let cancelled = false;
  const stop = () => anims.forEach(a => { try { a.cancel(); } catch {} });
  const finished = Promise.all(anims.map(a => a.finished.catch(() => {}))).then(() => {
    if (cancelled) return;
    stop();
    receiptEl.classList.add("is-void-settled");
  });

  const controller = {
    finished,
    cancel() {
      cancelled = true;
      stop();
    },
  };
  _activeVoid.set(receiptEl, controller);
  return controller;
}

/**
 * Lift the VOID stamp and pulse the restored verification seal cleanly (150 ms).
 */
export function liftVoidStamp(receiptEl, options = {}) {
  const prev = _activeVoid.get(receiptEl);
  if (prev) prev.cancel();
  receiptEl.classList.remove("is-void-settled");

  const { reduced = isMotionReduced(options.reduced) } = options;
  const seal = receiptEl.querySelector("[data-sig-seal]");
  if (!seal || reduced || !seal.animate) {
    return { finished: Promise.resolve(), cancel() {} };
  }
  const anim = seal.animate([
    { transform: "scale(1.08)", opacity: 0.7 },
    { transform: "scale(1)", opacity: 1 },
  ], {
    duration: 160,
    easing: "cubic-bezier(0.23, 1, 0.32, 1)",
    fill: "none",
  });
  return {
    finished: anim.finished.catch(() => {}),
    cancel() { try { anim.cancel(); } catch {} },
  };
}

/**
 * Given a signed number (e.g. 0.862622793872794 or 3.182114346527426 or 0),
 * return a new string/number with ONE prominent digit changed so IEEE-754 value definitely changes.
 * Example: 0.862622793872794 -> 0.962622793872794 (one digit up, clearly visible on a projector).
 */
export function nudgeSingleDigit(value) {
  const str = String(value);
  if (value === 0) return { raw: "0.1", num: 0.1, index: 2 };

  const [start, end] = findHighlightDigitRange(str);
  if (start < end) {
    const d = Number(str[start]);
    // For values in (0, 1), avoid jumping 9 -> 0 if the next digit is small or pick +1/-1 cleanly.
    const nextDigit = d === 9 ? 8 : d + 1;
    const rawCandidate = str.slice(0, start) + String(nextDigit) + str.slice(end);
    const num = Number(rawCandidate);
    if (Number.isFinite(num) && num !== value) {
      return { raw: String(num), num, index: start };
    }
  }
  const fallback = Number((value + 0.1).toFixed(6));
  return { raw: String(fallback), num: fallback, index: 0 };
}

/**
 * Locate the single most legible digit in String(value) to pre-select when Edit mode opens:
 * - For "0.862622793872794" -> selects "8" (index 2..3)
 * - For "0.02656687062937063" -> selects "2" (index 3..4)
 * - For "3.182114346527426" -> selects "3" (index 0..1)
 * - For "0" -> selects "0" (index 0..1)
 */
export function findHighlightDigitRange(str) {
  const s = String(str);
  // Find first non-zero digit (ignoring leading "0.")
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch >= "1" && ch <= "9") return [i, i + 1];
  }
  // Fallback for "0" or "0.0"
  const idx = s.search(/[0-9]/);
  return idx >= 0 ? [idx, idx + 1] : [0, s.length];
}
