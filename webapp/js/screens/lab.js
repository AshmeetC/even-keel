// LAB (placeholder). The builder of this screen replaces the file; keep the default export shape.
import { h, s } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { receiptEntries, receiptTab } from "../ui/receipt.js";

export default {
  title: "Lab",
  render(root, ctx) {
    const p = ctx.program, all = receiptEntries();
    root.append(
      h("header", { class: "screen__head" },
        h("h1", { tabindex: "-1" }, "What we tested"),
        h("p", {}, `${fmt.int(p.candidates)} competing methods, ${fmt.int(p.sealed_validation_runs)} sealed validation runs, ${fmt.int(p.one_time_final_runs)} one-time final tests. Every result has a receipt, including the ones that failed.`)),
      h("div", { class: "empty" },
        s("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" }),
        h("h2", {}, "This screen is being built"),
        h("p", {}, "Until then, every receipt the data can print:"),
        h("ul", { style: "display:grid;gap:14px" }, all.map(e => h("li", { class: "claim" }, h("span", {}, e.name), receiptTab(e.key))))));
    root.querySelector("svg").innerHTML = '<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>';
  },
};
