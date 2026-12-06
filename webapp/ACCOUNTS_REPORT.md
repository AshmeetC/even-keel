# Accounts report (independent test and security review, 6 Dec 2026)

Everything below was checked by running it, against the local dev server (`webapp/tools/accounts_dev.mjs`) and its
mock Sensor Bio API. Nothing here has run on Vercel or against the real API with a real key yet.

## What works (verified, and how)

- `node features/tests/test_accounts.mjs`: **86 passed, 0 failed**, three runs in a row. It starts its own dev server
  on free ports with obviously fake keys and a temp store.
- In a browser (Playwright) at 390 px and 1440 px, on http://127.0.0.1:8786: sign up, wrong claim code (refused),
  claim with the right code (case and dashes ignored), Sync (receipt: 21 of 21 dates, 10 with sleep, 3795 readings,
  10 nights), Open your nights shows the account's band. A second account linked to the other fake id got its own
  numbers (resting heart rate 54.1 against 47.1 on the first night). Save to my account, Sign out and clear this
  browser (local items, tab state and cookie gone), wrong password (refused), sign in, Restore here (items back),
  Unlink (tab goes back to the presenter's band, labelled), Delete (press twice; `/api/me` then says signed out and the
  handle can no longer sign in). `#/account` opens normally after a sync: the other agent has added `/account` to
  `AS_IS` in `js/visitor/hook.js`.
- Transport: `lib/sbapi.js` reached the real `https://api.sensorbio.com` over HTTP/2 from this machine with a fake key
  and got 401, as it should.
- `claim_codes.py` and `lib/crypto.js` give the same codes for the same fake secret.
- The presenter's laptop (http://127.0.0.1:8770): `#/nights?section=last`, `#/breathe`, `#/lab?section=cards`,
  `#/lab?section=failed`, `#/bench` load with no script errors, no account chip, no demo tag, and no `api/me` request.
  Only a visit to `#/account` there asks `api/me` once (404) and says "Accounts are off here".

## What I attacked, and the result

| Attack | Result |
|---|---|
| `user_id` of the other account in the query, repeated, in other case, with a NUL, smuggled inside another value | Ignored or refused (400). The mock log proves every read went out with the session's own id; the answer was byte for byte the account's own. |
| Path tricks on `/api/band/get`: `..`, encoded slashes, absolute URL, `//host`, a path carrying its own query, other case | 400, and none reached the API. An encoded but allowed path still reads only the own id. |
| POST, PUT, DELETE, PATCH on `/api/band/get` | 405 |
| Forged payload, forged signature, correctly signed but expired session, wrong session version, replay after sign-out, session of a deleted account | All refused |
| Malformed cookie (`%E0%A4%A`), 5000-byte cookie | **Was a 500 on every request** (decodeURIComponent threw). Fixed; now ignored. |
| Claim an id already claimed, guess codes | 409; wrong codes locked after 6 per account per hour (20 per address); codes are 60 bits |
| Six sign-ups for one handle at once; four claims of one band at once | **Before: both could win** (check, then write). Fixed with create-if-absent writes; now exactly one wins. |
| No Origin, `Origin: null`, another site, cross-site DELETE and PUT, `text/plain` form post, bad JSON, oversized body | 403, 403, 403, 403, 415, 400, 413 |
| Door c: any signed-in visitor got an org SDK token | **Hole. Switched off** (below). |
| Door b: someone's own key could reserve one of our user ids and block its claim | Fixed: door b links reserve nothing (they read with the person's own key). |
| Keys, tokens, passwords, hashes, secrets in responses, errors, headers, log lines | None found (tests search every body, header and log line for every fake secret). `/api/me` holds no key, hash, salt or full user id. |
| Readable data in the store | None: every file is AES-256-GCM sealed, names are HMAC-blinded. |
| `set_env.ps1` (read, not run) | Prints names only, never a value. |

## What is switched off

