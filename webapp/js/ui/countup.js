// Count-up number. Tabular digits (class .num) keep the width steady while it runs.
// The element must already hold its real value: the count only ever writes from inside a running frame,
// so a page whose animation never starts still shows the truth.
import { motion, run } from "./motion.js";

/** countUp(el, 46.8, {from: 0, duration: 900, decimals: 1, delay: 0, format}) -> {cancel()} */
export function countUp(el, to, { from = 0, duration = 900, decimals = 0, delay = 0, format } = {}) {
  const show = v => { const t = format ? format(v) : v.toFixed(decimals); if (el.textContent !== t) el.textContent = t; };
  show(to);
  if (motion.reduced || duration <= 0) return { cancel() {} };
  const stop = run(ms => {
    if (ms === Infinity) return show(to);
    if (ms < delay) return;
    const p = Math.min(1, (ms - delay) / duration), e = 1 - Math.pow(1 - p, 4);
    show(from + (to - from) * e);
  }, delay + duration);
  return { cancel() { stop(); show(to); } };
}
