// Sheet: a modal <dialog> that rises from the bottom edge (where a printer feeds paper) and can be dragged back down.
// Track phase is 1:1 with the pointer; release continues from the live position. Escape, scrim tap and close() all animate out.
import { h } from "./dom.js";

let current = null;

/** openSheet(content, {label, onClose}) -> {close(), el}. Put data-sheet-grab on the part of content that drags, data-sheet-close on close buttons. */
export function openSheet(content, { label = "Details", onClose } = {}) {
  if (current) current.close(true);
  const scrim = h("div", { class: "sheet__scrim" });
  const feed = h("div", { class: "sheet__feed" }, content);
  const dlg = h("dialog", { class: "sheet", "aria-label": label }, scrim, feed);
  document.body.append(dlg);
  let closed = false;

  function close(instant = false) {
    if (closed) return;
    closed = true;
    const finish = () => { if (dlg.open) dlg.close(); dlg.remove(); if (current === api) current = null; if (onClose) onClose(); };
    if (instant) return finish();
    dlg.classList.add("is-closing");
    dlg.classList.remove("is-open", "is-dragging", "is-settled");
    feed.style.transform = ""; scrim.style.opacity = "";
    let done = false;
    const end = () => { if (!done) { done = true; finish(); } };
    feed.addEventListener("transitionend", e => { if (e.target === feed) end(); });
    setTimeout(end, 380);
  }

  dlg.addEventListener("cancel", e => { e.preventDefault(); close(); });
  scrim.addEventListener("click", () => close());
  dlg.addEventListener("click", e => { if (e.target.closest("[data-sheet-close]")) close(); else if (e.target === feed) close(); });

  // Drag to dismiss
  let drag = null;
  const grab = content.querySelector("[data-sheet-grab]") || content;
  grab.addEventListener("pointerdown", e => {
    if (drag || e.button > 0 || e.target.closest("button, a, input")) return;
    drag = { id: e.pointerId, y0: e.clientY, dy: 0, hist: [[e.timeStamp, e.clientY]], height: content.getBoundingClientRect().height };
    grab.setPointerCapture(e.pointerId);
    dlg.classList.remove("is-settled");
  });
  grab.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const raw = e.clientY - drag.y0;
    if (!dlg.classList.contains("is-dragging")) { if (Math.abs(raw) < 6) return; dlg.classList.add("is-dragging"); }
    drag.dy = raw > 0 ? raw : -(Math.abs(raw) * drag.height * 0.25) / (drag.height + 0.25 * Math.abs(raw));   // rubber-band upward
    feed.style.transform = `translateY(${drag.dy.toFixed(1)}px)`;
    scrim.style.opacity = String(Math.max(0, 1 - Math.max(0, drag.dy) / drag.height));
    drag.hist.push([e.timeStamp, e.clientY]);
    if (drag.hist.length > 6) drag.hist.shift();
  });
  const release = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const [t0, y0] = drag.hist[0], [t1, y1] = drag.hist[drag.hist.length - 1];
    const v = t1 > t0 ? (y1 - y0) / (t1 - t0) : 0;       // px per ms, positive = downward
    const far = drag.dy > drag.height * 0.33, flick = v > 0.45 && drag.dy > 12;
    drag = null;
    if (!dlg.classList.contains("is-dragging")) return;
    void feed.offsetHeight;                                // commit the live position before retargeting
    if (far || flick) close();
    else { dlg.classList.remove("is-dragging"); feed.style.transform = ""; scrim.style.opacity = ""; }
  };
  grab.addEventListener("pointerup", release);
  grab.addEventListener("pointercancel", release);

  dlg.showModal();
  requestAnimationFrame(() => requestAnimationFrame(() => dlg.classList.add("is-open")));
  setTimeout(() => { if (!closed) dlg.classList.add("is-open"); }, 80);
  setTimeout(() => { if (!closed) dlg.classList.add("is-settled"); }, 1600);     // entrance over: the final state no longer depends on frames
  const api = { close: () => close(), el: dlg };
  current = api;
  return api;
}
