# Connect your band: tested report

Built by one agent, then tested and fixed by a second agent on 2026-12-06 (13:55 to 14:10). Every claim below was checked by running it, except where it says otherwise.

## What it is
`#/connect` lets any Sensor Bio wearer with an API key, or a personal access token, read their own nights into Even Keel. It all happens in their own browser. The browser calls `https://api.sensorbio.com` directly. Even Keel has no server in the path and keeps nothing. The built state (nights and 5-minute heart-rate medians, never the key) goes to this tab's sessionStorage (`evenkeel.visitor.v1`). It is gone when the tab closes or when the visitor presses DISCONNECT.

## No proxy is needed (verified twice)
- **Node over HTTP/2, no key:** `OPTIONS /v1/sleep` returned 200 with `access-control-allow-origin: *`, `access-control-allow-headers: Authorization` and `access-control-allow-methods: GET`. An unauthenticated `GET` returned 401 and also carried `allow-origin: *`.
- **In a real browser (Chromium, page on http://127.0.0.1:8796) against the real API with the dummy key `TEST-KEY-NOT-REAL`:** the preflight passed and Sensor Bio answered 401. The screen showed "Sensor Bio did not accept that key." This happened in both modes: API key (`/v1/organizations/users/ids`) and access token (`/v1/sleep`).
- So no Vercel function was written for this feature, and there is no `tools/sb_proxy_dev.py`.
- Note: `webapp/vercel/**` does exist now, but it belongs to the accounts agent (see ACCOUNTS_REPORT.md). It is not part of this feature, and this tester did not touch it.

## Verified by running (mock API, dummy key, Playwright Chromium, 390 px and 1440 px)
The mock API is `tools/sb_mock_api.py` on port 8797. It replays the presenter's merged REST pull in the real response shapes. Those shapes match `server.py`'s `Pull`, which saves `body["data"]` as is. The mock serves the pull under two fake ids: `mock-user-0001` has the data and `mock-user-0002` is empty. The app ran from a static server on port 8796, opened at `#/connect?api=http://127.0.0.1:8797`. That override works only on a localhost page, and the screen labels it "Local test API".

| Step | Result |
|---|---|
| Wrong key | 401 gives "Sensor Bio did not accept that key..." and the receipt line "key: not accepted" |
| Key with a space or non-ASCII character | Refused before any request is made, with a plain sentence (new) |
| Key with several ids | Picker by id only. No names or emails are fetched |
| Empty account | 31 days asked, 0 found: "Sensor Bio has no sleep sessions..." |
| Slow API, answering 429 | "Sensor Bio is answering slowly right now." |
| Slow API, never answering | Same sentence after 42 s (20 s limit, two tries) |
| Blocked (nothing listening) | "This browser could not reach Sensor Bio..." |
| Success | 10 nights, 139 readings (7 days), the stamp PRINTED FROM YOUR BAND and "Open your nights" |
| Access-token mode | Full pull with no picker |
| After success | Nights screen and night card draw from the visitor state; the fixed tag shows |
| Every other route on the visitor state | Breathe, Rhythm, Twin, Lab, Ask, Cardcheck: one "Needs the raw export" panel. Band, Bench, Kit, Judge, Account: open as they are. No script errors on any route |
| DISCONNECT | sessionStorage emptied, tag gone, presenter's data back |
| **Guest public copy** (meta marker served locally on 8798) | Before connecting, Nights shows the "No readings in this copy" poster. After connecting, it shows the visitor's 10 nights. After disconnecting, the poster is back. This was **broken before the fix**: the guest copy showed the poster even when connected |

**Key audit, line by line plus at runtime:**
- The key travels only in the `Authorization` header, to the API host.
- It was never found in any request URL, sessionStorage, localStorage, a cookie or IndexedDB.
- The field is cleared after a successful pull.
- The input has no `name`, so a native form submit cannot put the key in a URL.
- Errors print fixed sentences only.

**Parity:** `node features/tests/test_visitor_state.mjs` passes: 96 keys, largest difference 0 (1.4e-14 on resting HRV).

**Laptop app on 8770:** Nights, Breathe (sim), Lab cards, Lab failed, Bench, Now and Connect load with no console errors and no tag. They show the presenter's data.

## Fixed by the tester
- `js/visitor/hook.js`:
  - A connected Nights now opens on the guest public copy.
  - `/account` and `/judge` open as they are while connected. They read no night data, and the accounts flow builds a visitor state too.
- `js/screens/connect.js`:
  - Keys are checked for bad characters before sending.
  - A stopped pull closes its "checking" lines.
  - A failure aborts the other night readers.
  - The error scrolls into view on a phone.
  - On success the form is hidden and the receipt is scrolled to, with focus on "Open your nights".
  - Password-manager ignore flags.
  - `console.error` prints only the error's name.
- `css/screens/connect.css`:
  - On a phone the receipt sits right under the key, above the privacy block.
  - Space at the end of every screen so the fixed tag never covers it.
  - Styled disabled field.
  - Reduced-motion support.
- `js/visitor/build.js`: removed a drive path from a comment, which the public build scanner flagged.

## Not verified (needs one real-key run by the owner)
- A real key and a real wearer.
- The real API's answer for a date with no sleep. The code handles 204, 400, 404 and an empty list. Each empty date leaves one "Failed to load resource" line in the console: network noise, not a script error.
- Rate limits on 31 sleep calls plus readings pages.
- Content blockers.
- **Owner test:** open `https://even-keel-nine.vercel.app/#/connect` after the redeploy, type the key, pick your id, then compare Nights with the laptop's.

## For the orchestrator
1. **Deploy:** rerun `tools/build_public.py` and redeploy. It copies `js/visitor/`, `js/screens/connect.js` and `css/screens/connect.css`, and nothing new is needed in `vercel.json`. Live URL: `/#/connect`.
2. **Link it.** `#/connect` is in no navigation. Add one link, "Connect your band", on the Your band screen, the judge page (`js/screens/judge.js`) and the public landing.
3. **Public-mode agent:** while a band is connected, the guest masthead still says "Public copy, read-only, no readings". Consider hiding that line when `data.state.meta.visitor` is true. The route list to take over is `AS_IS` in `js/visitor/hook.js`. `/trials` (new) shows the needs-raw panel; add it to `AS_IS` if it reads only nights.
4. **On the laptop:** do not press Sync while a band is connected. It syncs the presenter's band, but the tab keeps showing the visitor's until DISCONNECT.

## Files
- **Tester edited:** `webapp/js/visitor/hook.js`, `webapp/js/visitor/build.js` (comment only), `webapp/js/screens/connect.js`, `webapp/css/screens/connect.css`, this report.
- **Builder's files, unchanged:** `webapp/js/visitor/{client,store,now,needsraw}.js`, `webapp/tools/sb_mock_api.py`, `features/tests/test_visitor_state.mjs`, the four `app.js` edits.
- **Screenshots:** `webapp/shots/connect_01` to `connect_17_*.png` (tester). Older ones: `connect_390_*` and `connect_1440_*` (builder).
- **Servers:** 8796, 8797 and 8798 are stopped. 8770 was not touched.
