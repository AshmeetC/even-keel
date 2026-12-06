// ACCOUNT (#/account): sign up, sign in, link your own band (three doors), sync it, keep your saved items, sign out,
// delete everything. Only where the account functions run (the public site); on the laptop it says accounts are off.
// The session is an HttpOnly cookie; no key, token or password is ever kept by this page.
import { h } from "../ui/dom.js";
import { fmt } from "../ui/format.js";
import { screenHead } from "../ui/screenhead.js";
import * as acct from "../account/client.js";
import { buildVisitorState } from "../visitor/build.js";
import { loadVisitor, saveVisitor, clearVisitor } from "../visitor/store.js";
import { PUBLIC } from "../ui/publicmode.js";

const DAYS = 21;
const NIGHTS_LINK = "#/nights?section=last";
const VIA = { claim: "a claim code", key: "your own Sensor Bio key", sdk: "the phone app" };

function field(id, label, input, note) {
  if (note && input && input.setAttribute) input.setAttribute("aria-describedby", id + "-note");
  return h("div", { class: "ac-field" }, h("label", { class: "ac-label", for: id }, label), input, note && h("p", { class: "micro ac-note", id: id + "-note" }, note));
}
const input = (id, attrs = {}) => h("input", { id, class: "ac-input", autocapitalize: "off", autocorrect: "off", spellcheck: "false", ...attrs });
const errLine = () => h("p", { class: "ac-error", role: "alert", hidden: true });
function showErr(el, msg) { el.textContent = msg || ""; el.hidden = !msg; }
async function busy(btn, fn) {
  const label = btn.textContent; btn.disabled = true; btn.classList.add("is-busy");
  try { return await fn(); } finally { btn.disabled = false; btn.classList.remove("is-busy"); btn.textContent = label; }
}

