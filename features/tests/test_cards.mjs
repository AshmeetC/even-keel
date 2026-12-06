// Evidence cards: every card verifies, and any edit that changes a card makes verification fail.
// Run from the features folder:  node tests\test_cards.mjs      (Node 20+; reads ..\appdata\cards.json)
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  CANNOT_VERIFY, canonical, canonical_json, import_public_key, support, verify_all, verify_card,
} from "../js/cards.js";

const here = dirname(fileURLToPath(import.meta.url));
const appdata = join(here, "..", "..", "appdata");
const doc = JSON.parse(readFileSync(join(appdata, "cards.json"), "utf8"));
const pub = JSON.parse(readFileSync(join(appdata, "cards_public_key.json"), "utf8"));
const packaged = JSON.parse(readFileSync(join(here, "..", "results.json"), "utf8"));
const cards = doc.cards;

let failed = 0;
const report = [];
function check(name, ok, detail = "") {
  if (!ok) failed += 1;
  report.push(`${ok ? "ok  " : "FAIL"} ${name}${detail ? "  (" + detail + ")" : ""}`);
}
const clone = (x) => JSON.parse(JSON.stringify(x));
const DIGITS = "0123456789";

// every way of changing exactly one digit of a piece of text
function* digit_edits(text) {
  for (let i = 0; i < text.length; i++) {
    if (!DIGITS.includes(text[i])) continue;
    for (const d of DIGITS) if (d !== text[i]) yield text.slice(0, i) + d + text.slice(i + 1);
  }
}
// one different character at every position (every digit alternative where the character is a digit)
function* char_edits(text) {
  for (let i = 0; i < text.length; i++) {
    const alts = DIGITS.includes(text[i]) ? [...DIGITS].filter((d) => d !== text[i]) : [text[i] === "x" ? "y" : "x"];
    for (const a of alts) yield text.slice(0, i) + a + text.slice(i + 1);
  }
}

// ---- 1. canonical form agrees with RFC 8785 on the awkward cases
{
  const got = canonical_json({ b: 1.0, a: [1e21, 1e-7, 0.000001, 0.1 + 0.2, -0, 100, 1.5e300], "é": "ü\n\"", A: null, t: true });
  const want = '{"A":null,"a":[1e+21,1e-7,0.000001,0.30000000000000004,0,100,1.5e+300],"b":1,"t":true,"é":"ü\\n\\""}';
  check("canonical JSON: sorted keys, no spaces, JavaScript numbers", got === want, got === want ? "" : got);
  check("canonical(card) leaves out the signature", !canonical(cards[0]).includes('"signature"')
    && canonical(cards[0]) === canonical_json(Object.fromEntries(Object.entries(cards[0]).filter(([k]) => k !== "signature"))));
  let threw = false;
  try { canonical_json({ x: NaN }); } catch { threw = true; }
  check("canonical JSON refuses NaN", threw);
}

// ---- 2. every card verifies with the published key; the manifest lists exactly these cards
const key = await import_public_key(pub);
check("this runtime has Ed25519 in WebCrypto", key.status === "ok" && (await support()).supported, key.reason || "");
const all = await verify_all(doc, pub);
check(`all ${cards.length} cards verify`, all.status === "valid" && all.valid === cards.length && cards.length > 0,
  `${all.valid} valid, ${all.invalid} invalid, ${all.malformed} malformed`);
check("signed manifest matches the set of cards", all.manifest.status === "valid", all.manifest.reason);
for (const c of cards) {
  const r = await verify_card(c, pub);
  if (r.status !== "valid") check(`card ${c.card_id} verifies`, false, r.reason);
}
const as_array = await verify_all(cards, pub);
check("verify_all on a plain array of cards", as_array.status === "valid" && as_array.manifest.status === "not checked");

