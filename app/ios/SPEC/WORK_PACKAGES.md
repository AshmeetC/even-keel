# Even Keel phone app: work packages for the Mac

Six packages, P0 to P5, then three stretch packages. Most of the Swift was written on Windows on Sunday morning
and has **never been compiled**; the Mac work is compiling it, testing it against a real band, and fixing what
the tests show. Order and cut lines: SPEC section 10. Every prompt below can be pasted into an AI coding agent
as it is; each tells the agent which files it owns. Two agents must never edit the same file.

**Read `MAC_DAY.md` first**: the hour-by-hour order, who takes which package, and the cut lines. State at
hand-over (review pass, Sunday about 12:30): every package's code is on disk and was read against the SDK
interface and against the other packages; names and signatures match across files. The JS vector check and
the relay server's own test suite (51 of 51) pass. A second read-through (`gemini/reviews/ios-01.md`) was
checked item by item and its correct items applied (list in `MAC_DAY.md`, state at hand-over). Nothing Swift has
been compiled. If the first build fails, start with the ten-row table in `MAC_DAY.md`.

Conventions for every agent:
- Paths are relative to `app/ios/`. SDK line numbers `SDK L372` mean `SPEC/sdk/SDK_INTERFACE.md`.
- A comment `// VERIFY: <document> L<line>` marks an SDK call or assumption the Windows author could not
  confirm. Resolve each one you touch: confirm against the document or the device, then delete the comment or
  replace the call with the fallback named next to it.
- Do not add packages. Do not print, log or store the SDK key. Do not write "detects" or "diagnoses" anywhere.
- User-facing claim sentences come from `Wording.swift` only.
- The app target compiles in Swift 5 language mode. Subscribe to SDK subjects with `.receive(on: DispatchQueue.main)`
  and read tuples as `sample.0` / `sample.1`.
- Only agent A builds to the phone. Others use `swift test` and the Simulator.

---

## P0. Build, sign in, pair (M0)

**Goal.** The app runs on the iPhone, signs in with the SDK key, pairs and shows "Connected".
**Owner.** Agent A. **Files.** `project.yml`, `SensrCalm/Info.plist`, `BUILD_ON_MAC.md`, and any file with a
compile error (hand a file back to its package owner after fixing).

**SDK calls (all already in the source).**
```swift
SB_SDK.environment = isDev ? .staging : .production                    // SDK L218
SB_SDK.sdkCredentials = SB_SDKCredentials(organizationId:sdkToken:)    // SDK L908, L975-979
try await sensorBio.registerUser(userId: user)                         // SDK L910-919
await sensorBio.hydrateSession()                                       // SDK L923
sensorBio.beginPairing(); sensorBio.selectDevice(device.id); sensorBio.endPairing()   // SDK L1224-1226
```

**Steps.**
1. Check versions first: iPhone *Settings > General > About* iOS version; Xcode must know that iOS (iOS 26.x
   needs Xcode 26.x). Xcode 16.3 or newer in any case.
2. `cd app/ios/EvenKeelKit && swift test` (or hand this to agent B). It needs no device and no SDK.
3. `MAC_DAY.md` "FIRST HOUR, BLIND" steps A1 to A6 have every command: Team ID into `project.yml` before
   `xcodegen generate` (A3), package download (A4), command-line build with `-derivedDataPath ~/ek-phone` (A5),
   install and launch with `xcrun devicectl` (A6).
4. Package resolution downloads two binary frameworks, about 100 MB each.
5. Build for the iPhone. Fix errors with the table below. Do not rewrite a file to fix one line.
6. HUMAN: trust the developer if asked, allow Bluetooth, sign in (Wi-Fi off, Production, the team's SDK key
   typed on the phone, user id `team18-stage`), then Home > PAIR BAND; press the band's button when asked.
7. Home shows the band connected with battery and "on wrist". Go to P1.

**Acceptance (2 minutes).**
- Cold launch reaches Home without the sign-in screen (session restored).
- Home: Connected, a battery percentage, "on wrist" when worn, "not on wrist" within about 10 s of taking it off.
- Bluetooth off in Control Center: Home says Bluetooth is off; BREATHE and RHYTHM CHECK are disabled.

**Likely failures and fixes.**