export default {
  title: "Account",
  css: "css/screens/account.css",
  render(root, ctx) {
    let alive = true;
    const body = h("div", { class: "ac-body" }, h("p", { class: "ac-wait" }, "Checking your account."));
    root.append(screenHead({ title: "Account", kicker: "No email. No name.",
      lede: "Sign in to see your own band here. Signed out, the app shows the presenter's band as the demo wearer." }), h("section", { class: "section ac" }, body));

    const redraw = async () => {
      // a built copy made without the account functions has no api/me: do not ask it (no 404 in the console)
      const who = PUBLIC.accounts ? await acct.me({ fresh: true }) : null;
      if (!alive) return;
      body.replaceChildren(...(!who ? off() : who.signed_in ? signedIn(who) : signedOut()), more());
    };
    redraw();

    /* ---------- no accounts on this copy (the laptop, or a copy built without them) ---------- */
    function off() {
      return [h("div", { class: "ac-panel" }, h("h2", {}, "Accounts are off here"),
        h("p", {}, PUBLIC.on
          ? "This copy of Even Keel has no sign-in. You can still read your own nights: connect your band with your Sensor Bio key, in this browser."
          : "This copy of Even Keel runs on the presenter's laptop and shows one band. Accounts live on the public site. You can still connect your own band with your Sensor Bio key, in this browser."),
        h("p", {}, h("a", { class: "btn", href: "#/connect" }, "Connect your band")))];
    }
    /* ---------- what an account's nights lead to ---------- */
    function more() {
      return h("div", { class: "ac-more" }, h("h2", {}, "Share a fortnight"),
        h("p", { class: "micro" }, "These two pages print the demo wearer's nights, not a band linked here."),
        h("p", {}, h("a", { href: "proto/trustcard/" }, "A card for someone who worries about you")),
        h("p", {}, h("a", { href: "proto/print/" }, "Two weeks, on paper")));
    }

    /* ---------- signed out ---------- */
    function signedOut() {
      const err = errLine();
      const handle = input("ac-handle", { name: "username", autocomplete: "username", maxlength: 20, pattern: "[A-Za-z0-9\\-]{3,20}", required: true });
      const pw = input("ac-pw", { type: "password", name: "password", autocomplete: "current-password", minlength: 10, maxlength: 200, required: true });
      const inBtn = h("button", { class: "btn ac-go", type: "submit", value: "in" }, "Sign in");
      const upBtn = h("button", { class: "btn btn--quiet ac-go", type: "submit", value: "up" }, "Sign up");
      const form = h("form", { class: "ac-form", onsubmit: async e => {
        e.preventDefault();
        const up = e.submitter && e.submitter.value === "up", btn = up ? upBtn : inBtn;
        showErr(err, "");
        if (up) pw.setAttribute("autocomplete", "new-password");
        await busy(btn, async () => {
          try { await (up ? acct.signup : acct.signin)(handle.value.trim(), pw.value); pw.value = ""; await redraw(); body.querySelector(".ac-who")?.focus(); }
          catch (x) { showErr(err, x.message); }
        });
      } },
        field("ac-handle", "Handle", handle, "3 to 20 letters, digits or dashes. Not your real name."),
        field("ac-pw", "Password", pw, "At least 10 characters."),
        err,
        h("div", { class: "ac-actions" }, inBtn, upBtn));
      return [h("div", { class: "ac-cols" }, h("div", { class: "ac-col" }, h("h2", {}, "Sign in or sign up"), form), privacy())];
    }
    function privacy() {
      return h("div", { class: "ac-privacy" }, h("h2", {}, "What we keep"),
        h("ul", {},
          h("li", {}, "A handle and a password. We ask for no email and no name, so pick a handle that is not your real name."),
          h("li", {}, "Your password only as a salted scrypt hash."),
          h("li", {}, "Which band is yours, and the few items you choose to save. All of it is encrypted on our side."),
          h("li", {}, "Your readings are read from Sensor Bio when you press Sync and built in this browser tab. We do not store them."),
          h("li", {}, "Delete my account removes everything we hold for you, at once.")));
    }

    /* ---------- signed in ---------- */
    function signedIn(who) {
      const head = h("div", { class: "ac-who", tabindex: "-1" },
        h("p", { class: "ac-who__tag" }, "Signed in as"),
        h("p", { class: "ac-who__handle" }, who.handle),
        h("p", { class: "micro" }, `Account made ${fmt.stamp ? fmt.stamp(who.created_ms) : new Date(who.created_ms).toLocaleString()}.`));
      return [h("div", { class: "ac-cols" }, h("div", { class: "ac-col" }, head, who.band ? linked(who) : doors()), h("div", { class: "ac-col" }, saved(), danger(who)))];
    }

    function linked(who) {
      const err = errLine();
      const lines = h("div", { class: "ac-lines", "aria-live": "polite" });
      const foot = h("div", { class: "ac-foot" });
      const rows = {};
      const step = (k, v) => {
        if (!rows[k]) { const val = h("span", {}); lines.append(h("p", { class: "ac-row" }, h("span", {}, { check: "Band", nights: "Nights", readings: "Readings", build: "Built", keep: "Kept" }[k] || k), val)); rows[k] = val; }
        rows[k].textContent = v;
      };
      const receipt = h("article", { class: "ac-receipt", "aria-label": "Sync receipt", hidden: true },
        h("div", { class: "ac-receipt__head" }, h("b", {}, "Even Keel"), h("span", {}, "sync receipt")),
        h("p", { class: "ac-receipt__sub" }, `Your band, read from Sensor Bio through your account. The last ${DAYS} days.`), lines, foot);
      const syncBtn = h("button", { class: "btn ac-go ac-sync", type: "button", onclick: () => busy(syncBtn, async () => {
        showErr(err, ""); lines.replaceChildren(); foot.replaceChildren(); for (const k in rows) delete rows[k];
        receipt.hidden = false; receipt.classList.remove("is-failed"); receipt.classList.add("is-busy");
        try {
          const t0 = performance.now();
          const rest = await acct.pullAccount({ days: DAYS, onStep: step });
          const state = buildVisitorState(rest, { days: DAYS });
          state.meta.sources.computed = "Sensor Bio REST API (/v1/sleep, /v1/biometrics), read through your Even Keel account";
          state.meta.account = { handle: who.handle };
          const secs = (performance.now() - t0) / 1000;
          step("build", `${fmt.plural(state.nights.length, "night")} in ${secs < 1 ? "under 1" : fmt.num(secs, 0)} s`);
          if (!saveVisitor(state)) throw new Error("This browser would not keep the result for this tab (storage is blocked). Allow site data and try again.");
          step("keep", "this tab only");
          foot.append(h("p", { class: "ac-stamp", role: "status" }, "Printed from your band"),
            h("button", { class: "btn ac-go", type: "button", onclick: () => { location.hash = NIGHTS_LINK; location.reload(); } }, "Open your nights"));
        } catch (x) { receipt.classList.add("is-failed"); showErr(err, x.message); }
        finally { receipt.classList.remove("is-busy"); }
      }) }, "Sync");
      const showing = loadVisitor();
      const unlinkBtn = h("button", { class: "btn btn--quiet", type: "button", onclick: () => busy(unlinkBtn, async () => {
        try { await acct.unlink(); const had = !!loadVisitor(); clearVisitor(); if (had) location.reload(); else redraw(); } catch (x) { showErr(err, x.message); }   // a band showing in this tab goes with it
      }) }, "Unlink this band");
      return h("div", { class: "ac-band" },
        h("h2", {}, "Your band"),
        h("p", {}, `Linked through ${VIA[who.band.via] || who.band.via}. Its Sensor Bio id ends in `, h("b", { class: "ac-mono" }, who.band.user_id_end), "."),
        who.band.via === "sdk" && h("p", { class: "ac-proto" }, "The phone app has not registered a band for this account yet, so Sync may find nothing."),
        showing && h("p", { class: "micro" }, `This tab is showing ${fmt.plural ? fmt.plural(showing.nights.length, "night") : showing.nights.length + " nights"} from a band. Sync again to refresh it.`),
        h("div", { class: "ac-actions" }, syncBtn, showing && h("a", { class: "btn btn--quiet", href: NIGHTS_LINK }, "Open your nights")),
        err, receipt,
        h("div", { class: "ac-actions" }, unlinkBtn));
    }

    function doors() {
      // door a: claim code
      const errA = errLine(), uidA = input("ac-uid-a", { maxlength: 80, required: true }), code = input("ac-code", { maxlength: 20, required: true, class: "ac-input ac-mono" });
      const goA = h("button", { class: "btn ac-go", type: "submit" }, "Link with code");
      const formA = h("form", { class: "ac-door", "aria-labelledby": "ac-door-a", onsubmit: e => { e.preventDefault(); showErr(errA, ""); busy(goA, async () => { try { await acct.claim(uidA.value.trim(), code.value); redraw(); } catch (x) { showErr(errA, x.message); } }); } },
        h("h3", { id: "ac-door-a" }, "A. Claim code"),
        h("p", {}, "For a band already in our organisation. The team hands you a 12-letter code in person."),
        field("ac-uid-a", "Sensor Bio user id", uidA), field("ac-code", "Claim code", code), errA, h("div", { class: "ac-actions" }, goA));
      // door b: own key
      const errB = errLine(), key = input("ac-key", { type: "password", autocomplete: "off", maxlength: 200, required: true }), uidB = input("ac-uid-b", { maxlength: 80, required: true });
      const goB = h("button", { class: "btn ac-go", type: "submit" }, "Check and link");
      const formB = h("form", { class: "ac-door", "aria-labelledby": "ac-door-b", autocomplete: "off", onsubmit: e => { e.preventDefault(); showErr(errB, ""); busy(goB, async () => { try { await acct.ownKey(key.value.trim(), uidB.value.trim()); key.value = ""; redraw(); } catch (x) { showErr(errB, x.message); } }); } },
        h("h3", { id: "ac-door-b" }, "B. Your own key"),
        h("p", {}, "For a band in another Sensor Bio organisation. We check the key once with Sensor Bio, then keep it encrypted on your account. It is never sent back to this page."),
        field("ac-key", "Organisation API key", key), field("ac-uid-b", "Sensor Bio user id", uidB), errB, h("div", { class: "ac-actions" }, goB));
      // door c: phone app. Switched off on the server (api/sdk/token.js says why), so no button here.
      const doorC = h("div", { class: "ac-door ac-door--off" },
        h("h3", {}, "C. Phone app ", h("span", { class: "chip chip--sim" }, "Not available yet")),
        h("p", {}, "Our phone app would sign in to this account and register the band it pairs. A Sensor Bio phone token is not tied to one person yet, so handing one out could open other people's bands. This door stays shut until it is."));
      return h("div", { class: "ac-doors" }, h("h2", {}, "Link your band"), h("p", {}, "Two doors are open. An account holds one band."), formA, formB, doorC);
    }

    function saved() {
      const err = errLine(), out = h("p", { class: "micro", role: "status" });
      const n = (v, f) => { try { const x = f(v); return Array.isArray(x) ? x.length : 0; } catch { return 0; } };
      const count = s => [
        fmt.plural(n(s, x => x.breathe_log) || n(s, x => x.breathe_sessions.d), "breathing check"),
        fmt.plural(n(s, x => x.trials.trials), "trial"),
        n(s, x => x.experiments.experiments) ? fmt.plural(n(s, x => x.experiments.experiments), "night experiment") : null,
        s.prefs ? "settings" : "no settings"].filter(Boolean).join(", ");
      const hereLine = h("p", { class: "micro" }, "In this browser now: " + count(acct.localSaved()) + ".");
      const save = h("button", { class: "btn ac-go", type: "button", onclick: () => busy(save, async () => {
        showErr(err, "");
        try { const now = acct.localSaved(); await acct.putSaved(now); hereLine.textContent = "In this browser now: " + count(now) + "."; out.textContent = "Saved to your account: " + count(now) + "."; }
        catch (x) { showErr(err, x.status === 413 ? "That is more than an account keeps (96 KB). Clear older breathing checks and try again." : x.message); }
      }) }, "Save to my account");
      const restore = h("button", { class: "btn btn--quiet", type: "button", onclick: () => busy(restore, async () => {
        showErr(err, "");
        try { const s = await acct.getSaved(); const put = acct.restoreLocal(s); hereLine.textContent = "In this browser now: " + count(acct.localSaved()) + "."; out.textContent = put ? `Restored to this browser: ${count(s)}.` : "Nothing saved on your account yet."; }
        catch (x) { showErr(err, x.message); }
      }) }, "Restore here");
      return h("div", { class: "ac-saved" }, h("h2", {}, "Your saved items"),
        h("p", {}, "Your breathing checks, trials and settings live in this browser. Save them to your account to keep them, or restore them on another device."),
        hereLine, err, h("div", { class: "ac-actions" }, save, restore), out);
    }

    function danger(who) {
      const err = errLine();
      const leave = async wipe => { await acct.leave(wipe); clearVisitor(); location.hash = "#/account"; location.reload(); };
      const out = h("button", { class: "btn btn--quiet", type: "button", onclick: () => busy(out, async () => {
        try { await leave(false); } catch (x) { showErr(err, x.message); }
      }) }, "Sign out");
      const outWipe = h("button", { class: "btn btn--quiet", type: "button", onclick: () => busy(outWipe, async () => {
        try { await leave(true); } catch (x) { showErr(err, x.message); }
      }) }, "Sign out and clear this browser");
      let armed = false;
      const del = h("button", { class: "btn ac-del", type: "button", onclick: () => {
        if (!armed) { armed = true; del.textContent = "Press again to delete for good"; setTimeout(() => { if (alive && armed) { armed = false; del.textContent = "Delete my account and data"; } }, 6000); return; }
        busy(del, async () => { try { await acct.deleteMe(); clearVisitor(); acct.clearLocal(); location.hash = "#/account"; location.reload(); } catch (x) { showErr(err, x.message); } });
      } }, "Delete my account and data");
      return h("div", { class: "ac-danger" }, h("h2", {}, "Leave"),
        h("p", {}, `Sign out ends every session of ${who.handle}, on every device. Your trials and breathing checks stay in the account and leave this browser. Settings stay here. On a shared computer, sign out and clear this browser.`),
        h("p", {}, "Delete removes the account, its band link and everything saved, at once."),
        err, h("div", { class: "ac-actions" }, out, outWipe), h("div", { class: "ac-actions" }, del));
    }

    return () => { alive = false; };
  },
};
