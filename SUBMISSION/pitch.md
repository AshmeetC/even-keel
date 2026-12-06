# Even Keel: the 3-minute pitch

Laptop on the projector at 1440x900, browser zoom 100%, Chrome or Edge, started with `webapp\run_demo.ps1` (not
`-Rehearse`). Two tabs, both opened before walking on:

- **Tab 1** (`Ctrl+1`): `http://127.0.0.1:8770/#/` (Now: the night card, its receipt and the heart-rate map on one
  screen)
- **Tab 2** (`Ctrl+2`): `http://127.0.0.1:8770/#/breathe?source=live&rate=6`, waiting for the phone

Switch with `Ctrl+1` / `Ctrl+2`. Never reload Tab 2: it holds the live session. "The wearer" is the team member
wearing the band and holding the phone, arm resting on the table. "The operator" drives the laptop.

**Cue at -1:00 (the setup minute, as in `app/ios/SPEC/MAC_DAY.md`):** while the laptop is connected to the projector,
the wearer presses BEGIN on the phone app's Breathe screen and starts breathing with the pacer. Tab 2 joins that
session by itself; if it has not started within 5 seconds, the operator presses Start. A session lasts 3:00, so
the six windows seal at about -0:30, 0:00, 0:30, 1:00, 1:30 and 2:00 on the pitch clock, and the verdict lands at
about 2:03. If the pitch clock had to start at the same moment as BEGIN, everything on Tab 2 comes one minute later:
read whatever window has just sealed, and read the verdict in the first question.

## Screen plan

| Time | On screen | Exact URL |
|---|---|---|
| 0:00 to 0:22 | A real night, read back, over the heart-rate map | `http://127.0.0.1:8770/#/` (Tab 1) |
| 0:22 to 0:55 | Live breathing check, windows sealing | `http://127.0.0.1:8770/#/breathe?source=live&rate=6` (Tab 2) |
| 0:55 to 1:25 | The feature we killed | `http://127.0.0.1:8770/#/lab?section=failed` (Tab 1; one Page Down at 1:03) |
| 1:25 to 1:58 | The receipt that voids itself | `http://127.0.0.1:8770/#/lab?section=cards` (Tab 1) |
| 1:58 to 2:15 | The live verdict lands | `http://127.0.0.1:8770/#/breathe?source=live&rate=6` (Tab 2) |
| 2:15 to 2:28 | The bench | `http://127.0.0.1:8770/#/bench` (Tab 1) |
| 2:28 to 2:40 | The rule, as firmware (a C header) | `http://127.0.0.1:8770/proto/dutycycle/?focus=code` (Tab 1) |
| 2:40 to 3:00 | The close, on the bench tally | `http://127.0.0.1:8770/#/bench` (Tab 1, the Bench bookmark again) |

Put the four Tab 1 URLs on the bookmarks bar in this order, so each move on Tab 1 is one click: Lab failed, Lab
cards, Bench, C header (`/proto/dutycycle/?focus=code`).

## The script

### 0:00 to 0:22. A real night, read plainly
**Screen:** Tab 1, `http://127.0.0.1:8770/#/`

> "A real night from this band, last Sunday, November twenty-ninth: sleep from the Sensor Bio API, heartbeats from
> the raw export. Slept four hours six minutes. None of five night measures moved, and that is all this check is
> allowed to say."
> (about 0:12, hand toward the map) "Behind it, every hour of this heart rate since November nineteenth, drawn as land:
> blue valleys are the slow hours of sleep, and the stripes are days with no readings. This is Even Keel, the health
> app that shows its receipts."

Say it at an even pace; it is about 70 words. The card's eyebrow reads "7 NIGHTS AGO": "last Sunday" owns that age
out loud, and the striped NOV 30 TO DEC 3 NO READINGS band on the map shows the gap (if asked, Q&A 18). The night in
these words is the card as it was built on Sunday Dec 6 at 7:36 AM. If the pre-show sync (checklist, before 6 PM)
brought a newer night, read the card's own words instead: its date ("last night" or the weekday), hours asleep,
stamp, and the black bar, and drop "last Sunday".

**Fallback:** if the card does not load, click NIGHTS (`http://127.0.0.1:8770/#/nights?section=last`) and read only
the date and hours from the head ("Sun Nov 29 against your usual", "4 h 06 min asleep"). Skip the "none of five"
sentence: NO NIGHT FLAG sits about a screen and a half further down on that page. Never sync on stage.

*Optional, only if the team decided a member has a true personal story:* it replaces the first sentence, in at most
15 words, told exactly as it happened.

### 0:22 to 0:55. The live breathing check
**Screen:** `Ctrl+2`, Tab 2, `http://127.0.0.1:8770/#/breathe?source=live&rate=6`

> (0:22) "That band is streaming right now, beat by beat, through our phone app on Sensor Bio's SDK. Six breaths a
> minute. Every thirty seconds a window seals."

> (about 0:31, a window seals: read whatever it says)
> IN STEP: "That one: in step." / DRIFTED OFF THE PACE: "That one drifted off the pace. It prints that just as
> loudly."

