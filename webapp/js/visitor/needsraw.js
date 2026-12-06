// A screen built from the raw export, opened while a connected band is showing: one plain panel instead.
import { h } from "../ui/dom.js";

export default {
  title: "Needs the raw export",
  css: "css/screens/connect.css",
  render(root) {
    root.append(h("header", { class: "screen__head" }, h("h1", { tabindex: "-1" }, "Needs the raw export")),
      h("section", { class: "section" },
        h("div", { class: "vraw__panel" },
          h("h2", {}, "This screen needs the raw export"),
          h("p", {}, "It is built from beat-to-beat intervals, which Sensor Bio's API does not send. See Your band: a raw export from the Sensor Bio dashboard is scored there, in this browser."),
          h("p", {}, h("a", { class: "btn", href: "#/band" }, "Your band"), " ", h("a", { class: "btn btn--quiet", href: "#/nights?section=last" }, "Your nights")))));
  },
};
