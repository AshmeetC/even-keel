# Second security review: Even Keel accounts

Independent code and design review of the accounts subsystem (`webapp/vercel/`, `webapp/js/account/`, `webapp/js/screens/account.js`, `webapp/js/visitor/`, `features/tests/test_accounts.mjs`, `webapp/ACCOUNTS_REPORT.md`, and the client screens that render handles or saved items). Nothing was run against the public site, and `test_accounts.mjs` was not executed because `webapp/tools/accounts_dev.mjs` reads local pulls from the restricted data drive.

## Summary of findings

| # | Severity | Issue | Primary location |
|---|---|---|---|
| 1 | High | Concurrent `unlink` and `signout` breaks one-account-per-band isolation | `webapp/vercel/lib/accounts.js:108-115`, `webapp/vercel/api/band/get.js:22-33` |
| 2 | High | Stale account write in `POST /api/band/key` resurrects signed-out sessions or deleted accounts | `webapp/vercel/api/band/key.js:9-23`, `webapp/vercel/lib/accounts.js:80,92-107` |
| 3 | Medium | Claim codes never expire, are never burned on use, and cannot be revoked per user | `webapp/vercel/lib/crypto.js:95-97`, `webapp/vercel/api/band/claim.js:14,20` |
| 4 | Medium | Unthrottled exact-match oracle and non-constant-time `===` on `SENSORBIO_API_KEY` | `webapp/vercel/api/band/key.js:14-16` |
| 5 | Medium | Cross-account `localStorage` bleed and automatic upload on shared browsers | `webapp/js/screens/account.js:73,194,204`, `webapp/js/account/client.js:161-193,213` |
| 6 | Medium | Blob store growth, missing rate limits, and unbounded upstream buffering | `webapp/vercel/lib/accounts.js:27-47`, `api/me/saved.js:13-19`, `api/band/get.js:21-46`, `lib/sbapi.js:22-25` |
| 7 | Medium | `readJSON` checks UTF-16 code units on Vercel (3x size bypass) and parses up to 4.5 MB before enforcing `max` | `webapp/vercel/lib/http.js:29-44` |
| 8 | Medium | `checkOrigin` ignores URL scheme, trusts `X-Forwarded-Host` outside Vercel, and `ek_session` lacks `__Host-` prefix | `webapp/vercel/lib/http.js:47-56,65-73`, `webapp/vercel/lib/accounts.js:13,130` |
| 9 | Medium | Door B stores third-party organisation API keys permanently on the server (org-wide blast radius) | `webapp/vercel/api/band/key.js:23`, `webapp/js/screens/account.js:155-160` |
| 10 | Medium | Blob store read access leaks record counts, Door B key holders, approximate key lengths, and activity timelines | `webapp/vercel/lib/crypto.js:27-33`, `webapp/vercel/lib/accounts.js:54-57,104` |
| 11 | Low | `checkLogin` has a 1-vs-2 Blob round-trip timing difference, and 8 wrong passwords lock any handle | `webapp/vercel/lib/accounts.js:72-78`, `webapp/vercel/api/auth/signin.js:9-15` |
| 12 | Low | `VERCEL_OIDC_TOKEN` missing from log scrubber, `X-Forwarded-For` leftmost-hop trust outside Vercel, and missing CSP / framing headers | `webapp/vercel/lib/http.js:8,59-62`, `webapp/vercel/vercel.json:5-7` |

---

## Findings

### 1. Concurrent `unlink` and `signout` lets two accounts read the same Sensor Bio band

- **Severity:** High
- **File and line:** `webapp/vercel/lib/accounts.js:82-88`, `webapp/vercel/lib/accounts.js:108-115`, `webapp/vercel/api/auth/signout.js:7-8`, `webapp/vercel/api/band/get.js:22-33`
- **What goes wrong:** Every account mutation loads `a/<id>`, edits it in memory, and unconditionally overwrites it with `allowOverwrite: true`. In `unlink()` (`lib/accounts.js:111-113`), the band reservation `c/<blind(user_id)>` is deleted **before** `acct.link = null` is written back to `a/<id>`. If `POST /api/auth/signout` runs at the same time, `signout` reads `a/<id>` while `link` is still set, waits for `unlink` to delete `c/<blind(user_id)>` and save `link: null`, and then overwrites `a/<id>` with `sv + 1` and the old `link` still intact. The reservation `c/<blind(user_id)>` is now gone, so a second account can claim that band. Meanwhile Account 1 signs back in (getting a fresh cookie with `sv + 1`) and still reads the band via `GET /api/band/get`, because `api/band/get.js` trusts `acct.link.user_id` without checking that `c/<blind(user_id)>` still belongs to `acct.id`. The same write-order flaw also exists if `unlink()` fails between lines 111 and 113, or if `deleteAccount()` (`lib/accounts.js:83-87`, which deletes `c/` first and `a/` last) fails partway through.
- **Concrete request:** Account 1 already holds claimed band `<band-id>` (`sv = 1`). Send these two requests concurrently with Account 1's cookie:
  ```http
  POST /api/band/unlink HTTP/1.1
  Host: <host>
  Origin: https://<host>
  Cookie: ek_session=<acct1-cookie>
  ```
  ```http
  POST /api/auth/signout HTTP/1.1
  Host: <host>
  Origin: https://<host>
  Cookie: ek_session=<acct1-cookie>
  ```
  When `signout`'s write lands after `unlink`'s write:
  1. Account 2 sends `POST /api/band/claim` with `{"user_id":"<band-id>","code":"<valid-code>"}` and gets `200 OK`.
  2. Account 1 signs in again (`POST /api/auth/signin`) and calls `GET /api/band/get?path=/v1/sleep&date=2026-11-25` and also gets `200 OK` with `<band-id>`'s health data.