| Symptom | Fix |
|---|---|
| `No such module 'SensorBioSDK'` | File > Packages > Reset Package Caches; target > General > Frameworks must list SensorBioSDK. |
| `#error` in `fx_datatypes.h` | Preprocessor Macros must contain `FX_PLATFORM_UNIX=1` (it is in `project.yml`). |
| `No such module 'EvenKeelKit'` | `project.yml` needs `packages: EvenKeelKit: {path: EvenKeelKit}` and the target dependency `- package: EvenKeelKit`. If the local package will not resolve in 10 minutes: delete both entries, add `- path: EvenKeelKit/Sources/EvenKeelKit` to the target's `sources`, regenerate. The app files import the kit under `#if canImport(EvenKeelKit)`, so they compile either way. |
| `invalid redeclaration` of a kit type in the app | A name clash between kit and app: rename the app's one. |
| Errors in `CalmView.swift` or `PaceView.swift` | They must be excluded: `sources: - path: SensrCalm, excludes: [Info.plist, CalmView.swift, PaceView.swift, "Stretch/**"]`. |
| `Cannot find 'IssueSections'` / `'LiveBanners'` | They live in `SensrCalm/BandIssueViews.swift` now; make sure it is in the target. |
| Concurrency errors ("captured var", "sending", "main actor-isolated") | Build setting Swift Language Version must be 5 for the app. In the kit, `Package.swift` must say `swift-tools-version: 5.9` and no `swiftLanguageModes: [.v6]`. For a single call: wrap in `Task { @MainActor in ... }`. |
| `Value of type 'SB_SDK' has no member '$recordingState'` | Delete that subscription in `BandMonitor`; `RecordingController` polls `sensorBio.activeRecording` once a second instead. |
| A `switch` over an SDK enum is "not exhaustive" or has an unknown case | Replace the failing cases with `default:`. |
| Closure "expects 1 argument, but 2 were used" on a stream `sink` | Take one parameter `sample` and use `sample.0`, `sample.1`. |
| `Bundle.module` not found in kit tests | The test target needs `resources: [.copy("Vectors")]`. |
| "Failed to register bundle identifier" | Change `PRODUCT_BUNDLE_IDENTIFIER` to something personal. |
| "Untrusted Developer" on the phone | Settings > General > VPN & Device Management > trust. Developer Mode on (Privacy & Security). |
| Sign-in: "Token exchange failed (HTTP 401)" | The whole key was not pasted, or wrong environment. |
| Sign-in fails with 464 or an HTTP/1 note | The phone is on a network that downgrades HTTP/2; use mobile data. |
| The band never shows in the pairing list | Force-quit the official Sensor Bio app; RISKS R3. |

**Prompt.**
```
You are finishing an iOS app that was written on Windows and never compiled. Work in app/ios. Read
SPEC/SPEC.md sections 1-4 and SPEC/WORK_PACKAGES.md package P0, and BUILD_ON_MAC.md. Run
`xcodegen generate`, build the SensrCalm scheme for the connected iPhone, and fix compile errors one at a
time using the table in package P0. Rules: make the smallest change that compiles; never rewrite a whole
file; keep Swift language mode 5; do not add dependencies; do not touch SPEC/; never print or store the SDK
key. Every `// VERIFY:` comment you pass names a document and line: check it and remove the comment or
apply the fallback written beside it. CalmView.swift and PaceView.swift are excluded from the build on
purpose. When it builds, stop and report: the list of files you changed and why, and any VERIFY comment you
could not settle. A person will then sign in and pair the band.
Known VERIFY marks (all have a written fallback): BandMonitor `$recordingState` (delete the two lines if it
does not exist), `bbi`, `ppg` and `userLED` (behaviour, settled on the phone in P1), RecordingController
`cancelCurrentRecording()` with nothing in flight, LinkStore -1009 mapping, LaptopFinder timeout, RelayClient
Content-Length, Vectors NSDecimalNumber. Info.plist already ships NSAllowsArbitraryLoads alone for plain
http to the laptop: do not add NSAllowsLocalNetworking beside it.
```

---

## P1. Stream truth (the first 15 minutes with a connected band)

**Goal.** Know, from the Signal screen, which SDK streams emit during which recording, in what unit, how often.
Everything after depends on these answers; they are RISKS R1, R2, R4.
**Owner.** Agent A with the person wearing the band. **Files.** `SensrCalm/Stream/RecordingController.swift`,
`SensrCalm/Stream/BeatHub.swift`, `SensrCalm/Stream/SignalView.swift`, `SensrCalm/BandMonitor.swift`,
`SensrCalm/BandIssueViews.swift`.

**SDK calls.**
```swift
@MainActor public func recordActivity(activityName: String, minDuration: TimeInterval) async throws      // SDK L1395-1399
@MainActor public func startCoherence(activityName: String, settings: SB_CoherenceSettings = .default,
    duration: TimeInterval = SB_CoherenceSettings.defaultDuration, minDuration: TimeInterval) async throws   // SDK L1558-1564
