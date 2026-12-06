# What only the owner can do, in order

Commands run from `C:\Users\DarkerCyan\sensorbio` unless stated. Devpost closes at **4:00 PM**; the pitch is at
**6:00 PM**.

## Before 4:00 PM

1. **Set the public site's secrets** (PowerShell 7). First create a Vercel Blob store with **Private** access and
   connect it to project even-keel (production), if that is not done yet. Then:
   ```
   pwsh -File webapp/vercel/set_env.ps1
   ```
   It sets `SENSORBIO_API_KEY`, `EK_SESSION_SECRET`, `EK_DATA_KEY` and `EK_CLAIM_SECRET`, prints names only, and saves
   the claim secret to `C:/Users/DarkerCyan/.evenkeel_keys/claim_secret.txt`. Never change `EK_DATA_KEY` once accounts
   exist. Do not set `SENSORBIO_SDK_KEY`.
2. **Tell the orchestrator to redeploy** the public site. At 14:30 it already answered `/api/me`, so the account
   functions are up, but new secrets only take effect after a redeploy (the build is `webapp/tools/build_public.py --accounts` plus
   the files in `webapp/vercel/`; see `webapp/ACCOUNTS_REPORT.md`, "The orchestrator must deploy and wire").
3. **One real pass on the public site** (accounts were tested only against a stand-in API until now):
   - Make a claim code for your own band id:
     ```
     python webapp/tools/claim_codes.py --secret-file C:/Users/DarkerCyan/.evenkeel_keys/claim_secret.txt <your band user id>
     ```
   - Open https://even-keel-nine.vercel.app/#/account, sign up with a throwaway handle, link the band with the code,
     press Sync, and open your nights. Check they match the laptop's Nights.
   - Optional: https://even-keel-nine.vercel.app/#/connect with your own key; pick your id; compare Nights.
   - Delete the throwaway account (press twice) and check the handle can no longer sign in.
   - If any step fails, tell the orchestrator. Then remove the account sentence from the pitch close (Tab 9) and say
     it on Tab 8 instead.
4. **The film.** Upload `SUBMISSION/media/evenkeel_demo.mp4` to YouTube (Unlisted or Public), and paste the link into
   `SUBMISSION/devpost.md` at `[PASTE YOUTUBE LINK HERE ...]`. The film was rendered at 14:11 and shows the More page
   as "More from your band". If the app changed after that, the orchestrator can re-render with
   `cd webapp/tools/film && npm run film` (about 3 minutes) before you upload.