> (0:35) "It works from heartbeat timing alone. On held-out data from one public study, a thirty-second window
> recognized paced breathing 0.863 of the time on the final test, interval 0.728 to 0.987, eight people. Nobody has
> recorded paced breathing on this band yet, and the screen says so."

**Fallback, no beats on Tab 2 at 0:22** (the link failed just now): click RECORDING, then 10x, then Start. A real
recording from this band runs through the same check in 18 seconds, labelled REPLAY. Say instead:
> "The phone link dropped, so here is a real recording from this band, replayed ten times faster through the same
> check. No pacing rate was saved with it, so nobody knows whether the wearer was pacing: watch what it prints." (read
> the stamp, either way)
Expect NOT PICKED UP, 0 of 6 (the first recording, Thu Nov 19, 10:59 PM, scores no window at 6 a minute). Say: "Not
picked up, and it is allowed to say no." Then switch to the no-phone version below from 1:58.

**Fallback, beats stop mid-session:** "The beats stopped arriving, and the screen says so instead of filling them
in." Go on.

### 0:55 to 1:25. The feature we killed
**Screen:** `Ctrl+1`, `http://127.0.0.1:8770/#/lab?section=failed` (it settles on "WE TESTED THIS. IT MISSED ITS OWN
RULE. SO THE APP DOES NOT SHOW IT." with the STOPPED stamp); at 1:03 press **Page Down once** (not the mouse wheel).
That brings the yellow "WE WANTED THIS ONE TO WORK." into the top third with the big red 0.58 under it. The
coin-flip bar ("The range includes a coin flip") is about 200 px under the fold; two wheel notches show it if needed.

> "This is the feature we came to build: a night breathing-events screen. Before we saw a single result, we wrote the
> rule. It needed 0.65, where 0.5 is a coin flip. It reached 0.58, interval 0.35 to 0.81, on thirty people. It
> missed the 0.65 it needed, so it is stopped; its range even includes a coin flip, and it gets a full page instead
> of a quiet delete."

**Fallback:** none needed (static receipts). If the page overshoots, the 0.58 receipt is the large one under the
yellow headline.

### 1:25 to 1:58. The receipt that voids itself
**Screen:** `http://127.0.0.1:8770/#/lab?section=cards`

> (1:25) "Every test result you just heard is on a receipt, signed with our key straight from the research record. This
> browser just checked all twenty-one. Pick a digit. Make us look better."

(1:37) A judge points to a digit; tap it. If nobody answers within three seconds, press **Edit this receipt**.
The receipt is stamped VOID.

> (1:42) "One digit, and it voids itself: the card is exactly what our key signed from the research record. It does
> not prove a result is right, and it is our own key, not an outside audit."

(1:55) Press **Restore the digit**.

The card shown first is the Pacer check: 0.863 for 30-second windows in big type, and just under it 0.753 [0.544,
0.918] for 20-second windows, the primary result written down before the test. If a judge points at the 0.753, see
Q&A 16.

**Fallback:** if the panel says the browser cannot verify, the address is not `127.0.0.1`. Say "This browser cannot
check the signature, so it refuses to show a tick," and move on. A card with one digit already edited:
`http://127.0.0.1:8770/#/lab?section=cards&tamper=1`.

### 1:58 to 2:15. The live verdict lands
**Screen:** `Ctrl+2`, Tab 2, `http://127.0.0.1:8770/#/breathe?source=live&rate=6`

> "Back on the wrist. Six windows, four must be in step." (the verdict lands at about 2:03: read it either way)
> FOLLOWING: "[N] of six. Following. Measured from the gaps between beats, and that's all it claims."
> NOT PICKED UP: "[N] of six. Not picked up, and it is allowed to say no."

**Fallback, the verdict is not there by 2:10:** "It is still checking. It will land during your questions, and
we'll read it out." **Session ended early:** read the line the screen prints ("The phone ended this session at ...,
so there is no verdict").

### 2:15 to 3:00. The bench, and the close
**Screen:** `Ctrl+1`, `http://127.0.0.1:8770/#/bench`

> (2:15) "And everything we built but have not tested lives here, on the bench. Seven prototypes and seven studies,
> and zero of the fourteen tested on people they have never seen. Each one is stamped, and says what a real test would
> take. A shorter flash, for one, turns a stop-early rule for the band's 45-second readings into a C header for the
> firmware."

(about 2:28, on "C header": click the fourth bookmark, `http://127.0.0.1:8770/proto/dutycycle/?focus=code`. It opens
on "THE RULE, AS FIRMWARE." with `sensorbio_duty_policy.h`, its `SB_DUTY_*` defines, the PROTOTYPE not yet tested stamp,
and "Not yet compiled for, or flashed to, a band." Hold it 8 to 10 seconds.)

> (2:32) "Generated from the analysis, not typed. It has been tried on one wearer's saved readings and never on a
> band."

(by 2:42, click the **Bench bookmark**, not the page's BACK TO THE BENCH button: that button returns to the shorter
flash tile, scrolled away from the tally. The bookmark lands on the tally receipt, whose black bar reads the closing
line.)

> (2:48, slowly) "We would rather tell you three true things than ten comforting ones. Even Keel."

**Fallback:** static pages; if a tile misbehaves, stay on the tally receipt at the right. If the clock is past 2:35
at "C header", skip the bookmark and go straight to the close.

---

## Complete version for when the phone link is not working

Use this when the phone app cannot carry beats tonight (not built, will not pair, or the network blocks it). Never
call these beats live or say they come from the band now. Nobody presses BEGIN.

Before walking on, set Tab 2 to `http://127.0.0.1:8770/#/breathe?source=replay&rate=6&speed=10` (RECORDING, 10x,
the first recording in the list) and check that it says REPLAY.

| Time | On screen | Exact URL |
|---|---|---|
| 0:00 to 0:22 | A real night | `http://127.0.0.1:8770/#/` (Tab 1) |
| 0:22 to 0:55 | A real band recording, replayed through the check | `http://127.0.0.1:8770/#/breathe?source=replay&rate=6&speed=10` (Tab 2) |
| 0:55 to 1:25 | The feature we killed | `http://127.0.0.1:8770/#/lab?section=failed` (Tab 1) |
| 1:25 to 1:58 | The receipt that voids itself | `http://127.0.0.1:8770/#/lab?section=cards` (Tab 1) |
| 1:58 to 2:20 | Simulated beats that follow the pacer | Tab 2, SIMULATED button, 10x (`#/breathe?source=sim&rate=6&speed=10&follow=1`) |
| 2:20 to 3:00 | The bench, and the close | `http://127.0.0.1:8770/#/bench` (Tab 1) |

**0:00 to 0:22:** same words as the main script.

**0:22 to 0:55** (`Ctrl+2`, press Start at 0:26; the six windows pass in 18 seconds):
> "Live beats need the phone. Our app on Sensor Bio's SDK is [say the true one: *written and specified, and not
> running tonight* / *built, but this network blocks it*]. So here is a real recording from this band, replayed ten
> times faster through the same check. No pacing rate was saved with it, so nobody knows whether the wearer was
> pacing." (about 0:44, read the stamp: expect NOT PICKED UP, 0 of 6, so say "It says not picked up, and it is
> allowed to say no." Read FOLLOWING only if the screen prints it.) "On held-out data from one public
> study, a thirty-second window recognized paced breathing 0.863 of the time on the final test, eight people; nobody
> has recorded paced breathing on this band yet."

