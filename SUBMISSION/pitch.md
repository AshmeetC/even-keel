# Even Keel: the 3-minute pitch

Laptop on the projector at 1440x900, browser zoom 100%, Chrome or Edge, started with `webapp\run_demo.ps1` (not
`-Rehearse`). Seven pitch tabs and a setup loop, opened in this order by 5:30, in one window. Load each one while it is in front
(type the address, press Enter, wait until it has drawn), so its entrance has run and it sits at its top:

- **Tab 1** (`Ctrl+1`): `http://127.0.0.1:8770/#/` (Now: the night card, its receipt and the heart-rate map on one
  screen)
- **Tab 2** (`Ctrl+2`): `http://127.0.0.1:8770/#/breathe?source=live&rate=6`, waiting for the phone
- **Tab 3** (`Ctrl+3`): `http://127.0.0.1:8770/#/lab?section=failed`
- **Tab 4** (`Ctrl+4`): `http://127.0.0.1:8770/#/lab?section=cards`
- **Tab 5** (`Ctrl+5`): `http://127.0.0.1:8770/#/bench`
- **Tab 6** (`Ctrl+6`): `http://127.0.0.1:8770/proto/dutycycle/?focus=code`
- **Tab 7** (`Ctrl+7`): `http://127.0.0.1:8770/#/bench?close=1` (the close: a "0 OF 14 TESTED" stamp lands on the
  tally's black close line)
- **Tab 8**, for setup only: `http://127.0.0.1:8770/proto/attract/`, a silent self-running loop for the projector
  from 5:30 (only if the wearer agreed to show their nights: its first poster is their heart-rate map). Do not press
  plain keys or click on it: that turns the tab into the app. `Ctrl+number` and F11 are safe.
- **F11 last**, with Tab 8 in front (Tab 1 if there is no loop). Full screen hides the tab strip, the address bar
  and the bookmarks bar; only full screen gives the 1440x900 page every position in this script was timed at
  (without it about 760 px are left, and the 0.58, the VOID stamp and the header's last line fall below the fold).
  Every move below is a `Ctrl+number` key, which works in full screen. Rehearse once in F11.
- The backup deck waits, minimised, in its own window (see "If the app fails on stage", below the no-phone version).

Never reload Tab 2: it holds the live session. If a rehearsal touched Tabs 3 to 7, reopen each while it is in front by
retyping its exact address from the list above (`Ctrl+3`, `Ctrl+L`, paste, Enter, and so on) before F11, never with
F5: scrolling Tab 3 rewrites its address to a later section, and a voided Tab 4 keeps `&tamper=1`, so F5 would
reload the wrong state. "The wearer" is the team member wearing the band and holding the phone, arm
resting on the table. "The operator" drives the laptop.

**Cue at -1:10 (the setup minute, as in `app/ios/SPEC/MAC_DAY.md` and `TEST_PLAN.md`):** while the laptop is
connected to the projector, the wearer taps BREATHE > BEGIN on the phone app. The settle takes 5 to 8 seconds, the
pacer starts at about -1:00, and the wearer breathes with it. The operator presses `Ctrl+2` (this takes the loop off
the screen): Tab 2 joins that session by itself and its button turns to Stop (never press it then); only if it still
reads Start 5 seconds after the phone's pacer started does the operator press Start. Then `Ctrl+1`. A session lasts
3:00 from the pacer, so the six windows seal at about -0:30, 0:00, 0:30, 1:00, 1:30 and 2:00 on the pitch clock, and
the verdict lands at about 2:03. If the pitch clock had to start at the same moment as BEGIN, everything on Tab 2
comes 1:10 later: read whatever window has just sealed, and read the verdict in the first question.

## Screen plan

| Time | On screen | Exact URL |
|---|---|---|
| 0:00 to 0:22 | A real night, read back, over the heart-rate map | `http://127.0.0.1:8770/#/` (Tab 1) |
| 0:22 to 0:55 | Live breathing check, windows sealing | `http://127.0.0.1:8770/#/breathe?source=live&rate=6` (Tab 2) |
| 0:55 to 1:25 | The feature we killed | `http://127.0.0.1:8770/#/lab?section=failed` (Tab 3, `Ctrl+3`; one Page Down at 1:03) |
| 1:25 to 1:58 | The receipt that voids itself | `http://127.0.0.1:8770/#/lab?section=cards` (Tab 4, `Ctrl+4`) |
| 1:58 to 2:15 | The live verdict lands | `http://127.0.0.1:8770/#/breathe?source=live&rate=6` (Tab 2, `Ctrl+2`) |
| 2:15 to 2:28 | The bench | `http://127.0.0.1:8770/#/bench` (Tab 5, `Ctrl+5`) |
| 2:28 to 2:40 | The rule, as firmware (a C header) | `http://127.0.0.1:8770/proto/dutycycle/?focus=code` (Tab 6, `Ctrl+6`) |
| 2:40 to 3:00 | The close, on the bench tally | `http://127.0.0.1:8770/#/bench?close=1` (Tab 7, `Ctrl+7`, then F5) |

## The script

### 0:00 to 0:22. A real night, read plainly
**Screen:** Tab 1, `http://127.0.0.1:8770/#/`

> "Even Keel: the health app that shows its receipts. A real night from this band, last Sunday: sleep from the Sensor
> Bio API, heartbeats from the raw export. Slept four hours six minutes. None of five night measures moved far enough
> to flag, and that is all this check is allowed to say."
> (about 0:14, hand toward the map) "Behind it, every hour of this heart rate since November nineteenth, drawn as land:
> blue valleys are mostly sleep, stripes are days with no readings."

Say it at an even pace; it is about 75 words. The screen's own words under NO NIGHT FLAG are "Not flagged: 0 of 5
night measures moved 1.5 spreads or more past your usual". If a judge compares this with the "8-in-10 range" further
down the page: that range is narrower (about 1.28 spreads either side), so a night can sit outside it without being
flagged. The card's eyebrow reads "7 NIGHTS AGO": "last Sunday" owns that age
out loud, and the striped "NOV 30, 3 AM TO DEC 3, 4 PM / NO READINGS" band on the map shows the gap (if asked, Q&A
18; the deep-blue spot at the map's bottom right and the LATEST pin beside it, Q&A 20). The night in
these words is the card as built at the last sync (the time under "Where this comes from"). If the pre-show sync (checklist, before 6 PM)
brought a newer night, read the card's own words instead: its date ("last night" or the weekday), hours asleep,
stamp, and the black bar, and drop "last Sunday".

**Fallback:** if the card does not load, click NIGHTS (`http://127.0.0.1:8770/#/nights?section=last`) and read only
the date and hours from the head ("Sun Nov 29 against your usual", "4 h 06 min asleep"). Skip the "none of five"
sentence: NO NIGHT FLAG sits about a screen and a half further down on that page. Never sync on stage.

*Optional, only if the team decided a member has a true personal story:* it replaces the first sentence, in at most
15 words, told exactly as it happened.

*Optional, the paper receipt in hand* (printed from `/proto/print/` after the pre-show sync; only if the wearer
agreed): the speaker holds it up on the first sentence, "Even Keel: the health app that shows its receipts," and
puts it down on "A real night from this band". No extra words: this beat is already full. Do not read numbers off
it. If a personal story replaces the first sentence, leave the paper out. Afterwards it can go to the judges' table.

### 0:22 to 0:55. The live breathing check
**Screen:** `Ctrl+2`, Tab 2, `http://127.0.0.1:8770/#/breathe?source=live&rate=6`

Say the next line only if the chip on the water reads **BAND, LIVE** and the line under the controls begins "Live from
the band, through the phone app." If it reads SIMULATED, REPLAY, "Live, unknown sender" or anything else, do not call
the beats live: use the no-beats fallback below, or the no-phone version's 0:22 words.

> (0:22) "That band is streaming right now, beat by beat, through our phone app on Sensor Bio's SDK. Six breaths a
> minute. Every thirty seconds a window seals."

If the chip on the water reads **BAND, LIVE · [N] BEATS**, point at it and add "[N, rounded down to the tens] beats
in so far." That chip appears only for beats the real phone app relays, never for SIMULATED or REPLAY; if it reads
anything else, say nothing about a count.

> (about 0:31, a window seals: read whatever it says)
> IN STEP SO FAR or IN STEP AGAIN: "That one: in step." / DRIFTED OFF THE PACE: "That one drifted off the pace. It
> prints that just as loudly." / STILL SETTLING IN: "None in step yet, and it says so instead of guessing." /
> LISTENING (no window sealed yet): "First window still open." / SIGNAL PAUSED: use the "beats stop" fallback below.

> (0:35) "It works from heartbeat timing alone. On held-out data from one public study, a thirty-second window
> recognized paced breathing 0.863 of the time on the final test, interval 0.728 to 0.987, eight people. Until
> tonight nobody had recorded paced breathing on this band, and tonight's session has no reference to check that
> number against."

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
**Screen:** `Ctrl+3`, Tab 3, `http://127.0.0.1:8770/#/lab?section=failed` (it settles on "WE TESTED THIS. IT MISSED ITS OWN
RULE. SO THE APP DOES NOT SHOW IT." with the STOPPED stamp); at 1:03 press **Page Down once** (not the mouse wheel).
That brings the yellow "WE WANTED THIS ONE TO WORK." into the upper half with the big red 0.58 under it, ending
just above the fold. The coin-flip bar ("The range includes a coin flip") is under the fold; three wheel notches show
it if needed.

> "This is the feature we came to build: a night breathing-events screen. Before we saw a single result, we wrote the
> rule. It needed 0.65, where 0.5 is a coin flip. It reached 0.58, interval 0.35 to 0.81, on thirty people. So it
> is stopped; its range even includes a coin flip, and it gets a full page instead of a quiet delete."
> (about 1:17) "Along the way we found your export stamps beat times in packets of five; undoing that brings them to
> within about 1.4 milliseconds of the band's own optical pulse during sleep, from about 35."

The packet sentence is about 8 seconds and is not on this part of the page (it is under "What we learned about the
band" further down, and in Q&A 12). If the clock is past 1:20 when the first part ends, drop it and go to the cards.
Do not call the export wrong or faulty, and do not call 1.4 ms an accuracy: there is no ECG on the band, only its own
optical signal (`webapp/data/beats_stopped.json`).

**Fallback:** none needed (static receipts). If the page overshoots, the 0.58 receipt is the large one under the
yellow headline.

### 1:25 to 1:58. The receipt that voids itself
**Screen:** `Ctrl+4`, Tab 4, `http://127.0.0.1:8770/#/lab?section=cards`

> (1:25) "Both test results you just heard, 0.863 and 0.58, are on receipts signed with our key straight from the
> research record. This browser just checked all twenty-one. Pick a digit. Make us look better."

Say "both", never "every": the packets-of-five result and the night read at 0:00 are not on any signed card.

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
`http://127.0.0.1:8770/#/lab?section=cards&tamper=1` (to type it in full screen, press `Ctrl+L` first: the
address bar drops down).

### 1:58 to 2:15. The live verdict lands
**Screen:** `Ctrl+2`, Tab 2, `http://127.0.0.1:8770/#/breathe?source=live&rate=6`

> "Back on the wrist. Six windows, four must be in step." (the verdict lands at about 2:03: read it either way)
> FOLLOWING: "[N] of six. Following. Measured from the gaps between beats, and that's all it claims."
> NOT PICKED UP: "[N] of six. Not picked up, and it is allowed to say no."
> NOT ENOUGH SIGNAL: "[N] of six windows had too few clean beats, so it refuses to judge rather than guess." (N is
> the number in the line under the stamp, "[N] of 6 windows had fewer than ... usable beats".)

If there is a second, point at the receipt's source line, "Band, live: Even Keel phone app on SensorBioSDK 7.0.0,
session ek-breathe-..., [N] beats relayed", and say "Sensor Bio's SDK, [N] beats, on the receipt." It prints only for
a session the real phone relayed.

**Fallback, the verdict is not there by 2:10:** "It is still checking. It will land during your questions, and
we'll read it out." **Session ended early:** read the line the screen prints ("The phone ended this session at ...,
so there is no verdict").

### 2:15 to 3:00. The bench, and the close
**Screen:** `Ctrl+5`, Tab 5, `http://127.0.0.1:8770/#/bench`

> (2:15) "And everything we built but have not tested lives here, on the bench. Seven prototypes and seven studies,
> and zero of the fourteen tested on people they have never seen. Each one is stamped, and says what a real test would
> take. A shorter flash, for one, turns a stop-early rule for the band's 45-second readings into a C header for the
> firmware."

(about 2:28, on "C header": `Ctrl+6`, Tab 6, `http://127.0.0.1:8770/proto/dutycycle/?focus=code`. It shows
on "THE RULE, AS FIRMWARE." with `sensorbio_duty_policy.h`, its `SB_DUTY_*` defines, the PROTOTYPE not yet tested stamp,
and "Not yet compiled for, or flashed to, a band." Hold it 8 to 10 seconds.)

> (2:32) "Generated from the analysis, not typed. It has been tried on one wearer's saved readings and never on a
> band."

(by 2:42, `Ctrl+7`, Tab 7, `http://127.0.0.1:8770/#/bench?close=1`, then **F5 once**: the bench redraws and, 0.6
seconds in, a "0 OF 14 TESTED" stamp slams onto the tally's black bar, which reads "Three true things, not ten
comforting ones. Even Keel." If F5 is missed, the stamp is already sitting there from setup.)

> (2:48, slowly) "We would rather tell you three true things than ten comforting ones. Even Keel."

**Fallback:** static pages; if a tile misbehaves, stay on the tally receipt at the right. If the clock is past 2:35
at "C header", skip `Ctrl+6` and go straight to `Ctrl+7` and the close.

---

## Complete version for when the phone link is not working

Use this when the phone app cannot carry beats tonight (not built, will not pair, or the network blocks it). Never
call these beats live or say they come from the band now. Nobody presses BEGIN.

Before walking on, set Tab 2 to `http://127.0.0.1:8770/#/breathe?source=replay&rate=6&speed=10` (RECORDING, 10x,
the first recording in the list) and check that it says REPLAY. With no BEGIN, leave the Tab 8 loop with `Ctrl+1`
as the pitch starts.

| Time | On screen | Exact URL |
|---|---|---|
| 0:00 to 0:22 | A real night | `http://127.0.0.1:8770/#/` (Tab 1) |
| 0:22 to 0:55 | A real band recording, replayed through the check | `http://127.0.0.1:8770/#/breathe?source=replay&rate=6&speed=10` (Tab 2) |
| 0:55 to 1:25 | The feature we killed | `http://127.0.0.1:8770/#/lab?section=failed` (Tab 3, `Ctrl+3`) |
| 1:25 to 1:58 | The receipt that voids itself | `http://127.0.0.1:8770/#/lab?section=cards` (Tab 4, `Ctrl+4`) |
| 1:58 to 2:20 | Simulated beats that follow the pacer | Tab 2, SIMULATED button, 10x (`#/breathe?source=sim&rate=6&speed=10&follow=1`) |
| 2:20 to 3:00 | The bench, and the close | `http://127.0.0.1:8770/#/bench` (Tab 5, `Ctrl+5`), then `#/bench?close=1` (Tab 7, `Ctrl+7`, F5) |

**0:00 to 0:22:** same words as the main script.

**0:22 to 0:55** (`Ctrl+2`, press Start at 0:26; the six windows pass in 18 seconds):
> "Live beats need the phone. Our app on Sensor Bio's SDK is [say the true one: *written and specified, and not
> running tonight* / *built, but this network blocks it*]. So here is a real recording from this band, replayed ten
> times faster through the same check. No pacing rate was saved with it, so nobody knows whether the wearer was
> pacing." (about 0:44, read the stamp: expect NOT PICKED UP, 0 of 6, so say "It says not picked up, and it is
> allowed to say no." Read FOLLOWING only if the screen prints it. NOT ENOUGH SIGNAL: "[N] of six windows had too
> few clean beats, so it refuses to judge rather than guess.") "On held-out data from one public
> study, a thirty-second window recognized paced breathing 0.863 of the time on the final test, eight people; nobody
> has recorded paced breathing on this band yet."

**0:55 to 1:58:** the same two beats and words as the main script.

**1:58 to 2:20** (`Ctrl+2`, click SIMULATED, keep 10x, press Start):
> "These beats are made up, and the screen says SIMULATED. They follow the pacer, so the check should say so."
> (about 2:17, read the stamp) "[FOLLOWING / NOT PICKED UP]." If it reads NOT ENOUGH SIGNAL: "[N] of six windows
> had too few clean beats, so it refuses to judge rather than guess."

**2:20 to 3:00:** the bench words, with the C header (`Ctrl+6`) only if it is not yet 2:35 (otherwise trim the
shorter-flash sentences), then `Ctrl+7`, F5, and the closing line at 2:50.

---

## If the wearer does not agree to show their nights

Open the same seven tabs, except that Tab 1 also loads `http://127.0.0.1:8770/#/lab?section=failed` instead of Now
(so the tab numbers below stay the same), press F11 with Tab 1 in front, and use these words for 0:00 to 0:22: "Even Keel is the health app
that shows its receipts, and we start with what failed. This is the feature we came to build..." Run the killed
feature from 0:00 to 0:30, then the breathing check from 0:30 to 0:55 (the 0:22 and 0:35 lines, shortened). From
0:55, run the receipt beat (`Ctrl+4`, to 1:25), then hold 1:25 to 1:58 on the bench (`Ctrl+5`), come back to the
verdict at 1:58 (`Ctrl+2`), and close on the bench (`Ctrl+7`, F5). Do not open Now, Nights or Rhythm on the
projector. No paper receipt and no Tab 8 loop: both show the wearer's data. In the backup deck, skip slide 1.

## If the app fails on stage: the backup deck

Switch when the server will not start, a screen will not draw, or the browser freezes. Do not debug in front of the
judges. A single live part failing is not a reason: the phone link has its own fallbacks above.

- `Alt+Tab` to the deck window (`webapp\proto\deck\index.html`, opened from disk, no server needed), F11.
- Number keys jump to a slide; Right arrow or Space moves on. Go to the slide for the beat you are in: 0:00 slide 1,
  0:22 slide 2, 0:55 slide 3, 1:25 slide 4, 1:58 slide 5 (the live verdict has no slide), slide 6 only if there is
  time, about 2:40 slide 7.
- Words: `webapp\proto\deck\speaker-notes.md`. Nothing in the deck is live: never say "right now", "streaming now"
  or "this browser just checked". Slide 2 uses the no-phone words; slide 4 shows a VOID already stamped (no tap).
- Slide 1 is the night as of Dec 6 (Sun Nov 29). If the pre-show sync brought a newer night, say "this night", not
  "last Sunday".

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
| the map's dates (from Nov 19; no readings Nov 30, 3 AM to Dec 3, 4 PM) | the wearer's own `state.json`; read from the map |
| the map's last hour (Fri Dec 4, 8 PM, median 37.6 bpm, heart-rate-only) and the LATEST pin (Thu Dec 3, 7:05 PM, 78 bpm) | `state.json` `hr_grid` (median of the band's 5-minute REST heart rate per hour, `webapp/data/SCHEMA.md`) and `latest`; Q&A 20 |
| packets of five; about 1.4 ms asleep (2.0 ms awake) from the band's own optical pulse onsets, against about 35 ms as delivered | `webapp/data/beats_stopped.json`, `what_we_learned_about_the_band` (450 of 764 open-half readings) |
| 1.5 spreads (the night flag) against about 1.28 (the 8-in-10 range) | the Now card's own line; `webapp/js/screens/now.js` |
