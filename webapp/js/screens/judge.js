// JUDGE: the page a judge holds during the pitch, opened from a QR code on their own phone (#/judge). About 20 seconds
// of scrolling: what Alea is, every signed card checked on this phone, then three receipts (one HELD UP, one WEAK,
// one STOPPED) with a VERIFY button that runs the Ed25519 check here, and a "change one digit" button that edits the
// card in this phone's memory and checks it again, so the signature fails and the slip is stamped VOID.
//
// Nothing is typed in: the slips read their number, range and head count from the signed cards (data/cards.json), the
// grade and its sentence from js/ui/grades.js, the full receipt from js/ui/receipt.js, the stamps from js/ui/cardcheck.js.
// The edit only changes a copy in this page's memory; the files are never touched and the next tap puts it back.
// Works without the wearer's readings (the guest copy): the pinned key id then comes from the build's marker.
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { motion } from "../ui/motion.js";
import { gradeFor, stamp } from "../ui/grades.js";
import { findReceipt, openReceipt, plainMetric, sayEvidence } from "../ui/receipt.js";
import { loadCardCheck, cardCheckReport, cardsFor, stampFor } from "../ui/cardcheck.js";
import { verify_card, canonical } from "../sb/cards.js";
import { PUBLIC } from "../ui/publicmode.js";

const KEY_URL = new URL("../../data/cards_public_key.json", import.meta.url);
// which card and which number each slip prints (the number is the receipt's own first result unless named).
// The STOPPED slip is the night breathing-events screen: the feature the pitch says we came to build (0.58 against a 0.65 rule),
// printed at two decimals as the Lab and the pitch say it. "label" replaces the card's raw metric name with the Lab's wording.
const SLIPS = [
  { key: "pacer", split: "final", digits: 3 },
  { key: "rhythm", split: "final", digits: 3 },
  { key: "neg-night-breathing", split: "dev", metric: "night_auroc", digits: 2, label: "people with a high breathing-events index told from a low one (0.5 is a coin flip)" },
];
const SPLIT_WORD = { final: "one-time final test", val: "sealed validation", dev: "open development data, never sealed" };
// the judge holds a phone; on a laptop the page says so instead of claiming a phone
const HERE = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches ? "phone" : "computer";
const wait = ms => new Promise(r => setTimeout(r, motion.reduced ? 0 : ms));

