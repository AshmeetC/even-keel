// Evidence cards: check in the browser that a card was not edited after the team signed it.
// Dependency-free ES module. Cards and the public key come from appdata/cards.json and
// appdata/cards_public_key.json (written by features/tools/mint_cards.py).
//
//   import { verify_all } from "./js/cards.js";
//   const doc = await (await fetch("appdata/cards.json")).json();
//   const key = await (await fetch("appdata/cards_public_key.json")).json();
//   const report = await verify_all(doc, key);      // never throws
//   report.status   "valid" | "invalid" | "unsupported"
//   report.by_id[card.card_id].status   "valid" | "invalid" | "unsupported" | "malformed"
//
// Ed25519 runs in WebCrypto (crypto.subtle). Native support: Chrome and Edge 137+ (May 2025),
// Firefox 129+ (August 2024), Safari 17.0+ (September 2023), Node 20+ (tested on Node 22 only; the browser
// versions are from caniuse / MDN, not from our own test runs). crypto.subtle exists only in a secure
// context (https, http://localhost, and file:// in current browsers); on plain http to another host it is missing.
// In both cases the functions return status "unsupported" ("cannot verify in this browser") rather than
// throwing, and the app must then show the card as unverified, never as valid.
//
// A valid signature means: this card is byte-for-byte what the team's key signed. It is not a third-party audit.

export const BROWSER_SUPPORT =
  "Chrome and Edge 137+, Firefox 129+, Safari 17+, Node 20+; needs a secure context (https or localhost).";
export const CANNOT_VERIFY = "cannot verify in this browser";

// ---- canonical JSON: sorted keys, no spaces, numbers as JavaScript prints them (RFC 8785).
// mint_cards.py builds the same text in Python; the signature is over its UTF-8 bytes.
export function canonical_json(value) {
  if (value === null) return "null";
  const t = typeof value;
  if (t === "boolean") return value ? "true" : "false";
  if (t === "string") return JSON.stringify(value);
  if (t === "number") {
    if (!Number.isFinite(value)) throw new TypeError("NaN and Infinity cannot be signed");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return "[" + value.map(canonical_json).join(",") + "]";
  if (t === "object") {
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonical_json(value[k])).join(",") + "}";
  }
  throw new TypeError("cannot canonicalise a " + t);
}

// The exact text that was signed for a card (or for the manifest): everything except its "signature" field.
export function canonical(card) {
  const body = {};
  for (const k of Object.keys(card)) if (k !== "signature") body[k] = card[k];
  return canonical_json(body);
}

