// Count-up number. The element must already hold its real value: this only plays a short run-up to it once frames are flowing,
// so a page that never animates (a screenshot, a slow projector, reduced motion) still shows the true number.
import { motion } from "./motion.js";

/** countUp(el, 46.8, {from: 0.6 * value, duration: 700, decimals: 1, delay: 0, format}) -> {cancel()} */
export function countUp(el, to, { from, duration = 700, decimals = 0, delay = 0, format } = {}) {
  const show = v => { el.textContent = format ? format(v) : v.toFixed(decimals); };
  show(to);
  if (motion.reduced || duration <= 0) return { cancel() {} };
  const start = from === undefined ? to * 0.6 : from;
  let raf = 0, t0 = 0;
  const tick = now => {
    if (!t0) t0 = now + delay;
    if (now >= t0) { const p = Math.min(1, (now - t0) / duration), e = 1 - Math.pow(1 - p, 4); show(start + (to - start) * e); if (p >= 1) return show(to); }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return { cancel() { cancelAnimationFrame(raf); show(to); } };
}