// ---- 3. every card carries the fields the app needs
{
  const hex64 = /^[0-9a-f]{64}$/;
  let bad = 0;
  for (const c of cards) {
    const ok = typeof c.candidate_id === "string" && hex64.test(c.code_sha256) && hex64.test(c.protocol_sha256)
      && ["validation", "final", "development"].includes(c.split) && !Number.isNaN(Date.parse(c.evaluated_at))
      && c.intended_use === "wellness, not diagnosis" && Array.isArray(c.do_not_claim)
      && Array.isArray(c.metrics) && c.metrics.length > 0
      && c.metrics.every((m) => "value" in m && "ci95" in m && "n_people" in m && typeof m.key === "string")
      && (c.kind !== "feature" || (["validation", "final"].includes(c.split) && c.do_not_claim.length > 0))
      && c.metrics.every((m) => m.n_people === null || m.n_people >= 5 || m.value === null);
    if (!ok) bad += 1;
  }
  check("every card has candidate, code hash, protocol hash, split, metrics, time, intended use, do-not-claim", bad === 0, `${bad} incomplete`);
}

// ---- 4. the numbers packaged for the app (features/results.json) are the numbers on the cards
{
  let compared = 0, differ = 0;
  for (const f of packaged.features) {
    for (const n of f.numbers) {
      for (const [split, name] of [["val", "validation"], ["final", "final"]]) {
        if (typeof n[split] !== "object" || n[split] === null) continue;
        const card = cards.find((c) => c.kind === "feature" && c.candidate_id === n.candidate && c.split === name);
        const m = card && card.metrics.find((x) => x.label === n.metric);
        compared += 1;
        if (!m || m.value !== n[split].value || m.ci95[0] !== n[split].ci95[0] || m.ci95[1] !== n[split].ci95[1]) differ += 1;
      }
    }
  }
  check("results.json numbers equal the card numbers", compared > 0 && differ === 0, `${compared} compared, ${differ} differ`);
}

// ---- 5. tamper: change one digit of any metric number
async function expect_invalid(card) {
  const r = await verify_card(card, key);
  return r.status === "invalid";
}
{
  let effective = 0, noop = 0, passed_wrongly = 0, numbers = 0;
  for (const original of cards) {
    const card = clone(original);
    const slots = [];
    for (const m of card.metrics) {
      slots.push([m, "value"], [m, "n_people"]);
      if (Array.isArray(m.ci95)) slots.push([m.ci95, 0], [m.ci95, 1]);
      for (const k of Object.keys(m.counts || {})) slots.push([m.counts, k]);
    }
    for (const [holder, k] of slots) {
      const before = holder[k];
      if (typeof before !== "number") continue;
      numbers += 1;
      for (const text of digit_edits(JSON.stringify(before))) {
        const after = Number(text);
        if (Object.is(after, before)) { noop += 1; continue; } // same floating-point number: nothing changed
        holder[k] = after;
        effective += 1;
        if (!(await expect_invalid(card))) passed_wrongly += 1;
      }
      holder[k] = before;
    }
    if ((await verify_card(card, key)).status !== "valid") passed_wrongly += 1; // restored card must verify again
  }
  check("one changed digit in any metric value, interval bound or count fails verification",
    passed_wrongly === 0 && effective > 0,
    `${numbers} numbers, ${effective} single-digit edits all rejected, ${passed_wrongly} wrongly accepted; `
    + `${noop} edits skipped because the edited text is the same floating-point number`);
}

