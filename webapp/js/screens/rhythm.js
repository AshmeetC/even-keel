// RHYTHM (placeholder). The builder of this screen replaces the file; keep the default export shape.
import { h, s } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { receiptTab } from "../ui/receipt.js";

export default {
  title: "Rhythm",
  render(root, ctx) {
    const c = ctx.state.meta.counts, t = ctx.state.thresholds;
    root.append(
      h("header", { class: "screen__head" },
        h("h1", { tabindex: "-1" }, "Irregular rhythm: nothing that needs a second look"),
        h("p", {}, `${fmt.plural(c.rhythm_flags, "reading")} of ${fmt.int(c.readings)} crossed a line drawn so that ${t.rhythm_budget} from people the model never saw would cross it. One reading alone is never shown as an alert.`)),
      h("div", { class: "empty" },
        s("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }),
        h("h2", {}, "This screen is being built"),
        h("p", {}, "Every reading against the threshold, and beat-to-beat pictures of a typical reading and the highest-scoring ones."),
        h("div", { class: "claim" }, receiptTab("rhythm"))));
    root.querySelector("svg").innerHTML = '<path d="M2.5 12h4l2-6 3.5 12 2.5-8 1.5 2h5.5"/>';
  },
};