- **Smallest fix:**
  1. In `unlink()` (`lib/accounts.js:108-115`), save `acct.link = null` to `a/<id>` **before** deleting `c/<blind(user_id)>`.
  2. In `deleteAccount()` (`lib/accounts.js:82-88`), delete `a/<id>` **first**, then `s/<id>`, `h/<handle>`, and `c/<blind(user_id)>` last.
  3. In `api/band/get.js` (after line 23), when `acct.link.via !== "key"`, verify `c/<blind(acct.link.user_id)>` still holds `{ id: acct.id }`, throwing `409` otherwise.
  4. Better still, return the blob's `etag` from `store.js` and pass `ifMatch: etag` on `@vercel/blob` `put()` updates to `a/<id>` so stale writes fail with precondition failed instead of silently overwriting newer state.

### 2. Stale write in `POST /api/band/key` resurrects revoked sessions and deleted accounts

- **Severity:** High
- **File and line:** `webapp/vercel/api/band/key.js:9-23`, `webapp/vercel/lib/accounts.js:80,92-107`
- **What goes wrong:** `api/band/key.js` loads `acct` (with `sv = 1, link = null`) on line 9, then waits up to 15 seconds for an outbound HTTP/2 request to Sensor Bio on line 18, and finally calls `link(acct, uid, "key", { key })` -> `saveAccount(acct)` on line 23 using that stale `acct` object. If the user clicks **Sign out** (`POST /api/auth/signout`, incrementing `sv` to `2`) or **Delete my account and data** (`DELETE /api/me`, deleting `a/<id>`, `h/<handle>`, `s/<id>`) during that 15-second window, line 23 overwrites `a/<id>` with the stale copy containing `sv = 1`:
  - After **Sign out**: `sv` is rolled back from `2` to `1`, so the revoked session cookie becomes valid again (session replay).
  - After **Delete**: `a/<id>` is recreated in Blob storage as a ghost account whose old session cookie still authenticates (`GET /api/me` returns `signed_in: true` and `GET /api/band/get` works), while `h/<handle>` is gone so the owner cannot sign in again to delete it.
  - After a concurrent Door A `POST /api/band/claim`: `band/key` overwrites `acct.link` with the Door B link, permanently orphaning the Door A `c/<blind(uid)>` reservation so that band can never be claimed again.
  The same stale-write window exists (more briefly) when `POST /api/band/claim`, `POST /api/band/unlink`, or `PUT /api/me/saved` races `DELETE /api/me`.
- **Concrete request:** With a valid session cookie for `demo-alice` (`sv = 1`, no band linked):
  1. Request 1 (start and let it wait on Sensor Bio):
     ```http
     POST /api/band/key HTTP/1.1
     Host: <host>
     Origin: https://<host>
     Content-Type: application/json
     Cookie: ek_session=<alice-sv1-cookie>

     {"api_key":"<valid-other-org-key>","user_id":"<other-band-id>"}
     ```
  2. Request 2 (sent immediately while Request 1 is awaiting Sensor Bio):
     ```http
     DELETE /api/me HTTP/1.1
     Host: <host>
     Origin: https://<host>
     Cookie: ek_session=<alice-sv1-cookie>
     ```
     Request 2 returns `200 {"signed_in":false,"deleted":true}`.
  3. Request 1 finishes and returns `200`, recreating `ek/a/<id>` with `sv = 1`.
  4. Request 3 replays the deleted cookie:
     ```http
     GET /api/me HTTP/1.1
     Host: <host>
     Cookie: ek_session=<alice-sv1-cookie>
     ```
     Returns `200 {"signed_in":true,"handle":"demo-alice",...}`.
- **Smallest fix:** In `api/band/key.js` right before line 23, re-read `const fresh = await getAccount(acct.id);`, abort with `401` if `!fresh || fresh.sv !== acct.sv` and `409` if `fresh.link`, and pass `fresh` to `link()`. To eliminate the remaining microsecond race on all account writes, pass `@vercel/blob`'s `ifMatch: etag` when updating `a/<id>` so a write fails if `a/<id>` was modified or deleted since it was read.

### 3. Claim codes never expire, are never burned on use, and cannot be revoked per user

- **Severity:** Medium
- **File and line:** `webapp/vercel/lib/crypto.js:11,95-97`, `webapp/vercel/api/band/claim.js:14,20`, `webapp/vercel/lib/accounts.js:83,111`, `features/tests/test_accounts.mjs:273`
- **Analysis of the claim-code scheme:**
  - **Brute-force cost against attempt limits (sound):** `claimCode(userId)` takes 12 base32 characters of `HMAC-SHA256(EK_CLAIM_SECRET, user_id)` = `12 * 5 = 60` bits (`2^60`, about `1.15e18` values). At `claimAddr`'s cap of 20 guesses/hour/IP, half the search space takes about `3.3e12` years. Even if rate limits were bypassed completely and an attacker sustained 1,000,000 guesses/second across a large botnet, half the search space still takes about 18,300 years. Multi-target attacks over 100 unclaimed bands only reduce this by ~6.6 bits (~53.4 bits left). Online brute-forcing is infeasible.
  - **What an attacker who knows one code learns (sound if secret is strong):** Because HMAC-SHA256 is a pseudorandom function and `set_env.ps1` generates a 32-byte random `EK_CLAIM_SECRET`, knowing one valid `(user_id_1, code_1)` pair leaks nothing about `EK_CLAIM_SECRET` and gives no way to compute `code_2` for another user id. However, `lib/crypto.js:11` only enforces `v.length >= 16`; if an operator ever sets a weak manual 16-character secret, one known `(user_id, code)` pair allows an offline dictionary attack against `EK_CLAIM_SECRET`.
  - **What goes wrong (never expiring / never burned / no per-user revocation):** Because the code is a stateless deterministic function of `user_id` with no expiry or one-time burn, and `unlink()` / `deleteAccount()` delete `c/<blind(user_id)>`, any person who ever saw a wearer's paper slip or message `(user_id, code)` can:
    1. Poll `POST /api/band/claim` to learn whether the band is currently claimed (`409`) or free (`200`), even from an account that already has another band linked (because `api/band/claim.js:14` validates the code before `link()` checks `if (acct.link)` on line 20).
    2. Re-claim the band with the old code the moment the wearer clicks **Unlink** or **Delete my account** (`test_accounts.mjs:273` explicitly verifies this behavior).
    3. Use a lost or leaked unclaimed code forever. Rotating `EK_CLAIM_SECRET` voids every unclaimed code for every wearer at once without unlinking existing accounts.
