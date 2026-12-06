// PUBLIC MODE: the copy of the app on the public site (webapp/tools/build_public.py), opened by anyone, judges included,
// from a QR code. Signed out it shows the presenter's band as the demo wearer; a visitor can sign in (#/account) or
// connect a band by key (#/connect) and see their own nights. There is no laptop server behind it: no sync, no live relay.
//
// WHOSE BAND (setWhose, at the end of this file) is the one place that says whose readings are on screen, in three states:
//   (a) no band of the visitor's own in this tab: the presenter's band, tagged DEMO WEARER, linking to #/account
//   (b) a band connected by key in this tab (js/visitor/hook.js): "your band", with DISCONNECT
//   (c) signed in, the account's band synced into this tab (#/account): the handle, with a link to the account
// js/visitor/hook.js reports the visitor state and js/account/chip.js the account. On the laptop (no public mode, no
// connected band) there is no tag at all.
//
// How the app knows: build_public.py writes <meta name="evenkeel-public" content="wearer|guest"> into the copy's
// index.html, so the copy never has to ask a server (a request to api/* on a static host would leave a 404 in the console).
// A page served from somewhere other than this laptop (not localhost or 127.0.0.1) without the marker turns public mode on
// only after api/health has failed (app.js). On localhost without the marker nothing here changes anything.
//   wearer  the presenter's own readings are in the copy (data/state.json)
//   guest   no one's readings: the screens drawn from them open a poster instead (js/ui/public/guest.js)
const meta = n => (typeof document === "undefined" ? null : document.querySelector(`meta[name="${n}"]`)?.getAttribute("content") || null);
const variant = meta("evenkeel-public");
const LOCAL = typeof location !== "undefined" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

export const PUBLIC = {
  on: variant === "wearer" || variant === "guest",
  variant: variant === "guest" ? "guest" : variant === "wearer" ? "wearer" : null,
  guest: variant === "guest",
  /** the signing key id to pin, written by the build (the same value as state.thresholds.cards_key_id) */
  pin: meta("evenkeel-cards-key"),
  /** the guest copy carries only the app's fixed thresholds, no readings */
  stateUrl: variant === "guest" ? "data/guest_state.json" : "data/state.json",
  /** may app.js ask api/health? Never in a built copy; elsewhere yes */
  askApi: !(variant === "wearer" || variant === "guest"),
  /** may app.js look for accounts (api/me)? A built copy only when built with --accounts (deployed with the account
   *  functions); anywhere else yes, as before. A static copy without them would leave a 404 on every page. */
  accounts: !(variant === "wearer" || variant === "guest") || meta("evenkeel-accounts") === "on",
  local: LOCAL,
};

// screens drawn from the wearer's readings: in the guest copy each opens the poster instead.
// Breathe stays: with no recordings in the copy it runs on the simulated heart rhythm, labelled SIMULATED, and the scoring
// is the real tested check, so a judge can try the pacer on their phone (#/breathe?source=live lands there too).
const NEEDS_READINGS = new Set(["/", "/rhythm", "/nights"]);
/** the module app.js should import for a route */
export function moduleFor(path, modPath) { return PUBLIC.guest && NEEDS_READINGS.has(path) ? "./ui/public/guest.js" : modPath; }

/** A live source has nothing to listen to here: #/breathe?source=live becomes the replay, which carries its REPLAY label. */
export function publicQuery(path, query) {
  if (!PUBLIC.on || path !== "/breathe" || query.source !== "live") return query;
  const next = { ...query, source: "replay" };
  try { history.replaceState(null, "", location.hash.replace(/([?&])source=live\b/, "$1source=replay")); } catch { /* ignore */ }
  return next;
}

/** No server answered and the page is not on this laptop: switch public mode on (called by app.js). */
export function noServer() {
  if (PUBLIC.on || LOCAL) return;
  PUBLIC.on = true; PUBLIC.variant = "wearer";
  markPublic();
}

let marked = false;
/** The stylesheet and the whose-band tag. Safe to call more than once. */
export function markPublic() {
  if (!PUBLIC.on || marked || typeof document === "undefined") return;
  marked = true;
  document.documentElement.dataset.public = PUBLIC.variant || "wearer";
  if (!document.querySelector("link[data-public-css]")) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = new URL("../../css/public.css", import.meta.url).href; l.dataset.publicCss = "";
    document.head.append(l);
  }
  drawWhose();
}

/* ---------- WHOSE BAND ---------- */
// visitor: the connected or synced state showing in this tab, or null. account: undefined until api/me answers,
// null where this copy has no accounts, else {signed_in, handle, band}. disconnect: forgets a connected band.
const whose = { visitor: null, account: undefined, disconnect: null };
/** hook.js and chip.js report here; the tag redraws. */
export function setWhose(patch) { Object.assign(whose, patch); drawWhose(); }

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
function drawWhose() {
  if (typeof document === "undefined" || !document.body) return;
  document.querySelector(".wtag")?.remove();
  const v = whose.visitor, acc = whose.account;
  let tag;
  if (v) {
    // (b) or (c): the visitor's own band is on screen
    const fromAccount = !!(v.meta && v.meta.account);
    tag = el("div", "wtag wtag--own");
    tag.setAttribute("role", "status");
    const say = fromAccount
      ? `Your band: ${v.meta.account.handle || "your account"}, from your account.`
      : v.meta?.sources?.test_api ? "A test band from the local test API, this tab only." : "Your band, connected in this tab only.";
    tag.append(el("span", "wtag__say", say));
    if (fromAccount) {
      const a = el("a", "wtag__act", "Account"); a.href = "#/account";
      a.setAttribute("aria-label", "Open your account: sync again, unlink, or sign out");
      tag.append(a);
    } else {
      const b = el("button", "wtag__act", "Disconnect"); b.type = "button";
      b.setAttribute("aria-label", "Disconnect: forget this band's readings in this tab and show the demo wearer again");
      b.addEventListener("click", () => whose.disconnect && whose.disconnect());
      tag.append(b);
    }
  } else if (PUBLIC.on) {
    // (a) the presenter's band is the demo wearer
    const accounts = acc !== null && PUBLIC.accounts;
    tag = el("a", "wtag wtag--demo");
    tag.href = accounts ? "#/account" : "#/connect";
    const first = PUBLIC.guest ? "No readings in this copy." : "Demo wearer: the presenter's band.";
    const then = !accounts ? "Connect yours."
      : acc && acc.signed_in ? (acc.band ? "Sync yours on your account." : "Link yours on your account.")
      : "Sign in for yours.";
    tag.append(el("span", "wtag__say", first + " "), el("b", "wtag__go", then));
  }
  if (tag) document.body.append(tag);
}
if (PUBLIC.on) markPublic();
