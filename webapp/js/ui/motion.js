// Motion helpers. Everything checks reduced motion first; under it, things simply appear.
const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
let forced = null;      // "reduce" | "full" | null, set from the URL (?motion=reduce) by app.js

export const motion = {
  get reduced() { return forced ? forced === "reduce" : mq.matches; },
  force(v) { forced = v === "reduce" || v === "full" ? v : null; sync(); },
  onChange(cb) { mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
};
function sync() { document.documentElement.dataset.motion = motion.reduced ? "reduce" : "full"; }
mq.addEventListener("change", sync);
sync();

/**
 * run(fn, totalMs) -> cancel(). Calls fn(elapsedMs) once a frame, then fn(Infinity) exactly once at the end.
 * A timer backs up requestAnimationFrame, so the last frame always lands even where frames are throttled
 * (a hidden tab, a projector mirror, a headless screenshot). Use it for every hand-written animation.
 */
export function run(fn, total) {
  let raf = 0, done = false, last = performance.now();
  const t0 = last;
  const finish = () => { if (done) return; done = true; cancelAnimationFrame(raf); clearInterval(iv); clearTimeout(to); fn(Infinity); };
  const step = () => {
    if (done) return;
    last = performance.now();
    const e = last - t0;
    if (e >= total) return finish();
    fn(e);
    raf = requestAnimationFrame(step);
  };
  const iv = setInterval(() => { if (!done && performance.now() - last > 90) { cancelAnimationFrame(raf); step(); } }, 45);
  const to = setTimeout(finish, total + 80);
  raf = requestAnimationFrame(step);
  return () => { if (done) return; done = true; cancelAnimationFrame(raf); clearInterval(iv); clearTimeout(to); };
}

/** WAAPI wrapper: animate(el, keyframes, {duration, delay, easing}) -> Animation | null (null under reduced motion). */
export function animate(el, keyframes, opts = {}) {
  if (motion.reduced || !el.animate) return null;
  const o = { duration: 300, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "backwards", ...opts };
  const a = el.animate(keyframes, o);
  setTimeout(() => { try { a.finish(); } catch { /* already gone */ } }, (o.delay || 0) + o.duration + 80);   // lands on the final state even where frames are starved
  return a;
}

/** Typewriter: prints `text` into el one character at a time. Returns {done: Promise, cancel()}. Screen readers get the full text at once. */
export function typewriter(el, text, { cps = 46, delay = 0 } = {}) {
  el.setAttribute("aria-label", text);
  if (motion.reduced) { el.textContent = text; return { done: Promise.resolve(), cancel() {} }; }
  el.textContent = "";
  let stop = () => {};
  const done = new Promise(resolve => {
    stop = run(ms => {
      const n = ms === Infinity ? text.length : Math.max(0, Math.min(text.length, Math.floor(((ms - delay) / 1000) * cps)));
      if (el.textContent.length !== n) el.textContent = text.slice(0, n);
      if (ms === Infinity) resolve();
    }, delay + (text.length / cps) * 1000);
  });
  return { done, cancel() { stop(); el.textContent = text; } };
}

/** Line draw / print wipe: reveals el left to right (or top to bottom) with a clip-path. */
export function wipe(el, { duration = 900, delay = 0, axis = "x", easing = "cubic-bezier(0.77, 0, 0.175, 1)" } = {}) {
  const from = axis === "x" ? "inset(0 100% 0 0)" : "inset(0 0 100% 0)";
  return animate(el, [{ clipPath: from }, { clipPath: "inset(0 0 0 0)" }], { duration, delay, easing });
}