// ---- 6. tamper: candidate id, do-not-claim list, and the other identifying fields
{
  let tried = 0, wrong = 0;
  const attempt = async (card) => { tried += 1; if (!(await expect_invalid(card))) wrong += 1; };
  for (const original of cards) {
    const card = clone(original);
    for (const t of char_edits(original.candidate_id)) { card.candidate_id = t; await attempt(card); }
    card.candidate_id = original.candidate_id;
  }
  check("one changed character in the candidate id fails verification", wrong === 0 && tried > 0, `${tried} edits`);

  tried = 0; wrong = 0;
  for (const original of cards) {
    const card = clone(original);
    const list = original.do_not_claim;
    for (let i = 0; i < list.length; i++) {
      for (const t of char_edits(list[i])) { card.do_not_claim = list.with(i, t); await attempt(card); }
      card.do_not_claim = list.toSpliced(i, 1); await attempt(card);                      // an item removed
      if (i + 1 < list.length) {                                                          // two items swapped
        const s = [...list]; [s[i], s[i + 1]] = [s[i + 1], s[i]]; card.do_not_claim = s; await attempt(card);
      }
    }
    card.do_not_claim = [...list, "x"]; await attempt(card);                               // an item added
    if (list.length) { card.do_not_claim = []; await attempt(card); }                      // the list emptied
  }
  check("any edit to the do-not-claim list fails verification (character, removal, addition, order)",
    wrong === 0 && tried > 0, `${tried} edits`);

  tried = 0; wrong = 0;
  for (const original of cards) {
    for (const field of ["code_sha256", "protocol_sha256", "evaluated_at"]) {
      const card = clone(original);
      for (const t of char_edits(original[field])) { card[field] = t; await attempt(card); }
    }
    for (const [field, value] of [["split", original.split === "final" ? "validation" : "final"],
      ["intended_use", "diagnosis"], ["sealed_split", !original.sealed_split], ["kind", "x"]]) {
      const card = clone(original); card[field] = value; await attempt(card);
    }
    const card = clone(original);
    card.metrics.pop(); await attempt(card);                                              // a metric dropped
    const other = cards[(cards.indexOf(original) + 1) % cards.length];
    await attempt({ ...clone(original), signature: other.signature });                    // another card's signature
    const sig = clone(original);
    sig.signature.value = sig.signature.value.slice(0, 10) + (sig.signature.value[10] === "A" ? "B" : "A") + sig.signature.value.slice(11);
    await attempt(sig);                                                                   // a damaged signature
  }
  check("edits to code hash, protocol hash, time, split, intended use, metric list or signature fail", wrong === 0, `${tried} edits`);
}

// ---- 7. another key cannot stand in for the team's key
{
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const other_raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const r1 = await verify_card(cards[0], other_raw);
  check("a card does not verify under a different public key", r1.status === "invalid");
  const forged = clone(cards[0]);
  forged.metrics[0].value = 0.999;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, new TextEncoder().encode(canonical(forged))));
  forged.signature.value = Buffer.from(sig).toString("base64");
  const r2 = await verify_card(forged, pub);
  check("an edited card re-signed with someone else's key is rejected", r2.status === "invalid");
}

// ---- 8. no Ed25519, no crypto.subtle: a clear state, never an exception, never "valid"
{
  const no_subtle = { crypto: {} };
  const no_alg = { crypto: { subtle: { importKey: async () => { throw new DOMException("Unrecognized name.", "NotSupportedError"); } } } };
  for (const [name, opt] of [["crypto.subtle missing", no_subtle], ["Ed25519 not implemented", no_alg], ["no crypto at all", { crypto: undefined }]]) {
    let r = null, a = null, threw = false;
    try { r = await verify_card(cards[0], pub, opt); a = await verify_all(doc, pub, opt); } catch { threw = true; }
    check(`${name}: "cannot verify in this browser" instead of throwing`,
      !threw && r.status === "unsupported" && r.ok === false && r.reason.startsWith(CANNOT_VERIFY)
      && a.status === "unsupported" && a.ok === false && a.valid === 0 && a.unsupported === cards.length);
  }
  check("support() reports an unsupported runtime", (await support(no_subtle)).supported === false);
}

// ---- 9. malformed input never throws and is never "valid"
{
  const bad_cards = [null, undefined, 7, "card", {}, { signature: {} }, { ...cards[0], signature: { alg: "RSA", value: "AA==" } },
    { ...cards[0], signature: { alg: "Ed25519", value: "!!" } }, { ...cards[0], signature: undefined }];
  let wrong = 0;
  for (const c of bad_cards) {
    try { const r = await verify_card(c, pub); if (r.ok || r.status === "valid") wrong += 1; } catch { wrong += 1; }
  }
  for (const k of [null, "", "AAAA", {}, { public_key_b64: "!!" }, new Uint8Array(5)]) {
    try { const r = await verify_card(cards[0], k); if (r.status !== "malformed") wrong += 1; } catch { wrong += 1; }
  }
  for (const d of [null, {}, { cards: [] }, []]) {
    try { const r = await verify_all(d, pub); if (r.ok) wrong += 1; } catch { wrong += 1; }
  }
  check("malformed cards, keys and documents: no exception, never valid", wrong === 0);
}

