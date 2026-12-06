// The account chip in the masthead (SIGN IN, or the handle) and, signed out, the demo-wearer tag.
// app.js calls initAccounts() once. Where there is no /api/me (the presenter's laptop) it adds nothing at all.
import { me } from "./client.js";
import { loadVisitor } from "../visitor/store.js";

function ensureCSS() {
  if (document.querySelector('link[href="css/screens/account.css"]')) return;
  const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "css/screens/account.css"; document.head.append(l);
}

function draw(who) {
  const bar = document.querySelector(".bar");
  if (!bar || !who) return;
  ensureCSS();
  document.documentElement.dataset.accounts = who.signed_in ? "in" : "out";
  let chip = bar.querySelector(".ac-chip");
  if (!chip) {
    chip = document.createElement("a");
    chip.className = "ac-chip"; chip.href = "#/account";
    const anchor = bar.querySelector(".pubtag") || bar.querySelector(".brand");
    if (anchor) anchor.after(chip); else bar.prepend(chip);
  }
  chip.replaceChildren();
  const b = document.createElement("b"), s = document.createElement("span");
  if (who.signed_in) { b.textContent = who.handle; s.textContent = who.band ? "Your account" : "No band yet"; chip.setAttribute("aria-label", `Signed in as ${who.handle}. Open your account.`); }
  else { b.textContent = "Sign in"; s.textContent = "or sign up"; chip.setAttribute("aria-label", "Sign in or sign up for your own account"); }
  chip.append(b, s);

  // no band of their own showing in this tab, signed in or not: say whose readings these are
  let tag = document.querySelector(".ac-demo");
  if (loadVisitor()) { tag?.remove(); return; }
  if (!tag) {
    tag = document.createElement("a");
    tag.className = "ac-demo"; tag.href = "#/account";
    document.body.append(tag);
  }
  tag.textContent = who.signed_in
    ? (who.band ? "Demo wearer: the presenter's band. Sync yours on your account." : "Demo wearer: the presenter's band. Link yours on your account.")
    : "Demo wearer: the presenter's band. Sign in for yours.";
}

let started = false;
export async function initAccounts() {
  if (started) return; started = true;
  const who = await me();
  if (!who) return;                                     // no accounts on this copy: change nothing
  draw(who);
  document.addEventListener("account:change", e => draw(e.detail));
}