**0:55 to 1:58:** the same two beats and words as the main script.

**1:58 to 2:20** (`Ctrl+2`, click SIMULATED, keep 10x, press Start):
> "These beats are made up, and the screen says SIMULATED. They follow the pacer, so the check should say so."
> (about 2:17, read the stamp) "[FOLLOWING / NOT PICKED UP]."

**2:20 to 3:00:** the bench words, with the C header bookmark only if it is not yet 2:35 (otherwise trim the
shorter-flash sentences), then the Bench bookmark and the closing line at 2:50.

---

## If the wearer does not agree to show their nights

Open on `http://127.0.0.1:8770/#/lab?section=failed` and use these words for 0:00 to 0:22: "Even Keel is the health app
that shows its receipts, and we start with what failed. This is the feature we came to build..." Run the killed
feature from 0:00 to 0:30, then the breathing check from 0:30 to 0:55 (the 0:22 and 0:35 lines, shortened). From
0:55, run the receipt beat (to 1:25), then hold 1:25 to 1:58 on the bench, come back to the verdict at 1:58, and
close on the bench. Do not open Now, Nights or Rhythm on the projector.

## Numbers in this script and where they come from

| Number | Source |
|---|---|
| 0.863 [0.728, 0.987], 8 people, one public study, not recorded on the band | `features/RESULTS.md`, Pacer check (final, sensitivity_w30) |
| 0.753 [0.544, 0.918], 20 s windows, the pre-registered primary (on the card, not spoken) | `features/RESULTS.md`, Pacer check (final, sensitivity_w20) |
| four of six windows on screen | `webapp/data/SCHEMA.md` 2.2 (`pacer_min_pass` 4) |
| 0.58 [0.35, 0.81] against 0.65, 30 people (21 and 9) | `features/RESULTS.md`, completed negative results |
| 21 signed cards, the team's own key, not an audit; they carry the test results only, never the wearer's night | `webapp/data/SCHEMA.md`, section 3 |
| the go/no-go rule (stop if the open-split night AUROC is below 0.65), written before any data for that track was downloaded | `research/protocol/nightbreath.json`; the card checks the file's hash |
| the C header (`SB_DUTY_*`), not compiled for or flashed to a band | `/proto/dutycycle/?focus=code`, `webapp/data/dutycycle.json` |
| 7 prototypes, 7 studies, 0 of 14 tested | `webapp/proto/manifest.json` (Bench tally; the 3 that left the bench are not counted) |
| the night (date, hours asleep, 0 of 5 moved) | the wearer's own `state.json` on stage; read from the card (not on any signed card) |
| the map's dates (from Nov 19; no readings Nov 30 to Dec 3) | the wearer's own `state.json`; read from the map |
