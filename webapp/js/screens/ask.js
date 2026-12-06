// ASK THE RECEIPTS: type a question about the wearer's data, get the answer printed as a till receipt.
// A language model on this laptop writes the words (webapp/ask_backend.py, POST api/ask); plain code then checks that every
// figure is in the source the line cites, that every cited source exists, and that no forbidden word or claim is present.
// A line that fails is never printed: it reads "WITHHELD" and the receipt is stamped to match. No answer is written here.
// Without the server (the public site) only the six answers in data/ask_cache.json are offered, each PRINTED EARLIER.
// While a visitor's own band is showing (js/visitor), nothing that rests on the demo wearer's readings is offered: no live
// model (it reads the laptop's band) and no saved answer marked personal.
// URL: #/ask?q=<question> (prints it, live when the server answers, else the cached copy)  &cached=1 (force the cached copy)
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { openReceipt, findReceipt } from "../ui/receipt.js";
import { PUBLIC } from "../ui/publicmode.js";

const VERDICT = {
  ANSWERED: { grade: "held", label: "Answered", why: "Every line printed traced to its source." },
  PARTLY: { grade: "weak", label: "Partly", why: "Some of the question is outside what the evidence supports, or a line was withheld." },
  REFUSED: { grade: "stopped", label: "Refused", why: "The band and the evidence cannot answer this. The receipt shows why." },
  WITHHELD: { grade: "stopped", label: "Withheld", why: "No line survived the check, so nothing was printed." },
  "NOT PRINTED": { grade: "none", label: "Not printed", why: "The model did not answer in time or in the agreed form." },
};
const LLM_LINE = "A language model wrote these words. Code checked every figure against the cited source before printing.";
const at = u => new URL(u, new URL("../../", import.meta.url)).href;

