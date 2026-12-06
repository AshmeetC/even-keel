// Local development for Even Keel accounts: the account functions (webapp/vercel/api) plus the static app on one port,
// and a mock Sensor Bio API on another that replays the presenter's own merged pull under made-up user ids.
//
//   node webapp/tools/accounts_dev.mjs                 app http://127.0.0.1:8786/#/account, mock API on 8787
//   node webapp/tools/accounts_dev.mjs --port 8796 --mock-port 8797 --merged <folder> --store <folder>
//
// Everything here is throwaway: random secrets made at start, fake keys, a store in a temp folder. Nothing reaches
// api.sensorbio.com. The mock speaks HTTP/2 in clear text, like the real API speaks HTTP/2 over TLS.
// Mock users:  ek-mock-user-a  the presenter's pull as it is            (our organisation, fake org key)
//              ek-mock-user-b  the same pull with different numbers     (our organisation, fake org key)
//              ek-mock-other-c the same pull with other numbers again   (another organisation, its own fake key)
import http from "node:http";
import http2 from "node:http2";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEBAPP = path.resolve(HERE, "..");
const VERCEL = path.join(WEBAPP, "vercel");

function arg(name, dflt) { const i = process.argv.indexOf("--" + name); return i > 0 ? process.argv[i + 1] : dflt; }
function findMerged() {
  const live = "E:/sensorbio/data/live";
  try { for (const d of fs.readdirSync(live)) { const m = path.join(live, d, "merged"); if (fs.existsSync(path.join(m, "sleep.json"))) return m; } } catch {}
  return null;
}

export const MOCK_USERS = { A: "ek-mock-user-a", B: "ek-mock-user-b", C: "ek-mock-other-c" };

/* ---------------- the mock Sensor Bio API ---------------- */
function loadPull(dir) {
  const read = f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f + ".json"), "utf8")); } catch { return null; } };
  return { biometrics: read("biometrics") || [], steps: read("steps") || [], activities: read("activities") || [], sleep: read("sleep") || {},
    sleep_day: read("sleep_day") || {}, scores: read("scores") || {}, device_info: read("device_info") || {}, activity_ts: read("activity_ts") || [] };
}
/** Different numbers for a different made-up person: heart rates up, variation down, breathing up, steps doubled. */
function shift(v, k = "", s = 1) {
  if (Array.isArray(v)) return v.map(x => shift(x, k, s));
  if (v && typeof v === "object") { const o = {}; for (const [kk, x] of Object.entries(v)) o[kk] = shift(x, kk, s); return o; }
  if (typeof v !== "number" || /time|timestamp|_ms|tz_offset|date|duration|start|end/i.test(k)) return v;
  if (/brpm/i.test(k)) return Math.round((v + 2 * s) * 10) / 10;
  if (/bpm/i.test(k)) return Math.round((v + 7 * s) * 10) / 10;
  if (/hrv/i.test(k)) return Math.round(v * (1 - 0.2 * s) * 10) / 10;
  if (/^steps$/i.test(k)) return v * (1 + s);
  return v;
}
export function startMock({ port, merged, orgKey, otherKey, sdkKey, log = console.log }) {
  const base = loadPull(merged);
  const people = { [MOCK_USERS.A]: { org: "org", d: base }, [MOCK_USERS.B]: { org: "org", d: shift(base, "", 1) }, [MOCK_USERS.C]: { org: "other", d: shift(base, "", 2) } };
  const keys = { [orgKey]: "org", [otherKey]: "other" };
  const server = http2.createServer();
  server.on("stream", async (stream, headers) => {
    const url = new URL(headers[":path"], "http://mock"), p = url.pathname, q = url.searchParams, method = headers[":method"];
    const auth = String(headers.authorization || "");
    let status = 200, body = null, who = "none";
    const reply = () => {
      log(`[mock] ${method} ${p} user_id=${q.get("user_id") || "-"} auth=${who} status=${status}`);
      if (status === 204) { stream.respond({ ":status": 204 }, { endStream: true }); return; }
      stream.respond({ ":status": status, "content-type": "application/json" });
      stream.end(body === null ? "" : JSON.stringify(body));
    };
    if (method === "POST" && p === "/sdk/v1/token") {
      who = auth === `SDKKey ${sdkKey}` ? "sdk" : "bad";
      if (who !== "sdk") { status = 401; body = { status: 401, title: "Unauthorized" }; }
      else body = { sdk_token: "sbst_mock_" + crypto.randomBytes(8).toString("hex"), organization_id: "00000000-0000-4000-8000-00000000mock", sdk_key_id: "mock", expires_in_seconds: 300 };
      return reply();
    }
    const m = /^APIKey (.+)$/.exec(auth), org = m ? keys[m[1]] : null;
    who = org || (m ? "bad" : "none");
    if (!org) { status = 401; body = { status: 401, title: "Unauthorized" }; return reply(); }
    const person = people[q.get("user_id") || ""];
    if (!person || person.org !== org) { status = 403; body = { status: 403, title: "Forbidden" }; return reply(); }
    const d = person.d, date = q.get("date");
    const page = rows => {
      const last = Number(q.get("last-timestamp") || 0);
      const out = rows.filter(r => r.timestamp > last).sort((a, b) => a.timestamp - b.timestamp).slice(0, 50);
      return out.length ? { data: out } : null;
    };
    switch (p) {
      case "/v1/device-info":   // EK_DEV_DEVICE_INFO_DELAY_MS: a slow key check, for the stale-write test
        if (Number(process.env.EK_DEV_DEVICE_INFO_DELAY_MS) > 0) await new Promise(res => setTimeout(res, Number(process.env.EK_DEV_DEVICE_INFO_DELAY_MS)));
        body = d.device_info; break;
      case "/v1/sleep": body = date && d.sleep[date] ? { data: d.sleep[date] } : null; break;
      case "/v1/sleep/details/day": body = date && d.sleep_day[date] ? d.sleep_day[date] : null; break;
      case "/v1/scores": body = date && d.scores[date] ? d.scores[date] : null; break;
      case "/v1/biometrics": body = page(d.biometrics); break;
      case "/v1/steps": body = page(d.steps); break;
      case "/v1/activities": body = page(d.activities); break;
      case "/v1/timeseries/activity-normalized": {
        const a = Number(q.get("start_timestamp_ms") || 0), b = Number(q.get("end_timestamp_ms") || 0);
        const rows = d.activity_ts.filter(r => r.timestamp >= a && r.timestamp < b);
        body = rows.length ? { data: rows } : null; break;
      }
      default: status = 404; body = { status: 404, title: "Not found" };
    }
    if (body === null && status === 200) status = 204;
    reply();
  });
  return new Promise((res, rej) => { server.once("error", rej); server.listen(port, "127.0.0.1", () => res(server)); });
}

