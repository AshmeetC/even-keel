// Secrets, sealing and signing for the account functions. Every secret comes from the environment; nothing here is logged.
//   EK_DATA_KEY        encrypts every stored value (AES-256-GCM) and derives the opaque names records are stored under
//   EK_SESSION_SECRET  signs the session cookie (HMAC-SHA256)
//   EK_CLAIM_SECRET    makes claim codes: first 12 characters of base32(HMAC-SHA256(secret, user_id))
import crypto from "node:crypto";

export class ConfigError extends Error {}

function secret(name) {
  const v = (process.env[name] || "").trim();
  if (v.length < 16) throw new ConfigError(`${name} is not set on the server.`);
  return v;
}
/** 32 bytes from a secret: base64 or hex of 32 bytes is used as is, anything else is hashed. */
function key32(name) {
  const v = secret(name);
  if (/^[0-9a-f]{64}$/i.test(v)) return Buffer.from(v, "hex");
  const b = Buffer.from(v, "base64");
  if (b.length === 32 && /^[A-Za-z0-9+/=_-]+$/.test(v)) return b;
  return crypto.createHash("sha256").update(v).digest();
}
const sub = (k, label) => crypto.createHmac("sha256", k).update(label).digest();

export const b64u = buf => Buffer.from(buf).toString("base64url");

/** Encrypt a JSON value. The AAD binds the ciphertext to the record's name, so a record copied to another name will not open. */
export function seal(value, aad) {
  const key = sub(key32("EK_DATA_KEY"), "ek-seal-v1"), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  c.setAAD(Buffer.from(String(aad)));
  const ct = Buffer.concat([c.update(Buffer.from(JSON.stringify(value), "utf8")), c.final()]);
  return Buffer.concat([Buffer.from("ek1"), iv, c.getAuthTag(), ct]);
}
export function open(buf, aad) {
  buf = Buffer.from(buf);
  if (buf.length < 31 || buf.subarray(0, 3).toString() !== "ek1") throw new Error("stored record has an unknown format");
  const key = sub(key32("EK_DATA_KEY"), "ek-seal-v1");
  const d = crypto.createDecipheriv("aes-256-gcm", key, buf.subarray(3, 15));
  d.setAAD(Buffer.from(String(aad)));
  d.setAuthTag(buf.subarray(15, 31));
  return JSON.parse(Buffer.concat([d.update(buf.subarray(31)), d.final()]).toString("utf8"));
}
/** An opaque, stable name for a record about `value` (a handle, a user id): the store never holds readable names. */
export function blind(kind, value) {
  return crypto.createHmac("sha256", sub(key32("EK_DATA_KEY"), "ek-blind-v1")).update(kind + "\0" + value).digest("base64url").slice(0, 32);
}

export function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  if (x.length !== y.length) { crypto.timingSafeEqual(x, x); return false; }
  return crypto.timingSafeEqual(x, y);
}

/* ---------- passwords: scrypt with a per-account salt ---------- */
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const scrypt = (pw, salt) => new Promise((res, rej) => crypto.scrypt(String(pw).normalize("NFKC"), salt, 32, SCRYPT, (e, k) => e ? rej(e) : res(k)));
export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return { salt: b64u(salt), hash: b64u(await scrypt(pw, salt)), algo: "scrypt-16384-8-1" };
}
export async function checkPassword(pw, rec) {
  if (!rec) { await scrypt(pw, Buffer.alloc(16)); return false; }        // same work for an unknown handle
  const got = await scrypt(pw, Buffer.from(rec.salt, "base64url"));
  return safeEqual(b64u(got), rec.hash);
}

/* ---------- sessions: base64url(json).base64url(hmac) ---------- */
export const SESSION_DAYS = 14;
export function signSession(payload) {
  const body = b64u(JSON.stringify(payload));
  const mac = crypto.createHmac("sha256", secret("EK_SESSION_SECRET")).update(body).digest("base64url");
  return body + "." + mac;
}
export function verifySession(token) {
  if (typeof token !== "string" || token.length > 600) return null;
  const [body, mac, extra] = token.split(".");
  if (!body || !mac || extra !== undefined) return null;
  const want = crypto.createHmac("sha256", secret("EK_SESSION_SECRET")).update(body).digest("base64url");
  if (!safeEqual(mac, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!p || typeof p.a !== "string" || typeof p.exp !== "number" || p.exp < Date.now()) return null;
    return p;
  } catch { return null; }
}

/* ---------- claim codes ---------- */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(buf) {
  let bits = 0, val = 0, out = "";
  for (const byte of buf) { val = (val << 8) | byte; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
export function claimCode(userId, claimSecret = secret("EK_CLAIM_SECRET")) {
  return base32(crypto.createHmac("sha256", claimSecret).update(String(userId)).digest()).slice(0, 12);
}
export const normalizeCode = c => String(c || "").toUpperCase().replace(/[^A-Z2-7]/g, "");

export const newId = () => base32(crypto.randomBytes(15)).toLowerCase();   // 24 characters, opaque