- **Concrete request:** After Wearer A claims `<band-id>` and later unlinks (`POST /api/band/unlink`) or deletes their account (`DELETE /api/me`), anyone holding the old slip sends:
  ```http
  POST /api/band/claim HTTP/1.1
  Host: <host>
  Origin: https://<host>
  Content-Type: application/json
  Cookie: ek_session=<attacker-cookie>

  {"user_id":"<band-id>","code":"<old-12-char-code>"}
  ```
  Returns `200 OK` and permanently links Wearer A's band to the attacker's account.
- **Smallest fix:**
  1. Include an expiry date (e.g. `YYYYMMDD`) or per-user version in the HMAC input and code format (`<yymmdd>-<12-base32>`), rejecting codes past their expiry in `api/band/claim.js`.
  2. When a band is unlinked or its account is deleted, write a tombstone `{ revoked: true }` to `c/<blind(user_id)>` (or track burned codes) rather than deleting it, so an old code cannot be replayed without an explicit reissue.
  3. Move `if (acct.link) throw new HttpError(409, ...)` above the claim-code check in `api/band/claim.js`, and raise the minimum length in `lib/crypto.js:11` to 32 characters.

### 4. Unthrottled exact-match oracle and non-constant-time comparison on `SENSORBIO_API_KEY`

- **Severity:** Medium
- **File and line:** `webapp/vercel/api/band/key.js:14-16` (also minor status-zero check at `api/band/key.js:22` and `api/band/get.js:38`)
- **What goes wrong:** Line 14 checks:
  ```js
  if (key === String(process.env.SENSORBIO_API_KEY || "").trim())
    throw new HttpError(400, "Use a claim code for bands in our organisation.");
  ```
  This has two problems:
  1. It uses plain `===` rather than a constant-time comparison, leaking timing differences on matching prefixes (noisy over the public internet, but avoidable on the master organisation API key).
  2. It executes **before** `await guard([["keyAccount", acct.id]])` and `await hit("keyAccount", acct.id)` (lines 15-16), and `api/band/key.js` has no per-IP limit (`keyAddr`). A signed-in attacker can test unlimited candidate keys without burning any rate-limit budget or touching Sensor Bio, getting a distinct error string if a candidate matches `SENSORBIO_API_KEY`.
  Additionally, if `sbRequest` ever resolves with `status === 0` (stream closed before `:status`), `r.status >= 300` in `api/band/key.js:22` is false (allowing a link) and `r.status < 300 && !r.body.length` in `api/band/get.js:38` returns `204` instead of `502`.
- **Concrete request:**
  ```http
  POST /api/band/key HTTP/1.1
  Host: <host>
  Origin: https://<host>
  Content-Type: application/json
  Cookie: ek_session=<attacker-cookie>

  {"api_key":"<candidate-org-key>","user_id":"user-probe-0001"}
  ```
  If `<candidate-org-key>` equals `SENSORBIO_API_KEY`, this returns `400 {"error":"Use a claim code for bands in our organisation."}` immediately on every call, even if repeated hundreds of times, with zero `keyAccount` hits recorded.
- **Smallest fix:** Move `guard` and `hit` (adding a per-IP `keyAddr` bucket) above line 14. Compare `SHA-256(key)` against `SHA-256(orgKey)` with `crypto.timingSafeEqual` (so neither bytes nor key length leak). Also guard against `r.status < 200 || r.status >= 300` in `api/band/key.js:22` and `api/band/get.js:38-39`.

### 5. Shared-browser cross-account `localStorage` leak and automatic cloud overwrite

