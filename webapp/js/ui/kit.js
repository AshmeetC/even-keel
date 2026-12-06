// KIT (#/kit): the shared patterns on one page, built from real data, so they can be pictured without waiting for a screen.
// Not in the navigation. #/kit?navtest=6 also shows the navigation with six destinations.
import { h } from "./dom.js";
import { fmt } from "./format.js";
import { screenHead } from "./screenhead.js";
import { syncPanel } from "./syncpanel.js";
import { receiptTab } from "./receipt.js";
import { store, sessionLog } from "./store.js";

export default {
  title: "Kit",
  render(root, ctx) {
    const p = ctx.program, c = ctx.state.meta.counts, panel = syncPanel(ctx), use = store.usage();
    root.append(
      screenHead({ title: "Lab", kicker: `${fmt.int(p.sealed_validation_runs)} sealed validation runs`, lede: "Everything we tested, including what failed. Every result opens to its receipt.",
        stat: { value: fmt.int(p.candidates), label: "competing methods, each frozen before it met the sealed data", tone: "ink" } }),
      panel.el,
      screenHead({ title: "Breathe", lede: "A pacer that checks whether your heartbeat followed it.",
        stat: { value: fmt.int(c.recordings), label: "recordings from the band on file", tone: "blue" } }),
      h("section", { class: "section" },
        h("h2", {}, "Local store"),
        h("p", { class: "section__lede" }, `${fmt.plural(sessionLog.get().length, "breathing session")} logged on this device. ${fmt.int(use.bytes)} of ${fmt.int(use.cap)} bytes used. ${store.persistent ? "Kept between visits." : "This browser refuses storage, so the log lasts for this visit only."}`),
        h("div", { class: "claim", style: "margin-top:24px" }, h("p", { class: "small" }, "A claim with its receipt tab."), receiptTab("pacer"))));
    return () => panel.destroy();
  },
};
