# Even Keel: the 3-minute pitch

Laptop on the projector at 1440x900, browser zoom 100%, Chrome or Edge, started with `webapp\run_demo.ps1` (not
`-Rehearse`). Two tabs, both opened before walking on:

- **Tab 1** (`Ctrl+1`): `http://127.0.0.1:8770/#/?night=latest`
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
| 0:00 to 0:22 | A real night, read back | `http://127.0.0.1:8770/#/?night=latest` (Tab 1) |
| 0:22 to 0:55 | Live breathing check, windows sealing | `http://127.0.0.1:8770/#/breathe?source=live&rate=6` (Tab 2) |
| 0:55 to 1:25 | The feature we killed | `http://127.0.0.1:8770/#/lab?section=failed` (Tab 1; scroll once at 1:03) |
| 1:25 to 1:58 | The receipt that voids itself | `http://127.0.0.1:8770/#/lab?section=cards` (Tab 1) |
| 1:58 to 2:15 | The live verdict lands | `http://127.0.0.1:8770/#/breathe?source=live&rate=6` (Tab 2) |
| 2:15 to 3:00 | The bench, and the close | `http://127.0.0.1:8770/#/bench` (Tab 1) |

Put the three Tab 1 Lab/Bench URLs on the bookmarks bar in that order, so each move on Tab 1 is one click.

## The script

### 0:00 to 0:22. A real night, read plainly
**Screen:** Tab 1, `http://127.0.0.1:8770/#/?night=latest`

> "A real night from this band: sleep from the Sensor Bio API, heartbeats from the raw export. Sunday, November
> twenty-ninth. Slept four hours six minutes. None of five night measures moved off the usual range. Then: that is
> all this check is allowed to say. This is Even Keel, the health app that shows its receipts."

The night in these words is the card as it was built on Sunday morning. If a sync changed the card, read the card's
own words: its date, hours asleep, stamp, and the black bar.

**Fallback:** if the card does not load, click NIGHTS (`http://127.0.0.1:8770/#/nights?section=last`) and read the
newest night there in the same words. Never sync on stage.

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
Then switch to the no-phone version below from 1:58.

**Fallback, beats stop mid-session:** "The beats stopped arriving, and the screen says so instead of filling them
in." Go on.

### 0:55 to 1:25. The feature we killed
**Screen:** `Ctrl+1`, `http://127.0.0.1:8770/#/lab?section=failed`; at 1:03 scroll down once to "WE WANTED THIS ONE TO WORK."

> "This is the feature we came to build: a night breathing-events screen. Before we saw a single result, we wrote the
> rule. It needed 0.65, where 0.5 is a coin flip. It reached 0.58, interval 0.35 to 0.81, on thirty people. The
> range includes a coin flip, so it is stopped, and it gets a full page instead of a quiet delete."

**Fallback:** none needed (static receipts). If the scroll overshoots, the 0.58 receipt is the large one under the
yellow headline.

### 1:25 to 1:58. The receipt that voids itself
**Screen:** `http://127.0.0.1:8770/#/lab?section=cards`

> (1:25) "Every number you just heard is on a receipt, signed with our key straight from the research record. This
> browser just checked all twenty-one. Pick a digit. Make us look better."

(1:37) A judge points to a digit; tap it. If nobody answers within three seconds, press **Edit this receipt**.
The receipt is stamped VOID.

> (1:42) "One digit, and it voids itself. That proves nothing was edited after signing. It does not prove a result
> is right, and it is our own key, not an outside audit."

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
> firmware. It has been tried on one wearer's saved readings and never on a band."

> (2:48, slowly) "We would rather tell you three true things than ten comforting ones. Even Keel."

**Fallback:** static page; if a tile misbehaves, stay on the tally receipt at the right.

---

## Complete version for when the phone link is not working

Use this when the phone app cannot carry beats tonight (not built, will not pair, or the network blocks it). Never
call these beats live or say they come from the band now. Nobody presses BEGIN.

Before walking on, set Tab 2 to `http://127.0.0.1:8770/#/breathe?source=replay&rate=6&speed=10` (RECORDING, 10x,
the first recording in the list) and check that it says REPLAY.

| Time | On screen | Exact URL |
|---|---|---|
| 0:00 to 0:22 | A real night | `http://127.0.0.1:8770/#/?night=latest` (Tab 1) |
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
> pacing." (about 0:44, read the stamp) "It says [FOLLOWING / NOT PICKED UP]. On held-out data from one public
> study, a thirty-second window recognized paced breathing 0.863 of the time on the final test, eight people; nobody
> has recorded paced breathing on this band yet."

**0:55 to 1:58:** the same two beats and words as the main script.

**1:58 to 2:20** (`Ctrl+2`, click SIMULATED, keep 10x, press Start):
> "These beats are made up, and the screen says SIMULATED. They follow the pacer, so the check should say so."
> (about 2:17, read the stamp) "[FOLLOWING / NOT PICKED UP]."

**2:20 to 3:00:** the bench words (trim the last sentence if late), then the closing line at 2:50.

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
| 21 signed cards, the team's own key, not an audit | `webapp/data/SCHEMA.md`, section 3 |
| 7 prototypes, 7 studies, 0 of 14 tested | `webapp/proto/manifest.json` (Bench tally; the 3 that left the bench are not counted) |
| the night (date, hours asleep, 0 of 5 moved) | the wearer's own `state.json` on stage; read from the card |
