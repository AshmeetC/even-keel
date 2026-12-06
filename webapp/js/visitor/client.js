// CONNECTED BAND: reads one wearer's nights from the Sensor Bio REST API, straight from this browser.
// api.sensorbio.com answers cross-origin GETs with Access-Control-Allow-Origin: * and allows the Authorization header
// (checked 2026-12-06 with an OPTIONS and an unauthenticated GET), so no server of ours sits in between.
// The key lives only in the arguments of these calls: never stored, logged, or put in a URL.
//
// Paths and paging follow sensorbio_client.py and webapp/server.py's Pull: /v1/organizations/users/ids lists the ids a
// key may read; /v1/sleep?date= per day; /v1/biometrics pages by last-timestamp (at most 50 rows a page).
export const API_BASE = "https://api.sensorbio.com";
const LOCAL = /^(localhost|127\.0\.0\.1)$/;

/** The API's address. A page served from this laptop may point at a local stand-in with #/connect?api=http://127.0.0.1:8797
 *  (for the mock in webapp/tools/sb_mock_api.py); a public page always talks to api.sensorbio.com. */
export function apiBase(query = {}) {
  const q = query.api;
  if (typeof location !== "undefined" && LOCAL.test(location.hostname) && q && /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(q)) return q;
  return API_BASE;
}

export class PullError extends Error {
  /** kind: "key" | "access" | "blocked" | "slow" | "nodata" | "server" | "stopped" */
  constructor(kind, message) { super(message); this.kind = kind; }
}
export const SAY = {
  key: "Sensor Bio did not accept that key. Check it was copied whole, with no spaces, and that it is the right type.",
  access: "That key cannot read this wearer's data. Pick another id, or ask your organisation's admin.",
  blocked: "This browser could not reach Sensor Bio. A content blocker, a company network or no internet can stop it. Check the connection and try again.",
  slow: "Sensor Bio is answering slowly right now. Try again in a minute.",
  nodata: "Sensor Bio has no sleep sessions for this wearer in the last 30 days. Wear the band to bed and sync it in the Sensor Bio app first.",
  server: "Sensor Bio answered with an error. Try again in a minute.",
  stopped: "Stopped.",
};

const wait = ms => new Promise(r => setTimeout(r, ms));
const pad = n => String(n).padStart(2, "0");
const localDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** One GET with a time limit. Returns parsed JSON, or null for "no data" (204, or a status in noneOn). */
async function get(base, auth, path, params, { noneOn = [], signal, timeoutMs = 20000, tries = 3 } = {}) {
  const url = new URL(base + path);
  for (const [k, v] of Object.entries(params || {})) if (v !== null && v !== undefined) url.searchParams.set(k, v);
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw new PullError("stopped", SAY.stopped);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs);
    const stop = () => ctl.abort();
    signal?.addEventListener("abort", stop, { once: true });
    let r;
    try {
      r = await fetch(url, { headers: { Authorization: auth, Accept: "application/json" }, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: ctl.signal });
    } catch (err) {
      if (signal?.aborted) throw new PullError("stopped", SAY.stopped);
      const kind = ctl.signal.aborted ? "slow" : "blocked";
      if (attempt + 1 < tries) { await wait(800 * (attempt + 1)); continue; }
      throw new PullError(kind, SAY[kind]);
    } finally { clearTimeout(timer); signal?.removeEventListener("abort", stop); }
    if (r.status === 204 || noneOn.includes(r.status)) return null;
    if (r.status === 401) throw new PullError("key", SAY.key);
    if (r.status === 403) throw new PullError("access", SAY.access);
    if ((r.status === 429 || r.status >= 500) && attempt + 1 < tries) { await wait(1500 * (attempt + 1)); continue; }
    if (!r.ok) throw new PullError(r.status === 429 ? "slow" : "server", r.status === 429 ? SAY.slow : SAY.server);
    const text = await r.text();
    if (!text) return null;
    try { return JSON.parse(text); } catch { throw new PullError("server", SAY.server); }
  }
}

/** "APIKey <key>" for an organisation API key, "Bearer <token>" for a personal access token (the second auth mode). */
export const authOf = (key, mode) => `${mode === "token" ? "Bearer" : "APIKey"} ${String(key).trim()}`;

/** The user ids this key may read (API key only). Never names or emails: this endpoint returns ids alone. */
export async function listUserIds({ base, key, mode, signal }) {
  const body = await get(base, authOf(key, mode), "/v1/organizations/users/ids", null, { signal, tries: 2 });
  const ids = (body && (body.user_ids || body.data || body.ids)) || [];
  return (Array.isArray(ids) ? ids : []).map(String).filter(Boolean);
}

/**
 * Pull what the visitor state needs: sleep sessions for the last `days` local dates, and the 5-minute readings of the
 * last `readingDays` days. onStep({step, ...}) is called as each part lands, for the progress receipt.
 * Returns { sleep: {date: [sessions]}, biometrics: [rows], asked: {days, readingDays} }.
 */
export async function pullBand({ base, key, mode, userId, days = 30, readingDays = 7, onStep = () => {}, signal }) {
  const auth = authOf(key, mode), user = mode === "token" ? {} : { user_id: userId };
  const today = new Date(), dates = [];
  for (let i = 0; i <= days; i++) dates.push(localDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)));
  dates.reverse();

  // nights: four dates at a time
  const sleep = {};
  let done = 0, found = 0, next = 0;
  onStep({ step: "nights", done, total: dates.length, found });
  const worker = async () => {
    while (next < dates.length) {
      const d = dates[next++];
      const body = await get(base, auth, "/v1/sleep", { date: d, ...user }, { noneOn: [400, 404], signal });
      const rows = body && Array.isArray(body.data) ? body.data : Array.isArray(body) ? body : [];
      if (rows.length) { sleep[d] = rows; found++; }
      done++;
      onStep({ step: "nights", done, total: dates.length, found });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);

  // readings: one watermark stream, page after page
  const since = Date.now() - readingDays * 86400000, biometrics = [];
  let last = since;
  onStep({ step: "readings", found: 0, pages: 0 });
  for (let page = 1; page <= 600; page++) {
    const body = await get(base, auth, "/v1/biometrics", { "last-timestamp": last, limit: 500, ...user }, { signal });
    const rows = (body && Array.isArray(body.data) ? body.data : []).filter(r => r && typeof r === "object");
    if (!rows.length) break;
    biometrics.push(...rows);
    onStep({ step: "readings", found: biometrics.length, pages: page });
    const stamps = rows.map(r => r.timestamp).filter(t => typeof t === "number");
    const top = stamps.length ? Math.max(...stamps) : null;
    if (top === null || top <= last) break;
    last = top;
  }
  return { sleep, biometrics, asked: { days: dates.length, readingDays } };
}
