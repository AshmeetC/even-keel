# Even Keel phone app: test plan

Three layers: unit tests that need no device (`swift test` in `app/ios/EvenKeelKit`), a checklist on the phone
with the band, and a stage rehearsal with a clock. Record results in `app/ios/TEST_RESULTS.txt`
(the one results file, created with a header): the time, the test id, pass or fail, and one line of what was seen.

## 1. Unit tests (kit, no device)

Run: `cd app/ios/EvenKeelKit && swift test`. Every parity test prints `function: n cases, max abs error e`.
Vectors live in `Tests/EvenKeelKitTests/Vectors/` and were generated on Windows by
`Tools/make_swift_vectors.py` from the Python reference on **synthetic** intervals (seed 18). They are never
edited by hand. To regenerate on the Windows machine:
`E:\sensorbio\research\venv\Scripts\python.exe app\ios\EvenKeelKit\Tools\make_swift_vectors.py`.

### 1.1 Feature parity (files `Tests/EvenKeelKitTests/Features/`)

| Id | Function | Vector file | Cases cover | Tolerance |
|---|---|---|---|---|
| U-F1 | `SB.pacerScore` | `pacer_score.json` (60+) | 30 s windows at heart rates 48 to 105; breathing at 6 (pacer 6), at 5, 7, 10, 15 and none; swing 0 to 80 ms; noise 5 to 30 ms; windows of 15, 20, 45 s; pacer 5 and 10; 5 intervals (-1); all equal (-1); one doubled interval; one halved; non-integer intervals | 1e-6 |
| U-F2 | `SB.pacerSession` | `pacer_session.json` (10+) | six windows, `min_pass` 3 and 4, mixes of 0 to 6 passing, one empty window | scores 1e-6, rest exact |
| U-F3 | `SB.breathRate` | `breath_rate.json` (40+) | 45 s bursts breathing 4 to 25 a minute; 7 usable beats (null); 15 s span (null); ectopic pairs; a 2.5 s gap; very flat series | 1e-6, null must match |
| U-F4 | `SB.rhythmScore` | `rhythm_score.json` (40+) | steady, breathing swing, uniformly random 400 to 1200 ms, alternating long-short, differences exactly on bin edges (+-0.1, +-0.6), 2 intervals, integers with many ties | 1e-9 |
| U-F5 | `SB.arousalStepScores` | `arousal_step_scores.json` (12+) | both variants; unsorted times; equal times; a gap over 1200 s; moving flags; a burst of 3 intervals | 1e-9 |
| U-F6 | `SB.personalBaseline` | `personal_baseline.json` (12+) | 0, 1, 2, 10 nights; missing values; hours missing tonight; hours above 7 | 1e-9 |
| U-F7 | `SB.cutBursts` | `cut_bursts.json` (3+) | gaps of exactly 30 s (no cut) and 30.001 s (cut); duplicates; unsorted input; empty | times 1e-9, rest exact |
| U-F8 | constants | none | the four pacer thresholds, 2.26353, 15.212474, 15.300573, 15.304816918952325, 7.0 equal the literals in CONTRACTS 5 | exact |

### 1.2 Models (`Tests/EvenKeelKitTests/Models/`)

| Id | Test | Expectation |
|---|---|---|
| U-M1 | `BeatClock` band mode | batch raws = arrival - 900, - 100 (ms), rr 800, 800 -> source band, `tMs` equal the raws |
| U-M2 | `BeatClock` unit guess | raws in ns, microseconds and seconds of the same instant all give the same `tMs` |
| U-M3 | `BeatClock` cumulative first batch | raws 1, 2, 3; rr 800, 810, 790; arrival A -> `tMs` = A - 1600, A - 790, A; source cumulative |
| U-M4 | `BeatClock` chain | next batch rr 805 arriving at A + 700 -> `tMs` = A + 805 (chain, within 1500 of arrival) |
| U-M5 | `BeatClock` resync | next batch arriving at A + 9000 -> newest = arrival; ascending |
| U-M6 | `BeatClock` filter | rr 50 and 6000 are dropped; output strictly ascending |
| U-M7 | `PacerClock` | bpm 6, fraction 0.4: at t0 + 0 inhale progress 0; + 2000 inhale 0.5; + 4000 exhale 0; + 7000 exhale 0.5, 3 s left; + 10000 inhale, breath index 1; before t0 index -1 |
| U-M8 | `SessionRecord` round trip | encode the CONTRACTS 3 example, decode, equal; keys are exactly those of CONTRACTS 3; a NaN score encodes as null |
| U-M9 | `SessionRecord.breathe(...)` | from a finished engine: `beat_s` and `rr_ms` same length, `beat_s` within `[0, 180)`, `pacer."6".n_pass` equals the result |
| U-M10 | `Wording` | no string contains "detect", "diagnos", "arrhythm", "normal", "healthy" (case-insensitive) |
| U-M11 | session id | `ek-breathe-` + 8 chars of `[0-9a-z]` |

