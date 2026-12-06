# Environment for the Even Keel account functions

Set on the Vercel project (production). No values here, ever. `webapp/vercel/set_env.ps1` (PowerShell 7) sets the first four.

| Name | What it is | Used by |
|---|---|---|
| `SENSORBIO_API_KEY` | The organisation API key (`Authorization: APIKey ...`). Reads any user in the organisation, so it lives only here. | `api/band/get.js` (door a) |
| `SENSORBIO_SDK_KEY` | **Do not set.** Door c (the phone app) is switched off: an SDK token is not bound to a user id and `registerUser` is register-or-login on any id, so minting tokens for signed-in visitors would let anyone sign in as any user in the organisation. `api/sdk/token.js` no longer reads it. | nothing |
| `EK_SESSION_SECRET` | Random, 32 bytes. Signs the session cookie (HMAC-SHA256). Changing it signs everyone out. | `lib/crypto.js` |
| `EK_DATA_KEY` | Random, 32 bytes (base64). Encrypts every stored record (AES-256-GCM) and derives the opaque record names. **Never change it once accounts exist**: every record would become unreadable. | `lib/crypto.js`, `lib/store.js` |
| `EK_CLAIM_SECRET` | Random. Makes claim codes: first 12 characters of base32(HMAC-SHA256(secret, user_id)). A copy lives in `C:/Users/DarkerCyan/.evenkeel_keys/claim_secret.txt` for `webapp/tools/claim_codes.py`. Changing it voids codes already handed out. | `api/band/claim.js` |
| `BLOB_READ_WRITE_TOKEN` | Added by Vercel when a Blob store is connected to the project. Create the store with **Private** access. With OIDC, Vercel sets `BLOB_STORE_ID` (and `VERCEL_OIDC_TOKEN`) instead; either works (`@vercel/blob` 2.x). | `lib/store.js` |
| `EK_ALLOWED_ORIGINS` | Optional. Extra page origins allowed to make state-changing calls, comma separated (for example a custom domain behind a proxy that rewrites Host). Not needed on `even-keel-nine.vercel.app`. | `lib/http.js` |

Local development only (set by `webapp/tools/accounts_dev.mjs`, never on Vercel):

| Name | What it is |
|---|---|
| `EK_STORE_DIR` | Use a folder on disk instead of Blob. |
| `SENSORBIO_BASE_URL` | Point the functions at the mock API instead of `https://api.sensorbio.com`. |

Without the store or a secret the functions answer 503 "Accounts are not set up on this server yet." and log only the variable's name.
