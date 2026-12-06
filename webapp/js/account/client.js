// ACCOUNTS, browser side: calls to the account functions (webapp/vercel/api), the 21-day pull through /api/band/get,
// and saved items. The session is an HttpOnly cookie, so nothing secret is ever held in this file or in storage.
// On the presenter's laptop there is no /api/me, so me() answers null and nothing else here is used.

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
  if (!meOnce || fresh) meOnce = (async () => {
    try {
      const r = await fetch("api/me", { credentials: "same-origin", cache: "no-store" });
      if (!r.ok || !/json/.test(r.headers.get("content-type") || "")) return null;
      const j = await r.json();
      return j && typeof j.signed_in === "boolean" ? j : null;
    } catch { return null; }
  })();
  return meOnce;
}
const changed = v => { meOnce = Promise.resolve(v); document.dispatchEvent(new CustomEvent("account:change", { detail: v })); return v; };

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
  for (const key of Object.values(LOCAL_KEYS)) { try { localStorage.removeItem(key); } catch { /* storage blocked */ } }
}
export function restoreLocal(saved) {
  let n = 0;
  for (const [name, key] of Object.entries(LOCAL_KEYS)) if (saved && saved[name] !== undefined) { try { localStorage.setItem(key, JSON.stringify(saved[name])); n++; } catch { /* storage refused */ } }
  return n;
}
