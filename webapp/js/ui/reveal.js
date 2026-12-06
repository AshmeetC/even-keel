// Reveal on entering view: adds .is-in once. The CSS of each component decides what that means.
import { motion } from "./motion.js";

/** reveal(el, {threshold: 0.35, onIn, settle: 1600}) -> stop(). Under reduced motion it fires immediately.
 *  `settle` ms after .is-in it adds .is-settled, which switches the entrance off so the final state is guaranteed. */
export function reveal(el, { threshold = 0.35, onIn, settle = 1600 } = {}) {
  const fire = () => { el.classList.add("is-in"); if (onIn) onIn(el); setTimeout(() => el.classList.add("is-settled"), settle); };
  if (motion.reduced || !("IntersectionObserver" in window)) { fire(); return () => {}; }
  const io = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { io.disconnect(); fire(); }
  }, { threshold, rootMargin: "0px 0px -6% 0px" });
  io.observe(el);
  return () => io.disconnect();
}
