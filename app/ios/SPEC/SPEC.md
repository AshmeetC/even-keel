# Even Keel phone app: specification

For the people and AI coding agents who finish this app on a Mac on Sunday 6 Dec 2026, starting about 1 PM, with
the demo at 6 PM. Read this file, then `WORK_PACKAGES.md`. Exact formats and signatures are in `CONTRACTS.md`;
tests in `TEST_PLAN.md`; what can sink the afternoon, and how to find out in five minutes, in `RISKS.md`.
The SDK's own documents are saved in `SPEC/sdk/` (tag v7.0.0) so nothing needs the internet except the package
download and sign-in.

## 1. What the app is for

Even Keel is "the health app that shows its receipts". The web app on the laptop (port 8770) is what the judges
look at. The Sensor Bio band only streams live values through the phone SDK, and only while a recording the app
started is running. So the phone app has three jobs, in order of what must work on stage:

| | Job | Why |
|---|---|---|
| M0 | Compile, sign in with the SDK key, pair, connect | Nothing else exists without it |
| M1 | **Link**: make the band stream beat intervals and relay them to the laptop once a second | Demo-critical: the laptop's Breathe screen is live only through this |
| M2 | **Breathe** on the phone: pacer, six 30-second windows, verdict, log | The fallback if the network fails, and the product's core |
| M3 | **Rhythm check**: 3 still minutes, raw intervals saved, no-fit score shown, recording sent to the laptop | Second feature with honest wording |
| M4+ | Stretch behind switches: two-sensor check, perfusion view, LED cue | Only if M0 to M3 are rehearsed |

Rules that bind every screen: the band is a wellness device. The app "flags a candidate episode"; it never
"detects" or "diagnoses"; a low score is never reassurance; nothing reads as advice. Every claim sentence comes
from `Wording.swift` (CONTRACTS 8) and from `features\RESULTS.md`. The SDK key is typed on the phone and kept in
the Keychain; it is never in code, logs, the session log or a push. No other person's data is in the app.

