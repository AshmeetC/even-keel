// CONNECT YOUR BAND: any Sensor Bio wearer with an API key sees their own nights here, in their own browser.
// The browser calls api.sensorbio.com directly (it allows cross-origin GETs), builds the Nights screen's part of the
// state with js/visitor/build.js, and keeps only that built state in this tab's sessionStorage. The key is used for
// the one pull and dropped; it is never stored, logged or put in a URL. Nothing reaches a server of ours.
// URL: #/connect     #/connect?api=http://127.0.0.1:8797 (a page on this laptop only: the local mock, labelled on screen)
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { screenHead } from "../ui/screenhead.js";
import { apiBase, API_BASE, listUserIds, pullBand, PullError, SAY } from "../visitor/client.js";
import { buildVisitorState } from "../visitor/build.js";
import { loadVisitor, saveVisitor, clearVisitor } from "../visitor/store.js";
import { PUBLIC } from "../ui/publicmode.js";

const DAYS = 30, READING_DAYS = 7;
const NIGHTS_LINK = "#/nights?section=last";

function disconnect() { clearVisitor(); location.hash = "#/connect"; location.reload(); }
function openNights() { location.hash = NIGHTS_LINK; location.reload(); }   // a fresh load reads the new state from this tab

export default {
  title: "Connect your band",
  css: "css/screens/connect.css",
  render(root, ctx) {
    root.classList.add("cn");
    const base = apiBase(ctx.query), testApi = base !== API_BASE;
    const connected = loadVisitor();
    let ctl = null;

    root.append(screenHead({ title: "Connect your band", kicker: "Your own nights, in this browser",
      lede: "Type your Sensor Bio API key and Even Keel reads your last 30 nights straight from Sensor Bio. The Nights screen then shows your nights, scored the same way as the demo wearer's." }));

    /* ---------- the form ---------- */
    const status = h("p", { class: "cn-error", role: "alert", hidden: true });
    // no name attribute: even if this form were ever submitted natively, the key could not land in a URL.
    // The data-* flags ask password managers (1Password, LastPass, Bitwarden, Dashlane) not to offer to save it.
    const keyInput = h("input", { id: "cn-key", class: "cn-key", type: "password", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false",
      inputmode: "text", "aria-describedby": "cn-key-note", placeholder: "Paste or type the key",
      "data-1p-ignore": true, "data-lpignore": "true", "data-bwignore": true, "data-form-type": "other" });
    const mode = () => root.querySelector('input[name="cn-mode"]:checked')?.value || "apikey";
    const go = h("button", { class: "btn cn-go", type: "submit" }, "Read my nights");
    const picker = h("fieldset", { class: "cn-pick", hidden: true });
    const form = h("form", { class: "cn-form", autocomplete: "off", onsubmit: e => { e.preventDefault(); start(); } },
      h("fieldset", { class: "cn-mode" },
        h("legend", { class: "micro" }, "Key type"),
        h("label", {}, h("input", { type: "radio", name: "cn-mode", value: "apikey", checked: true }), h("span", {}, "API key")),
        h("label", {}, h("input", { type: "radio", name: "cn-mode", value: "token" }), h("span", {}, "Access token"))),
      h("label", { class: "cn-label", for: "cn-key" }, "Your key"),
      keyInput,
      h("p", { id: "cn-key-note", class: "micro" }, "Find it in the Sensor Bio developer dashboard. An API key belongs to an organisation; an access token belongs to one wearer."),
      picker,
      h("div", { class: "cn-actions" }, go, testApi && h("span", { class: "chip chip--sim" }, "Local test API")),
      status);

    const privacy = h("div", { class: "cn-privacy" },
      h("h2", {}, "Nothing is kept by us"),
      h("ul", {},
        h("li", {}, "Your key is held in this tab's memory for the one pull, then dropped. It is never saved and never sent anywhere but Sensor Bio."),
        h("li", {}, "Your readings stay in this browser tab. Close the tab, or press Disconnect, and they are gone."),
        h("li", {}, "Even Keel has no server here and keeps no copy. Your browser talks to Sensor Bio directly.")));

    const notIn = h("div", { class: "cn-not" },
      h("h3", {}, "What a key cannot bring"),
      h("p", {}, "Sensor Bio's API sends nights and 5-minute readings, not the beat-to-beat intervals. So these stay out: the rhythm check, the breathing check history, the fixed-window heart rate and skin temperature. The night check reads the two measures the band reports for a night, breathing and blood oxygen, not all five."),
      h("p", {}, "Have the raw export from the Sensor Bio dashboard? ", h("a", { href: "#/band" }, "Your band"), " scores a dropped export in this browser too."),
      PUBLIC.on && PUBLIC.accounts ? h("p", {}, "Rather keep your band linked? ", h("a", { href: "#/account" }, "Sign in"), " and your account reads it through Even Keel.") : null,
      h("h3", {}, "Other ways in"),
      h("p", {}, h("a", { href: "proto/directlink/" }, "Direct sensor link: a Bluetooth heart-rate sensor straight to this laptop")),
      h("p", {}, h("a", { href: "proto/twosensors/?cam=camera&band=live" }, "Two sensors, one heart: camera pulse beside the band")),
      h("p", {}, h("a", { href: "proto/pocket/" }, "Pocket receipt: your pulse from the phone camera")));

    /* ---------- the progress receipt ---------- */
    const lines = h("div", { class: "cn-lines", "aria-live": "polite" });
    const foot = h("div", { class: "cn-foot" });
    const receipt = h("article", { class: "cn-receipt", "aria-label": "Pull receipt" },
      h("div", { class: "cn-receipt__head" }, h("b", {}, "Even Keel"), h("span", {}, "pull receipt")),
      h("p", { class: "cn-receipt__sub" }, connected?.meta?.sources?.test_api ? `Connected from a local test API (${connected.meta.sources.test_api}), not Sensor Bio.` : testApi ? `From a local test API (${base}), not Sensor Bio.` : "From api.sensorbio.com, read by this browser."),
      lines, foot);
    const line = (k, v = "") => { const val = h("span", {}, v); lines.append(h("p", { class: "cn-row" }, h("span", {}, k), val)); return val; };
    const resetReceipt = () => { lines.replaceChildren(); foot.replaceChildren(); receipt.classList.remove("is-done", "is-failed"); };
    let pending = [];   // receipt values still saying "checking" or "waiting": closed off when a pull stops

    const fail = err => {
      const msg = err instanceof PullError ? err.message : SAY.server;
      if (!(err instanceof PullError)) console.error("connect: the pull stopped", err?.name || "error");   // never the error object: nothing of the request is printed
      status.textContent = msg; status.hidden = false;
      const WHY = { key: "key not accepted", access: "no access", blocked: "not reached", slow: "too slow", nodata: "no nights", server: "error" };
      for (const v of pending) if (/^(checking|waiting)$/.test(v.textContent)) v.textContent = err?.kind === "key" ? "not accepted" : "no answer";
      pending = [];
      line("stopped", WHY[err?.kind] || "error");
      receipt.classList.add("is-failed");
      busy(false);
      status.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });   // on a phone the sentence can sit below the fold
    };
    const busy = on => { go.disabled = on; keyInput.disabled = on; go.textContent = on ? "Reading" : "Read my nights"; root.classList.toggle("is-busy", on); };

    async function start(chosen = null) {
      const key = keyInput.value.trim();
      status.hidden = true;
      if (!key) { status.textContent = "Type your key first."; status.hidden = false; keyInput.focus(); return; }
      // a header can only carry printable ASCII: anything else would fail inside fetch and read as "not reached"
      if (!/^[\x21-\x7e]+$/.test(key)) { status.textContent = "That key has a space or a character a Sensor Bio key does not use. Copy it again from the developer dashboard."; status.hidden = false; keyInput.focus(); return; }
      ctl?.abort(); const mine = ctl = new AbortController();
      const m = mode();
      resetReceipt(); busy(true); pending = [];
      if (chosen && matchMedia("(max-width: 899px)").matches) receipt.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce" ? "auto" : "smooth" });   // on a phone the receipt sits below the form
      try {
        let userId = chosen;
        if (m === "apikey" && !userId) {
          const v = line("key", "checking"); pending.push(v);
          const ids = await listUserIds({ base, key, mode: m, signal: ctl.signal });
          v.textContent = "accepted";
          line("wearers this key can read", fmt.int(ids.length));
          if (!ids.length) throw new PullError("access", "That key cannot read any wearer's data yet.");
          if (ids.length > 1) { showPicker(ids); busy(false); keyInput.disabled = true; return; }
          userId = ids[0];
        } else if (m === "token") line("token", "sent");
        if (userId) line("wearer", `id ending ${String(userId).slice(-4)}`);
        line("days asked", `${DAYS + 1}, to today`);
        const nightsV = line("nights found", "0"), readV = line(`readings, last ${READING_DAYS} days`, "waiting"); pending.push(readV);
        const rest = await pullBand({ base, key, mode: m, userId, days: DAYS, readingDays: READING_DAYS, signal: ctl.signal,
          onStep: s => {
            if (s.step === "nights") nightsV.textContent = `${fmt.int(s.found)} (${fmt.int(s.done)} of ${fmt.int(s.total)} days)`;
            else readV.textContent = fmt.int(s.found);
          } });
        if (!Object.keys(rest.sleep).length) throw new PullError("nodata", SAY.nodata);
        const state = buildVisitorState(rest, { days: DAYS + 1 });
        if (testApi) state.meta.sources.test_api = base;      // replayed by a local stand-in: labelled wherever it shows
        if (!state.nights.length) throw new PullError("nodata", "Sensor Bio sent sleep sessions, but none of 3 hours or more with the band's resting heart rate, so there is no night to read yet.");
        line("nights to read", fmt.int(state.nights.length));
        line("built", "in this browser");
        if (!saveVisitor(state)) throw new PullError("server", "This browser would not keep the result for this tab (storage is blocked). Allow site data and try again.");
        keyInput.value = "";                                   // the key is not needed again
        receipt.classList.add("is-done");
        const open = h("button", { class: "btn cn-open", type: "button", onclick: openNights }, "Open your nights");
        foot.append(h("p", { class: "cn-stamp", role: "status" }, "Printed from your band"), open);
        busy(false); keyInput.disabled = false;
        picker.hidden = true; form.hidden = true;              // done: the receipt and its one button are what is left to do
        receipt.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        open.focus({ preventScroll: true });
      } catch (err) {
        mine.abort();                                          // the other night readers stop asking too
        if (err?.kind !== "stopped") fail(err); else if (ctl === mine) busy(false);
      }
    }

    function showPicker(ids) {
      const list = ids.map((id, i) => h("label", { class: "cn-id" }, h("input", { type: "radio", name: "cn-id", value: id, checked: i === 0 }), h("span", {}, id)));
      picker.replaceChildren(h("legend", { class: "micro" }, `This key can read ${fmt.int(ids.length)} wearers. Pick yours by id.`),
        h("div", { class: "cn-ids" }, list),
        h("button", { class: "btn cn-go", type: "button", onclick: () => start(root.querySelector('input[name="cn-id"]:checked')?.value) }, "Read this wearer"));
      picker.hidden = false;
      go.hidden = true;
    }

    /* ---------- already connected ---------- */
    const now = connected && h("div", { class: "cn-now" },
      h("p", { class: "cn-now__tag" }, "Connected in this tab"),
      h("p", { class: "num cn-now__num" }, fmt.int(connected.nights.length), h("span", { class: "unit" }, connected.nights.length === 1 ? "night" : "nights")),
      h("p", {}, `Read from your band on ${connected.meta.generated_local}. Shown only in this tab.`),
      h("div", { class: "cn-actions" },
        h("a", { class: "btn", href: NIGHTS_LINK }, "Open your nights"),
        h("button", { class: "btn btn--quiet", type: "button", onclick: disconnect }, "Disconnect")));

    root.append(h("section", { class: "section cn-body" },
      h("div", { class: "cn-left" }, now, form, privacy),
      h("div", { class: "cn-right" }, receipt, notIn)));
    if (!connected) line("ready", "waiting for a key");
    else { line("connected", `${fmt.int(connected.nights.length)} nights`); line("readings", fmt.int(connected.meta.sources?.rest_readings || 0)); }
    return () => ctl?.abort();
  },
};