export default {
  title: "Check a receipt",
  css: "css/public.css",
  render(root, ctx) {
    root.classList.add("jg");
    let alive = true;
    const pin = ctx.state?.thresholds?.cards_key_id || PUBLIC.pin || null;
    const tally = h("p", { class: "jg-tally__n" }, h("span", { class: "num" }, "…"));
    const tallySay = h("p", { class: "jg-tally__say" }, `Checking every signed card on this ${HERE}.`);
    const slipsHost = h("div", { class: "jg-slips" });

    root.append(
      h("header", { class: "jg-hero" },
        h("p", { class: "jg-kicker" }, "Alea", h("span", {}, "Team 18, Hack the Waveform")),
        h("h1", { class: "jg-title", tabindex: "-1" }, h("span", {}, "The health app"), h("span", {}, "that shows"), h("span", { class: "jg-title__hot" }, "its receipts.")),
        h("p", { class: "jg-lede" }, "Alea: Latin for the die. Each evening it is cast. Alea reads the Sensor Bio band. Every claim it makes opens to a till receipt: who it was tested on, the range, the limits. The ideas that failed are printed too, stamped STOPPED."),
        h("p", { class: "jg-lede jg-lede--b" }, `Each receipt's numbers are signed with the team's key. Don't take our word for it: check one on your own ${HERE === "phone" ? "phone" : "device"}.`)),
      h("section", { class: "jg-tally", "aria-label": `Signatures checked on this ${HERE}` },
        h("div", { role: "status", "aria-live": "polite", "aria-atomic": "true" }, tally, tallySay),
        h("p", { class: "jg-tally__fine" }, pin ? `Key ${pin}, pinned. Ed25519, checked by this browser's own WebCrypto.` : "No key id is pinned, so nothing is shown as checked.")),
      h("section", { class: "jg-sec" },
        h("h2", { class: "jg-h2" }, "Three receipts.", h("br"), "One held up, one is weak, one stopped."),
        h("p", { class: "jg-sub" }, "Tap VERIFY to run the signature check here. Then change one digit and watch the card void itself."),
        slipsHost),
      h("section", { class: "jg-proves" },
        h("h2", { class: "jg-h2" }, "What a signature proves."),
        h("p", {}, "That a card's numbers are exactly what the team's key signed from the research record. It is the team's own receipt that nothing was edited after signing. It is not an outside audit, and it does not show that a result is right."),
        h("p", { class: "jg-fine" }, "A wellness tool, not a medical one. At most it flags a candidate episode worth a second look. It never diagnoses.")),
      h("nav", { class: "jg-more", "aria-label": "Into the app" },
        h("a", { class: "jg-more__a jg-more__a--yellow", href: "#/trials" }, h("b", {}, "Trials"), h("span", {}, "One habit, 14 nights, a coin each evening, then a verdict receipt")),
        h("a", { class: "jg-more__a jg-more__a--paper", href: "#/breathe" }, h("b", {}, "Breathe"), h("span", {}, "A pacer, and a check of whether the heart followed it")),
        h("a", { class: "jg-more__a jg-more__a--ink", href: "#/lab?section=cards" }, h("b", {}, "Every card"), h("span", {}, "The Lab: each signed card, checked here")),
        h("a", { class: "jg-more__a jg-more__a--red", href: "#/lab?section=failed" }, h("b", {}, "What failed"), h("span", {}, "The ideas we stopped, and why")),
        h("a", { class: "jg-more__a jg-more__a--blue", href: PUBLIC.on && PUBLIC.accounts ? "#/account" : "#/connect" }, h("b", {}, "Your own band"), h("span", {}, PUBLIC.on && PUBLIC.accounts ? "Sign in, or connect it with your Sensor Bio key" : "Connect it with your Sensor Bio key, in this browser")),
        h("a", { class: "jg-more__a jg-more__a--paper", href: "#/bench" }, h("b", {}, "More"), h("span", {}, "Every other feature, each on its own page"))));

    (async () => {
      const [chk, keyDoc] = await Promise.all([loadCardCheck(ctx.state || pin), fetch(KEY_URL, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).catch(() => null)]);
      if (!alive) return;
      const rep = chk.report;
      if (rep && rep.total) {
        tally.replaceChildren(h("span", { class: "num" }, fmt.int(rep.valid)), h("span", { class: "jg-tally__of" }, ` of ${fmt.int(rep.total)}`));
        tallySay.textContent = rep.valid === rep.total ? `signed cards check out, checked on this ${HERE} just now.` : rep.unsupported ? "This browser cannot check Ed25519 signatures, so none is shown as checked." : "signed cards check out. The rest do not match their signature.";
      } else { tally.replaceChildren(h("span", { class: "num" }, "0")); tallySay.textContent = chk.error || "The signed cards could not be read."; }
      slipsHost.replaceChildren(...SLIPS.map(cfg => slip(cfg, { pin, keyDoc })).filter(Boolean));
      // rehearsal and review pictures: #/judge?run=verify | void taps the first slip's button (n=2 or 3 picks another slip)
      const q = ctx.query || {}, target = slipsHost.children[Math.max(0, (Number(q.n) || 1) - 1)];
      if (target && (q.run === "verify" || q.run === "void")) {
        target.scrollIntoView({ block: "start", behavior: "instant" });
        target.querySelectorAll(".jg-btn")[q.run === "void" ? 1 : 0].click();
      }
    })().catch(err => { console.error(err); slipsHost.replaceChildren(h("p", { class: "jg-sub", role: "alert" }, "The signed cards could not be read, so nothing here is shown as checked.")); });
    return () => { alive = false; };
  },
};

