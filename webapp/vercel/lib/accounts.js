// Accounts, sessions, attempt limits and the band link. Record names in the store:
//   h/<blind(handle)>   -> {id}                      the handle index (handles are kept lower case)
//   a/<id>              -> the account (handle, scrypt hash and salt, session version, link)
//   c/<blind(user_id)>  -> {id}                      one Sensor Bio user id belongs to one account only
//   s/<id>              -> the account's saved items (one small JSON document)
//   r/<blind(kind,who)> -> {n, reset}                attempt counters
// The link is {user_id, via: "claim" | "key" | "sdk", linked_ms, key?}. key (door b only) is stored sealed with the rest
// of the record and is never sent to the browser.
import { store } from "./store.js";
import { blind, hashPassword, checkPassword, signSession, verifySession, SESSION_DAYS, newId } from "./crypto.js";
import { HttpError, cookies, clientAddress } from "./http.js";

export const COOKIE = "ek_session";
export const HANDLE_RE = /^[A-Za-z0-9-]{3,20}$/;
export const USER_ID_RE = /^[A-Za-z0-9_-]{4,80}$/;

export function validHandle(h) {
  if (typeof h !== "string" || !HANDLE_RE.test(h)) throw new HttpError(400, "A handle is 3 to 20 letters, digits or dashes.");
  return h.toLowerCase();
}
export function validPassword(p) {
  if (typeof p !== "string" || p.length < 10 || p.length > 200) throw new HttpError(400, "A password is 10 to 200 characters.");
  return p;
}

/* ---------- attempt limits ---------- */
export const LIMITS = {
  signinHandle: { max: 8, windowMs: 15 * 60e3 },     // failed sign-ins for one handle
  signinAddr: { max: 30, windowMs: 15 * 60e3 },      // failed sign-ins from one address
  signupAddr: { max: 20, windowMs: 60 * 60e3 },      // new accounts from one address
  claimAccount: { max: 6, windowMs: 60 * 60e3 },     // wrong claim codes for one account
  claimAddr: { max: 20, windowMs: 60 * 60e3 },
  keyAccount: { max: 10, windowMs: 60 * 60e3 },      // own-key checks for one account
  tokenAccount: { max: 20, windowMs: 60 * 60e3 },    // SDK tokens minted for one account
};
const rateKey = (kind, who) => "r/" + blind("rate", kind + "\0" + who);
export async function overLimit(kind, who) {
  const L = LIMITS[kind], r = await store.get(rateKey(kind, who));
  return !!(r && r.reset > Date.now() && r.n >= L.max);
}
export async function hit(kind, who) {
  const L = LIMITS[kind], k = rateKey(kind, who), now = Date.now();
  const r = await store.get(k);
  const next = r && r.reset > now ? { n: r.n + 1, reset: r.reset } : { n: 1, reset: now + L.windowMs };
  await store.put(k, next);
  return next;
}
export async function guard(kinds) {
  for (const [kind, who] of kinds) if (await overLimit(kind, who)) throw new HttpError(429, "Too many tries. Wait a while and try again.");
}
export const addr = req => clientAddress(req);

/* ---------- accounts ---------- */
const handleKey = h => "h/" + blind("handle", h.toLowerCase());
const accountKey = id => "a/" + id;
const claimKey = uid => "c/" + blind("uid", uid);
export const savedKey = id => "s/" + id;

export async function createAccount(handle, password) {
  const h = validHandle(handle);
  validPassword(password);
  if (await store.get(handleKey(h))) throw new HttpError(409, "That handle is taken. Pick another.");
  const id = newId();
  const acct = { id, handle: h, pw: await hashPassword(password), created_ms: Date.now(), sv: 1, link: null };
  // reserve the handle atomically first, so two sign-ups at the same instant cannot both get it
  if (!(await store.add(handleKey(h), { id }))) throw new HttpError(409, "That handle is taken. Pick another.");
  try { await store.put(accountKey(id), acct); }
  catch (e) { await store.del(handleKey(h)).catch(() => {}); throw e; }
  return acct;
}
/** The account for a handle and password, or null. Unknown handle and wrong password take the same time and give the same null. */
export async function checkLogin(handle, password) {
  const h = typeof handle === "string" && HANDLE_RE.test(handle) ? handle.toLowerCase() : null;
  const idx = h ? await store.get(handleKey(h)) : null;
  const acct = idx ? await store.get(accountKey(idx.id)) : null;
  const ok = await checkPassword(String(password ?? ""), acct ? acct.pw : null);
  return ok && acct ? acct : null;
}
export const getAccount = id => store.get(accountKey(id));
export const saveAccount = acct => store.put(accountKey(acct.id), acct);

export async function deleteAccount(acct) {
  // the account record goes first (its sessions stop at once), the band reservation last
  await store.del(accountKey(acct.id));
  await store.del(savedKey(acct.id));
  const idx = await store.get(handleKey(acct.handle));
  if (idx && idx.id === acct.id) await store.del(handleKey(acct.handle));
  if (acct.link) { const c = await store.get(claimKey(acct.link.user_id)); if (c && c.id === acct.id) await store.del(claimKey(acct.link.user_id)); }
}

/* ---------- the band link ---------- */
/** Link a Sensor Bio user id to this account. One user id belongs to one account only. */
export async function link(acct, userId, via, extra = {}) {
  if (acct.link) throw new HttpError(409, "This account already has a band. Unlink it first.");
  // Only bands read with OUR organisation key (claim, sdk) are reserved to one account. A door b link reads with the
  // person's own key, so it reserves nothing: otherwise anyone with any key could block one of our user ids from its claim.
  if (via !== "key") {
    // create-if-absent, so two claims at the same instant cannot both win
    const k = claimKey(userId);
    if (!(await store.add(k, { id: acct.id }))) {
      const owner = await store.get(k);
      if (!owner || owner.id !== acct.id) throw new HttpError(409, "That band is already linked to another account.");
    }
  }
  acct.link = { user_id: userId, via, linked_ms: Date.now(), ...extra };
  await saveAccount(acct);
  return acct;
}
export async function unlink(acct) {
  if (!acct.link) return acct;
  // the account lets go first, then the band is freed: a failure halfway never leaves a band read by two accounts
  const k = claimKey(acct.link.user_id);
  acct.link = null;
  await saveAccount(acct);
  const owner = await store.get(k);
  if (owner && owner.id === acct.id) await store.del(k);
  return acct;
}

/** What the browser may see about an account. Never the key, never the password hash. */
export function publicView(acct) {
  const l = acct.link;
  return {
    signed_in: true, handle: acct.handle, created_ms: acct.created_ms,
    band: l ? { via: l.via, linked_ms: l.linked_ms, user_id_end: String(l.user_id).slice(-4) } : null,
  };
}

/* ---------- sessions ---------- */
export function sessionCookie(acct) {
  const maxAge = SESSION_DAYS * 86400;
  const token = signSession({ a: acct.id, sv: acct.sv, exp: Date.now() + maxAge * 1000 });
  return `${COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}
export const clearCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

/** The signed-in account, or null. A session dies when its account is deleted or signs out (sv changes). */
export async function currentAccount(req) {
  const p = verifySession(cookies(req)[COOKIE]);
  if (!p) return null;
  const acct = await getAccount(p.a);
  if (!acct || acct.sv !== p.sv) return null;
  return acct;
}
export async function requireAccount(req) {
  const acct = await currentAccount(req);
  if (!acct) throw new HttpError(401, "Sign in first.");
  return acct;
}
