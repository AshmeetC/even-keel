// Motion helpers. Everything checks reduced motion first; under it, things simply appear.
const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
let forced = null;      // "reduce" | "full" | null, set from the URL (?motion=reduce) by app.js
let frozen = false;     // true when the browser is not producing frames (a screenshot tool, a hidden tab): show the settled state
const settlers = new Set();

export const motion = {
  get reduced() { return frozen || (forced ? forced === "reduce" : mq.matches); },
  get frozen() { return frozen; },
  force(v) { forced = v === "reduce" || v === "full" ? v : null; sync(); },
  onChange(cb) { mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
  /** fn runs once if motion turns out to be impossible, so anything waiting on a frame can jump to its end. Returns an unsubscribe. */
  onSettle(fn) { if (frozen) { fn(); return () => {}; } settlers.add(fn); return () => settlers.delete(fn); },
  /** Hold every animation on the page at t milliseconds into its run: #/?t=1200 shows the entrance mid-way (for screenshots and review). */
  freezeAt(t) { for (const a of document.getAnimations()) { try { a.pause(); a.currentTime = t; } catch { /* not seekable */ } } },
};
function sync() { document.documentElement.dataset.motion = motion.reduced ? "reduce" : "full"; }
mq.addEventListener("change", sync);
sync();

// Proof of life: entrances start hidden, so they are only left running while frames are really being drawn.
// For the first six seconds, any half second with almost no frames (a headless capture, a background tab) means:
// finish everything now and behave as reduced motion from then on.
let frames = 0, seen = 0, checks = 0, counting = true;
requestAnimationFrame(function count() { frames++; if (counting) requestAnimationFrame(count); });
// #/?fps=1 writes the frames drawn in the first three seconds to <html data-fps>, to compare the cost of an entrance before and after a change.
if (/[?&]fps=1/.test(location.hash)) setTimeout(() => { document.documentElement.dataset.fps = String(frames); }, 3000);
const watch = setInterval(() => {
  const alive = frames - seen >= 3; seen = frames;
  if (++checks > 12 || motion.reduced || /[?&]t=\d/.test(location.hash)) { counting = false; return clearInterval(watch); }
  if (alive) return;
  counting = false; clearInterval(watch);
  frozen = true; sync();
  for (const fn of [...settlers]) { try { fn(); } catch (err) { console.error(err); } }
  settlers.clear();
  for (const a of document.getAnimations()) { try { a.finish(); } catch { /* endless loops are switched off by html[data-motion="reduce"] rules in the CSS */ } }
}, 500);
// A tab that opened behind the slides latches "frozen" above. When it comes to the front, motion comes back for the next
// screen (what is already on screen stays settled). A headless capture never fires this, so its pictures stay settled.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && frozen && forced !== "reduce" && !mq.matches) { frozen = false; sync(); }
});

/** WAAPI wrapper: animate(el, keyframes, {duration, delay, easing}) -> Animation | null (null under reduced motion). */
export function animate(el, keyframes, opts = {}) {
  if (motion.reduced || !el.animate) return null;
  return el.animate(keyframes, { duration: 300, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "backwards", ...opts });
}

/** Typewriter: prints `text` into el one character at a time. Returns {done: Promise, cancel()}. Screen readers get the full text at once. */
export function typewriter(el, text, { cps = 46, delay = 0 } = {}) {
  el.setAttribute("aria-label", text);
  if (motion.reduced) { el.textContent = text; return { done: Promise.resolve(), cancel() {} }; }
  let raf = 0, cancelled = false, t0 = 0;
  el.textContent = "";
  const unsettle = motion.onSettle(() => { cancelled = true; cancelAnimationFrame(raf); el.textContent = text; });
  const done = new Promise(resolve => {
    const tick = now => {
      if (cancelled) return resolve();
      if (!t0) t0 = now + delay;
      const n = Math.max(0, Math.min(text.length, Math.floor(((now - t0) / 1000) * cps)));
      if (el.textContent.length !== n) el.textContent = text.slice(0, n);
      if (n >= text.length) return resolve();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  });
  return { done, cancel() { unsettle(); cancelled = true; cancelAnimationFrame(raf); el.textContent = text; } };
}

/** Line draw / print wipe: reveals el left to right (or top to bottom) with a clip-path. */
export function wipe(el, { duration = 900, delay = 0, axis = "x", easing = "cubic-bezier(0.77, 0, 0.175, 1)" } = {}) {
  const from = axis === "x" ? "inset(0 100% 0 0)" : "inset(0 0 100% 0)";
  return animate(el, [{ clipPath: from }, { clipPath: "inset(0 0 0 0)" }], { duration, delay, easing });
}