Look: the **Heat Poster** theme of the web app (bone paper, black condensed type, one loud block of heat colour,
till receipts), section 9. This follows the team's remark that the "8272 theme" is much the better one, read as
the design served on port 8782 (`webapp_b`, the one `webapp\` now carries). If that reading is wrong only
`Theme.swift` changes.

## 2. What exists and what changes

`app/ios/SensrCalm/` holds 11 Swift files written on Windows and never compiled (sign-in, token exchange,
Keychain, pairing copied from the SDK example, `BandMonitor`, a Calm screen on the SDK's coherence session, a
Pace screen, a v1 session log, settings).

| File | Fate |
|---|---|
| `SensrCalmApp.swift`, `SignInView.swift`, `SDKTokenExchange.swift`, `KeychainStore.swift`, `PairDevice.swift` | Kept. Display name becomes Even Keel. `SensrCalmApp` also forces light appearance. |
| `BandMonitor.swift` | Extended: `snr`, `bbi`, `ppg` subscriptions, LED helper. Haptic `buzz` stays but is only reachable from Settings > Test. |
| `HomeView.swift`, `SettingsView.swift` | Rewritten for the new screens. The contact picker and message composer are removed. |
| `SessionLog.swift` | Rewritten as the v2 store and Log screen. |
| `CalmView.swift`, `PaceView.swift` | **Excluded from the build** (`project.yml` excludes). Left on disk as reference. Their two shared views move to `BandIssueViews.swift`. |
| New | `EvenKeelKit/` (Swift package: features port + pure engines), `SensrCalm/Theme/`, `Link/`, `Stream/`, `Breathe/`, `Rhythm/`, `Stretch/` (excluded by default), `Tools/` |

Folder and target stay named `SensrCalm` (renaming is risk with no gain); the bundle id stays
`io.hackathon.team18.sensrcalm`; `CFBundleDisplayName` is `Even Keel`.

Layout after the work:

```
app/ios/
  project.yml  BUILD_ON_MAC.md  SPEC/
  EvenKeelKit/            Package.swift
    Sources/EvenKeelKit/  Features/ (SB port)  Models/  Relay/  Breathe/  Rhythm/
    Tests/EvenKeelKitTests/  Features/ Models/ Relay/ Breathe/ Rhythm/ Vectors/*.json
    Tools/make_swift_vectors.py
  SensrCalm/              existing files + Theme/ Stream/ Link/ Breathe/ Rhythm/ Stretch/
  Tools/fake_relay.py     a 60-line stand-in for the laptop, for the Mac
```

## 3. Screens

All screens: paper background, no rounded cards, 3 pt ink rules, one colour block each (section 9). Portrait only.

1. **Sign in** (exists). Environment, SDK key, user id, Sign in.
2. **Home**. Title EVEN KEEL. Band block: name, connected or not, battery, on wrist, and the live heart rate as
   the big numeral when fresh. Link block: the Link state word (section 5) and laptop address; tap opens Link.
   Three buttons: BREATHE, RHYTHM CHECK, LOG. Gear opens Settings. Problems from `BandMonitor.issues` appear
   above the buttons with their actions. Footer: the wellness line.
3. **Link**. The state as one huge word in a colour block (LIVE yellow, RETRYING orange, REFUSED and BLOCKED
   black, OFF and READY paper). Under it: laptop address field, token field (secure), `CHECK LAPTOP`,
   `FIND LAPTOP ON MY HOTSPOT`, the stream switch (`START STREAM` / `STOP`), and a mono readout: session id,
   payloads acknowledged, beats sent, queue length, last answer age, round trip ms, clock offset ms, beats in the
   last 8 s, SNR. A line says the screen stays awake while streaming.
4. **Breathe**. Ready (what will happen, problems, `BEGIN`) -> Settle (FINDING YOUR PULSE, needs 5 beats in the
   last 8 s; shows beats and SNR; `Skip` after 15 s is not offered: no beats, no session) -> Running (the pacer
   block, IN / OUT word, seconds left in the phase, six window slots that each get a PASS or a dash stamp as
   they are scored, time left) -> Verdict (stamp, the sentence, per-window scores as a receipt, the receipt
   text, `SEND TO LAPTOP` if the relay did not get everything, `DONE`). `STOP` at any time ends without a verdict.
5. **Rhythm check**. Ready (sit still, arm resting, 3 minutes) -> Running (countdown, live interval trace, four
   45-second slots) -> Result (verdict title, sentence, per-reading scores against the line as a receipt, the
   method text, relay line "The laptop has these beats and scores them with the validated model" or
   `SEND TO LAPTOP`).
6. **Log**. Sessions newest first (kind, time, verdict stamp, beats), `SHARE LOG (JSON)`, `Clear log`.
7. **Settings**. Laptop (opens Link). Stream source: Activity, Coherence, Spot check. Breathe: `Band light as a
   cue` (off). Experimental (only when compiled in): two-sensor check, perfusion view. Band: pair, unpair, test
   light, test buzz. Account: user, server, SDK version, forget key, sign out. Signal (debug readout). In debug
   builds only: `Simulated beats (testing)`.
8. **Signal** (debug, but shipped): for each SDK stream `hr`, `hrv`, `rr`, `snr`, `bbi`, `ppg`: events in the
   last 5 s, events per second, the last three raw tuples, and for `bbi` the unit `BeatClock` guessed and its
   source. This screen is how the five-minute risk tests are read without Xcode.

A striped yellow `SIMULATED` chip sits at the top of every screen while simulated beats are on (debug builds only).

## 4. The stream: one recording under everything

The band streams only during a recording, ending a recording takes up to about 68 s to finalize (SDK L1432),
and a second recording cannot start meanwhile. So the app keeps **one** open-ended recording running and lays
logical sessions over its beat stream. Link, Breathe and Rhythm never start or stop the band themselves.

`RecordingController` (state machine):

```
idle --start()--> starting --first beat--> streaming <--beats again-- noBeats
                     |  throws                 |  no beat for 8 s ------^
                     v                         v stop(upload:)
                  failed(text)              stopping --> idle
```

- `start()` by source: Activity `try await sensorBio.recordActivity(activityName: "Even Keel", minDuration: 60)`;
  Coherence `try await sensorBio.startCoherence(activityName: "Even Keel", settings: .default, duration: 3600, minDuration: 60)`;
  Spot check `try await sensorBio.recordDetailedBiometrics(duration: 180, minDuration: 60)` (ends itself after
  3 minutes; only for testing which source carries beats).
- If `sensorBio.activeRecording != nil` at launch or at `start()`: adopt it (state `starting`, then await
  `sensorBio.awaitActiveRecordingCompletion()` in a task) instead of starting another.
- `stop(upload: false)` calls `sensorBio.cancelCurrentRecording()`: instant, nothing goes to the Sensor Bio
  timeline, the app's own log keeps its sessions. `stop(upload: true)` calls `sensorBio.finishCurrentRecording()`
  and shows "Saving to Sensor Bio, up to a minute" until the `record...` call returns. Under 60 s only the
  first is offered.
- While `isOn`: `UIApplication.shared.isIdleTimerDisabled = true`; set back to `false` on `idle` and `failed`.
- BREATHE and RHYTHM CHECK call `start()` themselves if the stream is off, then wait in Settle.
- On stage the stream is started once, before the pitch, and never stopped.

Data flow:

```
band --BLE--> SDK subjects (hr, snr, bbi, ppg)
   BandMonitor (main queue, plausibility) --> BeatHub.ingest --60 ms batch--> BeatClock --> BeatHub.beats
        |-> LinkStore --> RelayBatcher --1 s--> POST /api/live/push --> laptop --> SSE --> web Breathe / Rhythm
        |-> BreatheSession --> BreatheEngine --> verdict --> SessionLogStore
        |-> RhythmSession  --> RhythmEngine  --> result  --> SessionLogStore
        '-> Signal screen
```

## 5. M1 Link

States and what the person sees:

| State | Meaning | Shown |
|---|---|---|
| `off` | No laptop address | OFF. "Type the address the laptop printed." |
| `idle` | Address set, stream off | READY |
| `connecting` | Stream on, nothing acknowledged yet | CONNECTING |
| `live` | Last acknowledgement under 3 s ago | LIVE |
| `retrying` | 3 s or more without one | RETRYING, with seconds since, and the queue length. Beats are kept. |
| `refused(text)` | Server answered `ok:false` | REFUSED and the server's sentence |
| `blocked(text)` | iOS will not let the request out | BLOCKED and the fix (below) |

Behaviour: whenever the stream is on (or simulated beats run, debug builds) and an address is set, a `link` session
is running. With no address set, Breathe and Rhythm queue nothing for the laptop. `begin(kind:pacerBpm:t0Ms:)`
closes it with `"stop"` and opens the new session; `end()` closes that and reopens a `link` session. Batching,
sequence numbers, retry and backlog are CONTRACTS 1.3. The request uses an ephemeral `URLSession`, 2 s timeout,
`waitsForConnectivity = false`, one connection per host.

**Local network permission.** iOS asks "Even Keel would like to find and connect to devices on your local
network" at the first request to a LAN address. `Info.plist` needs `NSLocalNetworkUsageDescription` ("Even Keel
sends your live heartbeat timing to the Even Keel page on your own laptop."). If it was denied the request fails
at once with `NSURLErrorNotConnectedToInternet` (-1009) while other traffic works: show BLOCKED, "Allow Even
Keel in Settings > Privacy & Security > Local Network, then come back." Trigger the prompt early with
`CHECK LAPTOP`, not on stage.

**App Transport Security.** The laptop speaks plain http to a numeric LAN address. `Info.plist` ships
`NSAppTransportSecurity = { NSAllowsArbitraryLoads = true }` and nothing else in that dictionary (review pass,
6 Dec: chosen over `NSAllowsLocalNetworking` because it is certain to allow http to an IP; do not add
`NSAllowsLocalNetworking` next to it, or iOS ignores `NSAllowsArbitraryLoads`). Show BLOCKED
"This build may not use plain http" for -1022, which should then never happen.

**Screen awake.** The idle timer is off while the stream is on. The phone stays unlocked, on the Link or
Breathe screen, on a table or in the wearer's other hand. Do not rely on background delivery.

**Networks, in order of preference for the stage.**
1. The phone is the hotspot (Settings > Personal Hotspot, Allow Others to Join, Maximize Compatibility on) and
   the laptop joins it. The laptop gets 172.20.10.2 to .14; `FIND LAPTOP ON MY HOTSPOT` asks
   `GET /api/live/status` on those 13 addresses and on 192.168.137.1 at once (600 ms timeout) and fills in the
   one that answers. Windows may class the hotspot as Public, and this laptop's firewall allows Python on Private networks
   only: mark the hotspot Private and start the laptop with `webapp\run_demo.ps1` (it listens on 0.0.0.0). The phone needs mobile data only
   for sign-in. Keep the hotspot screen open until the laptop has joined; iOS turns the hotspot off when
   nothing is joined.
2. The laptop is the hotspot (Windows Mobile hotspot, needs the laptop itself to be online); the phone joins;
   the address is always 192.168.137.1.
3. Venue Wi-Fi, same network on both. Often blocked by client isolation; try once, do not depend on it.

**Optical signal.** Off by default. When on, and the measured `ppg` rate is 48 to 52 Hz, each payload carries the
second's samples as `ppg.green` (the SDK does not say which channel the live stream is; the key name is the
contract's).

## 6. M2 Breathe

### 6.1 Session

```
ready --BEGIN--> settle --5 beats in 8 s--> running(window 0..5) --180 s + 2.5 s--> verdict
   ^                |  STOP / stream failed       |  STOP                             |
   '----------------+-----------------------------+---------------DONE----------------'
```

- t0 = the phone clock when Settle ends. `LinkStore.begin(kind: "breathe", pacerBpm: 6)` is called at t0;
  `BreatheEngine(t0Ms:)` starts; `PacerClock(t0Ms:bpm: 6, inhaleFraction: 0.4)` drives the pacer: 4 s in, 6 s out.
- Every beat from `BeatHub.beats` goes to `engine.add`. A 250 ms timer calls `engine.tick(nowMs:)`.
- Rule (CONTRACTS 6.3): six back-to-back 30 s windows from t0; each window's intervals (300 to 2000 ms) are scored
  with `pacer_score` at 6 a minute; a window passes above 0.18677590798103294; FOLLOWING needs 4 of 6. These are
  the constants of `features\js\pacer.js` and `state.json.thresholds` (`pacer_window_s` 30, `pacer_windows` 6,
  `pacer_min_pass` 4). Three or more windows with fewer than 15 usable beats give NOT ENOUGH SIGNAL instead.
- Each window's result appears about 2.5 s after it ends, as a stamp in its slot with the score in mono. No
  running verdict is shown before window 6; "3 of 3 so far" is said as a count, not as FOLLOWING.
- At the end: `LinkStore.end()`, a `SessionRecord` is written to the log, the verdict screen shows.
- `STOP` before the end: `LinkStore.end()`, nothing is logged, back to ready. The stream stays on.
- If the band disconnects or the stream fails mid-session the session keeps counting; windows without beats
  fail; the banner says the band is disconnected.

### 6.2 Pacer

A tall ink-ruled column on paper-lo with one solid blue block inside that rises from 18% to 100% of the height
during the in-breath and falls back during the out-breath (ease in-out, driven by `TimelineView(.animation)`
reading `PacerClock`, so it cannot drift from the engine's clock). Beside it the word IN or OUT in the display
face and the seconds left in the phase as a numeral. With Reduce Motion on, the block steps once per second.

### 6.3 Cues

- **No vibration during a session.** The motor sits against the wrist next to the optical sensor. A cue at the
  start of every breath is a mechanical signal at exactly the pacer rate, the one frequency the check tests,
  so it could turn a wearer who is not following into a pass, and it disturbs beat detection. Nobody has tested
  whether the band even accepts motor commands while it streams. The existing Calm screen's haptic pacer is
  therefore not used. (Same reasoning as the cut log's entry on 0.1 Hz wrist haptics.)
- **Band light, optional, off by default.** At each in-breath: `try await sensorBio.userLED(blue: true, for: 4)`;
  nothing on the out-breath. A cue is skipped if the previous call has not returned. The first error turns the
  cue off for the session with one line of text. Conditions before a judge sees it: section 8.

### 6.4 Without the laptop

Breathe never needs the network. If Link is OFF, RETRYING or BLOCKED the session runs and the verdict shows the
same. Afterwards `SEND TO LAPTOP` replays the saved beats as a `replay` session, or the log is shared as a file.

## 7. M3 Rhythm check

- Ready -> Settle (as Breathe) -> Running 180 s -> Result. `LinkStore.begin(kind: "rhythm", pacerBpm: nil)` at t0.
- `RhythmEngine` (CONTRACTS 6.4): four 45 s readings, each scored with the no-fit `rhythm_score` when it has 20 or
  more usable intervals; the line is 2.26353; two or more readings over it give CANDIDATE EPISODE, one gives ONE
  READING OVER THE LINE, none NOTHING FLAGGED, fewer than three scored NOT ENOUGH SIGNAL. Wording is CONTRACTS 8.
- The raw intervals (100 to 5000 ms, unfiltered) are saved in the log with their beat times.
- "Sends the recording to the laptop": the beats went out live under the `rhythm` session id. The result screen
  says so when `relay.complete` is true; otherwise it offers `SEND TO LAPTOP` (replay). The laptop's validated
  model does the scoring that counts; the phone never shows a learned-model number.
- The phone must not move: the screen says "Keep your arm resting. Do not talk." There is no live accelerometer
  from the band, so stillness is asked for, not measured; the result screen says that.

## 8. M4+ Stretch (each behind a switch, files in `SensrCalm/Stretch/`, excluded from the build until wanted)

Dropping any of them is deleting its folder entry from `project.yml`; nothing in M0 to M3 imports them. Home shows
their entries only `#if EK_STRETCH` and when their switch is on.

**S1 Two-sensor check** (ROADMAP W4, reduced). Fingertip of the other hand on the rear camera with the torch on;
30 frames a second; mean red of the centre quarter of each frame; subtract a 1 s moving average; peaks at least
300 ms apart give camera beat times. Over the last 20 s show both interval series on one axis and two numbers:
mean interval from the band and from the camera, and their difference in ms. Label: "Two sensors, same 20
seconds. Experimental." States: BOTH READING, NO CAMERA PULSE, NO BAND BEATS. No "verified", no "different
heart", no pulse transit time, no blood pressure. Before a judge sees it, all of: (1) camera beat count matches
a finger-on-neck count within 2 beats over 20 s in 3 of 3 tries; (2) mean intervals within 3% of each other in
5 of 5 still tries on the wearer; (3) lifting the finger shows NO CAMERA PULSE within 5 s and no numbers; (4)
the Link stays LIVE throughout a check; (5) camera permission already granted; (6) a rehearsal in the room's
light.

**S2 Perfusion view** (ROADMAP W1, reduced). From the live `ppg` samples: every second, over the last 2 s,
AC = 95th minus 5th percentile, DC = median, index = AC / DC; plot the index divided by its own first-30-s median
as a line titled "Pulse strength, relative. Experimental display." A jump of the DC of more than 10% inside 1 s
is drawn as a gap labelled "sensor adjusted". No words about stress, calm, blood flow or vessels. Before a judge
sees it, all of: (1) `ppg` emits during the stream at a steady measured rate; (2) with the forearm flat and
still the line stays within +-15% for 60 s in 3 tries; (3) a deliberate strap shift produces a gap, not a
swing; (4) the label is on screen; (5) nobody narrates a meaning for the line.

**S3 Band light cue**: specified in 6.3 (it is part of M2's pacer but ships off). Before a judge sees it, all
of: (1) 5 of 5 `userLED` calls during a stream return without error; (2) median SNR over 60 s with the cue on
is within 1 dB of 60 s with it off; (3) beats per minute received are within 2 of each other in those two
minutes; (4) the light visibly starts within about half a second of the screen's IN.

## 9. Look: Heat Poster on the phone (`Theme.swift`)

| Token | Value | Use |
|---|---|---|
| paper / paperHi / paperLo | #F2E8D3 / #FBF5E6 / #E6D9BE | page / lifted control / recess |
| receipt | #FFFCF2 | receipts only |
| ink / ink2 / ink3 | #0C0A08 / #3B3328 / #5F5444 | text and rules; ink3 is the lightest text allowed |
| onInk | #FBF5E6 | text on black or blue |
| heat blue / pink / red / orange / yellow | #1F3FE0 / #E0218A / #FF3D2E / #FF8A1F / #FFD21F | one block per screen |
| stamp held / weak / stopped | #0B6B41 / #8F5200 / #C8170F | stamps only |

- No grey, no rounded corners (radius 0), no blurred shadows. Rules are 3 pt ink. A colour block has a 3 pt ink
  border and a hard ink shadow offset 5 pt right and down.
- Display type: system font, weight black, width condensed, upper case (`.system(size:weight:).width(.condensed)`),
  for titles, numerals and buttons. Body: system regular 17. Receipts and readouts: system monospaced.
- Each screen has one numeral or word as its hero and one colour block: Home yellow (heart rate), Link by state,
  Breathe blue (pacer), Rhythm pink, verdicts black with a stamp.
- Text on blue or black is onInk; on pink, red, orange, yellow it is ink.
- Buttons: black block, onInk condensed caps, moves 2 pt right and down while pressed. Quiet button: paperHi
  with a 2 pt ink border.
- Stamp: bordered caps rotated -4 degrees, appears with a short overshoot scale. Receipt: receipt-paper sheet,
  mono rows with dotted leaders, dashed cut line.
- `.preferredColorScheme(.light)` at the root; `List`/`Form` backgrounds hidden and replaced by paper.
- Anything simulated or replayed wears the striped yellow SIMULATED chip.

## 10. Order of work and cut lines

**`MAC_DAY.md` is the schedule of record**: where its times or cut lines differ from this table (cut lines,
no stretch today, rehearsal and charging times), `MAC_DAY.md` wins.

Roles on the Mac (one phone, so only one agent builds to the device at a time):
A = build and device (owns Xcode, `project.yml`, the phone). B = kit (`swift test`, no device). C = screens in
the Simulator with simulated beats and `Tools/fake_relay.py`. A person holds the band and the phone.

| Time | Must be true | If not |
|---|---|---|
| 1:00 | Folder on the Mac. B runs `swift test` in `EvenKeelKit`. A runs `xcodegen generate`, first build. | |
| 1:30 | App on the phone, signed in, band paired and connected (M0). | Build errors: WORK_PACKAGES P0 table. At 1:50 still not compiling: Path B of `BUILD_ON_MAC.md` (reuse the SDK example project), drop the kit package and add its sources to the target. |
| 1:45 | Risk tests R1 to R4 done on the Signal screen: beats arrive, their timestamp unit is known, the band coexists or not with the official app. | No beats in any stream source: RISKS R1 fallbacks. Decide by 2:15. |
| **2:00** | **Cut line 1.** M0 done; beats visible on the phone; the Simulator build pushes simulated beats to `fake_relay.py`. Kit tests green (or the failing function is known and fenced). | Without M0 at 2:30 the phone is out of the demo: the laptop shows recorded sessions only. Say so to the pitch owner at 2:30, not at 5. |
| 2:30 | Real beats reach the real laptop over the hotspot; web Breathe screen shows them. | Network trouble: RISKS R5 to R7. The fallback demo is Breathe on the phone alone. |
| **3:00** | **Cut line 2.** M1 complete (LIVE, RETRYING and recovery seen once). M2 runs a full 3 minutes on the phone and writes a log entry. | If M2 is not running by 3:30, freeze Link, put everyone on M2. M3 is dropped. |
| 3:30 | M3 runs once; log shares to the laptop. First full rehearsal with the pitch script. | |
| **4:00** | **Cut line 3.** M0 to M3 rehearsed once end to end. Only now may anyone open `Stretch/`. | Not rehearsed: no stretch, fix what the rehearsal broke. |
| 4:30 | **Code freeze.** Only wording and crash fixes after this. Second and third rehearsal, fallback drills. | |
| 5:15 | Phone and band charging, stream started, hotspot up, laptop joined, Link LIVE. | |
| 5:30 | Hands off. | |

Drop order when behind: stretch (all) -> optical relay -> LED cue -> replay -> M3 -> theme polish beyond
`Theme.swift` defaults -> Log screen niceties (keep the share button). Never drop: Link state display, the
verdict wording, the wellness line.
