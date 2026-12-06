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
// A valid signature means: this card's content (every field except "signature") is what the team's key signed.
// It is not a third-party audit, and it covers content, not file bytes (reformatting the file changes nothing).
//
// What is NOT signed, so never show it as verified: the top of cards.json outside the cards and the manifest
// ("about", "signing", "checks_at_mint", "intended_use", "schema"), and everything in cards_public_key.json except
// the key itself. Show only fields from inside a card or the manifest next to a "signature matches" badge.
//
// Key id: computed here from the key's bytes (first 16 hex of their SHA-256), never taken on trust from a file.
// To make a swapped key file fail, pin the id the team published:
//   verify_all(doc, key, { expected_key_id: "<the id printed on the slide>" })
// Use report.results[i] (same order as the cards) or report.by_id[card_id]; if two cards carry the same id,
// neither is reported valid.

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
// The text is built straight from the card's own keys: copying them into a fresh object first would silently
// drop a key named "__proto__" (assignment sets the prototype instead), letting an unsigned field ride along.
export function canonical(card) {
  const keys = Object.keys(card).filter((k) => k !== "signature" && card[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonical_json(card[k])).join(",") + "}";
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

function pin_mismatch(key_id, options) {
  const want = options && options.expected_key_id;
  if (want == null || key_id === want) return null;
  return { status: "invalid", reason: key_id
    ? `the supplied key (${key_id}) is not the expected key (${want})`
    : `cannot tell whether the supplied key is the expected key (${want})` };
}

// Turn the contents of cards_public_key.json (or a base64 string, or 32 raw bytes, or a CryptoKey) into a
// verifying key. Returns {status:"ok", key, key_id} | {status:"unsupported", reason} | {status:"malformed", reason}
// | {status:"invalid", reason} (only when options.expected_key_id is given and this is another key).
// key_id is computed from the key's bytes; a key file whose "key_id" text disagrees with its key is malformed.
export async function import_public_key(publicKey, options = {}) {
  if (publicKey && publicKey.status === "ok" && publicKey.key) return pin_mismatch(publicKey.key_id, options) || publicKey;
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
  if (is_crypto_key(publicKey)) {
    return pin_mismatch(null, options) || { status: "ok", key: publicKey, key_id: null, subtle: c.subtle };
  }
  let raw;
  let declared_id = null;
  try {
    if (publicKey instanceof Uint8Array) raw = publicKey;
    else if (typeof publicKey === "string") raw = b64_bytes(publicKey);
    else if (publicKey && typeof publicKey.public_key_b64 === "string") {
      raw = b64_bytes(publicKey.public_key_b64);
      declared_id = publicKey.key_id ?? null;
    } else if (publicKey && publicKey.jwk && typeof publicKey.jwk.x === "string") {
      raw = b64_bytes(publicKey.jwk.x);
      declared_id = publicKey.key_id ?? null;
    }
  } catch {
    raw = undefined;
  }
  if (!raw || raw.length !== 32) {
    return { status: "malformed", reason: "the public key is not a 32-byte Ed25519 key" };
  }
  try {
    const key = await c.subtle.importKey("raw", raw, { name: "Ed25519" }, false, ["verify"]);
    let key_id;
    try {
      key_id = hex(await c.subtle.digest("SHA-256", raw)).slice(0, 16);
    } catch (e) {
      return { status: "unsupported", reason: CANNOT_VERIFY + ": SHA-256 is not available (" + ((e && e.name) || "error") + ")" };
    }
    if (declared_id !== null && declared_id !== key_id) {
      return { status: "malformed", reason: "the key file's key_id does not belong to the key in it" };
    }
    return pin_mismatch(key_id, options) || { status: "ok", key, key_id, subtle: c.subtle };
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
    // the signature block is not itself signed, so it may hold nothing but the three known fields
    if (Object.keys(sig).some((f) => f !== "alg" && f !== "key_id" && f !== "value")) {
      return result("malformed", "the signature block has extra fields, which no signature covers", { card_id });
    }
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
    if (k.key_id && sig.key_id != null && sig.key_id !== k.key_id) {
      return result("invalid", "the card names a different key than the one its signature matches", { card_id });
    }
    return result("valid", "matches the signature of key " + (k.key_id || "supplied"), { card_id });
  } catch (e) {
    return result("malformed", "unexpected error: " + (e && e.message), { card_id });
  }
}

// Verify every card. `cards` is the whole cards.json document (then the signed manifest is checked too: no
// card removed, added or swapped for another signed card) or a plain array of cards. Never throws.
// Returns {status, ok, total, valid, invalid, unsupported, malformed, results, by_id, manifest, reason, key_id}.
// results[i] belongs to the i-th card. key_id is computed from the key's bytes: print that one, and pass
// options.expected_key_id to refuse any other key.
export async function verify_all(cards, publicKey, options = {}) {
  const doc = Array.isArray(cards) ? null : cards;
  const list = Array.isArray(cards) ? cards : cards && Array.isArray(cards.cards) ? cards.cards : [];
  const out = { status: "invalid", ok: false, total: list.length, valid: 0, invalid: 0, unsupported: 0,
    malformed: 0, results: [], by_id: Object.create(null), manifest: { status: "not checked" }, reason: "",
    key_id: null };
  try {
    const k = await import_public_key(publicKey, options);
    const key = k.status === "ok" ? k : publicKey;
    if (k.status === "ok") out.key_id = k.key_id;
    // An id that appears twice is never reported valid: otherwise a forged card could borrow the verdict of
    // the genuine card that shares its id (by_id has one slot per id).
    const slot = (id) => (id == null ? null : String(id));           // by_id keys are strings
    const times = new Map();
    for (const card of list) {
      const id = slot(card && typeof card === "object" ? card.card_id : null);
      times.set(id, (times.get(id) || 0) + 1);
    }
    for (const card of list) {
      let r = await verify_card(card, key, options);
      if (r.status === "valid" && times.get(slot(r.card_id)) > 1) {
        r = result("invalid", "more than one card carries this id, so none of them counts as verified", { card_id: r.card_id });
      }
      out.results.push(r);
      out[r.status] += 1;
      if (r.card_id != null && !(String(r.card_id) in out.by_id && out.by_id[r.card_id].status !== "valid")) {
        out.by_id[r.card_id] = r;
      }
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