/** One till slip: the card's number, its grade, VERIFY, and the one-digit edit. */
function slip(cfg, { pin, keyDoc }) {
  const rec = findReceipt(cfg.key);
  if (!rec) return null;
  const metric = cfg.metric || (rec.entry.numbers || [])[0]?.metric;
  const card = cardsFor(cfg.key, cfg.split).find(c => (c.metrics || []).some(m => m.label === metric)) || cardsFor(cfg.key, cfg.split)[0];
  if (!card) return null;
  const m = (card.metrics || []).find(x => x.label === metric) || (card.metrics || [])[0];
  const g = gradeFor(cfg.key);
  const digits = cfg.digits ?? 3, d3 = v => fmt.num(v, digits), step = 10 ** -digits;   // the edit changes the last printed digit
  let edited = false;
  // a stopped idea says its own rule, read from the evidence sentence ("must reach 0.65"), and whether the range takes in a coin flip
  const need = rec.kind === "negative" ? String(rec.entry.result || "").match(/must reach (\d\.\d+)/) : null;
  const coin = need && Array.isArray(m.ci95) && m.ci95[0] < 0.5 && m.ci95[1] > 0.5;
  const why = need ? `Its rule, written down before any result, asked for ${need[1]}. It reached ${d3(m.value)}${coin ? ", and its range takes in a coin flip" : ""}. So the app has no such screen.` : rec.kind === "negative" ? sayEvidence(rec.entry.result) : g.why;

  const value = h("b", { class: "jg-slip__v num" }, d3(m.value));
  const range = h("span", { class: "jg-slip__r" }, Array.isArray(m.ci95) ? `95% range ${d3(m.ci95[0])} to ${d3(m.ci95[1])}` : "");
  const log = h("ol", { class: "jg-log", "aria-live": "polite" });
  const seal = h("div", { class: "jg-seal", role: "status", "aria-live": "polite" });
  const big = h("div", { class: "jg-bigstamp", "aria-hidden": "true" });
  const verifyBtn = h("button", { class: "btn jg-btn", type: "button" }, `Verify on this ${HERE}`);
  const editBtn = h("button", { class: "btn btn--quiet jg-btn", type: "button" }, "Change one digit");
  const el = h("article", { class: "jg-slip", dataset: { grade: g.grade } },
    h("header", { class: "jg-slip__head" }, h("span", {}, "Alea"), h("span", {}, "signed receipt")),
    h("div", { class: "jg-slip__title" }, h("h3", {}, rec.name), stamp(cfg.key)),
    h("p", { class: "jg-slip__metric" }, cfg.label || plainMetric(m.label)),
    h("p", { class: "jg-slip__num" }, value),
    h("p", { class: "jg-slip__meta" }, range, h("span", {}, `${fmt.plural(m.n_people, "person", "people")}, ${SPLIT_WORD[card.registry_split] || card.registry_split}`)),
    h("p", { class: "jg-slip__why" }, why),
    h("hr", { class: "receipt__cut" }),
    h("p", { class: "jg-slip__id" }, card.card_id),
    h("div", { class: "jg-slip__ctl" }, verifyBtn, editBtn),
    log, seal,
    h("button", { class: "jg-slip__open", type: "button", onclick: () => openReceipt(cfg.key) }, "Read the full receipt"),
    big);

  const line = (k, v, cls) => { const li = h("li", { class: cls || "" }, h("span", {}, k), h("b", {}, v)); log.append(li); return li; };
  async function run(theCard, mode) {
    verifyBtn.disabled = editBtn.disabled = true;
    log.replaceChildren(); seal.replaceChildren(); big.className = "jg-bigstamp"; big.textContent = "";
    el.dataset.state = "checking";
    const bytes = new TextEncoder().encode(canonical(theCard)).length;
    line("Card", theCard.card_id.split("__").slice(-2).join(" / ")); await wait(260);
    line("Signed text", `${fmt.int(bytes)} bytes`); await wait(260);
    line("Signature", `${theCard.signature?.alg || "?"}, ${String(theCard.signature?.value || "").slice(0, 12)}…`); await wait(260);
    line("Key", pin ? `${pin}, pinned` : "none pinned"); await wait(320);
    const t0 = performance.now();
    const res = keyDoc ? await verify_card(theCard, keyDoc, { expected_key_id: pin || "(no pinned key id)" }) : { status: "malformed", reason: "the public key file did not load" };
    const ms = performance.now() - t0;
    const status = res.status === "malformed" ? "invalid" : res.status;
    line("Checked here", `${fmt.num(ms, ms < 10 ? 1 : 0)} ms`, "is-time");
    const st = { status, ref: cfg.key, split: card.registry_split, key_id: res.status === "valid" ? pin : null, card_id: theCard.card_id, card_ids: [theCard.card_id], detail: res.reason ? String(res.reason).replace(/^./, c => c.toUpperCase()).replace(/\.?$/, ".") : null, simulated: false };
    const s = stampFor(st);
    if (s) seal.append(s);
    if (mode === "edit") seal.append(h("span", { class: "chip jg-chip" }, `Your edit, in this ${HERE}'s memory only`));
    el.dataset.state = status;
    big.textContent = status === "valid" ? "Checks out" : status === "invalid" ? "Void" : "Not checked";
    void big.offsetWidth; big.className = "jg-bigstamp is-on";
    verifyBtn.disabled = editBtn.disabled = false;
  }
  verifyBtn.addEventListener("click", () => { edited = false; showValue(m.value); editBtn.textContent = "Change one digit"; run(card, "verify"); });
  editBtn.addEventListener("click", () => {
    if (edited) { edited = false; showValue(m.value); editBtn.textContent = "Change one digit"; run(card, "verify"); return; }
    const copy = JSON.parse(JSON.stringify(card));
    const cm = copy.metrics.find(x => x.label === m.label);
    const up = !/9$/.test(d3(cm.value));                                  // 0.619 + 0.001 would carry into two digits: go down instead
    cm.value = Number((cm.value + (up ? step : -step)).toFixed(12));     // one printed digit changed after signing, as #/cardcheck?tamper does
    edited = true; showValue(cm.value, m.value); editBtn.textContent = "Put it back";
    run(copy, "edit");
  });
  function showValue(v, was) {
    const now = d3(v), old = was === undefined ? now : d3(was);
    value.replaceChildren(...[...now].map((ch, i) => (ch !== old[i] ? h("mark", { class: "jg-digit" }, ch) : ch)));
  }
  return el;
}
