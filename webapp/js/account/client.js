// ACCOUNTS, browser side: calls to the account functions (webapp/vercel/api), the 21-day pull through /api/band/get,
// and saved items. The session is an HttpOnly cookie, so nothing secret is ever held in this file or in storage.
// On the presenter's laptop there is no /api/me, so me() answers null and nothing else here is used.
import * as trialStore from "../trials/store.js";

const J = { "Content-Type": "application/json" };
async function call(method, url, body) {
  let r;
  try { r = await fetch(url, { method, headers: body === undefined ? {} : J, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin", cache: "no-store" }); }
  catch { throw new Error("Could not reach the server. Check the connection and try again."); }
  const text = await r.text();
  let j = null; try { j = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!r.ok) { const e = new Error((j && j.error) || `The server answered ${r.status}.`); e.status = r.status; throw e; }
  return { status: r.status, json: j };
}

let meOnce = null;
/** Who is signed in: {signed_in, handle, band} or null when this copy of the app has no accounts (the laptop). */
export function me({ fresh = false } = {}) {
  if (!meOnce || fresh) {
    meOnce = (async () => {
      try {
        const r = await fetch("api/me", { credentials: "same-origin", cache: "no-store" });
        if (!r.ok || !/json/.test(r.headers.get("content-type") || "")) return null;
        const j = await r.json();
        return j && typeof j.signed_in === "boolean" ? j : null;
      } catch { return null; }
    })();
    meOnce.then(follow);
  }
  return meOnce;
}
const changed = v => { meOnce = Promise.resolve(v); follow(v); document.dispatchEvent(new CustomEvent("account:change", { detail: v })); return v; };

export const signup = async (handle, password) => changed((await call("POST", "api/auth/signup", { handle, password })).json);
export const signin = async (handle, password) => changed((await call("POST", "api/auth/signin", { handle, password })).json);
export const signout = async () => changed((await call("POST", "api/auth/signout")).json);
export const deleteMe = async () => changed((await call("DELETE", "api/me")).json);
export const claim = async (user_id, code) => changed((await call("POST", "api/band/claim", { user_id, code })).json);
export const ownKey = async (api_key, user_id) => changed((await call("POST", "api/band/key", { api_key, user_id })).json);
export const unlink = async () => changed((await call("POST", "api/band/unlink")).json);
export const getSaved = async () => ((await call("GET", "api/me/saved")).json || {}).saved || {};
export const putSaved = async saved => (await call("PUT", "api/me/saved", { saved })).json;

/** One read of the account's own band. user_id is never sent: the server sets it from the account. null = no data. */
export async function bandGet(path, params = {}) {
  const q = new URLSearchParams({ path, ...params });
  const { status, json } = await call("GET", "api/band/get?" + q.toString());
  return status === 204 ? null : json;
}

const pad = n => String(n).padStart(2, "0");
const localDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
async function pool(n, jobs) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < jobs.length) await jobs[i++](); })); }

/**
 * Pull the last `days` days through the account: sleep for each local date, and the 5-minute readings, one stream per
 * day so the days load side by side. onStep(key, text) prints one receipt line per step.
 * Returns {sleep: {date: [sessions]}, biometrics: [rows]} in the shapes js/visitor/build.js reads.
 */
export async function pullAccount({ days = 21, onStep = () => {} } = {}) {
  const today = new Date(), dates = [];
  for (let i = days - 1; i >= 0; i--) dates.push(localDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)));
  onStep("check", "Asking Sensor Bio for your band");
  const dev = await bandGet("/v1/device-info");
  onStep("check", dev ? "answered" : "answered, no device yet");

  const sleep = {};
  let done = 0, found = 0;
  onStep("nights", `0 of ${dates.length} dates`);
  await pool(4, dates.map(d => async () => {
    let body = null;
    try { body = await bandGet("/v1/sleep", { date: d }); } catch (e) { if (e.status !== 400 && e.status !== 404) throw e; }
    const rows = body && Array.isArray(body.data) ? body.data : [];
    if (rows.length) { sleep[d] = rows; found++; }
    onStep("nights", `${++done} of ${dates.length} dates, ${found} with sleep`);
  }));

  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (days - 1)).getTime(), end = Date.now();
  const windows = [];
  for (let t = start; t < end; t += 86400000) windows.push([t, Math.min(t + 86400000, end)]);
  const byDay = windows.map(() => []);
  let pages = 0, rowsSeen = 0;
  onStep("readings", "0 readings");
  await pool(6, windows.map(([a, b], i) => async () => {
    let last = a - 1;
    for (let page = 0; page < 60; page++) {
      const body = await bandGet("/v1/biometrics", { "last-timestamp": last, limit: 500 });
      const rows = (body && Array.isArray(body.data) ? body.data : []).filter(r => r && typeof r.timestamp === "number");
      pages++;
      const inside = rows.filter(r => r.timestamp >= a && r.timestamp < b);
      byDay[i].push(...inside); rowsSeen += inside.length;
      onStep("readings", `${rowsSeen} readings, ${pages} pages`);
      const top = rows.length ? Math.max(...rows.map(r => r.timestamp)) : null;
      if (top === null || top <= last || top >= b) break;
      last = top;
    }
  }));
  const biometrics = byDay.flat().sort((p, q) => p.timestamp - q.timestamp);
  return { sleep, biometrics, dates };
}

