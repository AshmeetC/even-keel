// NOW, for a connected band: the night card read back from the visitor's own nights, then one plain note.
// The rest of Now (the heart-rate land, the breathing history, the 45-second readings) is built from the raw export.
import { h } from "../ui/dom.js";
import { nightCard } from "../screens/now/nightcard.js";

export default {
  title: "Now",
  css: "css/screens/now.css",
  render(root, ctx) {
    const off = [];
    root.classList.add("now");
    const card = nightCard(ctx, off);
    root.append(card || h("header", { class: "screen__head" }, h("h1", { tabindex: "-1" }, "No night to read yet")),
      h("div", { class: "vraw__panel vnow__note" },
        h("h2", {}, "The rest of Now needs the raw export"),
        h("p", {}, "The heart-rate map, the breathing history and the 45-second readings are built from beat-to-beat intervals, which Sensor Bio's API does not send. See Your band to score a raw export in this browser."),
        h("p", {}, h("a", { class: "btn", href: "#/nights?section=last" }, "Your nights"), " ", h("a", { class: "btn btn--quiet", href: "#/band" }, "Your band"))));
    return () => off.forEach(fn => fn());
  },
};
