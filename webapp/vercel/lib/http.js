// Plain (req, res) helpers for the account functions: JSON in and out, cookies, the Origin check, scrubbed logging.
import { ConfigError } from "./crypto.js";

export class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

const SECRET_ENV = ["SENSORBIO_API_KEY", "SENSORBIO_SDK_KEY", "EK_SESSION_SECRET", "EK_DATA_KEY", "EK_CLAIM_SECRET", "BLOB_READ_WRITE_TOKEN"];
/** Remove every secret we know of, and anything shaped like a Sensor Bio key or token, from a string. */
export function scrub(s, extra = []) {
  let out = String(s ?? "");
  for (const v of [...SECRET_ENV.map(k => (process.env[k] || "").trim()), ...extra]) if (v && v.length >= 6) out = out.split(v).join("[hidden]");
  return out.replace(/\b(sb[a-z]{2}_)[A-Za-z0-9._-]{6,}/g, "$1[hidden]").replace(/(APIKey|SDKKey|Bearer)\s+\S+/gi, "$1 [hidden]");
}
export function logError(where, err) { console.error(`[accounts] ${where}: ${scrub(err && err.name)} ${scrub(err && err.message)}`.slice(0, 400)); }

export function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(body === undefined ? "" : JSON.stringify(body));
}

export function query(req) { return new URL(req.url || "/", "http://x").searchParams; }

const MAX_BODY = 64 * 1024;
export async function readJSON(req, max = MAX_BODY) {
  const ct = String(req.headers["content-type"] || "");
  if (!/^application\/json\b/i.test(ct)) throw new HttpError(415, "Send JSON.");
  let raw, pre;
  try { pre = req.body; } catch { throw new HttpError(400, "That was not valid JSON."); }   // Vercel's parsed body is a getter that throws on bad JSON
  if (pre !== undefined && pre !== null) {                               // Vercel may have read the body already
    if (typeof pre === "object" && !Buffer.isBuffer(pre)) { raw = JSON.stringify(pre); }
    else raw = String(pre);
  } else {
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > max) throw new HttpError(413, "That is too much to send at once."); chunks.push(c); }
    raw = Buffer.concat(chunks).toString("utf8");
  }
  if (raw.length > max) throw new HttpError(413, "That is too much to send at once.");
  try { const v = JSON.parse(raw || "{}"); if (!v || typeof v !== "object" || Array.isArray(v)) throw 0; return v; }
  catch { throw new HttpError(400, "That was not valid JSON."); }
}

export function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    const v = part.slice(i + 1).trim();
    try { out[part.slice(0, i).trim()] = decodeURIComponent(v); } catch { out[part.slice(0, i).trim()] = v; }   // a malformed cookie must not break every request
  }
  return out;
}

/** Where the request came from, for attempt limits. On Vercel the first x-forwarded-for entry is the visitor. */
export function clientAddress(req) {
  const xf = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return xf || String(req.headers["x-real-ip"] || "") || req.socket?.remoteAddress || "unknown";
}

/** State-changing requests must come from a page on this same site. */
export function checkOrigin(req) {
  const origin = String(req.headers.origin || "");
  if (!origin) throw new HttpError(403, "This request has no origin, so it was refused.");
  let host;
  try { host = new URL(origin).host; } catch { throw new HttpError(403, "This request came from another site, so it was refused."); }
  const own = String(req.headers["x-forwarded-host"] || req.headers.host || "");
  const extra = String(process.env.EK_ALLOWED_ORIGINS || "").split(",").map(s => s.trim()).filter(Boolean);
  if (host !== own && !extra.includes(origin)) throw new HttpError(403, "This request came from another site, so it was refused.");
}

/** Wrap a handler: methods, the Origin check for anything that changes state, and errors as JSON without secrets. */
export function handler(methods, fn) {
  return async function (req, res) {
    try {
      const m = req.method || "GET";
      if (!methods[m]) return send(res, 405, { error: "That method is not allowed here." }, { Allow: Object.keys(methods).join(", ") });
      if (m !== "GET" && m !== "HEAD") checkOrigin(req);
      await methods[m](req, res);
    } catch (err) {
      if (err instanceof HttpError) return send(res, err.status, { error: err.message, ...err.extra });
      if (err instanceof ConfigError) { logError("config", err); return send(res, 503, { error: "Accounts are not set up on this server yet." }); }
      logError(req.url && req.url.split("?")[0], err);
      send(res, 500, { error: "Something went wrong on the server. Nothing was changed that you can see; try again." });
    }
  };
}