/* ---------- saved items: what this browser keeps, copied to and from the account ---------- */
// breathe_log is the breathing-check log Breathe, Bench and Today read (screens/breathe/log.js); breathe_sessions is the
// older kit box (ui/store.js). Both are kept so nothing a person logged is left behind.
const LOCAL_KEYS = { breathe_log: "evenkeel.sessions.v1", breathe_sessions: "evenkeel:breathe.sessions", prefs: "evenkeel:prefs",
  experiments: "evenkeel.experiments.v1", trials: "evenkeel.trials.v1" };
export function localSaved() {
  const out = {};
  for (const [name, key] of Object.entries(LOCAL_KEYS)) { try { const raw = localStorage.getItem(key); if (raw) out[name] = JSON.parse(raw); } catch { /* skip */ } }
  return out;
}
/** Forget the saved items in this browser (sign out on a shared computer). The account copy is untouched. */
export function clearLocal() {
  for (const key of [...Object.values(LOCAL_KEYS), OWNER_KEY]) { try { localStorage.removeItem(key); } catch { /* storage blocked */ } }
  trialStore.reload();
}
// Which account the items in this browser belong to (a handle, nothing secret). A different account signing in here
// starts from its own items, not the last person's.
const OWNER_KEY = "evenkeel.saved_owner";
const ACCOUNT_ITEMS = ["breathe_log", "breathe_sessions", "experiments", "trials"];   // settings (prefs) stay with the browser
const getOwner = () => { try { return localStorage.getItem(OWNER_KEY) || ""; } catch { return ""; } };
const setOwner = h => { try { if (h) localStorage.setItem(OWNER_KEY, h); else localStorage.removeItem(OWNER_KEY); } catch { /* storage blocked */ } };
/** Remove the trials and breathing checks that belong to the account. Settings stay. */
export function clearAccountItems() {
  for (const name of ACCOUNT_ITEMS) { try { localStorage.removeItem(LOCAL_KEYS[name]); } catch { /* storage blocked */ } }
  setOwner("");
  trialStore.reload();
}
/** Put the account's items in this browser. Trials and the breathing-check log are merged, so nothing kept here is lost. */
export function restoreLocal(saved) {
  let n = 0;
  const merged = saved ? mergeSaved(localSaved(), saved) : null;
  for (const [name, key] of Object.entries(LOCAL_KEYS)) if (merged && saved[name] !== undefined && merged[name] !== undefined) { try { localStorage.setItem(key, JSON.stringify(merged[name])); n++; } catch { /* storage refused */ } }
  trialStore.reload();
  return n;
}

/* ---------- signed in: trials and the breathing-check log follow the account by themselves ----------
   On sign-in (and on every page load while signed in) the account's copy is read, merged with this browser's and the
   result is written to both. Trials merge per trial id, the newer edit wins, and a trial kept only here is never
   dropped; breathing checks merge per session. A change here (a trial started, a night marked, a check finished) is
   sent within a few seconds. Signed out, or on the laptop (no /api/me), nothing here runs and localStorage is all. */