- **Severity:** Medium
- **File and line:** `webapp/js/screens/account.js:73,194,204`, `webapp/js/account/client.js:161-168,182-193,204-214`
- **What goes wrong:**
  1. Clicking **Delete my account and data** (`account.js:204`) calls `acct.deleteMe()` and `clearVisitor()`, but **never calls `acct.clearLocal()`**. All of the deleted user's trials (including free-text `habit_text`), breathing-check logs, experiments, and settings stay behind in `localStorage`. Clicking standard **Sign out** (`account.js:194`, `leave(false)`) likewise leaves them in `localStorage`.
  2. When a second user signs in on that browser, `follow()` (`client.js:213`) immediately calls `syncNow()` without asking. `syncNow()` (`client.js:187-192`) merges `localSaved()` (the first user's data) with the second user's server record and immediately uploads the merged result to the second user's account (`PUT /api/me/saved`). For `prefs`, `experiments`, and `breathe_sessions`, `mergeSaved()` (`client.js:164`: `H[name] !== undefined ? H[name] : T[name]`) lets the first user's leftover browser values overwrite the second user's cloud values.
  3. Similarly, signing in or signing up (`account.js:73`) does not call `clearVisitor()`. If another user's band was loaded in `sessionStorage` in that tab (from `#/connect` or an expired account session), `#/account` displays that stale band as `"This tab is showing N nights from a band"` under the new account until the new user clicks Sync.
- **Concrete reproduction (browser + HTTP sequence):**
  1. Sign in as `demo-alice` and create a trial with custom habit text. `localStorage["evenkeel.trials.v1"]` holds Alice's trial.
  2. Click **Delete my account and data** twice (`DELETE /api/me` returns `200`). `localStorage["evenkeel.trials.v1"]` is untouched.
  3. Sign in as `demo-bob` (`POST /api/auth/signin` returns `200`). `client.js` automatically runs `GET /api/me/saved` and then `PUT /api/me/saved`, permanently writing Alice's trial into Bob's account.
- **Smallest fix:**
  1. Call `acct.clearLocal()` in the `DELETE /api/me` click handler (`webapp/js/screens/account.js:204`).
  2. Call `clearVisitor()` on successful `signin` and `signup` (`webapp/js/screens/account.js:73`).
  3. Record the handle that owns the current `localStorage` data (e.g. `evenkeel.saved_owner`) and clear local items before `syncNow()` whenever a different handle signs in, or prompt before merging browser data into an account.

### 6. Denial of service through unbounded Blob records, missing rate limits, and uncapped upstream reads

- **Severity:** Medium
- **File and line:** `webapp/vercel/lib/accounts.js:27-47`, `webapp/vercel/api/auth/signin.js:7-15`, `webapp/vercel/api/me/saved.js:13-19`, `webapp/vercel/api/band/get.js:21-46`, `webapp/vercel/lib/sbapi.js:22-25`
- **What goes wrong:**
  1. **Permanent `ek/r/*` blob accumulation and Blob op amplification:** Every rate-limit counter is stored as a permanent blob in Vercel Blob (`lib/accounts.js:45`) with no TTL and no cleanup code anywhere. On `POST /api/auth/signin`, any arbitrary `handle` string (even strings that do not match `HANDLE_RE`) creates a new permanent `ek/r/<hash>` blob, and every failed login triggers 7 to 8 Blob API calls (`guard` x2, `checkLogin` x1-2, `hit` get+put x2).
  2. **Non-atomic rate-limit burst bypass:** Because `overLimit()` and `hit()` are separate read-then-write Blob operations, a parallel burst of N requests all read `n < max` before any write commits, multiplying the effective limit by concurrency (not just a small overshoot on serverless).
  3. **Missing rate limits on expensive endpoints:**
     - `PUT /api/me/saved` has **no rate limit**. Any newly signed-up account can send a tight loop of 96 KB writes, burning Vercel Blob PUT (Advanced Operation) quotas rapidly.
     - `POST /api/auth/signin` only calls `hit()` on failure (`signin.js:11-15`), so an attacker with one valid account can run unlimited `scrypt(N=16384, r=8, p=1)` hashes (16 MB RAM each) plus 4 Blob reads per call.
     - `GET /api/band/get` has **no rate limit**, allows arbitrary `limit` values (up to 40 digits) and huge `start_timestamp_ms`/`end_timestamp_ms` windows, and `lib/sbapi.js:22-25` buffers the entire Sensor Bio response into memory with no byte limit before `JSON.parse`. One user can exhaust the organisation's Sensor Bio API quota for all Door A wearers or OOM the function.
- **Concrete requests:**
  ```http
  # 1. Permanent Blob clutter + ~210 Blob ops from 30 invalid-handle probes:
  POST /api/auth/signin HTTP/1.1
  Host: <host>
  Origin: https://<host>
  Content-Type: application/json

  {"handle":"not-a-valid-handle-0001","password":"x"}
  ```
  ```http
  # 2. Unthrottled Blob PUT flood on saved items (repeat N times):
  PUT /api/me/saved HTTP/1.1
  Host: <host>
  Origin: https://<host>
  Content-Type: application/json
  Cookie: ek_session=<any-account-cookie>

  {"saved":{"pad":"<95000 bytes>"}}
  ```
  ```http
  # 3. Unthrottled Sensor Bio quota / memory drain:
  GET /api/band/get?path=/v1/timeseries/activity-normalized&start_timestamp_ms=0&end_timestamp_ms=9999999999999 HTTP/1.1
  Host: <host>
  Cookie: ek_session=<linked-account-cookie>
  ```
- **Smallest fix:**
  1. In `api/auth/signin.js`, skip `signinHandle` writes when `!HANDLE_RE.test(handle)` (still enforce `signinAddr` and run dummy `scrypt`).
  2. Add per-account limits for `PUT /api/me/saved` (e.g. 60/hr), `GET /api/band/get` (e.g. 300/hr, enough for several 21-day syncs), and a per-IP cap covering all `signin` attempts.
  3. In `api/band/get.js`, cap `limit` (e.g. integer `1..500`) and timestamp range (e.g. `<= 31 days`). In `lib/sbapi.js:24`, track total received bytes and destroy the stream with an error above a cap (e.g. 5 MB).
  4. For production, move rate-limit counters out of Blob into an atomic TTL store (such as Upstash Redis / Vercel KV) or add a cleanup pass for expired `r/*` blobs.

### 7. `readJSON` checks UTF-16 code units on Vercel (3x size bypass) and parses up to 4.5 MB before enforcing `max`

- **Severity:** Medium
- **File and line:** `webapp/vercel/lib/http.js:29-44`
- **What goes wrong:**
  1. On Vercel Node.js functions, `req.body` is a lazy getter that reads and `JSON.parse()`s payloads up to 4.5 MB. `readJSON` accesses `req.body` at line 33 **before** checking `Content-Length` and before any rate limit runs (`signin.js:7`, `signup.js:7`), then serializes the whole object back to a string with `JSON.stringify(pre)` (line 35), checks `raw.length > max` (line 42), and parses the string a second time with `JSON.parse(raw)` (line 43). An unauthenticated caller can force repeated 4.4 MB JSON parse + stringify cycles on `signin`/`signup` without touching rate limits.
  2. On that Vercel `req.body` branch, line 42 checks `raw.length > max` (UTF-16 code units) rather than UTF-8 bytes (`Buffer.byteLength(raw, "utf8")`). Each 3-byte UTF-8 character (for example CJK `U+4E2D`) has `.length === 1`, so a 98,000-character string passes `PUT /api/me/saved`'s 96 KB (`98,304`) check while writing **~294 KB** of UTF-8 ciphertext into Blob (3x the intended cap). Local tests (`test_accounts.mjs`) did not catch this because `accounts_dev.mjs` runs the streaming `else` branch (line 39), where `c.length` measures `Buffer` bytes.
- **Concrete requests:**
  ```http
  # 1. Pre-rate-limit 4.4 MB parse+stringify burn on signin (max is 4096):
  POST /api/auth/signin HTTP/1.1
  Host: <host>
  Origin: https://<host>
  Content-Type: application/json

  {"a":"<4400000 copies of x>"}
  ```
  ```http
  # 2. 294 KB UTF-8 payload accepted by PUT /api/me/saved on Vercel (limit 96 KB):
  PUT /api/me/saved HTTP/1.1
  Host: <host>
  Origin: https://<host>
  Content-Type: application/json
  Cookie: ek_session=<account-cookie>

  {"saved":{"x":"<98000 copies of U+4E2D>"}}
  ```
- **Smallest fix:** Before touching `req.body` in `lib/http.js:32`, check `const cl = Number(req.headers["content-length"]); if (Number.isFinite(cl) && cl > max) throw new HttpError(413, "That is too much to send at once.");`. On line 42, check `if (Buffer.byteLength(raw, "utf8") > max)` instead of `raw.length > max`. When `pre` is already a non-null plain object (`!Array.isArray(pre)`), return `pre` directly after checking `Buffer.byteLength(raw, "utf8") <= max` instead of calling `JSON.parse` a second time.

### 8. `checkOrigin` ignores URL scheme, trusts `X-Forwarded-Host` outside Vercel, and `ek_session` lacks `__Host-` prefix

- **Severity:** Medium
- **File and line:** `webapp/vercel/lib/http.js:47-56,65-73`, `webapp/vercel/lib/accounts.js:13,130,132`, `webapp/vercel/api/auth/signout.js:6-10`, `webapp/vercel/api/band/unlink.js:6-10`
- **What goes wrong:**
  1. `checkOrigin()` (`lib/http.js:69-72`) compares only `new URL(origin).host` against `own`, ignoring the URL scheme (`https:` vs `http:` or `ftp:`). An `Origin: http://<host>` header passes `checkOrigin` even on an HTTPS deployment. Also, if `own` is ever empty, `new URL("file:///").host` (`""`) equals `own` (`""`). Outside Vercel's edge proxy (for example `accounts_dev.mjs` or behind a non-stripping proxy), trusting `req.headers["x-forwarded-host"]` ahead of `req.headers.host` lets a caller pass any `Origin` paired with a matching `X-Forwarded-Host`.
  2. `POST /api/auth/signout` and `POST /api/band/unlink` do not call `readJSON`, so they accept CORS-simple `POST` requests (`application/x-www-form-urlencoded`, `text/plain`, or no `Content-Type`). Today, modern browsers with Schemeful SameSite and `SameSite=Lax` withhold `ek_session` on cross-site and `http://` -> `https://` POSTs, so cross-site CSRF is blocked in current browsers. However, the scheme gap removes the Origin defense-in-depth on older browsers or if a sibling subdomain ever shares a custom domain (where `SameSite=Lax` still sends cookies).
  3. The session cookie is named `ek_session` without the `__Host-` prefix (`lib/accounts.js:13`). Without `__Host-`, a plain-HTTP MITM response before first login (before HSTS is cached, or on a custom domain without HSTS preload) or a compromised sibling subdomain on a custom domain (`Domain=example.com; Path=/`) can plant a forged `ek_session` cookie (session fixation / cookie tossing). Because `cookies(req)` (`lib/http.js:47-56`) keeps the **last** duplicate cookie name rather than the first, a newly tossed sibling-domain cookie overrides an existing host-only cookie; and if a signed-out victim opens `#/account` with an attacker's fixated cookie, they can link their own band (Door A code or Door B API key) into the attacker's account.
- **Concrete requests:**
  ```http
  # Scheme bypass in checkOrigin (passes on Vercel too):
  POST /api/band/unlink HTTP/1.1
  Host: <host>
  Origin: http://<host>
  Cookie: ek_session=<victim-cookie>
  ```
  Returns `200 OK` and unlinks the band.
  ```http
  # X-Forwarded-Host bypass in local/non-Vercel environments (e.g. accounts_dev.mjs):
  POST /api/auth/signout HTTP/1.1
  Host: 127.0.0.1:8786
  X-Forwarded-Host: evil.example
  Origin: http://evil.example
  Cookie: ek_session=<victim-cookie>
  ```
  Returns `200 OK`.
- **Smallest fix:**
  1. In `checkOrigin()` (`lib/http.js:65-73`), require `own` non-empty, only read `x-forwarded-host` / `x-forwarded-proto` when `process.env.VERCEL === "1"`, and compare `${u.protocol}//${u.host}` case-insensitively against `${proto}://${own.toLowerCase()}` (also reject `Sec-Fetch-Site` when present and not `"same-origin"`).
  2. Rename the production cookie to `__Host-ek_session` (when `process.env.VERCEL === "1"`), and in `cookies(req)` use `Object.create(null)` and keep only the first occurrence of each cookie name (`if (!(k in out)) out[k] = ...`).
  3. Require `Content-Type: application/json` (sending `{}` in `webapp/js/account/client.js:37,41`) or a custom header on `POST /api/auth/signout` and `POST /api/band/unlink`.

### 9. Door B stores third-party organisation API keys permanently on the server

- **Severity:** Medium
- **File and line:** `webapp/vercel/api/band/key.js:23`, `webapp/vercel/lib/accounts.js:7,104`, `webapp/js/screens/account.js:155-160`
- **Where stored, how sealed, and who can read it back:**
  - **Where:** Inside `ek/a/<acct.id>` (`acct.link.key`) in Vercel Blob Private storage.
  - **How sealed:** AES-256-GCM using `HMAC-SHA256(key32("EK_DATA_KEY"), "ek-seal-v1")`, a fresh 12-byte random IV, and AAD `"a/<acct.id>"`.
  - **Who can read it back:** Neither the browser (`publicView()` strips `key`) nor any other account can read it, and a read-only Blob intruder without `EK_DATA_KEY` cannot decrypt it. **However**, the Even Keel server operator or any attacker who compromises Vercel project environment variables plus Blob access (or serverless execution) can decrypt every Door B user's `api_key`.
- **What goes wrong:** Sensor Bio `APIKey` credentials are **organisation-wide**, not restricted to one wearer. Storing external organisations' `APIKey`s indefinitely on Even Keel's server expands any future compromise of Even Keel into full health-data exposure for **every wearer in every Door B user's organisation**. On the browser side, unlike `#/connect` (`webapp/js/screens/connect.js:36-38`), `#/account`'s key input (`webapp/js/screens/account.js:155`) omits password-manager ignore attributes (`data-1p-ignore`, `data-lpignore`, `data-bwignore`, `data-form-type="other"`) and does not clear `key.value = ""` when `acct.ownKey()` throws an error, leaving the org key in the input field on a shared machine.
- **Concrete request / scenario:**
  ```http
  POST /api/band/key HTTP/1.1
  Host: <host>
  Origin: https://<host>
  Content-Type: application/json
  Cookie: ek_session=<external-user-cookie>

  {"api_key":"<external-org-api-key>","user_id":"<external-user-id>"}
  ```
  The server seals `<external-org-api-key>` inside `ek/a/<id>` with no expiry. Anyone later gaining `EK_DATA_KEY` and Blob access can recover `<external-org-api-key>` and call `GET https://api.sensorbio.com/v1/organizations/users/ids` with `Authorization: APIKey <external-org-api-key>` to enumerate and read every wearer in that third-party organisation.
- **Smallest fix:**
  1. In `webapp/js/screens/account.js:155-157`, add the password-manager ignore attributes used in `connect.js`, clear `key.value = ""` in a `finally` block, and tell users plainly that an organisation API key covers their whole organisation (pointing privacy-sensitive external wearers to `#/connect`, which keeps the key in memory only).
  2. Prefer per-wearer `Bearer` personal access tokens on Door B (as `visitor/client.js:67` already supports) rather than storing organisation-wide API keys, or add an automatic expiry / wipe policy for stored Door B keys.

### 10. Blob store read access leaks record counts, Door B key holders, approximate secret lengths, and activity timelines

- **Severity:** Medium
- **File and line:** `webapp/vercel/lib/crypto.js:27-33`, `webapp/vercel/lib/accounts.js:54-57,64,104`, `webapp/vercel/lib/store.js:50-77`
- **What leaks if someone reads the Blob store (without `EK_DATA_KEY`):**
  - **Protected:** No plaintext handles, password hashes/salts, Sensor Bio user ids, Door B API keys, or saved breathing/trial contents can be read without `EK_DATA_KEY`. AAD binds each ciphertext to its record name (`a/<id>`, `c/<hash>`, etc.), stopping cross-key blob swapping.
  - **Leaked:**
    1. **Exact record counts by prefix:** `ek/a/*` (accounts), `ek/c/*` (claimed Door A bands), `ek/s/*` (accounts with saved items), `ek/r/*` (rate-limit buckets).
    2. **Direct account-to-saved linkage:** `ek/a/<id>` and `ek/s/<id>` share the exact same `<id>`.
    3. **Which accounts store a Door B API key and approximate lengths:** `seal()` uses unpadded AES-256-GCM, so `ciphertext.length === plaintext.length + 31`. An unlinked `ek/a/<id>` is ~210 to 227 bytes; linking a Door A band grows it by ~55 to 130 bytes alongside a simultaneous `ek/c/<hash>` write; linking a Door B key grows `ek/a/<id>` by ~75 to 330 bytes **with no `ek/c/*` blob created**, immediately identifying Door B key-bearing accounts and leaking approximate handle, user-id, and key lengths.
    4. **Activity timeline and band reuse correlation:** Blob `uploadedAt` timestamps and `ek/s/<id>` sizes expose when accounts sign up, sign out (rewrite of `ek/a/<id>` at same size), link/unlink, and log breathing checks or trials. Because `ek/c/<blind(user_id)>` is deterministic, unlinking a band from Account 1 and claiming it on Account 2 reuses the exact same `ek/c/<hash>` pathname, linking both accounts to the same physical band.
    5. **Rollback risk if `BLOB_READ_WRITE_TOKEN` leaks:** Because Vercel Blob tokens allow read and write, an attacker who captures an older ciphertext of `ek/a/<id>` (before a sign-out or unlink) can later write it back over `ek/a/<id>` to restore an older `sv` or `link`; AAD only checks the pathname, not monotonic version.
- **Concrete request (Blob API with a leaked token):**
  ```js
  const { blobs } = await list({ prefix: "ek/" });
  // Filter blobs where pathname starts with "ek/a/" and size > 240
  // with no matching "ek/c/*" blob sharing the same uploadedAt second -> Door B accounts.
  // Match <id> to "ek/s/<id>" for breathing/trial log size and last-active time.
  ```
- **Smallest fix:**
  1. Pad records inside `seal()` (`lib/crypto.js:31`) to fixed size buckets (for example 512 bytes for `a/*`, 4 KB multiples for `s/*`) using a wrapper object `{ v: value, p: "0".repeat(...) }`.
  2. Store saved items under `"s/" + blind("saved", id)` instead of raw `"s/" + id` (`lib/accounts.js:57`) so `ek/a/*` and `ek/s/*` filenames cannot be correlated.

### 11. Handle-existence timing gap in `checkLogin` and trivial 8-attempt handle lockout

- **Severity:** Low (timing gap; handle lockout is Medium availability impact, already noted as a known limit in `ACCOUNTS_REPORT.md:72`)
- **File and line:** `webapp/vercel/lib/accounts.js:28,71-78`, `webapp/vercel/api/auth/signin.js:9-15`
- **What goes wrong:**
  1. `lib/accounts.js:71` states that unknown handle and wrong password take the same time, and `checkPassword` runs a dummy `scrypt` when `!acct`. However, lines 73-75 perform **0** Blob requests for an invalid-format handle, **1** Blob request for an unknown handle (`handleKey(h)` misses), and **2 sequential** Blob requests for an existing handle (`handleKey(h)` hits, then `accountKey(idx.id)` fetches `a/<id>`). Over Vercel Blob, that extra sequential HTTP fetch adds measurable latency (typically tens of milliseconds). Because `POST /api/auth/signup` already reveals taken handles via `409`, this is a Low-severity timing leak rather than a new disclosure channel, though it lets an attacker probe handles at `signinAddr`'s higher rate limit (30 per 15 min) instead of `signupAddr` (20 per hour).
  2. Eight wrong passwords from any IP lock out a target handle for 15 minutes for everyone, including the real owner (`signinHandle: max 8`), and a successful login never resets the counter.
- **Concrete request:**
  ```http
  POST /api/auth/signin HTTP/1.1
  Host: <host>
  Origin: https://<host>
  Content-Type: application/json

  {"handle":"demo-alice","password":"wrong-password-1"}
  ```
  Send 5 times against an existing handle and 5 times against an unused handle to observe the extra Blob round-trip; send 8 times against `demo-alice` to lock out the real user (`429`) for 15 minutes.
- **Smallest fix:** In `checkLogin()` (`lib/accounts.js:74-75`), perform a dummy `store.get("a/000000000000000000000000")` when `!idx` (or drop the claim of equal latency given public `409` on signup). For lockout resistance, apply the 8-try limit per `(handle, ip)` pair rather than globally per handle, keep a higher global per-handle cap (e.g. 40/hr), and delete the `(handle, ip)` bucket on successful sign-in.

### 12. Minor hardening gaps: OIDC token scrubbing, local/proxied `X-Forwarded-For`, and missing CSP / framing headers

- **Severity:** Low
- **File and line:** `webapp/vercel/lib/http.js:8,59-62`, `webapp/vercel/vercel.json:5-7`, `webapp/tools/build_public.py:291-295`
- **What goes wrong:**
  1. **OIDC token not in `SECRET_ENV` (`lib/http.js:8`):** `ENV.md:12` and `lib/store.js:85` support Vercel Blob OIDC (`BLOB_STORE_ID` + `VERCEL_OIDC_TOKEN`), but `SECRET_ENV` only lists `BLOB_READ_WRITE_TOKEN`. A raw `VERCEL_OIDC_TOKEN` JWT (`eyJ...`) in an unexpected Blob error message would not match `sb[a-z]{2}_` or `Bearer ` and would be written to logs by `logError()`.
  2. **Leftmost `X-Forwarded-For` trust (`lib/http.js:59-62`):** On bare Vercel, the edge overwrites `x-forwarded-for`, so this is safe on `even-keel-nine.vercel.app` directly. If an external CDN/proxy is ever placed in front of Vercel without Verified Proxy stripping, or when running `accounts_dev.mjs`, reading `.split(",")[0]` trusts the client-spoofable leftmost IP and bypasses `signinAddr`, `signupAddr`, and `claimAddr`.
  3. **No `Content-Security-Policy` or `X-Frame-Options` (`vercel.json`, `build_public.py`):** While `SameSite=Lax` stops cross-site iframes from sending `ek_session` and no XSS was found in the account or visitor screens, all static pages (including `webapp/proto/*`) share the same origin as `/api/*`. Adding CSP (`frame-ancestors 'none'`) and `X-Frame-Options: DENY` blocks framing of `#/account` and `#/connect` and provides defense-in-depth if XSS is ever introduced elsewhere on the origin.
- **Concrete requests:**
  - `accounts_dev.mjs` (or proxied deployment): send 25 `POST /api/auth/signup` requests with `X-Forwarded-For: 198.51.100.1` through `198.51.100.25` -> all 25 succeed (`201`), bypassing `signupAddr` (`max: 20`).
  - `GET /` on the deployed site -> response headers omit `Content-Security-Policy` and `X-Frame-Options`, allowing `<iframe src="https://<host>/#/account"></iframe>`.
- **Smallest fix:**
  1. Add `"VERCEL_OIDC_TOKEN"` to `SECRET_ENV` and redact JWTs (`/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g`) in `lib/http.js:8-13`.
  2. In `clientAddress()` (`lib/http.js:59-62`), prefer `req.headers["x-vercel-forwarded-for"]` or `req.headers["x-real-ip"]` when `process.env.VERCEL === "1"`, and ignore `x-forwarded-for` in local disk mode (`EK_STORE_DIR`).
  3. Add `X-Frame-Options: DENY` and a strict `Content-Security-Policy` (including `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'self'`, `connect-src 'self' https://api.sensorbio.com`) to the `/(.*)` headers in `build_public.py` / `vercel.json`.

---

## What I checked and found sound

- **Per-request `user_id` isolation and path/param allow-list (`webapp/vercel/api/band/get.js:13-33`, `lib/sbapi.js:8-28`):**
  - Only `GET` is allowed (other methods get `405`).
  - `PATHS` is a strict exact-match `Set` of 8 read-only per-user endpoints (excludes `/v1/organizations/users/ids`); path traversal (`..`), case changes, protocol-relative paths, encoded queries, and absolute URLs all fail `PATHS.has(path)`.
  - Duplicate `path` or `user_id` query parameters are dropped inside the `for (const [k, v] of q)` loop; all other keys must be in the 6-key `PARAMS` `Set` (blocking prototype keys and case variants like `USER_ID` or `user_id%00`), and every value must match `/^[0-9A-Za-z:._-]{1,40}$/` (blocking `&`, `=`, `?`, `#`, `%`, spaces, and control chars).
  - `params.user_id` is overwritten last from `acct.link.user_id` (which is itself validated by `USER_ID_RE = /^[A-Za-z0-9_-]{4,80}$/`), then encoded with `URLSearchParams` over HTTP/2 `:path`. No request to `/api/band/get` can reach a user id other than `acct.link.user_id` (the only isolation break is the `unlink`/`signout` race in Finding 1, not parameter handling).
- **Door C (phone SDK token) shutoff (`webapp/vercel/api/sdk/token.js:1-19`, `webapp/vercel/ENV.md:8`, `webapp/vercel/set_env.ps1:3-4`):**
  - Minting code is genuinely removed, not gated by an env flag. `POST /api/sdk/token` requires authentication (`401` signed out) and always returns `503` without contacting Sensor Bio or reading `SENSORBIO_SDK_KEY`.
- **Session token cryptography and malformed cookie handling (`webapp/vercel/lib/crypto.js:69-85`, `lib/accounts.js:127-146`, `lib/http.js:47-56`):**
  - Session tokens use `HMAC-SHA256` with `EK_SESSION_SECRET`, checked with `safeEqual` on a fixed 43-character digest, capped at 600 characters before splitting, and reject missing/expired `exp`, wrong `sv`, or deleted accounts.
  - Malformed percent-encoding in cookies is caught in `cookies()` without causing 500s.
- **Password hashing and constant-time checks on login/claim (`webapp/vercel/lib/crypto.js:48-65`, `api/band/claim.js:14`):**
  - Passwords require 10 to 200 characters, normalized with NFKC, hashed with per-account 16-byte random salt via `scrypt(N=16384, r=8, p=1)`, and compared with `safeEqual`.
  - Claim codes are compared with `safeEqual` on 12-character normalized base32 strings, and `api/band/claim.js` checks the code before probing whether `user_id` is already claimed (preventing unauthenticated enumeration of claimed user ids).
- **Atomic create-if-absent for handles and claims (`webapp/vercel/lib/accounts.js:66,99`, `lib/store.js:29-34,61-65`):**
  - Handle reservation (`h/<blind>`) and Band A reservation (`c/<blind>`) use atomic create-if-absent (`fs.link` on disk; `put(..., { access: "private", allowOverwrite: false, addRandomSuffix: false })` on `@vercel/blob` 2.x).
  - Door B links intentionally do not create `c/<blind>` reservations (`lib/accounts.js:96`), so an external key cannot squat on one of our organisation's user ids.
  - `lib/store.js:11` strictly validates record keys against `/^[a-z]\/[A-Za-z0-9_-]{1,80}$/` (preventing path traversal), uses separate HMAC subkeys for sealing (`ek-seal-v1`) and blinding (`ek-blind-v1`), binds each ciphertext to its record name via GCM AAD, and forces `access: "private"` on all Blob calls (which refuses a misconfigured public Blob store).
- **Cross-site scripting across handles, band metadata, errors, and saved items (`webapp/js/account/`, `webapp/js/screens/account.js`, `webapp/js/visitor/`, `webapp/js/ui/dom.js`, `webapp/js/ui/publicmode.js`, `webapp/js/screens/{trials,nights,breathe,connect}.js`):**
  - No XSS was found. Every handle, band id suffix, error message, Sensor Bio field, and stored item (including custom trial `habit_text` and breathing log entries) is rendered via `h()` / `s()` (which always create `TextNode`s for children) or `.textContent`.
  - Server-side `HANDLE_RE = /^[A-Za-z0-9-]{3,20}$/` forbids HTML/script characters in handles.
  - API responses always return `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff` (both in `lib/http.js:19-21` and `vercel.json:6`).
  - `webapp/js/visitor/client.js:13-17` ignores `?api=` on every non-localhost hostname so `#/connect` cannot be redirected to an attacker server to steal a Sensor Bio key, and sends requests with `credentials: "omit"` and `referrerPolicy: "no-referrer"`.
- **Secrets in responses, error bodies, and logs (`webapp/vercel/lib/http.js:8-15,83-88`, `lib/sbapi.js:15-26`, `lib/accounts.js:118-124`, `set_env.ps1`):**
  - `sbapi.js` replaces all upstream connection/timeout/stream errors with fixed static strings, so `Authorization` headers never leak into exceptions.
  - `handler()` returns generic JSON error messages on 500/503 without stack traces, and `publicView()` never returns password hashes, salts, `sv`, Door B keys, or full Sensor Bio user ids.
  - `set_env.ps1` prints variable names only, never secret values, and `build_public.py` excludes `webapp/vercel/` from static serving and leaves out `ENV.md` and `set_env.ps1` from deploy bundles.
