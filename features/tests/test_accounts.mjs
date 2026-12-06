// Tests for Even Keel accounts (webapp/vercel/api + lib) against the local dev server and the mock Sensor Bio API.
//   node features/tests/test_accounts.mjs
// Starts webapp/tools/accounts_dev.mjs on free ports with obviously fake keys and a temp store, then checks: signup,
// signin, wrong password, attempt limit, session tamper, origin check, claim with a wrong code, double claim, that
// /api/band/get always reads the account's own user id whatever the browser sends, door b and door c, saved items,
// that no key or secret appears in any response or log line, that the store holds nothing readable, and delete.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const FAKE = {
  EK_DEV_SESSION_SECRET: "test-session-secret-not-real-0000",
  EK_DEV_DATA_KEY: "test-data-key-not-real-000000000000",
  EK_DEV_CLAIM_SECRET: "test-claim-secret-not-real-00000",
  EK_DEV_ORG_KEY: "fake-org-key-FAKEFAKEFAKE0001",
  EK_DEV_OTHER_KEY: "fake-other-key-FAKEFAKEFAKE0002",
  EK_DEV_SDK_KEY: "sbsk_fakefakefakefake0003",
};
const A = "ek-mock-user-a", B = "ek-mock-user-b", C = "ek-mock-other-c";
const claimCode = uid => {
  const buf = crypto.createHmac("sha256", FAKE.EK_DEV_CLAIM_SECRET).update(uid).digest(), al = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0, val = 0, out = "";
  for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += al[(val >>> (bits - 5)) & 31]; bits -= 5; } }
  return out.slice(0, 12);
};

let pass = 0, fail = 0;
const ok = (cond, name, detail = "") => { if (cond) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (detail ? "  " + detail : "")); } };

const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), "ek-acct-test-"));
const child = spawn(process.execPath, [path.join(ROOT, "webapp/tools/accounts_dev.mjs"), "--port", "0", "--mock-port", "0", "--store", storeDir],
  { env: { ...process.env, ...FAKE, EK_DEV_DEVICE_INFO_DELAY_MS: "300" }, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
child.stdout.on("data", d => { log += d; }); child.stderr.on("data", d => { log += d; });
const ready = () => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error("dev server did not start:\n" + log)), 15000);
  const iv = setInterval(() => { if (log.includes("[dev] ready")) { clearInterval(iv); clearTimeout(t); res(); } }, 50);
});