const LOG_KEEP = 200;
const trialTime = t => Math.max(Number(t.u) || 0, Number(t.ended_ms) || 0, Number(t.abandoned_ms) || 0, Number(t.created_ms) || 0);
export function mergeTrials(here, there) {
  const ok = d => (d && Array.isArray(d.trials) ? d : null), a = ok(here), b = ok(there);
  if (!a && !b) return undefined;
  const byId = new Map();
  for (const d of [a, b]) if (d) for (const t of d.trials) {
    if (!t || typeof t.id !== "string") continue;
    const had = byId.get(t.id);
    if (!had || trialTime(t) > trialTime(had)) byId.set(t.id, t);     // a tie keeps this browser's copy
  }
  const trials = [...byId.values()].sort((x, y) => (Number(x.created_ms) || 0) - (Number(y.created_ms) || 0));
  return { v: 1, t: Math.max(Number(a?.t) || 0, Number(b?.t) || 0), trials };
}
const logId = e => e.session || `${e.when}|${e.source}|${e.rate}`;
export function mergeLog(here, there) {
  const A = Array.isArray(here) ? here : null, B = Array.isArray(there) ? there : null;
  if (!A && !B) return undefined;
  const seen = new Set(), out = [];
  for (const e of [...(A || []), ...(B || [])]) {
    if (!e || typeof e !== "object" || !Number.isFinite(e.when)) continue;
    const id = logId(e);
    if (seen.has(id)) continue;
    seen.add(id); out.push(e);
  }
  out.sort((x, y) => x.when - y.when);
  return out.slice(-LOG_KEEP);
}
/** This browser's items and the account's, as one set: trials and the log merged, anything else this browser's if it has one. */
export function mergeSaved(here, there) {
  const H = here || {}, T = there || {}, out = {};
  for (const name of Object.keys(LOCAL_KEYS)) {
    const v = name === "trials" ? mergeTrials(H.trials, T.trials) : name === "breathe_log" ? mergeLog(H.breathe_log, T.breathe_log) : (H[name] !== undefined ? H[name] : T[name]);
    if (v !== undefined) out[name] = v;
  }
  return out;
}

let who = null, lastSent = "", lastSeen = "", busy = null, again = false, poll = 0, soon = 0, hideHooked = false, lastOk = false;
function writeLocal(items) {
  let changedTrials = false;
  for (const [name, key] of Object.entries(LOCAL_KEYS)) {
    if (items[name] === undefined) continue;
    const text = JSON.stringify(items[name]);
    try { if (localStorage.getItem(key) !== text) { localStorage.setItem(key, text); if (name === "trials") changedTrials = true; } } catch { /* storage refused */ }
  }
  if (changedTrials) trialStore.reload();
  return changedTrials;
}
/** Read the account, merge, write both sides. One at a time; a change during a run triggers one more run. */
async function syncNow() {
  if (!who || !who.signed_in) return;
  if (busy) { again = true; return busy; }
  busy = (async () => {
    lastOk = false;
    try {
      const there = await getSaved();
      const merged = mergeSaved(localSaved(), there);
      const trialsMoved = writeLocal(merged);
      lastSeen = JSON.stringify(localSaved());
      const text = JSON.stringify(merged);
      if (text !== lastSent && Object.keys(merged).length) { await putSaved(merged); lastSent = text; }
      lastOk = true;
      // a screen that shows trials was drawn before the account's trials arrived: draw it again
      if (trialsMoved && /^#\/(trials|now)?(\?|$)/.test(location.hash || "#/")) window.dispatchEvent(new HashChangeEvent("hashchange"));
      document.dispatchEvent(new CustomEvent("account:saved", { detail: { ok: true } }));
    } catch (e) {
      document.dispatchEvent(new CustomEvent("account:saved", { detail: { ok: false, status: e.status || 0 } }));
    }
  })();
  try { await busy; } finally { busy = null; if (again) { again = false; syncNow(); } }
}
const later = (ms = 1500) => { clearTimeout(soon); soon = setTimeout(syncNow, ms); };
/** Send this browser's items to the account now. true when the account holds them. */
export async function flush() {
  if (!who || !who.signed_in) return false;
  clearTimeout(soon);
  await syncNow();
  while (busy) await busy;
  return lastOk;
}
/** Sign out here. The account's trials and breathing checks leave this browser once the account holds them; wipe also
 *  removes settings. If the last save failed they stay, tagged with the owner, so a different account never takes them. */
export async function leave(wipe) {
  const saved = wipe ? true : await flush().catch(() => false);
  await signout();
  if (wipe) clearLocal(); else if (saved) clearAccountItems();
}
/** Called with every answer about who is signed in. */
function follow(v) {
  const was = !!(who && who.signed_in);
  who = v || null;
  if (who && who.signed_in) {
    trialStore.setRemote({ save: () => later() });                   // a trial saved here goes to the account shortly after
    if (!poll) {
      poll = setInterval(() => { const now = JSON.stringify(localSaved()); if (now !== lastSeen) later(200); }, 5000);   // the breathing-check log and the rest
    }
    if (!hideHooked) { hideHooked = true; addEventListener("pagehide", () => { if (who && who.signed_in && JSON.stringify(localSaved()) !== lastSeen) syncNow(); }); }
    if (!was) {
      const mine = String(who.handle || "").toLowerCase(), had = getOwner().toLowerCase();
      if (had && mine && had !== mine) clearAccountItems();            // the last account's items are not this one's
      if (mine) setOwner(mine);
      lastSent = ""; syncNow();
    }
  } else {
    trialStore.setRemote(null);
    clearInterval(poll); poll = 0; clearTimeout(soon); lastSent = ""; lastSeen = "";
  }
}