/* ---------------- the app: static files plus the account functions ---------------- */
const ROUTES = {
  "/api/auth/signup": "api/auth/signup.js", "/api/auth/signin": "api/auth/signin.js", "/api/auth/signout": "api/auth/signout.js",
  "/api/me": "api/me/index.js", "/api/me/saved": "api/me/saved.js",
  "/api/band/claim": "api/band/claim.js", "/api/band/key": "api/band/key.js", "/api/band/get": "api/band/get.js", "/api/band/unlink": "api/band/unlink.js",
  "/api/sdk/token": "api/sdk/token.js",
};
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".wasm": "application/wasm" };
export async function startApp({ port, log = console.log }) {
  const mods = {};
  for (const [r, f] of Object.entries(ROUTES)) mods[r] = (await import(pathToFileURL(path.join(VERCEL, f)).href)).default;
  const server = http.createServer(async (req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.startsWith("/api/")) {
      const h = mods[p];
      if (!h) { res.statusCode = 404; res.setHeader("Content-Type", "application/json"); return res.end('{"error":"not found"}'); }
      await h(req, res);
      log(`[dev] ${req.method} ${p} ${res.statusCode}`);
      return;
    }
    const file = path.resolve(WEBAPP, "." + (p.endsWith("/") ? p + "index.html" : p));
    if (!file.startsWith(WEBAPP + path.sep) || file.includes(path.sep + "vercel" + path.sep) || file.includes(path.sep + "tools" + path.sep)) { res.statusCode = 404; return res.end(); }
    fs.readFile(file, (err, buf) => {
      if (err) { res.statusCode = 404; return res.end("not found"); }
      res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
      res.setHeader("Cache-Control", "no-store");
      res.end(buf);
    });
  });
  return new Promise((r, rej) => { server.once("error", rej); server.listen(port, "127.0.0.1", () => r(server)); });
}

/* ---------------- run ---------------- */
const rand = n => crypto.randomBytes(n).toString("base64url");
export async function main() {
  const port = Number(arg("port", 8786)), mockPort = Number(arg("mock-port", 8787));
  const merged = arg("merged", findMerged());
  if (!merged) { console.error("No merged pull found. Pass --merged <folder>."); process.exit(2); }
  const store = arg("store", fs.mkdtempSync(path.join(os.tmpdir(), "ek-accounts-")));
  // throwaway secrets, unless the caller (the test) passes its own fake ones
  const env = process.env;
  env.EK_SESSION_SECRET = env.EK_DEV_SESSION_SECRET || rand(32);
  env.EK_DATA_KEY = env.EK_DEV_DATA_KEY || rand(32);
  env.EK_CLAIM_SECRET = env.EK_DEV_CLAIM_SECRET || rand(32);
  env.SENSORBIO_API_KEY = env.EK_DEV_ORG_KEY || "fake-org-key-" + rand(12);
  env.SENSORBIO_SDK_KEY = env.EK_DEV_SDK_KEY || "fake-sdk-key-" + rand(12);
  const otherKey = env.EK_DEV_OTHER_KEY || "fake-other-org-key-" + rand(12);
  env.EK_STORE_DIR = store;
  delete env.BLOB_READ_WRITE_TOKEN; delete env.BLOB_STORE_ID;
  const mock = await startMock({ port: mockPort, merged, orgKey: env.SENSORBIO_API_KEY, otherKey, sdkKey: env.SENSORBIO_SDK_KEY });
  const realMock = mock.address().port;
  env.SENSORBIO_BASE_URL = `http://127.0.0.1:${realMock}`;
  const app = await startApp({ port });
  const realPort = app.address().port;
  const { claimCode } = await import(pathToFileURL(path.join(VERCEL, "lib", "crypto.js")).href);
  console.log(`[dev] app      http://127.0.0.1:${realPort}/#/account`);
  console.log(`[dev] mock API http://127.0.0.1:${realMock} (HTTP/2, clear text)`);
  console.log(`[dev] store    ${store}`);
  console.log(`[dev] claim codes for this run only (throwaway secret):`);
  console.log(`[dev]   ${MOCK_USERS.A}  ${claimCode(MOCK_USERS.A)}`);
  console.log(`[dev]   ${MOCK_USERS.B}  ${claimCode(MOCK_USERS.B)}`);
  console.log(`[dev] ready`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e && e.message); process.exit(1); });
