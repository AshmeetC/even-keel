# Mac day runbook: 1 PM to 6 PM

The phone app has never been compiled. This page is the order of work from the moment the Mac is free. The
detail for each step is in `WORK_PACKAGES.md` (packages P0 to P5, fix tables, prompts) and `RISKS.md` (R1 to R20).

Goal for the stage: the wearer breathes with the phone's pacer; the laptop shows the same beats arriving live
and the six-window check landing; the phone shows its own verdict and receipt. Everything else is optional.

## State at hand-over (review pass, Sunday about 12:30)

- Read against the SDK interface and the example app, cross-checked between all six packages: every type and
  call site matches its declaration. Nothing has been compiled.
- Fixed in the review: rhythm verdict stamp was white on white (now ink); "the laptop scores these beats with
  the validated model" removed (the web Rhythm screen does not read live sessions; it now says only that the
  laptop has the beats); `Info.plist` ships `NSAllowsArbitraryLoads` alone (certain to allow http to a numeric
  address); Rhythm no longer tries to start the band when beats are simulated; one implicit static call made
  explicit in `LaptopFinder`.
- Checked by running: `node EvenKeelKit/Tools/check_vectors_js.mjs`: all 7 feature vector files match
  `features/js` (largest error 9.9e-14). `webapp/tools/test_live.py` on port 8773: 51 of 51.
- Phone push vs `webapp/server.py` as written: every field type, range and limit matches (session id pattern,
  `seq` from 1, integer `rr_ms`, explicit nulls, `pacer_bpm` 6, `ppg` at most 300 samples). The server ignores a
  repeated `seq`, so the phone's exact retry is safe.
- The web app imports no phone log file. `session-log-v2.json` is phone-side evidence only (SHARE LOG).
- The web Breathe screen runs its own session: it anchors its six windows on the first beats that arrive after
  someone presses its own start, not on the phone's `"start"` push. Phone and laptop verdicts are two scorings of
  the same beats and can differ by a window edge. Start both within a second of each other (rehearsal below).
- Second read-through (`gemini/reviews/ios-01.md`, checked item by item against the SDK interface and example
  app, Sunday before 1 PM). Fixed: simulated beats now count as the stream, so the Simulator pushes to
  `fake_relay.py` with no band and no START STREAM, and Home's BREATHE / RHYTHM CHECK are enabled under
  simulated beats; the pairing sheet always closes the SDK transaction (`.onDisappear { endPairing }`, sheet no
  longer torn down when the "No band" block disappears); sign-out no longer unpairs locally first (the SDK's
  `signOut()` unlinks server-side itself); `hydrateSession()` result read with `if case`; with no laptop
  address Breathe and Rhythm queue nothing (no stale flood later); relay session starts at the engine's t0;
  `ppg.t0_ms` is Unix ms; a replay of a simulated session is `ek-replay-sim-...` (laptop marks it simulated);
  kit feature ports now carry the same invalid-input guards as `features/js` (pacer, lstsq, breath, rhythm,
  arousal, bursts; no change on valid input). Still nothing compiled.

## 1:00 to 1:15. Install and start the slow things (everyone)

| Who | Do |
|---|---|
| Person at the Mac | iPhone *Settings > General > About*: iOS version. Xcode must know it (iOS 26.x needs Xcode 26.x; Xcode 16.3+ in any case). Phone: Developer Mode on. Cable in. |
| Person at the Mac | `brew install xcodegen` (and Homebrew if missing). Copy `app/ios/` to the Mac. |
| Agent A | `cd app/ios && xcodegen generate && open SensrCalm.xcodeproj`. Let package resolution run (about 200 MB) while you read. |
| Agent B | `cd app/ios/EvenKeelKit && swift build && swift test 2>&1 \| tail -60`. |
| Laptop owner (Windows) | Restart the server so the live routes exist: `python webapp\server.py --host 0.0.0.0 --live-token <long random>` (flag is `--live-token`, not `--token`). Allow Python on Public and Private networks. Phone hotspot on, laptop joined, `ipconfig` for the 172.20.10.x address. |

## 1:15 to 1:45. First build (agent A), kit green (agent B), Simulator (agent C)

- Agent A: package P0. Build for the phone, fix errors with the P0 table, smallest change each time.
- Agent B: package P5 then the kit halves of P2 to P4 (`swift test --filter Relay`, `Breathe`, `Rhythm`).
- Agent C: once A's first build is green, build for the Simulator and walk P2 steps 3 to 5 with
  `python3 Tools/fake_relay.py --port 8770 --token demo` and Settings > Simulated beats (pushes start by
  themselves once an address is set; Simulator session ids are always `ek-sim-...`).