const seen = [];        // every response body and header, to search for secrets at the end
let BASE, ORIGIN;
async function call(method, p, { body, cookie, origin = ORIGIN, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h["content-type"] = "application/json";
  if (cookie) h.cookie = cookie;
  if (origin) h.origin = origin;
  const r = await fetch(BASE + p, { method, headers: h, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  const text = await r.text();
  seen.push(text, JSON.stringify([...r.headers]));
  let json = null; try { json = text ? JSON.parse(text) : null; } catch {}
  const set = r.headers.get("set-cookie") || "";
  return { status: r.status, json, text, setCookie: set, cookie: set ? set.split(";")[0] : null };
}
const mockLines = () => log.split("\n").filter(l => l.startsWith("[mock]"));

try {
  await ready();
  BASE = /\[dev\] app\s+(http:\/\/127\.0\.0\.1:\d+)/.exec(log)[1];
  ORIGIN = BASE;
  console.log("accounts tests against " + BASE);

  // ---- signup / signin / wrong password ----
  let r = await call("GET", "/api/me");
  ok(r.status === 200 && r.json.signed_in === false, "signed out: GET /api/me says signed_in false");
  r = await call("POST", "/api/auth/signup", { body: { handle: "alice-test", password: "fake-password-123" } });
  ok(r.status === 201 && r.json.handle === "alice-test", "signup makes an account");
  ok(/HttpOnly/.test(r.setCookie) && /Secure/.test(r.setCookie) && /SameSite=Lax/.test(r.setCookie), "session cookie is HttpOnly, Secure, SameSite=Lax");
  let alice = r.cookie;
  r = await call("POST", "/api/auth/signup", { body: { handle: "Alice-Test", password: "fake-password-123" } });
  ok(r.status === 409, "a taken handle is refused (case does not matter)");
  r = await call("POST", "/api/auth/signup", { body: { handle: "a b", password: "fake-password-123" } });
  ok(r.status === 400, "a handle with a space is refused");
  r = await call("POST", "/api/auth/signup", { body: { handle: "shorty", password: "short" } });
  ok(r.status === 400, "a short password is refused");
  r = await call("GET", "/api/me", { cookie: alice });
  ok(r.json.signed_in === true && r.json.handle === "alice-test", "the cookie signs the account in");
  r = await call("POST", "/api/auth/signout", { cookie: alice });
  ok(r.status === 200 && /Max-Age=0/.test(r.setCookie), "signout clears the cookie");
  r = await call("GET", "/api/me", { cookie: alice });
  ok(r.json.signed_in === false, "after signout the old cookie no longer works");
  r = await call("POST", "/api/auth/signin", { body: { handle: "alice-test", password: "fake-password-123" } });
  ok(r.status === 200 && r.cookie, "signin with the right password");
  alice = r.cookie;
  const wrong = await call("POST", "/api/auth/signin", { body: { handle: "alice-test", password: "fake-password-999" } });
  const unknown = await call("POST", "/api/auth/signin", { body: { handle: "nobody-here", password: "fake-password-999" } });
  ok(wrong.status === 401 && !wrong.cookie, "wrong password is refused");
  ok(unknown.status === 401 && unknown.json.error === wrong.json.error, "unknown handle gets the same answer as a wrong password");

  // ---- attempt limit ----
  await call("POST", "/api/auth/signup", { body: { handle: "limit-test", password: "fake-password-123" } });
  let statuses = [];
  for (let i = 0; i < 8; i++) statuses.push((await call("POST", "/api/auth/signin", { body: { handle: "limit-test", password: "fake-wrong-" + i } })).status);
  r = await call("POST", "/api/auth/signin", { body: { handle: "limit-test", password: "fake-password-123" } });
  ok(statuses.every(s => s === 401) && r.status === 429, "after 8 wrong passwords the handle is locked for a while, even with the right one", statuses.join(",") + " then " + r.status);

  // ---- origin check ----
  r = await call("POST", "/api/auth/signin", { body: { handle: "alice-test", password: "fake-password-123" }, origin: null });
  ok(r.status === 403, "a state-changing request with no Origin is refused");
  r = await call("POST", "/api/auth/signin", { body: { handle: "alice-test", password: "fake-password-123" }, origin: "http://evil.example" });
  ok(r.status === 403, "a state-changing request from another site is refused");

  // ---- session tamper ----
  const tok = alice.split("=")[1], [payload, mac] = tok.split(".");
  const p = JSON.parse(Buffer.from(payload, "base64url").toString());
  const forged = Buffer.from(JSON.stringify({ ...p, exp: p.exp + 1e9 })).toString("base64url") + "." + mac;
  r = await call("GET", "/api/me", { cookie: "ek_session=" + forged });
  ok(r.json.signed_in === false, "a session with a changed payload is refused");
  r = await call("GET", "/api/me", { cookie: "ek_session=" + payload + "." + (mac[0] === "A" ? "B" : "A") + mac.slice(1) });
  ok(r.json.signed_in === false, "a session with a changed signature is refused");
  r = await call("GET", "/api/band/get?path=/v1/biometrics", { cookie: "ek_session=" + forged });
  ok(r.status === 401, "band/get with a forged session answers 401");

  // ---- door a: claim ----
  r = await call("POST", "/api/band/claim", { cookie: alice, body: { user_id: A, code: "AAAAAAAAAAAA" } });
  ok(r.status === 400, "claim with a wrong code is refused");
  r = await call("GET", "/api/band/get?path=/v1/biometrics", { cookie: alice });
  ok(r.status === 409, "band/get before any band is linked answers 409");
  r = await call("POST", "/api/band/claim", { cookie: alice, body: { user_id: A, code: claimCode(A).toLowerCase().replace(/(.{4})/g, "$1-") } });
  ok(r.status === 200 && r.json.band && r.json.band.via === "claim", "claim with the right code links the band (case and dashes ignored)");
  r = await call("POST", "/api/auth/signup", { body: { handle: "bob-test", password: "fake-password-456" } });
  const bob = r.cookie;
  r = await call("POST", "/api/band/claim", { cookie: bob, body: { user_id: A, code: claimCode(A) } });
  ok(r.status === 409, "double claim: a user id already claimed by another account is refused");
  r = await call("POST", "/api/band/claim", { cookie: bob, body: { user_id: B, code: claimCode(B) } });
  ok(r.status === 200, "bob claims his own band");
  await call("POST", "/api/auth/signup", { body: { handle: "guess-test", password: "fake-password-789" } });
  const guess = (await call("POST", "/api/auth/signin", { body: { handle: "guess-test", password: "fake-password-789" } })).cookie;
  statuses = [];
  for (let i = 0; i < 7; i++) statuses.push((await call("POST", "/api/band/claim", { cookie: guess, body: { user_id: "ek-mock-user-z", code: "BBBBBBBBBBB" + "ABCDEFG"[i] } })).status);
  ok(statuses.slice(0, 6).every(s => s === 400) && statuses[6] === 429, "claim guesses are limited per account", statuses.join(","));

  // ---- isolation: band/get always reads the account's own user id ----
  const before = mockLines().length;
  const own = await call("GET", "/api/band/get?path=/v1/biometrics&last-timestamp=0&limit=50", { cookie: alice });
  const sneaky = await call("GET", `/api/band/get?path=/v1/biometrics&last-timestamp=0&limit=50&user_id=${B}`, { cookie: alice });
  const bobs = await call("GET", "/api/band/get?path=/v1/biometrics&last-timestamp=0&limit=50", { cookie: bob });
  await new Promise(res => setTimeout(res, 200));
  const lines = mockLines().slice(before);
  ok(own.status === 200 && Array.isArray(own.json.data) && own.json.data.length > 0, "alice reads her own readings");
  ok(lines.length === 3 && lines[0].includes(`user_id=${A}`) && lines[1].includes(`user_id=${A}`) && lines[2].includes(`user_id=${B}`),
    "the API was asked for alice's id even when the browser sent bob's", lines.map(l => l.split(" ").slice(2, 4).join(" ")).join(" | "));
  ok(sneaky.text === own.text, "alice's answer with user_id=bob is byte for byte her own");
  ok(bobs.status === 200 && bobs.text !== own.text && bobs.json.data[0].bpm !== own.json.data[0].bpm, "bob's readings have different numbers from alice's");
  r = await call("GET", `/api/band/get?path=/v1/biometrics&user_id=${B}&user_id=${B}`, { cookie: alice });
  ok(r.text === (await call("GET", "/api/band/get?path=/v1/biometrics", { cookie: alice })).text, "a repeated user_id is ignored too");
  r = await call("GET", "/api/band/get?path=/v1/organizations/users/ids", { cookie: alice });
  ok(r.status === 400, "a path outside the allow-list is refused");
  r = await call("GET", "/api/band/get?path=/v1/biometrics&user=ek-mock-user-b", { cookie: alice });
  ok(r.status === 400, "a parameter outside the allow-list is refused");
  r = await call("GET", "/api/band/get?path=/v1/sleep&date=2026-11-25", { cookie: alice });
  ok(r.status === 200 && Array.isArray(r.json.data), "sleep for a date passes through");
  r = await call("GET", "/api/band/get?path=/v1/sleep&date=2020-01-01", { cookie: alice });
  ok(r.status === 204, "a date with no sleep answers 204");
  ok(/no-store/.test(JSON.stringify(seen.at(-1))), "band/get answers are not cached");

  // ---- door b: own key ----
  await call("POST", "/api/auth/signup", { body: { handle: "carol-test", password: "fake-password-000" } });
  const carol = (await call("POST", "/api/auth/signin", { body: { handle: "carol-test", password: "fake-password-000" } })).cookie;
  r = await call("POST", "/api/band/key", { cookie: carol, body: { api_key: "fake-wrong-key-NOTVALID00", user_id: C } });
  ok(r.status === 400, "door b: a key Sensor Bio does not accept is refused");
  r = await call("POST", "/api/band/key", { cookie: carol, body: { api_key: FAKE.EK_DEV_OTHER_KEY, user_id: A } });
  ok(r.status === 400, "door b: a key that cannot read that user id is refused");
  r = await call("POST", "/api/band/key", { cookie: carol, body: { api_key: FAKE.EK_DEV_OTHER_KEY, user_id: C } });
  ok(r.status === 200 && r.json.band.via === "key", "door b: a working key and user id link the band");
  const b4 = mockLines().length;
  r = await call("GET", `/api/band/get?path=/v1/biometrics&user_id=${A}`, { cookie: carol });
  await new Promise(res => setTimeout(res, 150));
  const l2 = mockLines().slice(b4);
  ok(r.status === 200 && l2.length === 1 && l2[0].includes(`user_id=${C}`) && l2[0].includes("auth=other"), "door b reads with the account's own key and own id", l2.join(" | "));
  // a sign-out while the key is being checked stays a sign-out
  await call("POST", "/api/auth/signup", { body: { handle: "frank-test", password: "fake-password-333" } });
  const frank = (await call("POST", "/api/auth/signin", { body: { handle: "frank-test", password: "fake-password-333" } })).cookie;
  const slow = call("POST", "/api/band/key", { cookie: frank, body: { api_key: FAKE.EK_DEV_OTHER_KEY, user_id: C } });
  await new Promise(res => setTimeout(res, 120));
  await call("POST", "/api/auth/signout", { cookie: frank });
  r = await slow;
  ok(r.status === 401, "door b: a sign-out during the key check stops the link", String(r.status));
  r = await call("GET", "/api/me", { cookie: frank });
  ok(r.json.signed_in === false, "door b: the signed-out cookie stays signed out after a slow key check");
  // the org key check is rate limited like every other try
  const gina = (await call("POST", "/api/auth/signup", { body: { handle: "gina-test", password: "fake-password-444" } })).cookie
    || (await call("POST", "/api/auth/signin", { body: { handle: "gina-test", password: "fake-password-444" } })).cookie;
  const orgTries = [];
  for (let i = 0; i < 11; i++) orgTries.push((await call("POST", "/api/band/key", { cookie: gina, body: { api_key: FAKE.EK_DEV_ORG_KEY, user_id: A } })).status);
  ok(orgTries.slice(0, 10).every(s => s === 400) && orgTries[10] === 429, "door b: tries with the org key count toward the limit", orgTries.join(","));

  // ---- door c: phone app token, switched off (an SDK token is not bound to a user id) ----
  await call("POST", "/api/auth/signup", { body: { handle: "dave-test", password: "fake-password-111" } });
  const dave = (await call("POST", "/api/auth/signin", { body: { handle: "dave-test", password: "fake-password-111" } })).cookie;
  const tokB4 = mockLines().length;
  r = await call("POST", "/api/sdk/token", { cookie: dave });
  await new Promise(res => setTimeout(res, 100));
  ok(r.status === 503 && !r.json.sdk_token && !/sbst_/.test(r.text) && r.json.available === false, "door c is off: no SDK token is minted or sent", r.status + " " + r.text.slice(0, 80));
  ok(mockLines().slice(tokB4).every(l => !l.includes("/sdk/v1/token")), "door c is off: Sensor Bio is not even asked for a token");
  r = await call("GET", "/api/me", { cookie: dave });
  ok(r.json.band === null, "door c is off: the account is not linked to anything");
  r = await call("POST", "/api/sdk/token", {});
  ok(r.status === 401, "door c: signed out still answers 401");

  // ---- attacks on band/get, sessions and bodies ----
  const mockB4 = mockLines().length;
  for (const [q, name] of [
    ["path=/v1/biometrics/../organizations/users/ids", "a path with .. is refused"],
    ["path=https://evil.example/v1/biometrics", "an absolute URL as the path is refused"],
    ["path=//evil.example/v1/biometrics", "a protocol-relative path is refused"],
    ["path=/v1/biometrics%3Fuser_id%3Dek-mock-user-b", "a path carrying its own query is refused"],
    ["path=/v1/biometrics%2F..%2Fdevice-info", "an encoded slash and .. are refused"],
    ["path=/V1/BIOMETRICS", "a path in other case is refused"],
    ["path=/v1/biometrics&date=2026-11-25%26user_id%3Dek-mock-user-b", "a parameter value smuggling user_id is refused"],
    ["path=/v1/biometrics&USER_ID=ek-mock-user-b", "user_id in other case is refused"],
    ["path=/v1/biometrics&user_id%00=ek-mock-user-b", "user_id with a NUL is refused"],
  ]) { r = await call("GET", "/api/band/get?" + q, { cookie: bob }); ok(r.status === 400, name, String(r.status)); }
  await new Promise(res => setTimeout(res, 150));
  ok(mockLines().slice(mockB4).length === 0, "none of those reached Sensor Bio");
  r = await call("GET", "/api/band/get?path=%2Fv1%2Fbiometrics&user_id=" + A, { cookie: bob });
  await new Promise(res => setTimeout(res, 150));
  ok(r.status === 200 && mockLines().slice(mockB4).every(l => l.includes(`user_id=${B}`)), "an encoded path still reads only the account's own id");
  for (const m of ["POST", "PUT", "DELETE", "PATCH"]) { r = await call(m, "/api/band/get?path=/v1/biometrics", { cookie: bob, body: { user_id: A } }); ok(r.status === 405, `${m} on band/get is refused`, String(r.status)); }
  const sign = pl => { const body = Buffer.from(JSON.stringify(pl)).toString("base64url"); return body + "." + crypto.createHmac("sha256", FAKE.EK_DEV_SESSION_SECRET).update(body).digest("base64url"); };
  const bobTok = JSON.parse(Buffer.from(bob.split("=")[1].split(".")[0], "base64url").toString());
  r = await call("GET", "/api/me", { cookie: "ek_session=" + sign({ ...bobTok, exp: Date.now() - 1000 }) });
  ok(r.json.signed_in === false, "an expired session (correctly signed) is refused");
  r = await call("GET", "/api/me", { cookie: "ek_session=" + sign({ ...bobTok, sv: bobTok.sv + 5 }) });
  ok(r.json.signed_in === false, "a session with the wrong session version is refused");
  r = await call("GET", "/api/me", { cookie: "ek_session=%E0%A4%A; other=1" });
  ok(r.status === 200 && r.json.signed_in === false, "a malformed cookie does not break the server", String(r.status));
  r = await call("GET", "/api/me", { cookie: "ek_session=" + "A".repeat(5000) });
  ok(r.status === 200 && r.json.signed_in === false, "a huge cookie is refused quietly");
  r = await call("POST", "/api/auth/signin", { body: { handle: "bob-test", password: "x".repeat(20000) } });
  ok(r.status === 413, "an oversized sign-in body is refused", String(r.status));
  r = await call("POST", "/api/auth/signin", { body: "{not json", headers: {} });
  ok(r.status === 400, "a body that is not JSON is refused", String(r.status));
  r = await fetch(BASE + "/api/auth/signin", { method: "POST", headers: { origin: ORIGIN, "content-type": "text/plain" }, body: JSON.stringify({ handle: "bob-test", password: "fake-password-456" }) });
  ok(r.status === 415, "a form-style text/plain post is refused", String(r.status));
  r = await call("POST", "/api/auth/signin", { body: { handle: "bob-test", password: "fake-password-456" }, origin: "null" });
  ok(r.status === 403, "an Origin of null is refused");
  r = await call("DELETE", "/api/me", { cookie: bob, origin: "http://evil.example" });
  ok(r.status === 403 && (await call("GET", "/api/me", { cookie: bob })).json.signed_in === true, "a cross-site DELETE does not delete the account");
  r = await call("PUT", "/api/me/saved", { cookie: bob, origin: "http://evil.example", body: { saved: { x: 1 } } });
  ok(r.status === 403, "a cross-site PUT of saved items is refused");
  r = await call("POST", "/api/band/claim", { cookie: bob, body: { user_id: A, code: claimCode(A), __proto__: { link: null } } });
  ok(r.status === 409 || r.status === 429, "bob cannot take alice's band while it is hers", String(r.status));
  r = await call("GET", "/api/me", { cookie: bob });
  ok(r.json.band && r.json.band.user_id_end === B.slice(-4), "bob still holds only his own band");
  ok(!/"(key|pw|hash|salt|sv|user_id)"/.test(JSON.stringify(r.json)), "the account answer holds no key, hash, salt, session version or full user id");

  // ---- saved items ----
  r = await call("PUT", "/api/me/saved", { cookie: alice, body: { saved: { breathe_log: [{ at: 1, note: "test" }], experiment: "earlier-dinner" } } });
  ok(r.status === 200, "saved items are stored");
  r = await call("GET", "/api/me/saved", { cookie: alice });
  ok(r.json.saved.experiment === "earlier-dinner", "saved items come back");
  r = await call("GET", "/api/me/saved", { cookie: bob });
  ok(r.status === 200 && !r.json.saved.experiment, "another account does not see them");
  r = await call("PUT", "/api/me/saved", { cookie: alice, body: { saved: { breathe_log: Array.from({ length: 200 }, (_, i) => ({ when: 1764000000000 + i, source: "live", simulated: false, relay: "breathe", session: "s-" + i, rate: 6.1, passed: 5, windows: 6, min_pass: 4, following: true, verdict: "following", speed: 1, rec_t_ms: 180000 })) } } });
  ok(r.status === 200, "a full 200-entry breathing-check log fits", String(r.status));
  r = await call("PUT", "/api/me/saved", { cookie: alice, body: { saved: { experiment: "earlier-dinner" } } });
  r = await call("PUT", "/api/me/saved", { cookie: alice, body: { saved: { big: "x".repeat(100000) } } });
  ok(r.status === 413, "saved items over 96 KB are refused");

  // ---- races: one handle, one band, whatever arrives at the same instant ----
  const raceSignups = await Promise.all(Array.from({ length: 6 }, () => call("POST", "/api/auth/signup", { body: { handle: "race-handle", password: "fake-password-race" } })));
  ok(raceSignups.filter(x => x.status === 201).length === 1 && raceSignups.filter(x => x.status === 409).length === 5, "six sign-ups for one handle at once: exactly one wins", raceSignups.map(x => x.status).join(","));
  const racers = [];
  for (let i = 0; i < 4; i++) { const s = await call("POST", "/api/auth/signup", { body: { handle: "racer-" + i, password: "fake-password-race" } }); racers.push(s.cookie); }
  const RACE = "ek-race-band-x";
  const raceClaims = await Promise.all(racers.map(c => call("POST", "/api/band/claim", { cookie: c, body: { user_id: RACE, code: claimCode(RACE) } })));
  ok(raceClaims.filter(x => x.status === 200).length === 1 && raceClaims.filter(x => x.status === 409).length === 3, "four claims of one band at once: exactly one account gets it", raceClaims.map(x => x.status).join(","));
  const linkedCount = (await Promise.all(racers.map(c => call("GET", "/api/me", { cookie: c })))).filter(x => x.json.band).length;
  ok(linkedCount === 1, "and only that one account shows a band", String(linkedCount));

  // ---- the store holds nothing readable ----
  const files = []; const walk = d => { for (const f of fs.readdirSync(d)) { const p2 = path.join(d, f); fs.statSync(p2).isDirectory() ? walk(p2) : files.push(p2); } }; walk(storeDir);
  const blob = files.map(f => fs.readFileSync(f).toString("latin1")).join("\n") + files.join("\n");
  ok(files.length > 5 && !/alice-test|bob-test|ek-mock|earlier-dinner|fake-other-key|scrypt/.test(blob), "the store holds no readable handle, user id, saved item or key", files.length + " files");

  // ---- delete ----
  r = await call("DELETE", "/api/me", { cookie: alice });
  ok(r.status === 200 && /Max-Age=0/.test(r.setCookie), "DELETE /api/me removes the account");
  r = await call("GET", "/api/me", { cookie: alice });
  ok(r.json.signed_in === false, "the deleted account's cookie no longer works");
  r = await call("POST", "/api/auth/signin", { body: { handle: "alice-test", password: "fake-password-123" } });
  ok(r.status === 401, "the deleted account cannot sign in");
  await call("POST", "/api/auth/signup", { body: { handle: "erin-test", password: "fake-password-222" } });
  const erin = (await call("POST", "/api/auth/signin", { body: { handle: "erin-test", password: "fake-password-222" } })).cookie;
  r = await call("POST", "/api/band/claim", { cookie: erin, body: { user_id: A, code: claimCode(A) } });
  ok(r.status === 200, "the deleted account's band can be claimed again");
  r = await call("GET", "/api/me/saved", { cookie: erin });
  ok(!r.json.saved.experiment, "the deleted account's saved items are gone");

  // ---- no key or secret anywhere ----
  await new Promise(res => setTimeout(res, 200));
  const secrets = Object.values(FAKE);
  const everything = seen.join("\n");
  ok(secrets.every(s => !everything.includes(s)), "no key or secret appears in any response body or header");
  ok(secrets.every(s => !log.includes(s)), "no key or secret appears in any log line", String(log.split("\n").length) + " lines");
} catch (err) {
  fail++; console.log("  FAIL the run stopped: " + (err && err.stack || err));
} finally {
  child.kill();
  try { fs.rmSync(storeDir, { recursive: true, force: true }); } catch {}
}
// ---- browser side: a shared browser does not hand one account's trials to the next ----
try {
  const mem = new Map();
  globalThis.localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k) };
  globalThis.document = { dispatchEvent() {} };
  globalThis.addEventListener = () => {};
  globalThis.location = { hash: "#/account" };
  const server = { handle: null, saved: {}, puts: [] };
  globalThis.fetch = async (url, opt = {}) => {
    const m = opt.method || "GET", body = opt.body ? JSON.parse(opt.body) : null;
    let j = {};
    if (url === "api/auth/signin") { server.handle = body.handle; server.saved = {}; j = { signed_in: true, handle: body.handle }; }
    else if (url === "api/auth/signout") { server.handle = null; j = { signed_in: false }; }
    else if (url === "api/me/saved" && m === "GET") j = { saved: server.saved };
    else if (url === "api/me/saved" && m === "PUT") { server.saved = body.saved; server.puts.push({ handle: server.handle, saved: body.saved }); j = { ok: true }; }
    return { ok: true, status: 200, text: async () => JSON.stringify(j) };
  };
  const acct = await import(new URL("../../webapp/js/account/client.js", import.meta.url).href);
  const trial = handleText => JSON.stringify({ v: 1, t: 1, trials: [{ id: "t-" + handleText, created_ms: 1, habit_text: handleText }] });
  await acct.signin("alice-test", "x");
  mem.set("evenkeel.trials.v1", trial("alice-habit")); mem.set("evenkeel:prefs", JSON.stringify({ motion: "reduce" }));
  ok(await acct.flush(), "client: signed in, the browser's trials reach the account");
  await acct.leave(false);
  ok(!mem.has("evenkeel.trials.v1") && mem.has("evenkeel:prefs"), "client: a plain sign out removes the account's trials here and keeps settings");
  // a session ended elsewhere: the items stay, tagged with their owner; a different account must not take them in
  mem.set("evenkeel.trials.v1", trial("alice-habit")); mem.set("evenkeel.saved_owner", "alice-test");
  server.puts.length = 0;
  await acct.signin("bob-test", "x");
  await acct.flush();
  ok(!server.puts.some(p => JSON.stringify(p.saved).includes("alice-habit")) && !(mem.get("evenkeel.trials.v1") || "").includes("alice-habit"),
    "client: the next account on this browser does not take the last account's trials");
  acct.clearLocal();
  ok(!mem.has("evenkeel.saved_owner") && !mem.has("evenkeel:prefs"), "client: clear this browser removes everything, owner tag included");
} catch (err) {
  fail++; console.log("  FAIL the browser-side run stopped: " + (err && err.stack || err));
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