function b64_bytes(text) {
  const bin = atob(String(text).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function hex(bytes) {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += b.toString(16).padStart(2, "0");
  return s;
}

function result(status, reason, extra) {
  return { status, ok: status === "valid", reason, ...extra };
}

function is_crypto_key(k) {
  return k && typeof k === "object" && typeof k.type === "string" && k.algorithm && typeof k.algorithm === "object";
}

// Turn the contents of cards_public_key.json (or a base64 string, or 32 raw bytes, or a CryptoKey) into a
// verifying key. Returns {status:"ok", key, key_id} | {status:"unsupported", reason} | {status:"malformed", reason}.
export async function import_public_key(publicKey, options = {}) {
  if (publicKey && publicKey.status === "ok" && publicKey.key) return publicKey;
  const c = "crypto" in options ? options.crypto : globalThis.crypto;
  if (!c || !c.subtle) {
    const secure = typeof globalThis.isSecureContext === "boolean" ? globalThis.isSecureContext : null;
    return {
      status: "unsupported",
      reason: CANNOT_VERIFY + ": crypto.subtle is missing" +
        (secure === false ? " because this page is not served over https or localhost" : "") +
        ". Supported: " + BROWSER_SUPPORT,
    };
  }
  if (is_crypto_key(publicKey)) return { status: "ok", key: publicKey, key_id: null, subtle: c.subtle };
  let raw;
  let key_id = null;
  try {
    if (publicKey instanceof Uint8Array) raw = publicKey;
    else if (typeof publicKey === "string") raw = b64_bytes(publicKey);
    else if (publicKey && typeof publicKey.public_key_b64 === "string") {
      raw = b64_bytes(publicKey.public_key_b64);
      key_id = publicKey.key_id ?? null;
    } else if (publicKey && publicKey.jwk && typeof publicKey.jwk.x === "string") {
      raw = b64_bytes(publicKey.jwk.x);
      key_id = publicKey.key_id ?? null;
    }
  } catch {
    raw = undefined;
  }
  if (!raw || raw.length !== 32) {
    return { status: "malformed", reason: "the public key is not a 32-byte Ed25519 key" };
  }
  try {
    const key = await c.subtle.importKey("raw", raw, { name: "Ed25519" }, false, ["verify"]);
    return { status: "ok", key, key_id, subtle: c.subtle };
  } catch (e) {
    const name = e && e.name;
    if (name === "DataError" || name === "InvalidAccessError") {
      return { status: "malformed", reason: "the public key was rejected: " + (e.message || name) };
    }
    return {
      status: "unsupported",
      reason: CANNOT_VERIFY + ": it has no Ed25519 in WebCrypto (" + (name || "error") + "). Supported: " +
        BROWSER_SUPPORT,
    };
  }
}

// Can this browser verify cards at all? {supported: boolean, reason}
export async function support(options = {}) {
  // a published Ed25519 test key (RFC 8032, test 1): only used to see whether importKey accepts the algorithm
  const k = await import_public_key("11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo=", options);
  return { supported: k.status === "ok", reason: k.status === "ok" ? "Ed25519 available" : k.reason };
}

// Verify one card (or the manifest). Never throws. status:
//   "valid"        the card is exactly what the key signed
//   "invalid"      the content or the signature was changed, or another key signed it
//   "unsupported"  cannot verify in this browser: show the card as unverified
//   "malformed"    not a signed card, or not a usable public key
export async function verify_card(card, publicKey, options = {}) {
  const card_id = card && typeof card === "object" ? card.card_id ?? null : null;
  try {
    const sig = card && typeof card === "object" ? card.signature : null;
    if (!sig || typeof sig !== "object" || typeof sig.value !== "string") {
      return result("malformed", "the card has no signature", { card_id });
    }
    if (sig.alg !== "Ed25519") return result("malformed", "unknown signature algorithm", { card_id });
    const k = await import_public_key(publicKey, options);
    if (k.status !== "ok") return result(k.status, k.reason, { card_id });
    let sig_bytes;
    let message;
    try {
      sig_bytes = b64_bytes(sig.value);
      message = new TextEncoder().encode(canonical(card));
    } catch (e) {
      return result("malformed", "the card cannot be read: " + (e && e.message), { card_id });
    }
    if (sig_bytes.length !== 64) return result("invalid", "the signature is not 64 bytes", { card_id });
    let ok = false;
    try {
      ok = await k.subtle.verify({ name: "Ed25519" }, k.key, sig_bytes, message);
    } catch (e) {
      return result("invalid", "the signature could not be checked: " + (e && e.message), { card_id });
    }
    if (!ok) {
      const other_key = k.key_id && sig.key_id && k.key_id !== sig.key_id;
      return result("invalid", other_key
        ? "signed by a different key than the one supplied"
        : "the card does not match its signature: it was changed after signing", { card_id });
    }
    return result("valid", "matches the signature of key " + (k.key_id || sig.key_id || "supplied"), { card_id });
  } catch (e) {
    return result("malformed", "unexpected error: " + (e && e.message), { card_id });
  }
}

// Verify every card. `cards` is the whole cards.json document (then the signed manifest is checked too: no
// card removed, added or swapped for another signed card) or a plain array of cards. Never throws.
// Returns {status, ok, total, valid, invalid, unsupported, malformed, results, by_id, manifest, reason}.
export async function verify_all(cards, publicKey, options = {}) {
  const doc = Array.isArray(cards) ? null : cards;
  const list = Array.isArray(cards) ? cards : cards && Array.isArray(cards.cards) ? cards.cards : [];
  const out = { status: "invalid", ok: false, total: list.length, valid: 0, invalid: 0, unsupported: 0,
    malformed: 0, results: [], by_id: {}, manifest: { status: "not checked" }, reason: "" };
  try {
    const k = await import_public_key(publicKey, options);
    const key = k.status === "ok" ? k : publicKey;
    for (const card of list) {
      const r = await verify_card(card, key, options);
      out.results.push(r);
      out[r.status] += 1;
      if (r.card_id != null) out.by_id[r.card_id] = r;
    }
    if (k.status !== "ok") {
      out.status = k.status === "unsupported" ? "unsupported" : "invalid";
      out.reason = k.reason;
      if (doc && doc.manifest) out.manifest = { status: k.status, reason: k.reason };
      return out;
    }
    if (doc && doc.manifest) out.manifest = await check_manifest(doc.manifest, list, k, options);
    else if (doc) out.manifest = { status: "invalid", reason: "the document has no manifest" };
    const all_valid = list.length > 0 && out.valid === list.length;
    const manifest_ok = out.manifest.status === "valid" || out.manifest.status === "not checked";
    out.status = all_valid && manifest_ok ? "valid" : "invalid";
    out.ok = out.status === "valid";
    out.reason = out.ok
      ? `all ${list.length} cards match their signatures`
      : !all_valid
        ? `${list.length - out.valid} of ${list.length} cards do not verify`
        : "the set of cards differs from the signed manifest: " + out.manifest.reason;
    return out;
  } catch (e) {
    out.reason = "unexpected error: " + (e && e.message);
    return out;
  }
}

async function check_manifest(manifest, list, k, options) {
  const sig = await verify_card(manifest, k, options);
  if (sig.status !== "valid") return { status: sig.status, reason: "manifest: " + sig.reason };
  const listed = manifest.cards && typeof manifest.cards === "object" ? manifest.cards : {};
  const seen = new Set();
  const missing = [], unexpected = [], replaced = [], duplicated = [];
  for (const card of list) {
    const id = card && card.card_id;
    if (seen.has(id)) duplicated.push(id);
    seen.add(id);
    if (!Object.prototype.hasOwnProperty.call(listed, id)) { unexpected.push(id); continue; }
    let digest = null;
    try {
      digest = hex(await k.subtle.digest("SHA-256", new TextEncoder().encode(canonical(card))));
    } catch { /* counted as replaced below */ }
    if (digest !== listed[id]) replaced.push(id);
  }
  for (const id of Object.keys(listed)) if (!seen.has(id)) missing.push(id);
  const ok = !missing.length && !unexpected.length && !replaced.length && !duplicated.length;
  const parts = [];
  if (missing.length) parts.push(missing.length + " card(s) missing");
  if (unexpected.length) parts.push(unexpected.length + " card(s) not in the manifest");
  if (replaced.length) parts.push(replaced.length + " card(s) differ from the manifest");
  if (duplicated.length) parts.push(duplicated.length + " duplicated card(s)");
  return { status: ok ? "valid" : "invalid", reason: ok ? "every signed card is present, once" : parts.join(", "),
    missing, unexpected, replaced, duplicated, minted_at: manifest.minted_at ?? null,
    pending: manifest.pending ?? [], not_carded: manifest.not_carded ?? [] };
}
