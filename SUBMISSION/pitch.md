# Even Keel: the 3-minute pitch

Product first, then the receipts as the reason to believe it. Spoken words: 403 on the main path, counted as spoken ("point eight six three" is four words), with the
longest window line and the FOLLOWING verdict line. Beats sum to 180 seconds; the fastest is 0:48 to 1:12 at about 2.6
words a second, so do not add to it.

## Setup

Laptop on the projector at 1440x900, browser zoom 100%, Chrome or Edge, started with `webapp\run_demo.ps1` (not
`-Rehearse`). Nine tabs in one window, opened in this order by 5:30. Load each one while it is in front (type the
address, press Enter, wait until it has drawn), so its entrance has run and it sits at its top (Tabs 4 and 5 open
part-way down, at the section named in their address):

- **Tab 1** (`Ctrl+1`): `http://127.0.0.1:8770/#/` (Now: the night card and the Today band)
- **Tab 2** (`Ctrl+2`): `http://127.0.0.1:8770/#/breathe?source=live&rate=6`, waiting for the phone
- **Tab 3** (`Ctrl+3`): `http://127.0.0.1:8770/#/trials`
- **Tab 4** (`Ctrl+4`): `http://127.0.0.1:8770/#/twin?section=whatif` (opens on WHAT IF: the blue KEEP THIS UP and
  red CHANGE THIS blocks, with the slider's red knob at the bottom edge of the screen)
- **Tab 5** (`Ctrl+5`): `http://127.0.0.1:8770/#/schedule?section=proposal` (opens on THE PROPOSAL, the printed
  rules, the HYPOTHESIS stamp and the TEST THIS WINDOW FOR 14 NIGHTS button)
- **Tab 6** (`Ctrl+6`): `http://127.0.0.1:8770/#/ask`
- **Tab 7** (`Ctrl+7`): `http://127.0.0.1:8770/#/lab?section=failed`
- **Tab 8** (`Ctrl+8`): `http://127.0.0.1:8770/#/lab?section=cards&tamper=1` (one digit already changed: VOID)
- **Tab 9, the last tab** (`Ctrl+9` always jumps to the last tab): `https://even-keel-nine.vercel.app/#/account` (the
  public site; needs the hotspot's mobile data)
- **F11 last**, with Tab 1 in front. Full screen gives the 1440x900 page this script was timed at. Every move below is
  a `Ctrl+number` key, which works in full screen.
- The projector loop (`/proto/attract/`) and the backup deck each go in their **own window** (`Ctrl+N`), so the tab
  numbers above stay fixed. Minimise both before the pitch.

Never reload Tab 2: it holds the live session. Reopen any other tab by retyping its exact address (`Ctrl+L`, paste,
Enter), never with F5. "The wearer" wears the band and holds the phone, arm resting on the table. "The operator"
drives the laptop. A third person, or the speaker, holds the judge handout.

**Cue at -1:10 (the setup minute, as in `app/ios/SPEC/MAC_DAY.md`):** while the laptop is connected to the projector,
the wearer taps BREATHE > BEGIN on the phone app. The settle takes 5 to 8 seconds, the pacer starts at about -1:00,
and the wearer breathes with it. The operator presses `Ctrl+2`: Tab 2 joins that session by itself and its button
turns to Stop (never press it then). Only if it still reads Start 5 seconds after the phone's pacer started does the
operator press Start. Then `Ctrl+1`. A session lasts 3:00 from the pacer, so the six windows seal at about -0:30,
0:00, 0:30, 1:00, 1:30 and 2:00 on the pitch clock, and the verdict lands at about 2:03. If the pitch clock had to
start at the same moment as BEGIN, everything on Tab 2 comes 1:10 later: read whatever window has just sealed at
0:48, and read the verdict in the first question.

## Screen plan

| Time | Beat | Key | Exact route | Click |
|---|---|---|---|---|
| 0:00 to 0:18 | The problem, and today's coin | `Ctrl+1` | `#/` | none; hand toward the Today band |
| 0:18 to 0:48 | Trials: one habit, 14 nights, one receipt | `Ctrl+3` | `#/trials` | at 0:32 go to the SAMPLE receipt |
| 0:48 to 1:12 | The habit the band checks live | `Ctrl+2` | `#/breathe?source=live&rate=6` | none (Start only if not joined) |
| 1:12 to 1:30 | Twin: if you keep this up | `Ctrl+4` | `#/twin?section=whatif` | drag the slider's red knob once |
| 1:30 to 1:40 | Your sleep window | `Ctrl+5` | `#/schedule?section=proposal` | none; point at the stamp, then the button |
| 1:40 to 1:58 | Ask the receipts | `Ctrl+6` | `#/ask` | tap the chip "Do I have sleep apnea?" (or type it) |
| 1:58 to 2:12 | The live verdict lands | `Ctrl+2` | `#/breathe?source=live&rate=6` | none |
| 2:12 to 2:28 | The feature we killed | `Ctrl+7` | `#/lab?section=failed` | Page Down once at 2:15 |
| 2:28 to 2:42 | The receipt that voids itself | `Ctrl+8` | `#/lab?section=cards&tamper=1` | Restore the digit at 2:38 |
| 2:42 to 3:00 | Your own account, and the close | `Ctrl+9` | `https://even-keel-nine.vercel.app/#/account` | none |

`#/bench` (More) and `#/judge` are not on the projector: More is for the table afterwards, and `#/judge` is on the
judges' own phones through the handout's QR code.

## The script

### 0:00 to 0:18. The problem, and today's coin
**Screen:** Tab 1, `http://127.0.0.1:8770/#/`

> "Every wearable tells you to sleep earlier, breathe slower, cut late caffeine. None tells you whether it works for
> you. Even Keel does. This is a real night from this Sensor Bio band, against the wearer's own usual. And this band
> on top is today's coin."

Read the Today band as it is. If no trial is running on this laptop, say "And this band on top is where tonight's
coin lands." instead of the last sentence. If the newest night is not last night, do not say "last night".

### 0:18 to 0:48. Trials
**Screen:** `Ctrl+3`, Tab 3, `http://127.0.0.1:8770/#/trials` (the start form, with the rules)

> "Pick one habit. For fourteen nights a coin says ON or OFF each evening, and the band measures every night. The
> rules come first, the coin order is hashed, and nothing is computed until the last night."

(0:32: bring up the SAMPLE receipt. In rehearsal, check which is faster: scrolling, or `Ctrl+L`,
`http://127.0.0.1:8770/#/trials?section=sample`, Enter. Use the same one every time.)

> "Then a receipt for you alone: moved it, no clear change, or not enough nights. This one is a sample. On
> sixteen thousand made-up trials where the habit did nothing, it said moved it 1.4 percent."

### 0:48 to 1:12. The habit the band checks live
**Screen:** `Ctrl+2`, Tab 2, `http://127.0.0.1:8770/#/breathe?source=live&rate=6`

Say the live line only if the chip on the water reads **BAND, LIVE** and the line under the controls begins "Live from
the band, through the phone app." Otherwise use the fallback below.

> "Slow breathing the band checks live. That band streams now through our phone app on Sensor Bio's
> SDK. Every thirty seconds a window seals."

> (about 1:00, a window seals: read whatever it says)
> IN STEP SO FAR or IN STEP AGAIN: "That one: in step." / DRIFTED OFF THE PACE: "That one drifted off the pace, and it
> says so." / STILL SETTLING IN: "None in step yet, and it says so." / SIGNAL PAUSED: "The beats
> stopped arriving, and the screen says so instead of filling them in."

> "On eight held-out people from one public study, a thirty-second window recognized paced breathing 0.863 of the
> time. Nobody has recorded it on this band yet."

**Fallback, no beats at 0:48:** click RECORDING, then 10x, then Start (or `Ctrl+L`,
`http://127.0.0.1:8770/#/breathe?source=replay&rate=6&speed=10`, Enter, Start). Say instead of the first line:
> "The phone link dropped, so here is a real recording from this band, replayed ten times faster through the same
> check. No pacing rate was saved with it."
Read the stamp either way (expect NOT PICKED UP, 0 of 6: "Not picked up, and it is allowed to say no."). Then at 1:58
use the no-phone words below.

### 1:12 to 1:30. Twin
**Screen:** `Ctrl+4`, Tab 4, `http://127.0.0.1:8770/#/twin?section=whatif`. Point at KEEP THIS UP, then drag the
red knob at the bottom edge once, slowly, and watch CHANGE THIS move.

> "Twin: if you keep this up, what did published studies of other people find? And if you change it? Association,
> not cause. Your personal twin stays locked until about sixty nights and must beat your own average."

### 1:30 to 1:40. Your sleep window
**Screen:** `Ctrl+5`, Tab 5, `http://127.0.0.1:8770/#/schedule?section=proposal`. Point at the HYPOTHESIS stamp,
then the button.

> "Your sleep window: a proposal from your own nights, by printed rules, stamped hypothesis. One button tests it as
> a trial."

### 1:40 to 1:58. Ask the receipts
**Screen:** `Ctrl+6`, Tab 6, `http://127.0.0.1:8770/#/ask`. Tap the chip "Do I have sleep apnea?" (or type it and
press Enter) as you start speaking. The answer prints in 3 to 9 seconds.

> "A language model writes the words. Code prints a line only if every figure traces to a signed
> card or your own reading. Otherwise it prints withheld."

(If it prints in time, point at the stamp; expect REFUSED and the line about the stopped night breathing-events
screen.) **Fallback, nothing printed by 1:52:** `Ctrl+L`,
`http://127.0.0.1:8770/#/ask?cached=1&q=Do%20I%20have%20sleep%20apnea%3F`, Enter. It is labelled PRINTED EARLIER;
do not call it live.

### 1:58 to 2:12. The live verdict lands
**Screen:** `Ctrl+2`, Tab 2

> "Back on the wrist. Six windows." (the verdict lands at about 2:03: read it either way)
> FOLLOWING: "[N] of six. Following, from the gaps between beats." / NOT PICKED UP: "[N] of six. Not picked up, and
> it is allowed to say no." / NOT ENOUGH SIGNAL: "Too few clean beats, so it refuses to judge."

**Fallback, no verdict by 2:08:** "It will land during your questions." **Session ended early:** read the line the
screen prints.

### 2:12 to 2:28. The feature we killed
**Screen:** `Ctrl+7`, Tab 7, `http://127.0.0.1:8770/#/lab?section=failed`; at 2:15 press **Page Down once** (not the
mouse wheel), bringing up "WE WANTED THIS ONE TO WORK." and the big red 0.58.

> "Why believe any of it? This is the feature we came to build: a night breathing-events screen. We wrote the rule
> first. It needed 0.65. It reached 0.58. So it is stopped, and it stays on screen."

### 2:28 to 2:42. The receipt that voids itself
**Screen:** `Ctrl+8`, Tab 8, `http://127.0.0.1:8770/#/lab?section=cards&tamper=1` (VOID already stamped). At 2:38
press **Restore the digit**.

> "Our results sit on receipts signed with our key. One digit changed: void. Our own key, not an outside
> audit. The card on your table runs this check on your own phone."

**Fallback:** if the panel says the browser cannot verify, the address is not `127.0.0.1`. Say "This browser cannot
check the signature, so it refuses to show a tick," and move on.

### 2:42 to 3:00. Your own account, and the close
**Screen:** `Ctrl+9`, the last tab, `https://even-keel-nine.vercel.app/#/account`

> "On the public site you sign up with a handle, no email, and link your own band. A year holds twenty-six
> fortnights. Keep what moves your nights, drop what doesn't." (pause one second) "We would rather tell you three true
> things than ten comforting ones. Even Keel."

**Fallback:** if the page has not drawn (no mobile data, or the site has not been redeployed), stay on Tab 8 and say
the same words.

---

## Version for when the phone link is not working

Use this when the phone app cannot carry beats tonight. Never call these beats live. Nobody presses BEGIN.

Before walking on, set Tab 2 to `http://127.0.0.1:8770/#/breathe?source=replay&rate=6&speed=10` and check that it
says REPLAY.

- **0:48 to 1:12** (`Ctrl+2`, press Start at 0:50; the six windows pass in 18 seconds):
  > "One habit the band can check is slow breathing. Live beats need our phone app on Sensor Bio's SDK, and it is
  > [say the true one: *not running tonight* / *built, but this network blocks it*]. So here is a real recording from
  > this band, replayed ten times faster through the same check." (read the stamp: expect NOT PICKED UP, 0 of 6,
  > "Not picked up, and it is allowed to say no.") "On held-out data from one public study, a thirty-second window
  > recognized paced breathing 0.863 of the time, eight people."
- **1:58 to 2:12** (`Ctrl+2`, click SIMULATED, keep 10x, press Start; or
  `#/breathe?source=sim&rate=6&speed=10&follow=1`):
  > "These beats are made up, and the screen says SIMULATED. They follow the pacer, so the check should say so." (read
  > the stamp)
- Everything else: the main script.

## If the wearer does not agree to show their nights

Now, Twin and the sleep window all show the wearer's nights. Set Tab 1 to `http://127.0.0.1:8770/#/trials?section=sample`
and use the Trials words from 0:00 (start with "Every wearable tells you..." and drop "This is a real night..."). Skip
Tabs 4 and 5 and give their 28 seconds to the failed feature and the void receipt. No projector loop, no paper
receipt.

## If the app fails on stage: the backup deck

Switch when the server will not start, a screen will not draw, or the browser freezes. Do not debug in front of the
judges. `Alt+Tab` to the deck window (`webapp\proto\deck\index.html`, opened from disk, no server needed), F11.
Number keys jump to a slide. Words: `webapp\proto\deck\speaker-notes.md`. Nothing in the deck is live: never say "right
now" or "streaming now". The deck still follows the earlier pitch order; say the product sentences from this script
over it.

---

## The 60-second version

| Time | Key and route | Words |
|---|---|---|
| 0:00 to 0:12 | `Ctrl+1`, `#/` | "Every wearable tells you to sleep earlier or breathe slower. None tells you whether it works for you. Even Keel does." |
| 0:12 to 0:30 | `Ctrl+3`, `#/trials` | "Pick one habit. For fourteen nights a coin says ON or OFF, the band measures every night, and a receipt says whether it moved your nights. The rules come first and nothing is computed early." |
| 0:30 to 0:42 | `Ctrl+2`, `#/breathe?source=live&rate=6` (fallback `#/breathe?source=replay&rate=6&speed=10`, say "a real recording, replayed") | "Slow breathing the band checks live, through Sensor Bio's SDK: 0.863 on held-out data from one public study, eight people." |
| 0:42 to 0:52 | `Ctrl+7`, `#/lab?section=failed` | "Why believe it? The feature we came to build needed 0.65 and reached 0.58, so we stopped it." |
| 0:52 to 1:00 | `Ctrl+8`, `#/lab?section=cards&tamper=1` | "Change one digit and the receipt voids. Three true things, not ten comforting ones. Even Keel." |

---

## Numbers in this script and where they come from

| Number | Source |
|---|---|
| 14 nights, coin each evening, rules first, hashed order, nothing computed before the last night | `webapp/TRIALS_REPORT.md`; `webapp/js/trials/engine.js` |
| 1.4% MOVED IT on 16,000 simulated no-effect trials (hardest case 3.5%) | `webapp/data/trials_calibration.json` (`false_moved`, SIMULATION, made 14:16); `webapp/TRIALS_REPORT.md`, Calibration file. The Trials screen prints the same figures. |
| 26 fortnights a year (the ledger's slots) | `webapp/TRIALS_REPORT.md` |
| 0.863 [0.728, 0.987], 8 people, one public study, not recorded on the band | `features/RESULTS.md`, Pacer check (final, sensitivity_w30) |
| windows seal every 30 s; six windows; four must be in step on screen | `webapp/data/SCHEMA.md` 2.2 |
| twin locked until about 60 nights (the team's plan, not measured); studies of other people, association, not cause | `webapp/TWIN_REPORT.md` |
| Ask: lines withheld unless every figure traces | `webapp/ASK_REPORT.md` |
| 0.58 [0.35, 0.81] against 0.65, 30 people | `features/RESULTS.md`, completed negative results |
| 21 signed cards, the team's own key, not an audit | `webapp/data/SCHEMA.md`, section 3 |
| handle and password, no email | `webapp/ACCOUNTS_REPORT.md` |
