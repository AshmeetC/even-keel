// POSTER SCREEN HEAD: the shared top of a screen. One enormous title, one lede, and optionally the screen's one number
// in a block of heat color. Every value passed in must already be true (read from the data or computed with js/sb).
import { h } from "./dom.js";

/**
 * screenHead({
 *   title: "Breathe",                         // one or two words set at poster scale; longer titles get the .is-long size
 *   lede: "A pacer that checks you followed.", // one sentence, sentence case
 *   kicker: "Tested on 23 people",            // optional short mono line (a fact, not a label)
 *   stat: { value: "4", unit: "of 6", label: "windows you followed last time", tone: "blue" | "pink" | "red" | "orange" | "yellow" | "ink" },   // optional
 * }) -> <header class="screen__head screen__head--poster">   (the h1 has tabindex -1 so the router can focus it)
 */
export function screenHead({ title, lede, kicker, stat } = {}) {
  const long = String(title).length > 9;
  return h("header", { class: "screen__head screen__head--poster" },
    h("h1", { tabindex: "-1", class: long ? "is-long" : null }, title),
    kicker && h("p", { class: "screen__kicker" }, kicker),
    h("div", { class: "screen__side" },
      stat && h("div", { class: "screen__stat", dataset: { tone: stat.tone || "yellow" } },
        h("span", { class: "num" }, stat.value, stat.unit && h("span", { class: "unit" }, stat.unit)),
        stat.label && h("p", {}, stat.label)),
      lede && h("p", { class: "screen__lede" }, lede)));
}