**Door c (phone app).** `POST /sdk/v1/token` takes an empty body, so the token is not bound to a user, and
`registerUser` is register-or-login on any id. Anyone can sign up, so handing a token to every signed-in account would
let any visitor sign in through the SDK as any user in the organisation, including the demo wearer. `api/sdk/token.js`
now answers 503 "not available yet" and mints nothing (the minting code is removed, not hidden behind a flag). The
screen shows door C as "Not available yet". `SENSORBIO_SDK_KEY` is no longer needed or set. `app/ios/SPEC/ACCOUNTS.md`
says why and what would make it safe.

## Other fixes

- Saved items now include the real breathing-check log (`evenkeel.sessions.v1`) and trials; before, they copied an
  older store and missed it. Limit raised to 96 KB (a full 200-entry log is about 60 KB; tested).
- The demo-wearer tag now also shows when signed in but no synced band is on screen (before, a signed-in person saw
  the presenter's readings with no label). It never covers the page's last lines.
- "Sign out and clear this browser" for shared computers. Unlink reloads the tab so no old band stays on screen.
- Vercel's pre-parsed `req.body` getter throwing on bad JSON now gives 400, not 500. Windows disk store retries
  concurrent renames (dev only). `set_env.ps1` needs PowerShell 7 (it uses .NET APIs that 5.1 lacks) and warns if the
  claim secret exists on Vercel but not on disk.

## Tested only against the mock (needs one real run after deploy)

Vercel Blob private store (API checked against the `@vercel/blob` 2.9.0 type definitions, including create-if-absent
without `allowOverwrite`); the real API with the organisation key (paths and the 403-for-another-org rule match
`sensorbio_client.py` and `pull_org.py`); door b with a real foreign key; `set_env.ps1`. After deploy: sign up, claim one
real band, Sync once, delete.

## Known limits (not fixed)

Attempt counters are read-then-write, so a burst can exceed a limit slightly. 8 wrong passwords lock a handle for 15
minutes (anyone can do that to a handle). One account racing two different claims can leave an orphan reservation.
There is no admin tool to revoke a claimed band; rotating `EK_CLAIM_SECRET` does not undo existing links.

## The orchestrator must deploy and wire

1. Copy `webapp/vercel/api/*` to the site's `/api/` and `webapp/vercel/lib/` to `/lib/` (functions import
   `../../lib/...`). Include `api/sdk/token.js` (it is the 503).
2. Copy `webapp/vercel/package.json` to the site root (`"type": "module"`, depends on `@vercel/blob`). `api/sb.js` does
   not exist yet; when it lands it must be ESM or named `.cjs`.
3. Merge into the site's vercel.json: `"functions": {"api/**/*.js": {"maxDuration": 30}}` and the `no-store` and
   `nosniff` header rule on `/api/(.*)` from `webapp/vercel/vercel.json`.
4. Do not deploy `webapp/tools/`, `ENV.md`, `set_env.ps1`.

## The owner must (in order)

1. Create a Blob store with **Private** access and connect it to project even-keel (production).
2. Run `pwsh -File webapp/vercel/set_env.ps1`. It sets `SENSORBIO_API_KEY`, `EK_SESSION_SECRET`, `EK_DATA_KEY`,
   `EK_CLAIM_SECRET`, prints names only, and saves the claim secret to `C:/Users/DarkerCyan/.evenkeel_keys/claim_secret.txt`.
   Never change `EK_DATA_KEY` once accounts exist. Do not set `SENSORBIO_SDK_KEY`.
3. Redeploy.
4. `python webapp/tools/claim_codes.py --secret-file C:/Users/DarkerCyan/.evenkeel_keys/claim_secret.txt <ids>` and hand
   each wearer their own code in person.

## Files touched in this review

`webapp/vercel/lib/http.js`, `lib/accounts.js`, `lib/store.js`, `api/sdk/token.js`, `api/me/saved.js`,
`webapp/vercel/ENV.md`, `webapp/vercel/set_env.ps1`, `webapp/js/account/client.js`, `webapp/js/account/chip.js`,
`webapp/js/screens/account.js`, `webapp/css/screens/account.css`, `features/tests/test_accounts.mjs`,
`app/ios/SPEC/ACCOUNTS.md`, this report. Not touched: `app.js`, `index.html`, `package.json`, `vercel.json`, any other
agent's file.