- Hard fallback at **1:50** if the XcodeGen project still will not build: BUILD_ON_MAC Path B.

### If the first build fails

The ten errors most likely on this code, most likely first. One fix each; smallest change; never Swift 6 mode.
The full P0 table in `WORK_PACKAGES.md` has the rest (signing, trust, sign-in).

| # | Error text (start of it) | Fix |
|---|---|---|
| 1 | `No such module 'SensorBioSDK'` | File > Packages > Reset Package Caches; target > General > Frameworks must list SensorBioSDK. |
| 2 | `#error` in `fx_datatypes.h` (`FX_PLATFORM_...`) | Build Settings > Preprocessor Macros, every configuration: `FX_PLATFORM_UNIX=1` (project.yml sets it; check it survived). |
| 3 | `No such module 'EvenKeelKit'` | project.yml: delete the `EvenKeelKit` package and its dependency, add `- path: EvenKeelKit/Sources/EvenKeelKit` under `sources`, `xcodegen generate` (app imports are `#if canImport`). |
| 4 | `Value of type 'SB_SDK' has no member '$recordingState'` | Delete that two-line subscription in `BandMonitor.swift`; RecordingController already polls `activeRecording`. |
| 5 | `Switch must be exhaustive` on an `SB_...` enum (`PairDevice.swift` `message`, `statusSection`, `trailingButton`) | Add `@unknown default:` reusing the nearest branch's text (`default:` if the case is simply missing). |
| 6 | `Contextual closure type ... expects 1 argument, but 2 were used` on a `.sink` | One parameter `sample`, read `sample.0` / `sample.1`. |
| 7 | `Missing argument label`, `Extra argument` or `Incorrect argument label` on an SDK call | Cmd-click the symbol to open the binary's generated interface; match its labels. The binary beats `SDK_INTERFACE.md`. |
| 8 | `Call to main actor-isolated ... in a synchronous nonisolated context` | Put `@MainActor` on the calling function (every caller is UI or main-queue already), or wrap the call in `Task { @MainActor in ... }`. |
| 9 | `Cannot find 'X' in scope` / `Cannot find type 'X'` | Kit type (`BeatClock`, `SessionID`, `Wording`...): add the `#if canImport(EvenKeelKit) import EvenKeelKit #endif` header from `LinkStore.swift`. SDK type (`SB_...`, `sensorBio`): `import SensorBioSDK`. |
| 10 | `Invalid redeclaration of 'X'` | `CalmView.swift` / `PaceView.swift` got into the target (exclude them), or on Path B an example-app file is still there (delete it). |

Kit only (agent B): `Type 'Bundle' has no member 'module'` means the test target lost `resources: [.copy("Vectors")]`.

## 1:45 to 2:15. The five-minute tests, in this order (agent A with the wearer)

Write every answer into `app/ios/TEST_RESULTS.txt`; the other agents read it.

| # | Test | Pass | If it fails |
|---|---|---|---|
| 1. R14/R15 | Sign in on mobile data, production, SDK key typed on the phone, user `team18-stage`. | Home appears. | 401: whole key, right environment. 464: mobile data, not venue Wi-Fi. |
| 2. R3 | Force-quit the official Sensor Bio app. Settings > Pair band, press the band's button. | Home: Connected, battery, on wrist. | RISKS R3 steps; ask the band's owner before forgetting it anywhere. |
| 3. R1 | Link > START STREAM. Settings > Signal, wait 40 s. | `bbi` about 1 event a second. | Stream source Coherence, then Spot check (Settings). None by **2:15**: tell the pitch owner; the phone becomes a pacer and the laptop shows synced sessions (R1 D). |
| 4. R2 | Signal: last three `bbi` tuples, unit guess, clock source, stamped beats. | Each stamped `dt` equals its `rr`. | Stamps jump or bunch: set `BeatHub.forceCumulative = true`, rebuild. |
| 5. R4 | Signal: do `bbi` events come one by one or in clumps; how many seconds behind. | Under 3 s. | Raise `BreatheRule.graceMs` and `RhythmRule.graceMs` to the delay + 1000. |
| 6. R5/R6 | Phone Safari: `http://<laptop>:8770/api/live/status`. Then Link: address, token, CHECK LAPTOP (answer Allow). | JSON in Safari; Link LIVE within 3 s of START STREAM. | P2 table: -1009 Local Network permission; -1004 firewall or `--host`; -1001 use the hotspot. |
| 7. R13 | Kill the app with the stream on, reopen, STOP. | OFF at once; START works again within 20 s. | Home > Stop (cancel is instant). Never "stop and upload" after 5 PM. |
| 8. R8 (optional) | Settings > Band > TEST LIGHT, five times during a stream. | All return. | Leave the light cue off. Nothing depends on it. |

