// BREATHE session log, kept in this browser only (localStorage). One entry per finished session:
// {when, source: "live"|"ble"|"replay"|"sim", simulated, rate, passed, windows, min_pass, following, speed, rec_t_ms}
export const LOG_KEY = "evenkeel.sessions.v1";
const KEEP = 200;

export function loadLog() {
  try { const v = JSON.parse(localStorage.getItem(LOG_KEY) || "[]"); return Array.isArray(v) ? v.filter(e => e && typeof e === "object" && Number.isFinite(e.when)) : []; }
  catch { return []; }
}
/** Returns the new log, or null if the browser refused to store it (private mode, storage full). */
export function saveSession(entry) {
  const log = loadLog(); log.push(entry);
  try { localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(-KEEP))); return log.slice(-KEEP); } catch { return null; }
}
export function clearLog() { try { localStorage.removeItem(LOG_KEY); return true; } catch { return false; } }

/** Only a session breathed live counts: the band through the phone, or a chest strap. Replays and simulated sessions never do. */
export const counts = e => (e.source === "live" || e.source === "ble") && !e.simulated;
/** Live sessions in a row, newest first, that the check confirmed. Replays and simulated sessions are stepped over. */
export function streak(log) {
  let n = 0;
  for (let i = log.length - 1; i >= 0; i--) { const e = log[i]; if (!counts(e)) continue; if (!e.following) break; n++; }
  return n;
}
