// PUBLIC MODE: the read-only copy of the app on a static HTTPS host (webapp/tools/build_public.py), opened by judges
// from a QR code. There is no server behind it: no sync, no live relay, no phone link.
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
/** The masthead tag and the stylesheet. Safe to call more than once. */
export function markPublic() {
  if (!PUBLIC.on || marked || typeof document === "undefined") return;
  marked = true;
  document.documentElement.dataset.public = PUBLIC.variant || "wearer";
  if (!document.querySelector("link[data-public-css]")) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = new URL("../../css/public.css", import.meta.url).href; l.dataset.publicCss = "";
    document.head.append(l);
  }
  const bar = document.querySelector(".bar");
  if (bar && !bar.querySelector(".pubtag")) {
    const a = document.createElement("a");
    a.className = "pubtag";
    a.href = "#/judge";
    a.setAttribute("aria-label", PUBLIC.guest ? "Public copy, read-only, with no personal readings. Open the judge's page." : "Public copy, read-only. Open the judge's page.");
    a.innerHTML = `<b>Public copy</b><span>Read-only${PUBLIC.guest ? ", no readings" : ""}</span>`;
    const brand = bar.querySelector(".brand");
    if (brand) brand.after(a); else bar.prepend(a);
  }
}
if (PUBLIC.on) markPublic();