### 1.3 Relay (`Tests/EvenKeelKitTests/Relay/`)

| Id | Test | Expectation |
|---|---|---|
| U-R1 | explicit nulls | a push with every optional nil encodes `"hr":null,"snr":null,"worn":null,"pacer_bpm":null,"event":null` and has no `ppg` key |
| U-R2 | integers | `rr_ms`, `seq`, `t_ms` encode without a decimal point |
| U-R3 | seal and seq | start, 3 beats, seal, 2 beats, seal -> seq 1 (`"start"`, 3 beats) and seq 2 (null, 2 beats) |
| U-R4 | heartbeat | seal with nothing pending and an empty queue -> one empty payload; with a queued payload -> none |
| U-R5 | exact retry | `head()` twice without `acked` returns equal payloads; `jsonData()` bytes equal |
| U-R6 | ack | `acked` pops the head, adds its beats to `beatsAcked`, sets `lastAckMs`; a stale or wrong seq is ignored |
| U-R7 | refusal | five `failed(refused: true)` on one payload drop it and add 1 to `dropped` |
| U-R8 | session switch | start A, beat, start B -> queue is A seq 1 (`"start"`), A seq 2 (`"stop"`), then B from seq 1 |
| U-R9 | caps | 130 pending beats seal into two payloads of 120 and 10; the 901st queued payload evicts the oldest |
| U-R10 | address | `"172.20.10.2"`, `" http://172.20.10.2:8770/ "`, `"laptop.local:9000/x"` normalise as in CONTRACTS 6.5; `""` is nil |
| U-R11 | reply | `{"ok":true,"server_ms":5}` and `{"ok":false,"error":"x"}` parse; `"<html>"` is nil |

### 1.4 Engines (`Tests/EvenKeelKitTests/Breathe/`, `Rhythm/`)

| Id | Test | Expectation |
|---|---|---|
| U-B1 | `breathe_session.json` (8+) | for each case feed the beats, tick at end + 3 s: `nBeats`, `passed`, `nPass`, `following`, `verdict` exact, scores 1e-6. Cases: paced at 6 with a big swing (following), free at 14 (not following), paced at 5 (not following), three empty windows (not enough signal), beats before t0 and after the end ignored, a beat exactly on a boundary belongs to the later window, outliers of 250 and 2100 ms excluded from scoring but kept in `beats` |
| U-B2 | scoring time | tick at window end + 2499 ms scores nothing; at + 2500 scores exactly that window, once |
| U-B3 | no early verdict | `result` is nil until window 5 is scored; `.finished` is emitted once |
| U-B4 | duplicates | adding the same `tMs` twice keeps one |
| U-H1 | `rhythm_session.json` (8+) | exact verdicts, `nOver`, `nBeats`; scores 1e-9; `breathPer45s` 1e-6. Cases: steady (no candidate), random (candidate), one random reading (single reading), two readings with 19 beats (not enough signal), score exactly equal to 2.26353 is not over |

## 2. On the phone with the band

Do them in order. Stop and fix at the first failure in D1 to D12; D13 on are checks, not gates.

| Id | Do | Expect |
|---|---|---|
| D1 | Launch, sign in, pair (P0) | Home shows Connected, battery, on wrist |
| D2 | Link > START STREAM | CONNECTING or READY, then on the Signal screen `bbi` at about one event a second within 20 s |
| D3 | Signal screen for one minute | `bbi` 45 to 110 events; `hr` updates; `snr` shows numbers; note the `ppg` rate |
| D4 | Take the band off for 15 s | Home says not on wrist; beats stop; put it back, beats resume without restarting the stream |
| D5 | Walk 10 m away and back | Banner "disconnected", then it clears; stream resumes by itself. If it does not: STOP, START |
| D6 | Type the laptop address, CHECK LAPTOP | Local-network prompt once; then "Laptop answered" |
| D7 | Stream on, laptop page open | Link LIVE; laptop status connected true; beats on the web Breathe screen |
| D8 | Laptop Wi-Fi off 15 s, on | RETRYING with a growing queue, then LIVE; beats sent equals laptop buffered |
| D9 | Leave the phone untouched 3 minutes | Screen stays on; Link stays LIVE |
| D10 | BREATHE, follow the pacer | Six stamps, verdict at about 3:03, log entry written, laptop saw `pacer_bpm` 6 |
| D11 | BREATHE, breathe as you like and talk | Verdict; note it. Expected NOT FOLLOWING most of the time (about 1 in 20 windows passes by chance; 1 in 4 people pass unpaced) |
| D12 | RHYTHM CHECK, still | Four readings scored, a verdict title from CONTRACTS 8, method text visible |
| D13 | LOG > SHARE, AirDrop to the Mac | Valid JSON matching CONTRACTS 3; no key, id or address inside (search the file for `sbsk`, `172.`, the user id) |
| D14 | Kill the app during a stream, reopen | Home offers Continue / Stop for the running recording; Continue brings beats back |
| D15 | Bluetooth off during BREATHE | Session keeps counting, windows fail, banner shown; no crash; verdict NOT ENOUGH SIGNAL or NOT FOLLOWING |
| D16 | Low battery check | Band and phone above 60% at 5:15 PM |
| D17 | Words | Read every screen once aloud: no "detect", no "diagnose", no condition names, the wellness line on Home, Breathe verdict, Rhythm result |
| D18 | Phone on Do Not Disturb, notifications off, auto-brightness as is, volume irrelevant | No banner can cover the screen on stage |

