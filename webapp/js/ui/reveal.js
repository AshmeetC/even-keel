// Reveal on entering view: adds .is-in once. The CSS of each component decides what that means.
import { motion } from "./motion.js";

/** reveal(el, {threshold: 0.35, onIn}) -> stop(). Under reduced motion (or when no frames are drawn) it fires immediately. */
export function reveal(el, { threshold = 0.35, onIn } = {}) {
  let done = false;
  const fire = () => { if (done) return; done = true; el.classList.add("is-in"); if (onIn) onIn(el); };
  if (motion.reduced || !("IntersectionObserver" in window)) { fire(); return () => {}; }
  const io = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { io.disconnect(); fire(); }
  }, { threshold, rootMargin: "0px 0px -6% 0px" });
  io.observe(el);
  const unsettle = motion.onSettle(() => { io.disconnect(); fire(); });      // no frames are being drawn: show it now
  return () => { io.disconnect(); unsettle(); };
}
