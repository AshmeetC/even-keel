# Even Keel: backup deck, speaker notes

Use this deck only if the app, the server or the network fails. It is the pitch in `SUBMISSION/pitch.md`, beat for
beat, with a picture of each real screen in place of the live one. Open `webapp/proto/deck/index.html` straight from
disk (double-click it, or drag it into Chrome or Edge); it needs no server and no network. F11 for full screen.

Keys: Right arrow, Space, Page Down or a click move forward; Left arrow or Page Up (or a click on the left quarter)
move back; 1 to 7 jump to that slide. `index.html?slide=4` opens on slide 4. To print: Ctrl+P, Save as PDF; it prints
one slide per page (7 pages, 1440x900).

Two rules carry over from the live pitch. Nothing in this deck is live, so never say "right now", "streaming now" or
"this browser just checked". Every picture is a still of the real screen, taken Sun Dec 6.

---

## Slide 1. A real night, read plainly (0:00 to 0:22)

> "Even Keel: the health app that shows its receipts. A real night from this band, last Sunday: sleep from the Sensor
> Bio API, heartbeats from the raw export. Slept four hours six minutes. None of five night measures moved far enough
> to flag, and that is all this check is allowed to say."
> (hand toward the picture) "Behind it, every hour of this heart rate since November nineteenth, drawn as land:
> blue valleys are mostly sleep, stripes are days with no readings."

The picture is the night as the app read it on Dec 6 (Sun Nov 29). If a newer night was synced before the pitch, the
deck still shows Nov 29: say "this night", not "last night".

## Slide 2. The breathing check (0:22 to 0:55)

The deck has no live beats. Use the no-phone wording from `pitch.md`:

> "On stage this runs live: the band streams beats through our phone app on Sensor Bio's SDK, six breaths a minute,
> and every thirty seconds a window seals. This picture is a real recording from this band, replayed through the same
> check. No pacing rate was saved with it, so nobody knows whether the wearer was pacing. It says not picked up, zero
> of six, and it is allowed to say no."
> "It works from heartbeat timing alone. On held-out data from one public study, a thirty-second window recognized
> paced breathing 0.863 of the time on the final test, interval 0.728 to 0.987, eight people. Nobody has recorded
> paced breathing on this band yet."

Say what is true about the phone app tonight (`qa.md` 13): "written and specified, and not running tonight" or
"built, but this network blocks it". If a judge points at the 0.753 on the slide: it is the 20-second windows, the
primary written down before the test, 0.753 [0.544, 0.918].

## Slide 3. The feature we killed (0:55 to 1:25)

> "This is the feature we came to build: a night breathing-events screen. Before we saw a single result, we wrote the
> rule. It needed 0.65, where 0.5 is a coin flip. It reached 0.58, interval 0.35 to 0.81, on thirty people. So it
> is stopped; its range even includes a coin flip, and it gets a full page instead of a quiet delete."
> (if the clock is before 1:20) "Along the way we found your export stamps beat times in packets of five; undoing
> that brings them to within about 1.4 milliseconds of the band's own optical pulse during sleep, from about 35."

Do not call the export wrong or faulty, and do not call 1.4 ms an accuracy: there is no ECG on the band.

## Slide 4. The receipt that voids itself (1:25 to 1:58)

> "Both test results you just heard, 0.863 and 0.58, are on receipts signed with our key straight from the research
> record. Twenty-one of them. Change one digit, here 0.863 to 0.864, and it voids itself: the card is exactly what our
> key signed from the research record. It does not prove a result is right, and it is our own key, not an outside
> audit."

Say "both", never "every". The picture was taken with one digit edited on purpose, so it reads 20 of 21; restored,
all 21 check out. There is no tap-a-digit moment in the deck: invite a judge to try it on the laptop afterwards if
the app comes back.

## Slide 5. The bench (2:15 to 2:40; the live verdict beat at 1:58 has no slide)

Skip the 1:58 "live verdict" beat entirely: with no live session there is no verdict to read. Spend the time here.

> "And everything we built but have not tested lives here, on the bench. Seven prototypes and seven studies, and zero
> of the fourteen tested on people they have never seen. Each one is stamped, and says what a real test would take.
> A shorter flash, for one, turns a stop-early rule for the band's 45-second readings into a C header for the
> firmware. Generated from the analysis, not typed. It has been tried on one wearer's saved readings and never on a
> band."

## Slide 6. How it was built (only if there is time; otherwise skip to 7 and keep it for questions)

This slide has no line in the 3-minute script. Use it in the time the live verdict would have taken, or in Q&A:

> "Three doors into the band. The Sensor Bio REST API for nights, sleep, scores and five-minute heart rate. The raw
> export for beat-to-beat intervals and the optical signal, about thirteen gigabytes through the research. And the
> phone SDK, the only way the band streams live beats; our iPhone app relays them once a second. Behind it, fifty-four
> candidate methods, forty-nine sealed validation runs and thirteen one-time final tests, every method frozen before
> it met sealed data."

Say "about seventy AI worker agents" only if asked; the count is approximate (`data/program.json`).

## Slide 7. The close (2:40 to 3:00)

> (slowly) "We would rather tell you three true things than ten comforting ones. Even Keel."

---

Numbers on the slides and where they come from: the night (Sun Nov 29, 4 h 06 min, 0 of 5) from `data/state.json` as
drawn on Now; 0.863 [0.728, 0.987] and 0.753 [0.544, 0.918], 8 people, from `data/evidence.json` (Pacer check, final
test); 0.58 [0.35, 0.81] against 0.65, 21 and 9 people, from `evidence.json` completed negative results; packets of
five, 1.4 ms against about 35 ms, from `data/beats_stopped.json`; 21 cards and key 00435a6f8c8f74bb from
`data/cards.json`; 7 prototypes, 7 studies, 0 of 14 from `proto/manifest.json`; 3,795 readings from `state.json`;
54, 49, 13, 965, about 70 and about 13 GB from `data/program.json`.