## 3. Stage rehearsal (run it three times: about 4:00, 4:20, 4:40; drills at 4:50; times from `MAC_DAY.md`)

The pitch is 3 minutes and a Breathe session is also 3 minutes, so the wearer starts **one minute before** the
pitch clock. People: the presenter (laptop), the wearer (band, phone in the other hand or on the lectern).
The pitch owner decides the words; this is the timing the app can keep.

**Before (by 5:45 PM; the band charges 5:00 to 5:35).** Band above 60%, snug, on the wrist for 10 minutes already. Phone above 60%, Do Not
Disturb, hotspot on, laptop joined and its network Private, laptop started with `webapp\run_demo.ps1` (not `-Rehearse`; its new token
typed into the phone), laptop page on the Breathe tab (`#/breathe?source=live&rate=6`, Clear the log pressed; it starts by itself and
its button must never be pressed while it reads Stop), phone Link screen LIVE, stream running since at least two minutes, official Sensor Bio app
force-quit. One completed FOLLOWING session from this afternoon is in the phone's log and its replay or log file
is on the laptop.

| Clock | Wearer | Laptop shows | Said (pitch owner's words) |
|---|---|---|---|
| T-1:10 | Sits, arm resting, taps BREATHE > BEGIN | LIVE, beats; the Breathe tab starts by itself (operator touches nothing) | |
| T-1:00 | Settle ends, pacer starts; breathes with it, eyes on the phone | pacer rate 6, window 1 filling | |
| T+0:00 | keeps breathing | | Pitch starts: the problem, receipts |
| T-0:27 (first stamp) to T+0:33 | | windows 1 to 3 stamped | "This is live from the band on her wrist, through her phone" |
| T+1:03, T+1:33 | | windows 4, 5 | The rule: six half-minutes, four must pass, here is the receipt for that rule |
| T+2:03 | Verdict on the phone; holds it up or leaves it | window 6 and the verdict | The verdict and what it does not claim |
| T+2:10 to 3:00 | Hands free | Now / Rhythm / receipts as planned | Close |

Timing check in rehearsal: with a stopwatch, the verdict must land between T+2:00 and T+2:08. If the pitch
needs it earlier, start at T-1:30.

**Fallbacks, decided in advance. The presenter says the true sentence; nothing is faked.**

| What happens | Do | Say |
|---|---|---|
| Link shows RETRYING on stage | Nothing on the phone: the session keeps running there. Presenter shows the phone's verdict screen under the camera or reads it out; afterwards opens this afternoon's saved session on the laptop | "The phone and laptop lost each other; the check runs on the phone. Here is the same check from an hour ago." |
| No beats (stuck on FINDING YOUR PULSE) for 20 s | Wearer taps STOP, checks the band is snug, BEGIN again once. If still nothing: laptop shows the saved session | "The band is not giving us beats right now. This is a session it recorded at 4 o'clock." |
| Band disconnected banner | Bring phone within 30 cm of the band, wait 10 s | |
| Verdict is NOT FOLLOWING | It is a real result. Show it | "It says she was not following in enough windows. It is a check, and it is allowed to say no. That is the point of the receipts." |
| Verdict is NOT ENOUGH SIGNAL | Show it | "It refuses to give a verdict when the band lost beats." |
| App crashes | Reopen; Home offers Continue for the running recording; the Breathe session is lost. Laptop shows the saved session | |
| Laptop page dead | Phone only: verdict screen and the log | |
| Hotspot dropped | Do not debug on stage: phone-only path | |

**Never on stage:** simulated beats (the chip would show, and the switch does not survive an app restart on
purpose), the two-sensor or perfusion screens unless their conditions in SPEC section 8 were met at 4 PM, the
words "detects", "diagnoses", "accurate on the band".

**Drills at 4:50** (each under two minutes): pull the laptop off the hotspot during a session and watch the phone
finish; force-quit and reopen the app during a stream; start a session with the band loose (expect NOT ENOUGH
SIGNAL); replay a saved session to the laptop.