@MainActor public func recordDetailedBiometrics(duration: TimeInterval, minDuration: TimeInterval) async throws   // SDK L1381-1385
public func finishCurrentRecording()                                   // SDK L1401
@MainActor public func cancelCurrentRecording()                        // SDK L1505
public var activeRecording: SB_PersistedRecording? { get }             // SDK L1503
public func awaitActiveRecordingCompletion() async throws              // SDK L1504
public let hr:  PassthroughSubject<(Int, Int),     Never>              // SDK L372
public let snr: PassthroughSubject<(Int, Float),   Never>              // SDK L376
public let bbi: PassthroughSubject<(Int64, Int),   Never>              // SDK L377
public let ppg: PassthroughSubject<(Int64, Float), Never>              // SDK L378
```

**Steps.**
1. Band on the wrist, snug, arm resting. Settings > Signal. Note which streams count events with no recording.
2. Link > START STREAM (source Activity). Within 20 s the Signal screen should show `bbi` near 1 event a second.
3. Write down for `bbi`: events per second; the last three raw tuples; the unit `BeatClock` guessed; source
   (`band` or `cumulative`); whether beats come one by one or in bursts (events arrive in clumps).
4. Write down for `ppg`: events per second (50 expected), typical value. For `snr`: events per second, range.
5. If `bbi` shows nothing after 40 s: STOP, Settings > Stream source > Coherence, start, wait 40 s. Then Spot
   check. Record which one works. If none: RISKS R1.
6. STOP (not "stop and upload"), START again: the stream must come back within 20 s.
7. Kill the app with the stream on, reopen: Home must offer to continue or stop the running recording.

**Acceptance (2 minutes).** On the Signal screen with the stream on for 60 s: `bbi` total between 45 and 110;
`BeatHub` "beats in last 8 s" between 5 and 16; heart rate on Home within 5 bpm of `60000 / median(rr)` shown on
the Signal screen.

**Likely failures and fixes.**

| Symptom | Fix |
|---|---|
| `bbi` tuples look like (small, huge) | Order reversed: swap in `BandMonitor`'s `bbi` sink (the plausibility check does this; make sure it ran). |
| `bbi` first element is small (seconds since start, a counter) | Nothing to do: `BeatClock` chooses `cumulative`. |
| Beats arrive in clumps every 2 to 5 s | Expected over BLE. `BeatClock` batches. Check `tMs` differences equal `rrMs` on the Signal screen. |
| `recordActivity` throws `alreadyRecording` | A recording survived from an earlier run: Home > Stop it (calls `cancelCurrentRecording()`). |
| `bleStartFailed` | Band not connected or asleep: wake it, wait for Connected, retry. |
| Stream stops after 3 or 5 minutes | Source is Spot check (180 s) or the coherence duration is the default 300: Coherence must pass `duration: 3600`. |
| HR emits but `bbi` never, in all three sources | RISKS R1, fallback B. |

**Prompt.**
```
You own app/ios/SensrCalm/Stream/*.swift, SensrCalm/BandMonitor.swift and SensrCalm/BandIssueViews.swift.
Read SPEC/SPEC.md section 4, SPEC/CONTRACTS.md sections 4, 6.1 and 7, and SPEC/WORK_PACKAGES.md package P1.
The code exists but was never run. Goal: with a Sensor Bio band connected, START STREAM on the Link screen
starts one open-ended SDK recording and the Signal screen shows live event counts for hr, hrv, rr, snr, bbi
and ppg, the last three raw tuples of each, and BeatHub's stamped beats. A person will read you what the
Signal screen shows; fix the code until package P1's acceptance test passes. Subscribe to every SDK subject
with .receive(on: DispatchQueue.main); read tuples as sample.0/sample.1; do not switch over
SB_RecordingState (its cases are not documented), use sensorBio.activeRecording != nil. Never stop a
recording with finishCurrentRecording() unless the user chose "Stop and upload". Report the answers to
steps 3 and 4 of package P1 in your final message; other agents need them.
```

---

## P2. Link (M1)

**Goal.** Beats reach the laptop once a second under the relay contract, with a visible state, and survive a
network drop. **Owner.** Agent C until it works in the Simulator, then agent A on the phone; the kit half
(step 1) is agent B's. **Files.** Agent C: `SensrCalm/Link/*.swift`, `Tools/fake_relay.py`. Agent B (owns all
of `EvenKeelKit/`): `EvenKeelKit/Sources/EvenKeelKit/Relay/*.swift`, `EvenKeelKit/Tests/EvenKeelKitTests/Relay/*.swift`.

**SDK calls.** None directly. It reads `BeatHub.shared.beats`, `BandMonitor.shared.freshHR`, `.freshSNR`, `.worn`,
`RecordingController.shared.isOn` and `BeatHub.shared.isSimulated` (simulated beats count as the stream on).

**Steps.**
1. Agent B: `swift test --filter Relay` in `EvenKeelKit`: batching, sequence numbers, exact retry, explicit nulls.
2. On the Mac: `python3 Tools/fake_relay.py --port 8770 --token demo` (prints each push, answers `ok:true`,
   serves `/api/live/status`). Find the Mac's address: `ipconfig getifaddr en0`.
3. Simulator, no sign-in, no taps: `MAC_DAY.md` step C2 launches the Debug build with
   `-EKSkipSignIn YES -EKToken demo -EKAddress 127.0.0.1 -EKSimBeats paced6` (token, then address, then beats).
   By hand instead: Link: token `demo` **first**, then address `127.0.0.1`, then Settings > Simulated beats (a
   valid address with no token yet sends pushes that are refused, and the first one is dropped after five
   refusals). No START STREAM: while simulated beats run the Link screen says "Stream: SIMULATED" and the
   session starts by itself. The fake relay prints one push a second, session `ek-sim-...`, `seq` 1, 2, 3...,
   `event` `"start"` on the first.
4. Stop the fake relay for 10 s: the app shows RETRYING and a growing queue. Start it: the queue drains in
   order, no `seq` is skipped, the state returns to LIVE.
5. Start it with `--token other`: the app shows REFUSED and the server's sentence.
6. On the phone with the band: the real laptop over the phone's hotspot (`MAC_DAY.md` H7 and H8: laptop runs
   `webapp\run_demo.ps1` and reads out its address and token; token first on the phone, then the address).
   First request: answer Allow on the local-network prompt.
7. With the real laptop: `http://127.0.0.1:8770/api/live/status` on the laptop shows `"connected": true` and
   `beats_buffered` climbing; the web Breathe tab starts by itself only for `ek-breathe-...` (not `ek-link-...`).
8. Compare the phone's "beats sent" with the laptop's `beats_buffered` after one minute.

**Acceptance (2 minutes).**
- LIVE within 3 s of START STREAM; the readout's "last answer" stays under 2 s.
- Airplane-mode-style drop (turn the laptop's Wi-Fi off for 15 s): RETRYING, then LIVE; `beats_buffered` on the
  laptop afterwards equals the phone's "beats sent" (within the beats of the last second).
- The phone screen does not lock in 2 minutes without touch.

**Likely failures and fixes.**

| Symptom | Fix |
|---|---|
| Error -1009 at once, Safari on the phone works | Local network permission denied or never asked: Settings > Privacy & Security > Local Network > Even Keel on. If the app is not listed, `NSLocalNetworkUsageDescription` is missing from `Info.plist`; add, rebuild, delete and reinstall the app. |
| Error -1022 | ATS. `Info.plist` already has `NSAllowsArbitraryLoads = true` alone; check nobody added `NSAllowsLocalNetworking` beside it (iOS then ignores the first), then delete and reinstall the app. |
| Error -1004 "could not connect" | Server not listening on that address: start it with `webapp\run_demo.ps1` (it listens on 0.0.0.0:8770); the laptop's firewall allows Python on **Private** networks only, so mark the hotspot Private in Windows Settings (run_demo.ps1 prints a red PUBLIC warning otherwise); right port. |
| Error -1001 timeouts on venue Wi-Fi | Client isolation. Use the phone's hotspot. |
| REFUSED "…token…" | Token field differs from the server's token. run_demo.ps1 makes a new 8-character token at every start and prints it; retype it. (Under the hood: `X-EK-Token` header, server flag `--live-token` or `EK_LIVE_TOKEN`; only `Tools/fake_relay.py` uses `--token`.) |
| Laptop shows `connected` flipping | Pushes are more than 5 s apart: the 1 s timer is not firing (app in background or the main run loop is blocked). Keep the app in front; the timer must be a `Task` loop or a `.common` run-loop timer. |
| JSON rejected | Compare one body printed by `fake_relay.py` with CONTRACTS 1.1: nulls must be explicit, `rr_ms` integer. |
| Duplicated beats on the laptop after a drop | Should not happen: `webapp/server.py` answers a repeated `seq` with `ok:true, duplicate:true` and drops beats within 2 ms of one it holds (read in review). If it does, report it; do not change the retry rule. |

**Prompt.**
```
You own app/ios/SensrCalm/Link/*.swift and app/ios/Tools/fake_relay.py. Agent B owns everything under
app/ios/EvenKeelKit/ (including Relay/ and its tests): read those, report a kit bug to agent B with the test
name, never edit them. Read SPEC/CONTRACTS.md sections 1, 2, 6.5 and 7, SPEC/SPEC.md section 5 and
SPEC/WORK_PACKAGES.md package P2. The relay contract in CONTRACTS section 1 is fixed: do not add, rename or
drop a field. The code exists but was never run. Build and launch the Simulator exactly as MAC_DAY.md steps
C1 and C2 say (own build folder ~/ek-sim; launch arguments, no sign-in), run Tools/fake_relay.py, and make
package P2 steps 3 to 5 pass: one push a second, seq from 1, "start" on the first
push of a session, explicit JSON nulls, exact-byte retry after a failure, queue drain in order, REFUSED with
the server's sentence. The request must use an ephemeral URLSession with a 2 s timeout and
waitsForConnectivity false. Map NSURLErrorNotConnectedToInternet to the "Local Network" BLOCKED text and
-1022 to the ATS BLOCKED text. The token is stored in the Keychain, never in UserDefaults or logs. Report
what you changed and the output of the fake relay for the first three pushes.
```

---

## P3. Breathe (M2)

**Goal.** A 3-minute paced session on the phone with a verdict from the validated rule, logged, and visible on
the laptop when Link is live. **Owner.** Agent C in the Simulator, then A on the phone; step 1 is agent B's.
**Files.** Agent C: `SensrCalm/Breathe/*.swift`. Agent B: `EvenKeelKit/Sources/EvenKeelKit/Breathe/*.swift`,
`EvenKeelKit/Tests/EvenKeelKitTests/Breathe/*.swift`.

**SDK calls.** Only the optional light cue, through `BandMonitor.led`:
```swift
public func userLED(red: Bool = false, green: Bool = false, blue: Bool = false,
                    blink: Bool = false, for seconds: Int) async throws      // SDK L1298-1299
```
No `hapticMotor` in this package (SPEC 6.3).

**Steps.**
1. Agent B: `swift test --filter Breathe`: the engine against `Vectors/breathe_session.json` and the hand cases.
2. Simulator (C2 launch with `-EKSimBeats paced6`; a HUMAN clicks BEGIN, each run is a real 3 minutes):
   BEGIN. Settle ends within 8 s. The pacer block rises 4 s, falls 6 s.
   A stamp lands in slot 1 at about 0:32.5, and so on. At about 3:02.5 the verdict shows FOLLOWING.
3. Simulated beats "free": verdict NOT FOLLOWING. Simulated beats "dropouts": NOT ENOUGH SIGNAL.
4. With `fake_relay.py` running and an address set: at BEGIN+settle the session id changes to a new `ek-sim-...`
   (simulated beats always use kind `sim`; on the band it is `ek-breathe-...`), `seq` restarts at 1 with
   `"start"`, `pacer_bpm` is 6 in every push, the last push has `"stop"`, then a new `ek-sim-...` session (no
   pacer) resumes (`ek-link-...` on the band). With no address set nothing is queued for the laptop.
5. On the phone with the band: one full session breathing with the pacer, one breathing freely. Note both
   results. They are the first real paced-on-the-band data the project has; say nothing about accuracy from them.
6. The Log has both entries; SHARE LOG, AirDrop to the Mac, open the JSON, compare with CONTRACTS section 3.

**Acceptance (one full run, about 3 min 10 s, simulated beats; there is no short debug duration).** BEGIN to
verdict takes settle + 3:03 +-2 s; six stamps; the verdict
sentence states the count of passes out of 6; the log entry's `pacer."6".scores` has 6 numbers and `rr_ms` and
`beat_s` have the same length.

**Likely failures and fixes.**

| Symptom | Fix |
|---|---|
| Stuck on FINDING YOUR PULSE | No beats: check the Signal screen and P1. Settle needs 5 beats in the last 8 s. |
| Every window fails on the band though the wearer paced | Check `nBeats` per window (about HR/2). If low: beats are dropped or stamped outside the window; print window boundaries and beat stamps. If normal: the score may truly be low; shallow breathing gives a small swing. Breathe slowly and deeply for a retry. Do **not** lower the threshold or the 4-of-6 rule. |
| Pacer animation and stamps drift apart | The view must read `PacerClock` from `TimelineView`, not keep its own timer. |
| LED cue throws | Turn the cue off (it is optional and ships off). |
| Verdict differs between phone and laptop | Expected now and then: the web Breathe tab starts by itself on the phone's `"start"` push but anchors its six windows on its first beat minus that beat's interval (`webapp/js/screens/breathe.js`, `onLiveEvent` / `beginLive`), the phone on its own t0. Never press the web tab's button once it reads Stop (that ends the web session). Do not change either rule. |

**Prompt.**
```
You own app/ios/SensrCalm/Breathe/*.swift. Agent B owns everything under app/ios/EvenKeelKit/ (the Breathe
engine and its tests): read it, report a kit bug to agent B, never edit it. Read SPEC/SPEC.md section 6, SPEC/CONTRACTS.md
sections 2, 3, 5 (pacerScore), 6.2, 6.3, 7 and 8, and SPEC/WORK_PACKAGES.md package P3. The session rule is
fixed and validated: six back-to-back 30 s windows from t0, intervals 300...2000 ms, SB.pacerScore at 6
breaths a minute, a window passes above 0.18677590798103294, FOLLOWING needs 4 of 6, three or more windows
with fewer than 15 beats means NOT ENOUGH SIGNAL. Never change those numbers and never show a verdict before
window 6 is scored. Check `swift test --filter Breathe` is green (agent B's). Then, in the Simulator
launched as MAC_DAY.md step C2 says, make package P3 steps 2 to 4 pass (a person clicks BEGIN; each run is
3 minutes). The pacer is visual only: no hapticMotor calls. The band
light cue goes through BandMonitor.led and is off by default. All claim sentences come from Wording.swift.
Use Theme.swift components (PosterBlock, StampView, PosterButtonStyle); do not invent colours. Report what
you changed and the three verdicts from step 2 and 3.
```

---

## P4. Rhythm check and session log (M3)

**Goal.** A 3-minute still recording that saves raw intervals, shows the no-fit score with honest wording, and
gets the beats to the laptop. The log exports as v2 JSON. **Owner.** Agent C, then A; step 1 is agent B's.
**Files.** Agent C: `SensrCalm/Rhythm/*.swift`, `SensrCalm/SessionLog.swift`. Agent B:
`EvenKeelKit/Sources/EvenKeelKit/Rhythm/*.swift`, `EvenKeelKit/Tests/EvenKeelKitTests/Rhythm/*.swift`.

**SDK calls.** None directly (it rides the stream).

**Steps.**
1. Agent B: `swift test --filter Rhythm`, including `Vectors/rhythm_session.json`.
2. Simulator, simulated "steady": NOTHING FLAGGED with four scores under 2.26. Simulated "irregular": CANDIDATE
   EPISODE. Check both sentences against CONTRACTS 8 word for word.
3. With `fake_relay.py`: a new session id (`ek-sim-...` on simulated beats, `ek-rhythm-...` on the band),
   `pacer_bpm` null, `"start"` and `"stop"`.
4. Stop the fake relay mid-check: the result offers SEND TO LAPTOP; start the relay; tap; a replay session
   arrives (`ek-replay-sim-...-r1` for a simulated check, `ek-replay-...-r1` on the band) with all beats in
   batches of at most 60, `"start"` first, `"stop"` last. The log entry of a simulated check carries the note
   "Simulated beats (testing), not from the band."
5. Phone with band: one real check, sitting still. Share the log; it parses as JSON; `rr_ms` values are integers.
6. The web app has no import for this file (checked in review); keep it as the offline evidence. The web
   Rhythm screen scores live `ek-rhythm-...` sessions from `/api/live/sessions` but skips `ek-replay-...` and
   `ek-sim-...` (so a SEND TO LAPTOP replay never shows there); the phone only says "The laptop has these
   beats." when the relay acknowledged them.

**Acceptance (one full run of about 3 min 10 s, simulated; there is no short debug duration).** Result screen shows four readings with beat counts, the line value 2.26, the verdict title from
CONTRACTS 8 and the method text; the log entry has `kind` `"rhythm"`, `rhythm.scores` of length 4, `verdict` set.

**Likely failures and fixes.**

| Symptom | Fix |
|---|---|
| A reading is unscored though beats arrived | It needs 20 intervals between 300 and 2000 ms inside its 45 s. Check stamps. |
| Scores sit near 0 on the band | The band may deliver rounded or repeated intervals; show them on the Signal screen. Report it; do not change the score. |
| Share sheet shows nothing | The file must exist before `ShareLink`; the store writes it on init and on every add. |
| JSON has `NaN` | Non-finite numbers must be encoded as null: check `SessionRecord`'s encoder. |

**Prompt.**
```
You own app/ios/SensrCalm/Rhythm/*.swift and app/ios/SensrCalm/SessionLog.swift. Agent B owns everything
under app/ios/EvenKeelKit/ (the Rhythm engine and its tests): read it, report a kit bug to agent B. Read SPEC/SPEC.md section 7, SPEC/CONTRACTS.md sections 2, 3, 5 (rhythmScore, breathRate), 6.4, 7 and 8, and
SPEC/WORK_PACKAGES.md package P4. The rhythm check is a wellness screen: it may say "flags a candidate
irregular-rhythm episode", never "detects", never names a condition, never treats a low score as
reassurance, never alerts on one reading. Sentences come from Wording.swift unchanged. The phone shows only
the no-fit score; the learned model runs on the laptop. Check `swift test --filter Rhythm` is green (agent
B's). Then in the Simulator launched as MAC_DAY.md step C2 says (`-EKSimBeats steady`, then `irregular`; a
person clicks BEGIN; each run is 3 minutes) make package P4 steps 2 to 4 pass. The session log file must match
CONTRACTS section 3 exactly (hand-written CodingKeys, non-finite numbers as null, no ids, keys or addresses
in the file). Report what you changed and paste one logged session with its arrays shortened.
```

---

## P5. Kit tests green (features port)

**Goal.** The Swift port of the feature functions matches the Python reference on the shipped vectors.
**Owner.** Agent B, from 1:00, in parallel with P0. **Files.** `EvenKeelKit/Package.swift`,
`EvenKeelKit/Sources/EvenKeelKit/Features/*.swift`, `EvenKeelKit/Tests/EvenKeelKitTests/Features/*.swift`,
`EvenKeelKit/Tests/EvenKeelKitTests/Vectors/*.json` (read only on the Mac), `EvenKeelKit/Tools/make_swift_vectors.py`.

**Steps.**
1. `cd app/ios/EvenKeelKit && swift build`. Fix compile errors.
2. `swift test 2>&1 | tail -40`. Each parity test prints `name: n cases, max abs error e`.
3. Fix in this order (the demo needs them in this order): `pacerScore`, `pacerSession`, `rhythmScore`,
   `breathRate`, then `cutBursts`, `arousalStepScores`, `personalBaseline`.
4. A failing case prints its name and both numbers. Compare the Swift function with `features/js/<file>.js`
   line by line; the usual causes are in the table.
5. If `breathRate` is not green by 2:30, mark its tests `XCTSkip("not on stage")` and say so: Breathe and Rhythm
   verdicts do not use it (only `breath_per_45s` in the log, which then stays null).
6. `arousalStepScores`, `personalBaseline` and `cutBursts` are not called by the app at all. If any is not green
   by 2:15, `XCTSkip` its test and move on to the Breathe and Rhythm engine tests.

**Acceptance.** `swift test` ends with 0 failures; `pacer_score` max error under 1e-6; `rhythm_score` under 1e-9.

**Likely failures and fixes.**

| Symptom | Cause |
|---|---|
| `pacerScore` off in the 3rd decimal | Beat times must be the cumulative sum of **all** intervals before the 0.6 to 1.6 x median filter. |
| `pacerScore` off by 1e-3 on a few cases | `lstsq` sign rule `alpha = A[k][k] > 0 ? -nrm : nrm`, or the neighbours are +-1 breath **a minute** (not Hz). |
| `rhythmScore` differs on a few cases | Bin edge corrections; edges must be computed as `lo + i * ((hi - lo) / 12)` with the last exactly `hi`; `ln`, not `log2`. |
| `breathRate` nil where a number is expected | `arange` length, or `medfilt` zero padding, or the 22% test using the filtered median per sample. |
| `breathRate` off by a lot | `percentile` branch, `find_peaks` plateau rule, `sosfiltfilt` padding (15 samples, odd extension), or `roots` 1-based indexing. |
| Integer overflow or trap | Swift `Int` division where the JS used `>> 1` on a non-negative value is fine; `Int(x)` on NaN traps: guard `isFinite` first. |
| `cutBursts` order | Sort by time, then interval; duplicates are exact pairs. |

**Prompt.**
```
You own everything under app/ios/EvenKeelKit/: Package.swift, all Sources (Features, Models, Relay, Breathe,
Rhythm) and all Tests; nobody else edits them. After P5 also make
`swift test --filter "Relay|Breathe|Rhythm"` pass (the kit steps of packages P2 to P4). Never change a kit
default that a test asserts (for example graceMs 2500); the app has its own knob (BeatHub.graceMs). Read SPEC/CONTRACTS.md section 5 and
SPEC/WORK_PACKAGES.md package P5. The Swift files are a never-compiled port of the dependency-free
JavaScript in features/js/{_num,_sig,pacer,breath,rhythm,arousal,baseline,bursts}.js (repository root,
read only). The JSON files in Tests/EvenKeelKitTests/Vectors were produced by the Python reference from
synthetic inputs; they are the truth. Run `swift test` in app/ios/EvenKeelKit and make it pass by fixing the
Swift port only: never edit a vector, never loosen a tolerance (pacer 1e-6, breath 1e-6, rhythm, arousal and
baseline 1e-9, bursts exact), never special-case a test name. Fix order: pacerScore, pacerSession,
rhythmScore, breathRate, cutBursts, arousalStepScores, personalBaseline. Foundation only; no Accelerate, no
packages. Report the max absolute error per function from the test output.
```

---

## Stretch (only after cut line 3 in SPEC section 10)

Each lives in `SensrCalm/Stretch/<Name>/`, is excluded from the build by `project.yml` (`"Stretch/**"`), and is
compiled in by removing its exclude and adding `SWIFT_ACTIVE_COMPILATION_CONDITIONS: EK_STRETCH`. Nothing in
P0 to P5 may import from `Stretch/`. Preconditions for showing each to a judge are in SPEC section 8; an agent
must not report a stretch package as done until a person has checked those.

### S3. Band light cue (20 minutes; do this one first if any)

Already written in `SensrCalm/Breathe/LEDCue.swift` behind Settings > Breathe > Band light as a cue.
Steps: (1) Settings > Band > Test light during a stream: 5 calls, all return; (2) one Breathe minute with the
cue, one without, read SNR median and beats per minute on the Signal screen; (3) meet SPEC section 8 S3 or
leave it off.
```
You own app/ios/SensrCalm/Breathe/LEDCue.swift only. Read SPEC/SPEC.md sections 6.3 and 8 (S3). The cue calls
`try await sensorBio.userLED(blue: true, for: 4)` (SDK_INTERFACE.md L1298-1299) at each in-breath through
BandMonitor.led. Make it robust: skip a cue while the previous call is in flight, turn the cue off for the
session after the first thrown error and show one line of text, never call hapticMotor. Do not change the
session engine. Report whether five test calls during a stream returned without error.
```

### S1. Two-sensor check (90 minutes; needs the camera on a real phone)

Files: `SensrCalm/Stretch/TwoSensor/{CameraPulse.swift, TwoSensorView.swift}`; `Info.plist` needs
`NSCameraUsageDescription` ("Even Keel reads your pulse from a fingertip on the camera to compare it with the
band.") — ask agent A to add it. AVFoundation: `AVCaptureSession` preset `.low`, back wide camera, torch on at
level 0.3, `AVCaptureVideoDataOutput` 32BGRA, 30 fps, sample-buffer delegate on a serial queue; per frame the mean
of the red byte over the centre quarter; then SPEC section 8 S1.
```
You own app/ios/SensrCalm/Stretch/TwoSensor/*.swift only. Read SPEC/SPEC.md section 8 (S1) and
SPEC/CONTRACTS.md sections 6.1 and 7. Build an experimental screen that shows, for the last 20 seconds, the
beat intervals from the band (BeatHub.shared.beats) and from a fingertip on the rear camera with the torch
on, on one chart, plus the two mean intervals and their difference in ms. Camera pipeline: AVCaptureSession,
30 fps, mean red of the centre quarter of each frame, subtract a 1 s moving average, peaks at least 300 ms
apart are beats. States: BOTH READING, NO CAMERA PULSE, NO BAND BEATS. The screen must carry the label "Two
sensors, same 20 seconds. Experimental." and must not use the words verified, detect, different heart,
transit time or blood pressure. Stop the capture session and turn the torch off when the screen disappears.
It must not touch RecordingController or LinkStore. Guard the whole folder with #if EK_STRETCH.
```

### S2. Perfusion view (60 minutes; only if `ppg` emits at a steady rate, P1 step 4)

Files: `SensrCalm/Stretch/Perfusion/{PerfusionMeter.swift, PerfusionView.swift}`.
```
You own app/ios/SensrCalm/Stretch/Perfusion/*.swift only. Read SPEC/SPEC.md section 8 (S2) and
SPEC/CONTRACTS.md section 7 (BeatHub.optical). Every second, over the last 2 s of optical samples, compute
AC = 95th percentile minus 5th percentile and DC = median, index = AC / DC. Plot index divided by the median
of its first 30 values as a line titled "Pulse strength, relative. Experimental display." When DC changes by
more than 10% within 1 s, break the line and label the gap "sensor adjusted". No other words: nothing about
stress, calm, blood flow or vessels. Show "No optical signal" when BeatHub.opticalHz is nil or outside
20...120. Guard the folder with #if EK_STRETCH. It must not touch RecordingController or LinkStore.
```
