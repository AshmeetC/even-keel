// BREATHE (placeholder). The builder of this screen replaces the file; keep the default export shape.
import { h, s } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { receiptTab } from "../ui/receipt.js";

export default {
  title: "Breathe",
  // css: "css/screens/breathe.css",   // optional: loaded once, before render
  render(root, ctx) {
    const n = (ctx.state.recordings || []).length, t = ctx.state.thresholds;
    root.append(
      h("header", { class: "screen__head" },
        h("h1", { tabindex: "-1" }, "A breathing pacer that checks you are following"),
        h("p", {}, `It listens to heartbeat timing alone. A session is ${t.pacer_windows} windows of ${t.pacer_window_s} seconds, and at least ${t.pacer_min_pass} have to pass.`)),
      h("div", { class: "empty" },
        s("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }),
        h("h2", {}, "This screen is being built"),
        h("p", {}, `${fmt.plural(n, "band recording")} loaded and ready to replay. None was a paced session, so each should come out as not following.`),
        h("div", { class: "claim" }, receiptTab("pacer"))));
    root.querySelector("svg").innerHTML = '<circle cx="12" cy="12" r="2.5"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="9.5"/>';
  },
};
