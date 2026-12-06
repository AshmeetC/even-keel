// Where a connected band's built state lives: this tab's sessionStorage, so it is gone when the tab closes.
// The key is never written here or anywhere else; only the built state (nights and 5-minute heart-rate medians) is.
const KEY = "evenkeel.visitor.v1";

export function loadVisitor() {
  try {
    const s = sessionStorage.getItem(KEY);
    const v = s ? JSON.parse(s) : null;
    return v && v.meta && v.meta.visitor === true && Array.isArray(v.nights) ? v : null;
  } catch { return null; }
}
export function saveVisitor(state) {
  try { sessionStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
export function clearVisitor() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked: nothing was kept */ }
}
