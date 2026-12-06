// The three things app.js asks of a connected band (each one line there):
//   visitorState()            the built state kept in this tab, or null (then app.js uses data/state.json as before)
//   visitorRoute(path, state) the module to open instead, while a connected band is showing; null = no change
//   visitorTag(state)         reports the band to the one whose-band tag (ui/publicmode.js setWhose): "your band", with
//                             DISCONNECT for a band connected by key, or the handle and ACCOUNT for a band synced from an account
// With no connected band every function here returns null or does nothing, so the laptop app behaves as before.
import { loadVisitor, clearVisitor } from "./store.js";
import { setWhose } from "../ui/publicmode.js";

/** snapshot: the loaded data/state.json; only its fixed thresholds (the app's constants, no readings) are borrowed */
export function visitorState(snapshot) {
  const v = loadVisitor();
  return v ? { ...v, thresholds: snapshot?.thresholds ?? null } : null;
}

// While a visitor's band is showing, no screen may mix the presenter's figures with theirs.
// Screens that read only nights (or no readings at all) open as they are, on the visitor's state: Nights, Trials, Sleep
// window, Twin, Breathe (with no recordings it runs on the simulated heartbeat, labelled), Lab, More, Ask (it hides
// saved answers that rest on the presenter's readings), Judge, Account, Connect. Now opens on the night card and the
// Today band. The rest are built from the raw export (beat-to-beat intervals) and open one plain panel instead.
const AS_IS = new Set(["/trials", "/schedule", "/twin", "/breathe", "/connect", "/band", "/lab", "/bench", "/ask", "/kit", "/account", "/judge"]);
export function visitorRoute(path, state) {
  if (!state?.meta?.visitor) return null;
  // named outright: the guest public copy swaps Nights for its "no readings" poster (ui/publicmode.js moduleFor),
  // but a connected band brings its own nights, so the real screen opens
  if (path === "/nights") return "./screens/nights.js";
  if (AS_IS.has(path)) return null;
  return path === "/" ? "./ui/public/vnow.js" : "./visitor/needsraw.js";
}

export function disconnectVisitor() { clearVisitor(); location.hash = "#/connect"; location.reload(); }

export function visitorTag(state) {
  setWhose({ visitor: state?.meta?.visitor ? state : null, disconnect: disconnectVisitor });
}