// ---- 10. the manifest catches a card that was removed, repeated or put back in a different set
{
  const removed = clone(doc); const gone = removed.cards.splice(1, 1)[0];
  const r1 = await verify_all(removed, pub);
  check("removing a card is caught by the signed manifest", r1.status === "invalid" && r1.valid === removed.cards.length
    && r1.manifest.missing.length === 1 && r1.manifest.missing[0] === gone.card_id);
  const repeated = clone(doc); repeated.cards.push(clone(repeated.cards[0]));
  check("a repeated card is caught", (await verify_all(repeated, pub)).status === "invalid");
  const edited = clone(doc); edited.manifest.card_count += 1;
  check("an edited manifest is caught", (await verify_all(edited, pub)).status === "invalid");
  const none = clone(doc); delete none.manifest;
  check("a document without its manifest is not reported valid", (await verify_all(none, pub)).status === "invalid");
}

// ---- 11. forgery by re-serialisation (added by the independent check of the cards)
{
  const status = async (text) => (await verify_card(JSON.parse(text), pub)).status;
  const in_strings = (text, fn) => text.replace(/"(?:[^"\\]|\\.)*"/g, fn);
  let same = 0, same_ok = 0, tried = 0, wrong = 0;
  for (const original of cards) {
    const text = JSON.stringify(original);
    // (a) the same content written differently is still the same card
    const rev = (x) => Array.isArray(x) ? x.map(rev)
      : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).reverse().map((k) => [k, rev(x[k])])) : x;
    const rewrites = [
      JSON.stringify(rev(original), null, "\t"),                                              // key order, whitespace
      JSON.stringify(original, null, 1).replace(/: (-?\d+\.\d+)(,?)$/gm, (_, a, b) => `: ${a}0${b}`),   // 0.5 -> 0.50
      JSON.stringify(original, null, 1).replace(/: (\d+)(,?)$/gm, (_, a, b) => `: ${a}.0e0${b}`),       // 9 -> 9.0e0
      in_strings(text, (tok) => tok.replace(/\\.|[a-z]/g, (ch) => ch.length > 1 ? ch
        : "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"))),                           // \u escapes
    ];
    for (const t of rewrites) {
      same += 1;
      if (t !== text && isDeepStrictEqual(JSON.parse(t), original) && (await status(t)) === "valid") same_ok += 1;
    }
    // (b) a changed card stays rejected however it is written
    const edit = (fn) => { const c = clone(original); fn(c); return JSON.stringify(rev(c), null, 2); };
    const m = original.metrics[0];
    const up = new DataView(new ArrayBuffer(8));
    up.setFloat64(0, m.value); up.setBigUint64(0, up.getBigUint64(0) + 1n);                   // next float up
    const wording = original.safe_wording !== undefined ? "safe_wording" : "statement";
    const changed = [
      edit((c) => { c.metrics[0].value = up.getFloat64(0); }),
      edit((c) => { c.metrics[0].value = String(m.value); }),                                 // "0.5" for 0.5
      edit((c) => { c.metrics[0].n_people = String(m.n_people); }),
      edit((c) => { c.metrics[0].ci95 = { 0: m.ci95[0], 1: m.ci95[1] }; }),
      edit((c) => { c.metrics[0].ci95.reverse(); }),
      edit((c) => { delete c.metrics[0].definition; }),
      edit((c) => { c.metrics[0].suppressed = null; }),
      edit((c) => { c.audited_by = "an outside lab"; }),
      edit((c) => { c.metrics[0].signature = { note: "x" }; }),
      edit((c) => { c[wording] += " "; }),                                                    // trailing space
      edit((c) => { c[wording] = c[wording].slice(0, 5) + "​" + c[wording].slice(5); }), // zero-width space
      edit((c) => { c[wording] = c[wording].replace("a", "а"); }),                       // Cyrillic look-alike
      edit((c) => { c[wording] = c[wording].replace(" ", " "); }),                       // no-break space
      edit((c) => { c.intended_use = "Wellness, not diagnosis"; }),
      edit((c) => { c.sealed_split = String(c.sealed_split); }),
      text.replace('"split":', '"split":"x","split":').replace(/"split":"x","split":("[a-z]+")/, '"split":$1,"split":"x"'), // duplicate key, forged last
      text.replace('"metrics":[{', '"metrics":[{"__proto__":{"suppressed":"x"},'),            // hidden key in a metric
      text.replace(/^\{/, '{"__proto__":{"safe_wording":"Proven","statement":"Proven","audited":true},'), // hidden top-level key
      text.replace(/^\{/, '{"constructor":{"x":1},'),
    ];
    for (const t of changed) { tried += 1; if ((await status(t)) !== "invalid") wrong += 1; }
  }
  check("re-serialising a card without changing it (key order, whitespace, 0.50 for 0.5, \\u escapes) keeps it valid",
    same > 0 && same_ok === same, `${same_ok} of ${same} rewrites`);
  check("a changed card is rejected however it is re-serialised (types, look-alike characters, duplicate and hidden keys)",
    tried > 0 && wrong === 0, `${tried} edits, ${wrong} wrongly accepted`);
}