5. **Devpost.** Make the repository visible to the judges (https://github.com/AshmeetC/even-keel). Then paste
   `SUBMISSION/devpost.md` from "Inspiration" down into the description, and fill the fields from its last block:
   name Even Keel, team number **18**, tagline, Try it out links, video link, and the images from
   `SUBMISSION/gallery/` in the listed order with their captions (thumbnail `cover.png`; leave `07_bench.png` out).
   If the phone app streamed live beats before 4 PM, you may change the one sentence "Its first build on a Mac is on
   demo day" to what was seen. Press **Submit** before 4:00, reopen the page and check every link.

## After 4:00 PM

6. **Sync the band.** The wearer opens the official Sensor Bio app with the band nearby and lets it upload. Do it
   before the band streams to the Even Keel phone app.
7. **The Mac phone-app build**, following `app/ios/SPEC/MAC_DAY.md` and its cut lines. By 5:00 decide: the main pitch
   if Link held LIVE for 5 minutes, otherwise "Version for when the phone link is not working" in `pitch.md`.
8. **Start the demo and run the ten-minute check:**
   ```
   powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1 -Rehearse
   ```
   then `webapp/REHEARSAL.md` sections 1 to 7 (section 7 restarts without `-Rehearse`). Rehearse the full pitch at
   least twice in F11, once with the no-phone version.
9. **Print the judge handout.** Open
   `http://127.0.0.1:8770/proto/handout/?u=https://even-keel-nine.vercel.app/%23/judge`, print it, and scan its QR
   code with a phone once: it must open `#/judge` and show 21 of 21 checked, then VOID when a digit changes.
10. **Listen once** to the film (`SUBMISSION/media/evenkeel_demo.mp4`) and the short
    (`SUBMISSION/media/short/evenkeel_short_vertical.mp4`, `evenkeel_open_16x9.mp4`) on real speakers. Nobody has
    heard them on speakers yet.
11. Have `SUBMISSION/qa.md` on paper. Question 30 has a blank for what the phone app actually did today.
12. After the pitch: Ctrl+C stops the server (while it runs, anyone on the hotspot can read the app).

## Stage failures: notice, one action, fallback

Ordered by likelihood times damage. Never debug on stage. Never call REPLAY or SIMULATED beats live. Tab numbers are
the ones in `pitch.md` (Tab 2 Breathe, Tab 6 Ask, Tab 7 Lab failed, Tab 8 signed cards, Tab 9 the public account page).

| Failure | Notice (under 5 s) | One action | Fallback page or sentence |
|---|---|---|---|
| Phone app not streaming | Tab 2's chip is not BAND, LIVE, or the button still reads Start 5 s after the phone's pacer | RECORDING, 10x, Start on Tab 2 | `http://127.0.0.1:8770/#/breathe?source=replay&rate=6&speed=10` "The phone link dropped, so here is a real recording from this band, replayed ten times faster through the same check." |
| Phone cannot reach the laptop | Safari fails `http://172.20.10.x:8770/api/health`; Link shows RETRYING or BLOCKED; red PUBLIC warning | Pre-stage: hotspot network Private, iOS Local Network on, restart `run_demo.ps1`. On stage: the replay | as above |
| Live check says no | Tab 2 stamps NOT PICKED UP or NOT ENOUGH SIGNAL | Keep it on screen and read it | "[N] of six. Not picked up, and it is allowed to say no." |
| Beats stop mid-session | SIGNAL PAUSED on Tab 2 | Stay put | "The beats stopped arriving, and the screen says so instead of filling them in." |
| Ask does not print | Nothing by 1:52 on Tab 6 | `Ctrl+L`, `http://127.0.0.1:8770/#/ask?cached=1&q=Do%20I%20have%20sleep%20apnea%3F`, Enter | It prints PRINTED EARLIER: do not call it live |
| Public account page will not draw | Tab 9 blank or an error (no mobile data, or not redeployed) | `Ctrl+8` and stay there | Say the close over the void receipt |
| Server not running | Connection refused, "This screen didn't open", "The data did not load" | `Alt+Tab` to the backup deck window, F11 | `webapp\proto\deck\index.html` (keys 1 to 7; never say "right now") |
| Token wrong | Phone Link shows REFUSED; Tab 2 stays "Waiting for the phone" | On stage: the replay. Pre-stage: type the banner's new token first | `#/breathe?source=replay&rate=6&speed=10`; at 1:58 `#/breathe?source=sim&rate=6&speed=10&follow=1`, "These beats are made up, and the screen says SIMULATED." |
| Stale tab | Tab 2 shows an old Stalled chip; Tab 7 scrolled; Tab 1 shows the sync bar | `Ctrl+L`, paste the exact address, Enter (never F5; never reload Tab 2 after BEGIN) | the addresses in `pitch.md` |
| Signature cannot be checked | Tab 8 says the browser cannot verify | Move on | "This browser cannot check the signature, so it refuses to show a tick." |
| Wrong projector resolution | Tab strip visible, 0.58 or VOID below the fold | F11; if still clipped, `Ctrl+-` once | the backup deck scales to any screen |
| Browser zoomed | Headlines wrap, receipts clip | `Ctrl+0` | stay on the same tab |
| Laptop asleep | Projector black or lock screen | Tap Shift, unlock, `Ctrl+2` to check BAND, LIVE | else the replay |
| No internet | Sync band prints a red line | Never press Sync on stage; the laptop app runs offline | "Everything runs locally from our last sync." Tab 9 falls back to Tab 8 |
| A judge asks whether a More feature is tested | Q&A | Open its page from `#/bench` and read its receipt: what it is built on, and any SIMULATED or REPLAY tag | "Each one says what it is built on. The sealed results are the ones in the Lab." |

## Sixty seconds before walking on

1. AC power in, Windows sleep off, Do Not Disturb on laptop and phone, official Sensor Bio app force-quit.
2. Laptop on the phone's hotspot, network Private, `run_demo.ps1` running without `-Rehearse`, no red PUBLIC warning.
3. Phone Link LIVE with the new token; Simulated beats off.
4. Band snug, two fingers above the wrist bone, worn 10 minutes; wearer's arm still on the table.
5. Tabs 1 to 9 freshly typed in order (`pitch.md`), Clear the log on Tab 2, F11 with Tab 1 in front. Deck and loop
   minimised in their own windows.
6. Read Tab 1's night and Today band once, so the opening words match.
7. At -1:10 the wearer taps BREATHE > BEGIN; `Ctrl+2` to see BAND, LIVE and Stop; then `Ctrl+1`.
8. Judge handouts on the table.
