# Even Keel: the 3-minute pitch, on slides

Twelve slides, spoken. The app runs in a second window for one optional live moment (slide 5) and for questions.
Spoken words on the main path: 427 (count "point eight six three" as four words); the slide beats sum to 180
seconds. Every number below is in `README.md` or `features/RESULTS.md` (table at the end).

## Setup (by 5:30)

- **Slides window:** open `SUBMISSION\slides\present.html` from disk in Chrome (no server needed; its
  fonts come from the internet, and without it the slides still draw in plain fonts), press **F** for full screen. **N** shows the notes. Right arrow or Space moves on one slide. Click through all
  twelve once before the pitch, then go back to the cover.
- **App window** (`Ctrl+N`, its own window): start `webapp\run_demo.ps1` (not `-Rehearse`) and open
  `http://127.0.0.1:8770/#/breathe?source=live&rate=6`, waiting for the phone. Never reload it once the wearer has
  pressed BEGIN. Keep `#/`, `#/trials`, `#/ask` and `#/lab?section=cards&tamper=1` as further tabs in this window
  for questions.
- **Backups, in this order:** the PDF `SUBMISSION\slides\even_keel_pitch.pdf` (open it once so it is in the recent
  list), then the hosted deck https://claude.ai/artifact/4j2NpHMtExrGyBZzTJRDVX.
- "The wearer" wears the band and holds the phone, arm on the table. "The speaker" talks and moves the slides. A third
  person, or the speaker, holds the judge handout.