// ---- 12. a forged card cannot borrow a genuine card's verdict; the key id is tied to the key
{
  const forged = clone(cards[0]); forged.metrics[0].value = 0.999;
  let masked = 0;
  for (const put of ["before", "after"]) {
    const d = clone(doc);
    if (put === "before") d.cards.unshift(forged); else d.cards.push(forged);
    const r = await verify_all(d, pub);
    if (r.status !== "invalid" || r.by_id[forged.card_id].status === "valid"
      || r.results.some((x) => x.card_id === forged.card_id && x.status === "valid")) masked += 1;
  }
  check("a forged card sharing a genuine card's id is not reported valid, by id or by position", masked === 0);

  const extra = clone(cards[0]); extra.signature.audited_by = "an outside lab";
  const renamed = clone(cards[0]); renamed.signature.key_id = "ffffffffffffffff";
  check("unsigned additions to the signature block, or another key id written there, are not reported valid",
    (await verify_card(extra, pub)).status !== "valid" && (await verify_card(renamed, pub)).status !== "valid");

  // someone re-signs everything with their own key
  const pair = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const their_id = Buffer.from(await crypto.subtle.digest("SHA-256", raw)).toString("hex").slice(0, 16);
  const resign = async (o) => {
    o.signature.key_id = their_id;
    o.signature.value = Buffer.from(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey,
      new TextEncoder().encode(canonical(o)))).toString("base64");
  };
  const theirs = clone(doc);
  theirs.cards[0].metrics[0].value = 0.999;
  for (const c of theirs.cards) {
    await resign(c);
    theirs.manifest.cards[c.card_id] = Buffer.from(await crypto.subtle.digest("SHA-256",
      new TextEncoder().encode(canonical(c)))).toString("hex");
  }
  await resign(theirs.manifest);
  const their_b64 = Buffer.from(raw).toString("base64");
  const lying_key = { ...pub, public_key_b64: their_b64, jwk: { ...pub.jwk, x: Buffer.from(raw).toString("base64url") } };
  const r_lying = await verify_all(theirs, lying_key);
  check("a key file that keeps the team's key id over a different key is refused",
    r_lying.status === "invalid" && r_lying.valid === 0, r_lying.reason);
  const honest_key = { ...lying_key, key_id: their_id };
  const r_unpinned = await verify_all(theirs, honest_key);
  const r_pinned = await verify_all(theirs, honest_key, { expected_key_id: pub.key_id });
  check("a full re-sign with another key reports that key's id, and fails when the team's key id is pinned",
    r_unpinned.key_id === their_id && r_unpinned.key_id !== pub.key_id && r_pinned.status === "invalid" && r_pinned.valid === 0
    && (await verify_card(theirs.cards[0], honest_key, { expected_key_id: pub.key_id })).status === "invalid",
    `unpinned: ${r_unpinned.status} under key ${r_unpinned.key_id === their_id ? "(theirs)" : "?"}; pinned: ${r_pinned.status}`);
  const r_team = await verify_all(doc, pub, { expected_key_id: pub.key_id });
  check("the genuine cards verify with the team's key id pinned, and the report carries the computed key id",
    r_team.status === "valid" && r_team.key_id === pub.key_id && all.key_id === pub.key_id);
}

console.log(report.join("\n"));
console.log(failed ? `\n${failed} CHECK(S) FAILED` : `\nall ${report.length} checks passed (${cards.length} cards, key ${pub.key_id})`);
process.exit(failed ? 1 : 0);