## 2:15 to 3:30. Make the stage path work on the band

| Agent | Package | Done when |
|---|---|---|
| A (phone) | P2 on the phone, then P3 step 5 | Breathe on the band, with Link LIVE, the laptop's Breathe screen ("Band live") drawing the beats. |
| B | P5 to green, then P4 kit tests | `swift test` 0 failures. `breathRate` may be skipped after 2:30 (P5 step 5). Arousal, baseline and bursts are not used by the app: skip them if they are not green by 2:15. |
| C (Simulator) | P3 steps 2 to 4, then P4 steps 2 to 4 | FOLLOWING / NOT FOLLOWING / NOT ENOUGH SIGNAL on simulated beats; NOTHING FLAGGED and CANDIDATE EPISODE on steady and irregular. |

By **3:00**, R9: three paced and two free Breathe sessions on the wearer who will be on stage, with Link on and
the laptop recording. Write the passes per session. It is a result, not a bug: never change the threshold.

## Cut lines

| Time | If this is not true | Cut |
|---|---|---|
| 1:50 | XcodeGen project builds | Switch to BUILD_ON_MAC Path B. |
| 2:15 | `bbi` arrives on the phone (test 3) | Phone shows the pacer only; laptop carries the demo with synced or replayed sessions. Stop work on Link. |
| 2:30 | `breathRate` parity green | `XCTSkip` it; `breath_per_45s` stays null. |
| 3:00 | Link LIVE on the hotspot for 5 minutes | Phone-only demo: the phone's verdict and receipt; the laptop shows the session after SEND TO LAPTOP or not at all. |
| 3:30 | Rhythm check runs on the band | Leave RHYTHM CHECK out of the pitch (keep it in the app). |
| 4:00 | Everything above green | Stop adding. Only fixes for things seen in rehearsal. No stretch packages S1 or S2 today. |
| 5:00 | Release-style build on the phone | Keep the last build that worked. Do not rebuild after 5:00 unless it is broken. |

## 4:00 to 5:15. Stage rehearsal (three full runs)

Setup: phone hotspot on, laptop joined, server started with `--host 0.0.0.0 --live-token`, phone Link LIVE,
band on 10 minutes before, arm resting on the table, Simulated beats **Off** (no SIMULATED chip anywhere),
official Sensor Bio app force-quit, every other phone's Bluetooth off, phone on a power bank, Do Not Disturb.

Run of show (a Breathe session is 3:00 plus 2.5 s, as long as the pitch):

| Pitch clock | Phone (wearer) | Laptop (operator) | Speaker |
|---|---|---|---|
| -1:00 | BREATHE > BEGIN. Settle ends in a few seconds; the pacer starts. | Breathe screen, source "Band live", press start the moment the phone's pacer starts. | (not on yet) |
| 0:00 | Breathes with the blue block. | Beats arrive live; windows fill. | Opening. |
| ~0:30 to 1:30 | | First window stamps land on both screens. | The receipt: what is checked, what passes. |
| ~2:03 | Verdict + receipt on the phone. | Laptop verdict. | Read the verdict as it lands, either way ("it is allowed to say no"). |
| 2:03 to 3:00 | | | What it is not (wellness, never checked on this band), the ask. |

After each run: the phone log has the session; `GET /api/live/status` shows `stopped: true`; compare the two
verdicts. If they differ by one window, start the laptop closer to the phone's pacer start next time.
Allowed sentences: only those in `features/RESULTS.md` "Safe on a slide" and the app's `Wording.swift`.

5:15: charge the band (it was charged 4:30 to 5:10 if the stream ran all afternoon, R17). 5:30: phone and laptop
set up, nobody touches the build.

## Paste-ready prompts

Give each agent the prompt of its package from `WORK_PACKAGES.md` (P0 and P1 to agent A, P5 to agent B, P2,
P3 and P4 to agent C in that order), prefixed with this line:

```
Read app/ios/SPEC/MAC_DAY.md first (the state at hand-over and the cut lines), then your package in
app/ios/SPEC/WORK_PACKAGES.md. Answers from the phone tests are in app/ios/TEST_RESULTS.txt when it exists.
Never edit a file another agent owns; if you must, say which line and why in your report.
```
