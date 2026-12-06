# Even Keel: 3-minute pitch (rebuilt around the product)

Laptop on the projector at 1440x900, browser zoom 100%, full screen (`F11`), Chrome or Edge. Open these eight tabs in order before walking on, loading each tab while it is in front so it sits at its top:

- **Tab 1** (`Ctrl+1`): `http://127.0.0.1:8770/#/` (Now: a real wearer's nights and heart-rate map)
- **Tab 2** (`Ctrl+2`): `http://127.0.0.1:8770/#/account` (Account: sign up, sign in, link your own band)
- **Tab 3** (`Ctrl+3`): `http://127.0.0.1:8770/#/trials` (Trials: tonight's ON/OFF card, sample verdict receipt, and ledger)
- **Tab 4** (`Ctrl+4`): `http://127.0.0.1:8770/#/breathe?source=live&rate=6` (Live breathing check, waiting for the phone app)
- **Tab 5** (`Ctrl+5`): `http://127.0.0.1:8770/#/twin` (Twin: published dose-response curves, what-if slider, locked personal twin)
- **Tab 6** (`Ctrl+6`): `http://127.0.0.1:8770/#/lab?section=failed` (What failed and what was stopped)
- **Tab 7** (`Ctrl+7`): `http://127.0.0.1:8770/#/lab?section=cards&tamper=1` (Signed card with one digit altered, stamped VOID)
- **Tab 8** (`Ctrl+8`): `http://127.0.0.1:8770/#/ask` (Ask the Receipts)

**Live breathing setup cue (-1:10):** While connecting the laptop, the wearer taps BREATHE then BEGIN on the iOS app (`SensorBioSDK 7.0.0`) and breathes with the pacer at 6 breaths a minute. The operator presses `Ctrl+4` to confirm Tab 4 joined the live session, then presses `Ctrl+1` to open on `#/`. Windows seal at roughly -0:30, 0:00, 0:30, 1:00, 1:30, and 2:00, so Window 4 seals live right during Beat 4, and the 6-window verdict lands at 2:03 for Q&A. Never reload Tab 4 during the pitch. If the wearer did not consent to show their nights, open Beat 1 on Tab 3 (`#/trials`) instead of Tab 1.

## Screen plan

| Time | Beat | Page | Click or action |
|---|---|---|---|
| 0:00 to 0:15 | The problem | `http://127.0.0.1:8770/#/` (Tab 1) | None. Let the real night poster sit open. |
| 0:15 to 0:30 | Product in one sentence and accounts | `http://127.0.0.1:8770/#/account` (Tab 2) | `Ctrl+2`. Point to sign-in and band link. |
| 0:30 to 0:49 | Tonight's ON or OFF | `http://127.0.0.1:8770/#/trials` (Tab 3) | `Ctrl+3`. Click to show pre-stated rules and hashed flip order. |
| 0:49 to 1:20 | Live breathing check | `http://127.0.0.1:8770/#/breathe?source=live&rate=6` (Tab 4) | `Ctrl+4`. Click Start only if not auto-joined; watch a window seal. |
| 1:20 to 1:40 | The verdict receipt and ledger | `http://127.0.0.1:8770/#/trials` (Tab 3) | `Ctrl+3`. Scroll or click to the `SAMPLE` verdict receipt and ledger. |
| 1:40 to 2:00 | The Twin ("if you keep this up") | `http://127.0.0.1:8770/#/twin` (Tab 5) | `Ctrl+5`. Drag the what-if slider; scroll to the locked personal twin. |
| 2:00 to 2:22 | Proof it tells the truth: failed and stopped | `http://127.0.0.1:8770/#/lab?section=failed` (Tab 6) | `Ctrl+6`. Press Page Down once to land on "WE WANTED THIS ONE TO WORK." and `0.58`. |
| 2:22 to 2:34 | One receipt that fails when edited | `http://127.0.0.1:8770/#/lab?section=cards&tamper=1` (Tab 7) | `Ctrl+7`. Show `VOID`, then click **Restore the digit** at 2:31. |
| 2:34 to 2:45 | Ask the Receipts | `http://127.0.0.1:8770/#/ask` (Tab 8) | `Ctrl+8`. Click one preset question so an answer prints with card citations. |
| 2:45 to 3:00 | Health outcome and close | `http://127.0.0.1:8770/#/trials` (Tab 3) | `Ctrl+3` (resting on the verdict ledger). Pause before the final line. |

## The 3-minute script (407 scripted spoken words; 412 with a live stamp)

### 0:00 to 0:15. The problem
**Page:** `http://127.0.0.1:8770/#/` (Tab 1)
**Click:** None. Leave a real wearer's nights visible as you speak.

> "Every wearable hands out the same advice: cut late caffeine, breathe slowly, sleep earlier. Nobody ever tells you whether any of it works for you."

### 0:15 to 0:30. The product in one sentence, and your own account
**Page:** `http://127.0.0.1:8770/#/account` (Tab 2, `Ctrl+2`)
**Click:** Point to the sign-up / sign-in and band-link controls.

> "Even Keel lets you spend a year testing one habit at a time on your Sensor Bio band, with receipts you can check. Sign in here to link your band, nights, and trials; accounts are new and untested on people."

### 0:30 to 0:49. Tonight's ON or OFF
**Page:** `http://127.0.0.1:8770/#/trials` (Tab 3, `Ctrl+3`)
**Click:** Show tonight's ON or OFF assignment; click the rules and hash section so the pre-stated rule and hashed order are visible.

> "Pick one habit. For 14 nights, the app flips a coin each evening: tonight is ON or OFF. Rules show before you start, the flip order is hashed so nobody can change it, no peeking early, and the band measures every night."

### 0:49 to 1:20. Live breathing check: the one habit the band can verify
**Page:** `http://127.0.0.1:8770/#/breathe?source=live&rate=6` (Tab 4, `Ctrl+4`)
**Click:** None if already joined (`Stop` visible); press **Start** only if it still reads `Start`. Say the live line below only when the screen reads **BAND, LIVE**.

> "Slow breathing is the one habit the band can verify live. Beats stream through Sensor Bio's phone SDK at 6 breaths a minute; every 30 seconds a window seals."

*(Around 1:00, read whichever stamp seals on screen, e.g., "That one: in step." / "That one drifted off pace." / "Still settling in.")*

> "On one public study's held-out final test, 30-second windows recognized paced breathing 0.863 of the time, interval 0.728 to 0.987, 8 people. Nobody has checked it on this band against a reference."

**Fallback if live beats are not arriving on Tab 4:** Never call replayed or simulated beats live. Click **RECORDING**, **10x**, then **Start**, and replace the second sentence with: *"The phone link is down, so this replays a real band recording 10 times faster through the same check."* Read whatever verdict lands (`NOT PICKED UP`, `FOLLOWING`, or `NOT ENOUGH SIGNAL`).

### 1:20 to 1:40. The verdict receipt and the year-long ledger
**Page:** `http://127.0.0.1:8770/#/trials` (Tab 3, `Ctrl+3`)
**Click:** Scroll or click down to the completed sample verdict receipt and the multi-month ledger beneath it.

> "After 14 nights, the app prints a verdict receipt: MOVED IT FOR YOU, NO CLEAR CHANGE, or NOT ENOUGH NIGHTS, with the engine's simulated false-alarm rate on it. This one is labelled SAMPLE; trials are untested on people. Over months, verdicts build your ledger."

### 1:40 to 2:00. The Twin: "if you keep this up"
**Page:** `http://127.0.0.1:8770/#/twin` (Tab 5, `Ctrl+5`)
**Click:** Drag the what-if slider across one published curve, then point to the locked personal twin section underneath.

> "Twin asks: if you keep this up. Your habits sit on published dose-response curves with a what-if slider, stamped as studies of other people, not a prediction. A personal twin stays locked until it has around 60 nights and beats your own average. Twin is untested on people."

### 2:00 to 2:22. Proof it tells the truth: what failed and what was stopped
**Page:** `http://127.0.0.1:8770/#/lab?section=failed` (Tab 6, `Ctrl+6`)
**Click:** Press **Page Down** once at 2:07 to bring the yellow "WE WANTED THIS ONE TO WORK." block and the `0.58` receipt into view.

> "Why trust this? Look at what failed and what we stopped. Nightly heart forecasting failed at 0.000 skill on 8 people, 68 nights. And our night breathing-events screen: We wanted this one to work. Our pre-written rule needed 0.65, where 0.5 is a coin flip. It reached 0.58, interval 0.35 to 0.81, on 30 people. Stamped STOPPED."

### 2:22 to 2:34. The receipt that fails when edited
**Page:** `http://127.0.0.1:8770/#/lab?section=cards&tamper=1` (Tab 7, `Ctrl+7`)
**Click:** Point to the altered digit and the `VOID` stamp; click **Restore the digit** at 2:31 to show the signature pass again.

> "Those test results sit on 21 signed cards. Change one digit and the receipt fails and stamps VOID. It is our own key, not an outside audit."

### 2:34 to 2:45. Ask the Receipts
**Page:** `http://127.0.0.1:8770/#/ask` (Tab 8, `Ctrl+8`)
**Click:** Click one preset question so the box prints an answer traced to a signed evidence card.

> "In Ask the Receipts, also untested on people, this box only prints figures code can trace to a signed card. That is all we are allowed to say."

### 2:45 to 3:00. Health outcome in one sentence, and the close
**Page:** `http://127.0.0.1:8770/#/trials` (Tab 3, `Ctrl+3`, resting on the ledger of verdicts)
**Click:** Switch to Tab 3, hands off the keyboard. Pause one full second before the final line.

> "Over a year, you drop habits that do nothing for you and keep the ones that actually move your own nights. We would rather tell you three true things than ten comforting ones. Even Keel."

---

## 60-second version (133 spoken words)

- **0:00 to 0:12 (`#/`):** "Every wearable hands out advice; nobody tells you what works for you. Even Keel lets you test one habit at a time all year on your Sensor Bio band."
- **0:12 to 0:35 (`#/trials`, `#/breathe?source=live&rate=6`, `#/twin`):** "For 14 nights, a hashed evening coin picks ON or OFF. Slow breathing checks live on Sensor Bio's SDK (0.863, interval 0.728 to 0.987, 8 people, public study, unchecked on this band). Day 14 prints a verdict receipt, labelled SAMPLE; Twin shows published studies, not predictions. Both are untested on people."
- **0:35 to 0:48 (`#/lab?section=failed`, `#/lab?section=cards&tamper=1`):** "Why trust it? We stopped night breathing-events at 0.58, interval 0.35 to 0.81, on 30 people against a 0.65 rule. Edit one digit on 21 signed cards: VOID."
- **0:48 to 1:00 (`#/trials`):** "Across a year, you keep only habits that move your nights. We would rather tell you three true things than ten comforting ones. Even Keel."

*Note: if live beats are not running during the 60-second pitch, say "replays a real band recording" instead of "checks live" and switch Tab 4 to RECORDING.*

---

## Five likeliest judge questions about the trials (30-word answers)

### 1. One person and 14 nights is tiny. How can that show anything?
It misses small shifts and applies only to you. Subtle effects return NO CLEAR CHANGE, with the simulated false-alarm rate printed. Trials are not yet tested on people. *(28 words)*

### 2. People will not follow the coin for 14 nights.
Many will not, and we have not tested adherence yet. You test one habit, missed nights return NOT ENOUGH NIGHTS instead of guessing, and other habits remain self-reported. *(28 words)*

### 3. Why not just compare a week before and a week after?
Weeks drift with work, travel, or illness, so a calmer second week fools you. Mixing ON and OFF nights by hashed coin flip limits drift and stops cherry-picking. *(28 words)*

### 4. What if the band's measure is noisy?
Random noise pushes verdicts toward NO CLEAR CHANGE, not fake wins. Band quirks are harder: band resting HR rose on short nights (p 0.0005), not matched windows (p 0.3943). *(29 words)*

### 5. Is this medical advice?
No. This is a wellness tool for everyday habits, not treatment. Even Keel never diagnoses, detects, or prescribes; at most it flags a candidate episode worth a second look. *(29 words)*

---

## Numbers and status check

| Claim or number | Source and status |
|---|---|
| `0.863` `[0.728, 0.987]`, `8` final paced people, `30`-second windows, one public ECG study, not yet checked on this band against a reference | `README.md` and `features/RESULTS.md` (Pacer check, final `sensitivity_w30`) |
| `0.000` skill for nightly resting HR and HRV forecasting, `8` people, `68` nights | `README.md` and `features/RESULTS.md` (Personal baseline / completed negative results, sealed validation) |
| `0.58` `[0.35, 0.81]` against pre-written `0.65` rule (`0.5` coin flip), `30` people (`21` high, `9` low), `STOPPED` | `README.md` and `features/RESULTS.md` (Night breathing-events screen) |
| `21` signed cards, team's own Ed25519 key, not an outside audit | `README.md` |
| Short-night resting HR rose (`p 0.0005`) while matched windows did not (`p 0.3943`), `8` people | `README.md` and `features/RESULTS.md` (Life events / short nights) |
| `14` nights, hashed evening coin flip, `MOVED IT FOR YOU` / `NO CLEAR CHANGE` / `NOT ENOUGH NIGHTS`, simulated false-alarm rate on receipt, `SAMPLE` receipt | New afternoon build (`#/trials`); untested on people |
| Dose-response curves stamped as studies of other people (not a prediction), personal twin locked until around `60` nights and beating own average | New afternoon build (`#/twin`); untested on people |
| Accounts (`#/account`) and Ask the Receipts (`#/ask`) | New afternoon builds; untested on people |