async function probe(visitor) {
  if (PUBLIC.on || !PUBLIC.askApi || visitor) return null;   // the public site has no server: never ask it (no 404 in the console)
  try {
    const r = await fetch(at("api/ask"), { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"probe":true}', cache: "no-store" });
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.ok && j.ask ? j : null;
  } catch { return null; }
}
async function loadCache(visitor) {
  try {
    const r = await fetch(at("data/ask_cache.json"), { cache: "no-store" });
    const j = r.ok ? await r.json() : null;
    // the guest copy carries no one's readings, and a visitor's band is not the demo wearer's: an answer that rests on
    // the demo wearer's own state is left out
    if (j && (PUBLIC.guest || visitor)) j.answers = (j.answers || []).filter(a => a.personal === false);
    return j;
  } catch { return null; }
}
const norm = q => String(q || "").trim().toLowerCase().replace(/[?.!\s]+$/, "");

export default {
  title: "Ask",
  css: "css/screens/ask.css",
  render(root, ctx) {
    let alive = true, live = null, cache = null, ticker = 0, busy = false;
    root.classList.add("ak");

    const input = h("textarea", { class: "ak-q__input", id: "ak-q", rows: 2, maxlength: 300, placeholder: "Ask about your nights, your heart or what the band can tell you", "aria-describedby": "ak-mode" });
    const go = h("button", { class: "btn ak-q__go", type: "submit" }, "Print");
    const mode = h("p", { class: "ak-mode", id: "ak-mode", "aria-live": "polite" }, "Looking for the model on this laptop.");
    const chips = h("ul", { class: "ak-chips", "aria-label": "Suggested questions" });
    const out = h("div", { class: "ak-out" });
    const said = h("p", { class: "sr-only", role: "status", "aria-live": "polite" });   // one short line per answer, not a ticking clock
    const form = h("form", { class: "ak-q", onsubmit: e => { e.preventDefault(); run(input.value); } },
      h("label", { class: "ak-q__label", for: "ak-q" }, "Your question"), h("div", { class: "ak-q__row" }, input, go), mode);
    input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });

    root.append(
      h("header", { class: "screen__head screen__head--poster ak-head" },
        h("h1", { tabindex: "-1" }, "Ask"),
        h("p", { class: "screen__kicker" }, "Every figure checked"),
        h("div", { class: "screen__side" },
          h("p", { class: "screen__lede" }, "Every health app has a chatbot now. This one cannot print a number it cannot trace. Each figure must match a signed evidence card or your own readings, or the line is withheld."))),
      h("section", { class: "section ak-ask" }, form, chips),
      h("section", { class: "section ak-paper" }, said, out));

    const chipList = qs => chips.replaceChildren(...qs.map(q => h("li", {}, h("button", { class: "ak-chip", type: "button", onclick: () => { if (busy) return; input.value = q; run(q); } }, q))));

    function printing(q) {
      const t0 = performance.now(), sec = h("span", { class: "ak-printing__s" }, "0 s");
      clearInterval(ticker);
      ticker = setInterval(() => { sec.textContent = `${Math.round((performance.now() - t0) / 1000)} s`; }, 250);
      const box = h("div", { class: "ak-printing" },
        h("div", { class: "ak-printing__run", "aria-hidden": "true" }, h("i")),
        h("p", {}, h("b", {}, "Printing. "), "The model is writing; then code checks each figure. ", sec),
        h("p", { class: "ak-printing__q" }, `"${q}"`));
      out.replaceChildren(box);
      said.textContent = "Printing the answer. Code checks each figure before it prints.";
      reveal(box);       // on a phone the chips push it below the fold: without this a tap seems to do nothing
    }
    const reveal = el => el.scrollIntoView({ block: "nearest", behavior: ctx.motion?.reduced ? "auto" : "smooth" });

    async function run(q) {
      q = String(q || "").trim();
      if (!q || busy) return;
      ctx.setQuery({ q });
      const cached = cache && (cache.answers || []).find(a => norm(a.question) === norm(q));
      if (!live || ctx.query.cached === "1") {
        if (cached) return show(cached, { earlier: true });
        out.replaceChildren(h("div", { class: "empty ak-empty" }, h("h2", {}, "Not printed."),
          h("p", {}, "Only the answers printed earlier are offered here, and this question is not one of them. The app never writes an answer itself.")));
        reveal(out.firstChild);
        return;
      }
      busy = true; go.disabled = true; chips.setAttribute("aria-busy", "true"); chips.querySelectorAll("button").forEach(b => { b.disabled = true; }); printing(q);
      let r;
      try {
        const res = await fetch(at("api/ask"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: q }), cache: "no-store" });
        r = await res.json().catch(() => ({ ok: false, error: `The laptop answered ${res.status} and nothing was printed.` }));
      } catch { r = { ok: false, error: "Could not reach the laptop's server, so nothing was printed." }; }
      clearInterval(ticker); busy = false; go.disabled = false; chips.removeAttribute("aria-busy"); chips.querySelectorAll("button").forEach(b => { b.disabled = false; });
      if (!alive) return;
      show({ question: q, ...r }, { earlier: false });
    }

    function cite(id, src, n) {
      const s = (src || {})[id] || { title: id };
      const label = h("span", { class: "ak-cite__t" }, s.title || id);
      const no = h("span", { class: "ak-cite__n" }, `[${n}]`);
      if (s.receipt && findReceipt(s.receipt)) return h("button", { class: "ak-cite", type: "button", dataset: { kind: s.kind }, onclick: () => openReceipt(s.receipt), "aria-label": `Open the receipt: ${s.title}` }, no, label);
      return h("a", { class: "ak-cite", href: s.link || "#/lab", dataset: { kind: s.kind } }, no, label);
    }

    function show(r, { earlier }) {
      const v = VERDICT[r.verdict] || VERDICT["NOT PRINTED"];
      const src = r.sources || {}, order = [];
      const num = id => { if (!order.includes(id)) order.push(id); return order.indexOf(id) + 1; };
      const when = r.at_ms ? fmt.stamp(r.at_ms) : r.at_local || "time not recorded";
      const cut = () => h("hr", { class: "receipt__cut" });
      const figs = l => (l.figures || []).map(f => f.figure);
      const lines = (r.lines || []).map(l => l.ok
        ? h("li", { class: "ak-line" }, h("p", { class: "ak-line__t" }, l.text),
            figs(l).length ? h("p", { class: "ak-line__chk" }, `Traced: ${figs(l).join(", ")}`) : h("p", { class: "ak-line__chk ak-line__chk--none" }, "No figures in this line"),
            h("p", { class: "ak-line__src" }, l.cites.map(id => cite(id, src, num(id)))))
        : h("li", { class: "ak-line ak-line--held" }, h("p", { class: "ak-line__t" }, l.withheld || "WITHHELD"),
            h("p", { class: "ak-line__chk" }, `Check failed: ${l.reason || "not traced"}. The model's words for this line are not shown.`)));
      const printed = (r.lines || []).filter(l => l.ok).length, held = (r.lines || []).length - printed;
      const rows = r.ok ? [["Lines printed", String(printed)], ["Lines withheld", String(held)], ["Figures checked", String(r.checked_figures ?? 0)],
        ["Rests on your own readings", r.personal ? "yes" : "no"], ["Model", r.model || "not recorded"], ["Took", r.seconds !== undefined ? `${fmt.num(r.seconds, 1)} s` : "not recorded"]] : [];
      const el = h("article", { class: "receipt ak-receipt", dataset: { verdict: r.verdict || "NOT PRINTED", earlier: earlier ? "1" : "0" } },
        h("header", { class: "receipt__grab ak-receipt__top" },
          h("span", { class: "receipt__brand" }, "Even Keel"),
          earlier ? h("span", { class: "chip chip--sim" }, "Printed earlier") : h("span", { class: "ak-fresh" }, "Printed now")),
        h("div", { class: "receipt__roll ak-receipt__roll", role: "document", "aria-label": `Answer to: ${r.question}` },
          h("div", { class: "receipt__print" },
            h("div", { class: "receipt__head ak-receipt__head" },
              h("h2", {}, r.question),
              h("span", { class: "stamp ak-verdict", dataset: { grade: v.grade } }, v.label),
              h("p", { class: "receipt__meta" }, earlier ? `Printed earlier: ${when}. Not a fresh answer.` : `Printed ${when}`, h("br"), v.why)),
            cut(),
            r.ok ? h("ol", { class: "ak-lines" }, lines)
              : h("section", {}, h("h3", {}, "Nothing printed"), h("p", {}, r.error || "The answer did not arrive."), h("p", { class: "who" }, "This app never writes an answer itself. Ask again in a moment.")),
            r.ok && r.needed && r.verdict !== "WITHHELD" ? [cut(), h("section", {}, h("h3", {}, "To answer this properly"), h("p", {}, r.needed))] : null,
            rows.length ? [cut(), h("dl", { class: "ak-tally" }, rows.map(([k, x]) => h("div", { class: "receipt__row" }, h("span", {}, k), h("span", {}, x))))] : null,
            cut(),
            h("p", { class: "ak-llm" }, LLM_LINE),
            h("div", { class: "receipt__barcode", "aria-hidden": "true" }),
            h("p", { class: "receipt__foot" }, "This band is a wellness device, not a medical one. These checks can point to moments worth a second look. They never diagnose."))));
      out.replaceChildren(el);
      said.textContent = r.ok ? `Answer printed. ${v.label}. ${fmt.plural(printed, "line")} printed, ${held} withheld.` : "Nothing printed. " + (r.error || "The answer did not arrive.");
      reveal(el);
    }

    (async () => {
      const visitor = !!ctx.state?.meta?.visitor;
      [live, cache] = await Promise.all([probe(visitor), loadCache(visitor)]);
      if (!alive) return;
      const qs = (cache?.answers || []).map(a => a.question);
      const forced = ctx.query.cached === "1";
      if (live && live.ready && !forced) {
        mode.textContent = `Live: ${live.model} on this laptop answers in a few seconds. Each answer is checked before it prints.`;
        chipList(qs.length ? qs : ["Do I have sleep apnea?", "Am I stressed?", "Did the breathing check work?", "How did I sleep last night?"]);
      } else {
        live = null;
        input.disabled = true; go.disabled = true;
        input.placeholder = forced ? "Showing answers printed earlier" : visitor ? "New questions read the demo wearer's band, so they are off while yours is showing" : "Typing a new question needs the laptop's server";
        const made = Date.parse(String(cache?.made_local).replace(" ", "T"));
        const these = qs.length === 1 ? "This answer" : `These ${fmt.plural(qs.length, "answer")}`;
        mode.textContent = !cache ? "No model on this copy, and no answers printed earlier."
          : !qs.length ? "No answer printed earlier fits this band. Every saved answer rests on the demo wearer's readings."
          : `${forced ? "Showing only answers printed earlier, as the public site does." : visitor ? "Your band is showing, so only answers about the evidence are offered." : "No model on this copy."} ${these} went through the same check on ${Number.isNaN(made) ? cache.made_local : fmt.stamp(made)}. ${qs.length === 1 ? "It is not fresh." : "None of them is fresh."}${PUBLIC.guest && !visitor ? " Answers that rest on the wearer's own readings are left out of this copy." : visitor ? " Answers that rest on the demo wearer's readings are left out." : ""}`;
        chipList(qs);
      }
      if (ctx.query.q) { input.value = ctx.query.q; run(ctx.query.q); }
    })();

    return () => { alive = false; clearInterval(ticker); };
  },
};
