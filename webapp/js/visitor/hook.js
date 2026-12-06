// The three things app.js asks of a connected band (each one line there):
//   visitorState()            the built state kept in this tab, or null (then app.js uses data/state.json as before)
//   visitorRoute(path, state) the module to open instead, while a connected band is showing; null = no change
//   visitorTag(state)         the fixed tag "SHOWING A CONNECTED BAND, THIS BROWSER ONLY" with DISCONNECT
// With no connected band every function here returns null or does nothing, so the laptop app behaves as before.
import { loadVisitor, clearVisitor } from "./store.js";

/** snapshot: the loaded data/state.json; only its fixed thresholds (the app's constants, no readings) are borrowed */
export function visitorState(snapshot) {
  const v = loadVisitor();
  return v ? { ...v, thresholds: snapshot?.thresholds ?? null } : null;
}

// Screens that read only what a connected band supplies open as they are; Now opens on the night card alone;
// the rest need the raw export (beat-to-beat intervals) and open one plain panel instead.
// /account (signing in, linking a band) and /judge (the QR page: signed cards, no readings) read no night data.
const AS_IS = new Set(["/nights", "/connect", "/band", "/bench", "/kit", "/account", "/judge"]);
export function visitorRoute(path, state) {
  if (!state?.meta?.visitor) return null;
  // named outright: the guest public copy swaps Nights for its "no readings" poster (ui/publicmode.js moduleFor),
  // but a connected band brings its own nights, so the real screen opens
  if (path === "/nights") return "./screens/nights.js";
  if (AS_IS.has(path)) return null;
  return path === "/" ? "./visitor/now.js" : "./visitor/needsraw.js";
}

export function disconnectVisitor() { clearVisitor(); location.hash = "#/connect"; location.reload(); }

export function visitorTag(state) {
  const old = document.querySelector(".vtag");
  if (!state?.meta?.visitor) { old?.remove(); return; }
  if (!document.querySelector('link[href="css/screens/connect.css"]')) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "css/screens/connect.css"; document.head.append(l);
  }
  if (old) return;
  const tag = document.createElement("div");
  tag.className = "vtag"; tag.setAttribute("role", "status");
  const text = document.createElement("span"); text.textContent = state.meta.sources?.test_api ? "Showing a connected band (local test API), this browser only" : "Showing a connected band, this browser only";
  const btn = document.createElement("button"); btn.type = "button"; btn.textContent = "Disconnect";
  btn.setAttribute("aria-label", "Disconnect: forget the connected band's readings in this tab and show the presenter's again");
  btn.addEventListener("click", disconnectVisitor);
  tag.append(text, btn);
  document.body.append(tag);
}