**Cue at -1:10 (only if the phone link held LIVE in rehearsal):** the wearer taps BREATHE > BEGIN on the phone app and
breathes with the pacer. In the app window the Breathe page joins by itself (its button turns to Stop; press Start
only if it still reads Start 5 seconds after the phone's pacer started). Then `Alt+Tab` back to the slides. Windows
seal at about -0:30, 0:00, 0:30, 1:00, 1:30 and 2:00 on the pitch clock; the verdict lands at about 2:03, while slide 9
is up. Stay on the slides and read it in the first question.

## The script

| Time | Slide | Words |
|---|---|---|
| 0:00 to 0:06 | 1 `cover` | "Even Keel. Test one habit at a time on your own band, with receipts." |
| 0:06 to 0:16 | 2 `problem` | "Every wearable says sleep earlier, breathe slower, cut late caffeine. None lets you test whether it moves your own nights. Even Keel does." |
| 0:16 to 0:35 | 3 `trials` | "Pick one habit. For fourteen nights a coin says ON or OFF each evening, and the band measures every night. Then a receipt for you alone: moved it, no clear change, or not enough nights. Why a coin? Before-and-after mixes the habit with everything else." |
| 0:35 to 0:54 | 4 `verdict` | "Rules come first, the coin order is hashed, nothing is computed early. On sixteen thousand made-up trials where the habit did nothing, it said moved it 1.4 percent. It sees only big changes, about three and a half beats a minute, and says so up front." |
| 0:54 to 1:16 | 5 `breathe` | "Slow breathing we check as you do it. Beats stream from the band through our phone app on Sensor Bio's SDK; every thirty seconds a window seals. On eight held-out people from one public study, a thirty-second window recognized paced breathing 0.863 of the time. Not yet recorded on this band." |
| 1:16 to 1:30 | 6 `twin` | "Twin sets your habits against studies of other people, to pick what to test next. Association, not cause. Your own twin stays locked until about sixty nights: our heart forecasts did no better than your average." |
| 1:30 to 1:39 | 7 `window` | "Need a next trial? Your nights propose a sleep window, by printed rules, stamped hypothesis. One button tests it for fourteen nights." |
| 1:39 to 1:57 | 8 `ask` | "A language model writes the words; code prints a line only if every figure traces to a signed card or your reading. Otherwise: withheld. Ask whether you have sleep apnea: it refuses, and says why. We tried to build that screen, and stopped it." |
| 1:57 to 2:12 | 9 `killed` | "Why believe any of it? We came to build a night breathing-events screen. Our rule, written first, needed 0.65. On thirty people it reached 0.58. We stopped it, and it stays on screen." |
| 2:12 to 2:25 | 10 `signed` | "Fifty-four methods, thirteen final tests on held-out people, twenty-one signed receipts. Change one digit: void. Our own key, not an outside audit. You can run this check on your own phone." |
| 2:25 to 2:44 | 11 `platform` | "It uses all three Sensor Bio surfaces: the REST API, the raw export of beat-to-beat data, and the phone SDK for live beats. On the public site you sign up with a handle, no email, and link your band by claim code or your own key." |
| 2:44 to 3:00 | 12 `close` | "A year holds twenty-six fortnights. Keep what moves your nights, drop what doesn't." (pause one second) "We would rather tell you three true things than ten comforting ones. Even Keel." |

About 2.4 words a second throughout; the fastest slides (3, 4, 5) are at 2.5. Do not add words.

### The one optional live moment (slide 5)

Only if the app window's chip reads **BAND, LIVE** and the line under the controls begins "Live from the band, through
the phone app": after "Every thirty seconds a window seals", `Alt+Tab` to the app window for about ten seconds, read
the window that seals at about 1:00, then `Alt+Tab` back and finish the slide.

- IN STEP SO FAR or IN STEP AGAIN: "That one: in step."
- DRIFTED OFF THE PACE: "That one drifted off the pace, and it says so."
- STILL SETTLING IN: "None in step yet, and it says so."
- SIGNAL PAUSED: "The beats stopped arriving, and the screen says so instead of filling them in."

Take the ten seconds back by skipping slide 6 (`twin`: press the right arrow twice), so the close still ends at
3:00. Any doubt: stay on the slides. Never call a REPLAY or SIMULATED screen live.

## Fallbacks

- **Phone link not working:** nobody presses BEGIN. Say slide 5 as written: it makes no live claim. If a judge asks
  to see it, open `http://127.0.0.1:8770/#/breathe?source=replay&rate=6&speed=10` in the app window: "A real
  recording from this band, replayed ten times faster through the same check. No pacing rate was saved with it."
  (expect NOT PICKED UP, 0 of 6: "Not picked up, and it is allowed to say no.")
- **App server down:** nothing in the pitch needs it. Skip the live moment; in questions, use the public site
  https://even-keel-nine.vercel.app over the hotspot, or the judge handout's QR code (`#/judge`).
- **Slides will not open or freeze:** `Alt+Tab` to the PDF `SUBMISSION\slides\even_keel_pitch.pdf`, full screen,
  same words. Without the PDF: the hosted deck. Without either: say the script with no screen.
- **Running long:** skip slide 6 (`twin`, 14 s) first, then slide 7 (`window`, 9 s). Never cut slides 3, 9 or 12.
- **If the wearer does not agree to show their nights:** the slides show none. Skip the live moment and do not open
  `#/`, `#/twin` or `#/schedule` for questions.

## The 60-second version

| Time | Slide | Words |
|---|---|---|
| 0:00 to 0:12 | 2 `problem` | "Every wearable tells you to sleep earlier or breathe slower. None lets you test whether it moves your own nights. Even Keel does." |
| 0:12 to 0:30 | 3 `trials` | "Pick one habit. For fourteen nights a coin says ON or OFF, the band measures every night, and a receipt says whether it moved your nights. The rules come first and nothing is computed early." |
| 0:30 to 0:42 | 5 `breathe` | "Slow breathing we check while you do it, through Sensor Bio's SDK: 0.863 on held-out data from one public study, eight people. Not yet recorded on this band." |
| 0:42 to 0:52 | 9 `killed` | "Why believe it? The feature we came to build needed 0.65 and reached 0.58, so we stopped it." |
| 0:52 to 1:00 | 12 `close` | "Change one digit and a receipt voids. Three true things, not ten comforting ones. Even Keel." |

## Numbers in this script and where they come from

| Number | Source |
|---|---|
| 14 nights, coin each evening, rules first, hashed order, nothing computed before the last night | `README.md` (`#/trials` row); `webapp/TRIALS_REPORT.md` |
| 1.4% MOVED IT on 16,000 simulated no-effect trials (hardest case 3.5%) | `README.md`, Trials engine; `webapp/data/trials_calibration.json` |
| catches 4 in 5 at 2.47 of the wearer's own spreads, about 3.4 bpm on the presenter's fixed-window heart rate ("about three and a half beats a minute"); the screen shows it | `README.md`; `webapp/TRIALS_REPORT.md` |
| 26 fortnights a year (the ledger) | `README.md` (`#/trials` row) |
| 0.863 [0.728, 0.987], 8 people, one public study, not recorded on the band | `README.md` results table; `features/RESULTS.md`, Pacer check |
| windows seal every 30 s; six windows | `webapp/data/SCHEMA.md` 2.2 |
| twin locked until about 60 nights (the team's plan, not measured) | `webapp/TWIN_REPORT.md` |
| heart forecasts no better than your own average: resting HR and HRV skill 0.000 | `README.md`, stopped results |
| Ask: lines withheld unless every figure traces | `webapp/ASK_REPORT.md` |
| 0.58 [0.35, 0.81] against 0.65, 30 people | `README.md`; `features/RESULTS.md`, completed negative results |
| 54 candidate methods, 13 one-time final runs on people never seen in development | `README.md`, how the research was run |
| 21 signed receipts, the team's own key, not an audit | `README.md` (`#/lab` row); `webapp/data/SCHEMA.md` section 3 |
| three Sensor Bio surfaces: REST API, raw export, phone SDK | `README.md` |
| handle and password, no email; link by claim code or your own key | `README.md`, accounts; `webapp/ACCOUNTS_REPORT.md` |
