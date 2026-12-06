// The account chip at the right end of the masthead (SIGN IN, or the handle), and the account's answer reported to the
// one whose-band tag (ui/publicmode.js setWhose), which says DEMO WEARER while no band of the visitor's own is on screen.
// app.js calls initAccounts() once. Where there is no /api/me (the presenter's laptop) it adds nothing at all.
import { me } from "./client.js";
import { setWhose } from "../ui/publicmode.js";

function ensureCSS() {
  if (document.querySelector('link[href="css/screens/account.css"]')) return;
  const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "css/screens/account.css"; document.head.append(l);
}

function draw(who) {
  const bar = document.querySelector(".bar");
  setWhose({ account: who || null });
  if (!bar || !who) return;
  ensureCSS();
  document.documentElement.dataset.accounts = who.signed_in ? "in" : "out";
  let chip = bar.querySelector(".ac-chip");
  if (!chip) {
    chip = document.createElement("a");
    chip.className = "ac-chip"; chip.href = "#/account";
    bar.append(chip);                                     // after the sync box: the right end of the bar
  }
  chip.replaceChildren();
  const b = document.createElement("b"), s = document.createElement("span");
  if (who.signed_in) { b.textContent = who.handle; s.textContent = who.band ? "Your account" : "No band yet"; chip.setAttribute("aria-label", `Signed in as ${who.handle}. Open your account.`); }
  else { b.textContent = "Sign in"; s.textContent = "or sign up"; chip.setAttribute("aria-label", "Sign in or sign up for your own account"); }
  chip.append(b, s);
}

let started = false;
export async function initAccounts() {
  if (started) return; started = true;
  const who = await me();
  draw(who);                                            // null: no accounts on this copy; the tag then offers Connect
  if (!who) return;
  document.addEventListener("account:change", e => draw(e.detail));
}
