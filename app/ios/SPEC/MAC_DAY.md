# Mac day runbook: 1 PM to 6 PM

## FIRST HOUR, BLIND (1:00 to 2:00)

Do this list top to bottom. It needs nothing else. Each step says who does it:

- **HUMAN** = a person. Agents cannot do these: the Apple ID, every tap on the iPhone, the SDK key, the band,
  the Windows laptop.
- **A** = agent A: Xcode and the phone. A owns `project.yml`, `SensrCalm/Info.plist`, `SensrCalmApp.swift`,
  `HomeView.swift`, `SettingsView.swift`, `SignInView.swift`, `PairDevice.swift`, `SDKTokenExchange.swift`,
  `KeychainStore.swift`, `BandMonitor.swift`, `BandIssueViews.swift`, `SensrCalm/Stream/`, `SensrCalm/Theme/`,
  `BUILD_ON_MAC.md`, `TEST_RESULTS.txt`.
- **B** = agent B: owns everything under `EvenKeelKit/` (sources, tests, `Package.swift`). Nobody else edits it.
- **C** = agent C: the Simulator. Owns `SensrCalm/Link/`, `SensrCalm/Breathe/`, `SensrCalm/Rhythm/`,
  `SensrCalm/SessionLog.swift` and `Tools/fake_relay.py`. A kit bug goes to B with the test name.
- **LAPTOP** = the person at the Windows pitch laptop, in `C:\Users\DarkerCyan\sensorbio`.

Rules: write every answer into `app/ios/TEST_RESULTS.txt` (it exists; the only results file). Never type,
paste, log or save the SDK key or the laptop token anywhere but the phone's own fields. The repository is at
`~/sensorbio` on the Mac; if it is elsewhere, change `~/sensorbio` in every command. Each command block is
self-contained (it starts with its own `cd`).

### 1:00 Set up (four things at once)

**H1. HUMAN (Mac).** Copy the repository to `~/sensorbio`: at least `app/ios/`, `features/` and `webapp/`
(agent B compares against `features/js/`; the allowed sentences are in `features/RESULTS.md`). USB, AirDrop
or `git clone`. A git clone has no `app/ios/SPEC/sdk/` (git-ignored): step A2 fetches it.

**H2. HUMAN (iPhone).** Settings > General > About: tell agent A the iOS version. Settings > Privacy & Security
> Developer Mode: On; the phone restarts; confirm Turn On with the passcode (if Developer Mode is not listed,
plug the phone into the Mac with Xcode open, then look again). Bluetooth on. Plug the phone into the Mac with
a cable, unlock it, tap **Trust**, enter the passcode.

**H3. HUMAN (Mac).** Open Xcode once: accept the licence and install the components it offers. Xcode >
Settings > Accounts > + > Apple ID: sign in (two-factor code). A free Personal Team is enough.

**A1. A: preflight.**
```bash
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
xcode-select -p                     # must end in Xcode.app/Contents/Developer
xcodebuild -version                 # 16.3 or newer; an iPhone on iOS 26.x needs Xcode 26.x
xcrun xctrace list devices 2>&1 | grep -v Simulator    # the iPhone: name (iOS version) (UDID)
command -v xcodegen || brew install xcodegen
python3 --version
test -f ~/sensorbio/app/ios/SPEC/sdk/SDK_INTERFACE.md && echo "SDK docs: present" || echo "SDK docs: MISSING, do A2"
test -d ~/sensorbio/features/js && echo "features/js: present" || echo "features/js: MISSING, ask HUMAN (H1)"
```
Tell the HUMAN and stop if: `xcode-select` points at CommandLineTools (HUMAN: `sudo xcode-select -s
/Applications/Xcode.app`), Xcode is older than 16.3 or does not know the phone's iOS (another Mac, RISKS R14),
`brew` is missing (HUMAN installs Homebrew from brew.sh; it asks for the Mac password), or the iPhone is not
listed (HUMAN: cable, unlock, Trust). Write the iOS and Xcode versions into `TEST_RESULTS.txt`.

**A2. A: only if A1 printed "SDK docs: MISSING".** Fetch the vendor's documents (same as
`SPEC/FETCH_SDK_DOCS.md`). The build does not need them; every `SDK L<n>` and `// VERIFY:` reference does.
```bash
cd ~/sensorbio
tmp="$(mktemp -d)/sensorbio_sdk_v7"
git clone --depth 1 --branch v7.0.0 https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary.git "$tmp"
git -C "$tmp" rev-parse HEAD      # must print b0be4f8e1ed4a7048bd75d436df1c466f4f27942
mkdir -p app/ios/SPEC/sdk
cp "$tmp/README.md" "$tmp/SDK_INTERFACE.md" "$tmp/Package.swift" app/ios/SPEC/sdk/
cp -R "$tmp/ExampleApp" app/ios/SPEC/sdk/
rm -rf app/ios/SPEC/sdk/ExampleApp/ExampleApp/Assets.xcassets app/ios/SPEC/sdk/ExampleApp/ExampleApp.xcodeproj "$tmp"
```

**B1. B: kit tests, at once (no phone, no Xcode project).**
```bash
cd ~/sensorbio/app/ios/EvenKeelKit && swift build 2>&1 | tail -30
cd ~/sensorbio/app/ios/EvenKeelKit && swift test 2>&1 | tee /tmp/ek-kit.log | tail -40
grep -E "max abs error|error:|failed|Executed" /tmp/ek-kit.log
```
Then package P5 in `WORK_PACKAGES.md` (order: pacerScore, pacerSession, rhythmScore, breathRate), then the kit
halves of P2 to P4: `swift test --filter "Relay|Breathe|Rhythm"` (one regular expression; commas do not work).

**L1. LAPTOP: smoke test the laptop side now, on any network.**
```powershell
cd C:\Users\DarkerCyan\sensorbio
powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1 -Rehearse
```
Open `http://127.0.0.1:8770/#/breathe?source=live&rate=6`: it starts by itself (the button reads Stop) and
says SIMULATED. Then Ctrl+C. "Port 8770 is already in use (process N)": close that server window (or
`Stop-Process -Id N`) and run again. "SYNC IS OFF": fine for the live demo; tell the pitch owner.

### 1:10 Signing and the first build (A)

**A3. A: Team ID into `project.yml`, before the project is generated.**
```bash
security find-certificate -a -c "Apple Development" -p 2>/dev/null | openssl x509 -noout -subject 2>/dev/null | grep -oE 'OU ?= ?[A-Z0-9]{10}'
```
It prints `OU=XXXXXXXXXX` (the Team ID) or nothing. If nothing (a fresh account has no certificate yet):
```bash
cd ~/sensorbio/app/ios && xcodegen generate && open SensrCalm.xcodeproj
```
**HUMAN (Mac):** in Xcode, target SensrCalm > Signing & Capabilities > Team: pick the Apple ID's team; wait
for the "Signing Certificate" line to fill; quit Xcode. Then A reads it:
```bash
grep -m1 -oE 'DEVELOPMENT_TEAM = [A-Z0-9]{10}' ~/sensorbio/app/ios/SensrCalm.xcodeproj/project.pbxproj
```
Either way, write it into `project.yml` so every later `xcodegen generate` keeps it:
```bash
cd ~/sensorbio/app/ios
TEAM=XXXXXXXXXX                                 # the 10 characters
sed -i '' "s/# DEVELOPMENT_TEAM: ABCDE12345/DEVELOPMENT_TEAM: $TEAM/" project.yml
grep -n "DEVELOPMENT_TEAM:" project.yml         # must show the line without '#'
xcodegen generate
```

**A4. A: download the SDK (two binary frameworks, about 200 MB; start it now).** Package:
`https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary.git`, exact version 7.0.0.
```bash
cd ~/sensorbio/app/ios && xcodebuild -resolvePackageDependencies -project SensrCalm.xcodeproj -scheme SensrCalm -clonedSourcePackagesDirPath ~/ek-spm
```

**A5. A: build for the iPhone** (UDID from A1). A's build folder is `~/ek-phone`, C's is `~/ek-sim`: never share.
```bash
cd ~/sensorbio/app/ios
UDID=PUT-THE-IPHONE-UDID-HERE
xcodebuild -project SensrCalm.xcodeproj -scheme SensrCalm -configuration Debug \
  -destination "platform=iOS,id=$UDID" -derivedDataPath ~/ek-phone -clonedSourcePackagesDirPath ~/ek-spm \
  -allowProvisioningUpdates -allowProvisioningDeviceRegistration build 2>&1 | tee /tmp/ek-phone.log | grep -E "error:|BUILD (SUCCEEDED|FAILED)"
```
Errors: the table "If the first build fails" below; smallest change each time; never Swift 6 mode.
"Failed to register bundle identifier" or "not available": the id is taken by another team; run
`sed -i '' 's/io.hackathon.team18.sensrcalm/io.hackathon.team18.sensrcalm.xy/' project.yml && xcodegen generate`
(`xy` = your initials), use that id as `BUNDLE` below and in `TEST_RESULTS.txt`, and keep it all day.
"Maximum number of apps" (free team, 3 apps): HUMAN deletes one of their own developer apps from the phone.

**A6. A: install and launch.**
```bash
UDID=PUT-THE-IPHONE-UDID-HERE; BUNDLE=io.hackathon.team18.sensrcalm
xcrun devicectl device install app --device $UDID ~/ek-phone/Build/Products/Debug-iphoneos/SensrCalm.app
xcrun devicectl device process launch --device $UDID $BUNDLE
```
**HUMAN (iPhone):** "Untrusted Developer": Settings > General > VPN & Device Management > the Apple ID >
Trust; then A runs the launch line again. Tap **Allow** for Bluetooth. The sign-in screen shows.

**1:50 cut line:** if A5 still fails, `BUILD_ON_MAC.md` Path B (Xcode GUI work: HUMAN at the keyboard).

### 1:20 Simulator, no key and no band (C, once A5 has compiled once)

**C1. C: build, install, and start the fake laptop.**
```bash
cd ~/sensorbio/app/ios
SIM=$(xcrun simctl list devices available | grep -E '^ +iPhone' | head -1 | grep -oE '[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}')
echo "SIM=$SIM"
xcodebuild -project SensrCalm.xcodeproj -scheme SensrCalm -configuration Debug \
  -destination "platform=iOS Simulator,id=$SIM" -derivedDataPath ~/ek-sim -clonedSourcePackagesDirPath ~/ek-spm \
  build 2>&1 | tee /tmp/ek-sim.log | grep -E "error:|BUILD (SUCCEEDED|FAILED)"
xcrun simctl boot $SIM 2>/dev/null; open -a Simulator
xcrun simctl install $SIM ~/ek-sim/Build/Products/Debug-iphonesimulator/SensrCalm.app
```
In a second terminal (leave it running): `cd ~/sensorbio/app/ios && python3 Tools/fake_relay.py --port 8770 --token demo`

**C2. C: launch headless** (Debug builds only: skips sign-in in the Simulator, sets the token, then the
address, then simulated beats; nothing to tap):
```bash
SIM=<from C1>; BUNDLE=io.hackathon.team18.sensrcalm
xcrun simctl launch --terminate-running-process $SIM $BUNDLE -EKSkipSignIn YES -EKToken demo -EKAddress 127.0.0.1 -EKSimBeats paced6
xcrun simctl io $SIM screenshot /tmp/ek-sim.png     # to see the screen
```
Pass: the fake relay prints one push a second, session `ek-sim-...`, `seq` 1 with `"start"`, then 2, 3...
with no contract warnings. Then P2 steps 4 and 5 (`WORK_PACKAGES.md`): Ctrl+C the relay for 10 s, start it
again (queue drains in order, back to LIVE); start it with `--token other` (REFUSED with the server's sentence).
Breathe and Rhythm in the Simulator need clicks (BEGIN): a HUMAN clicks, or skip them; B's kit tests and the
phone run cover the rules. A Simulator session is always `ek-sim-...` and the laptop marks it SIMULATED.

### 1:40 Sign in and pair (HUMAN at the phone, A writes down)

**H4. HUMAN (iPhone): sign in over mobile data.** Settings > Wi-Fi: **Off** (venue Wi-Fi answers sign-in with
HTTP 464). Mobile data on. Even Keel's sign-in screen: Environment **Production**; type or paste the team's
SDK key into **SDK Key** (from the key holder; never into a chat, a file or the Mac); User ID `team18-stage`;
leave "Remember key on this phone" on; **Sign in**. Pass: Home appears. 401: the whole key, right
environment. Never tap Sign out today: it unlinks the band. Never sign in to the Simulator with `team18-stage`.

**H5. HUMAN (iPhone + band): pair.** Force-quit the official Sensor Bio app (app switcher, swipe it up). Band
snug, two fingers above the wrist bone. Home > **PAIR BAND**; press the band's button when asked. Pass: Home
shows Connected, a battery percentage, "on wrist". Not listed: RISKS R3 (ask the band's owner before
forgetting it anywhere).

### 1:50 DECISION POINT: does the band stream beat intervals during a recording? (RISKS R1)

**H6. HUMAN (iPhone).** Home > Laptop link block > **START STREAM**. Back; gear (Settings) > Live streams
readout > **OPEN**. Wait 40 s. Read out to A: `bbi` events per second, the last three `bbi` tuples, the unit
and clock source shown, `ppg` rate, SNR. A writes them as T3 and T4 in `TEST_RESULTS.txt`.

- **YES: `bbi` about one a second.** The live demo is on. Go to H7. Two knobs, both agent A's, in
  `SensrCalm/Stream/BeatHub.swift`, then A5 and A6 again:
  - stamps jump backwards or bunch (T4): `forceCumulative = true`;
  - beats arrive late or in clumps by more than about 1.5 s (T5): `graceMs` = the delay + 1000. Never change
    the kit's own `graceMs` defaults (B's tests assert 2500).
- **NO `bbi` after 40 s.** HUMAN: STOP; Settings > Stream source > **Coherence**; START; Signal, 40 s. Still
  none: Stream source **Spot check**, START, 40 s (3-minute runs: one Breathe session per run, START again for
  each). If a source gives `bbi`, write which one and use only it all afternoon; carry on as YES.
- **NOTHING from any source by 2:15.** Cut. Tell the pitch owner now, not at 5. The phone shows the pacer
  only; the laptop's Breathe uses source RECORDING (a real recording, replayed and labelled;
  `webapp/REHEARSAL.md` section 6). Stop all Link work; C stops; A keeps the last good build. Do not try beat
  detection from `ppg` (RISKS R1 C).

### 1:55 Phone and laptop on one network (HUMAN + LAPTOP)

**H7. HUMAN (iPhone).** Settings > Personal Hotspot > Allow Others to Join **On**, Maximize Compatibility
**On**. Stay on that screen until the laptop has joined (iOS drops an idle hotspot). Sign-in (H4) is done
first because the hotspot and Wi-Fi-off steps interfere.

**L2. LAPTOP.** Join the iPhone's hotspot. Windows Settings > Network and Internet > the hotspot's properties >
Network profile **Private** (this laptop's firewall allows Python on Private and blocks it on Public; no
administrator needed). Stop the L1 server if it still runs (Ctrl+C), then:
```powershell
cd C:\Users\DarkerCyan\sensorbio
powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1
```
Read out the two lines under TYPE INTO THE PHONE APP: **Laptop address** (`http://172.20.10.x:8770`) and
**Token** (8 characters, new at every start). A red PUBLIC warning: mark the network Private, Ctrl+C, run
again. Open URL 2 (`http://127.0.0.1:8770/#/breathe?source=live&rate=6`) and leave it alone: it starts by
itself when the phone starts a Breathe session, and its button then reads **Stop**. Never press it then.

**H8. HUMAN (iPhone).** Safari: the reachability URL the banner printed (`http://172.20.10.x:8770/api/health`)
must show `{"ok":true,...}`. Then Even Keel > Laptop link: type the **TOKEN first**, then the **LAPTOP
ADDRESS** (`172.20.10.x` or the whole printed address), Done. **CHECK LAPTOP**; answer **Allow** on the Local
Network prompt; CHECK LAPTOP again. (Token first: the phone starts pushing as soon as the address is valid,
and pushes without the token are refused and, after five refusals, dropped.)
Pass: Link reads LIVE within 3 s (the stream is still on from H6). LAPTOP checks
`http://127.0.0.1:8770/api/live/status`: `"connected":true`, session `ek-link-...`, `beats_buffered` climbing.
Fails: -1009 = Local Network permission (Settings > Privacy & Security > Local Network > Even Keel);
-1004 = laptop network not Private or the server not running; -1001 = not on the hotspot; REFUSED = token
typo (retype; the token changes whenever run_demo.ps1 restarts). CHECK LAPTOP proves the address, not the
token: only LIVE proves the token.

**2:00.** A writes T1 to T6 into `TEST_RESULTS.txt`. Then the tests 5, 7, 8 below and "2:15 to 3:30".
If YES at the decision point, by now the band's beats are on the laptop.

---

## State at hand-over (review pass, Sunday about 12:30; corrected after the dry run)

- Read against the SDK interface and the example app, cross-checked between all six packages: every type and
  call site matches its declaration. Nothing has been compiled.
- `Info.plist` ships `NSAllowsArbitraryLoads` alone (certain to allow http to a numeric address). Do not add
  `NSAllowsLocalNetworking` beside it, whatever `webapp/API.md` says (iOS then ignores the first key: -1022).
- Checked by running: `node EvenKeelKit/Tools/check_vectors_js.mjs`: all 7 feature vector files match
  `features/js` (largest error 9.9e-14). `webapp/tools/test_live.py` on port 8773: 51 of 51.
- Phone push vs `webapp/server.py`: every field type, range and limit matches (session id `ek-<kind>-<8>`,
  `seq` from 1, integer `rr_ms`, explicit nulls, `pacer_bpm` 6, `ppg` at most 300 samples, header
  `X-EK-Token`). The server ignores a repeated `seq`, so the phone's exact retry is safe (`API.md` describes
  another retry style; both work against this server).
- The web Breathe screen (`#/breathe?source=live`) **starts by itself** on the phone's `"start"` push for
  `ek-breathe-...` (and `ek-sim-...`, `ek-replay-...`) sessions and its button turns to Stop. It anchors its six
  windows on the first beat minus its interval; the phone anchors on its own t0. The two verdicts are two
  scorings of the same beats and can differ by a window edge.
- The web Rhythm screen polls `/api/live/sessions` and scores `ek-rhythm-...` sessions with the learned model,
  but skips `ek-replay-...` and `ek-sim-...`. So a rhythm check done live shows there; SEND TO LAPTOP after an
  offline check does not. The phone says only "The laptop has these beats."
- The web app imports no phone log file. `session-log-v2.json` is phone-side evidence only (SHARE LOG).
- Second read-through (`gemini/reviews/ios-01.md`) applied: simulated beats count as the stream (Simulator
  pushes to `fake_relay.py` with no band and no START STREAM); the pairing sheet always closes the SDK
  transaction; sign-out no longer unpairs locally first; with no laptop address Breathe and Rhythm queue
  nothing; relay session starts at the engine's t0; a replay of a simulated session is `ek-replay-sim-...`.
- Dry-run pass (`gemini/reviews/macday-dryrun.md`): this checklist; a Debug-only Simulator door
  (`-EKSkipSignIn YES`, `-EKToken`, `-EKAddress`, `-EKSimBeats`; `SensrCalmApp.swift`, `SimulatedBeats.swift`);
  one app-side grace knob `BeatHub.graceMs` (kit defaults stay 2500); a shared `SensrCalm` scheme in
  `project.yml`; `TEST_RESULTS.txt` created; firewall texts say Private. Still nothing compiled.
- There is no "Stop and upload" button in this app: STOP always cancels (instant). There is no short debug
  duration: a Breathe or Rhythm run is 3:00 plus 2.5 s plus the settle.

## If the first build fails

The ten errors most likely on this code, most likely first. One fix each; smallest change; never Swift 6 mode.
The full P0 table in `WORK_PACKAGES.md` has the rest (signing, trust, sign-in).

| # | Error text (start of it) | Fix |
|---|---|---|
| 1 | `No such module 'SensorBioSDK'` | `rm -rf ~/ek-spm` and run A4 again (GUI: File > Packages > Reset Package Caches); the target must list SensorBioSDK under Frameworks. |
| 2 | `#error` in `fx_datatypes.h` (`FX_PLATFORM_...`) | `project.yml` sets `GCC_PREPROCESSOR_DEFINITIONS: "$(inherited) FX_PLATFORM_UNIX=1"`; check it survived, `xcodegen generate`. |
| 3 | `No such module 'EvenKeelKit'` | `project.yml`: delete the `EvenKeelKit` package and its dependency, add `- path: EvenKeelKit/Sources/EvenKeelKit` under `sources`, `xcodegen generate` (app imports are `#if canImport`; the team survives because it is in `project.yml`). Tell B: kit sources are now also compiled by the app. |
| 4 | `Value of type 'SB_SDK' has no member '$recordingState'` | Delete that two-line subscription in `BandMonitor.swift`; RecordingController already polls `activeRecording`. |
| 5 | `Switch must be exhaustive` on an `SB_...` enum (`PairDevice.swift` `message`, `statusSection`, `trailingButton`) | Add `@unknown default:` reusing the nearest branch's text (`default:` if the case is simply missing). |
| 6 | `Contextual closure type ... expects 1 argument, but 2 were used` on a `.sink` | One parameter `sample`, read `sample.0` / `sample.1`. |
| 7 | `Missing argument label`, `Extra argument` or `Incorrect argument label` on an SDK call | Read the binary's real interface: `find ~/ek-phone ~/ek-spm -name "arm64-apple-ios.swiftinterface" -path "*SensorBioSDK*"` and grep the symbol; match its labels. The binary beats `SDK_INTERFACE.md`. |
| 8 | `Call to main actor-isolated ... in a synchronous nonisolated context` | Put `@MainActor` on the calling function (every caller is UI or main-queue already), or wrap the call in `Task { @MainActor in ... }`. |
| 9 | `Cannot find 'X' in scope` / `Cannot find type 'X'` | Kit type (`BeatClock`, `SessionID`, `Wording`...): add the `#if canImport(EvenKeelKit) import EvenKeelKit #endif` header from `LinkStore.swift`. SDK type (`SB_...`, `sensorBio`): `import SensorBioSDK`. |
| 10 | `Invalid redeclaration of 'X'` | `CalmView.swift` / `PaceView.swift` got into the target (exclude them), or on Path B an example-app file is still there (delete it). |

Kit only (agent B): `Type 'Bundle' has no member 'module'` means the test target lost `resources: [.copy("Vectors")]`.
"Signing for SensrCalm requires a development team": A3 was skipped; do it, or add `DEVELOPMENT_TEAM=<id>` to
the xcodebuild line. Simulator only: the same message on C1 means the team line is missing too.

## The five-minute tests, in this order (agent A writes; the HUMAN operates the phone)

Steps H4 to H8 above are tests 1, 2, 3, 4 and 6. The full table, for the record:

| # | Test | Pass | If it fails |
|---|---|---|---|
| 1. R14/R15 | H4: sign in on mobile data (Wi-Fi off), Production, SDK key typed on the phone, user `team18-stage`. | Home appears. | 401: whole key, right environment. 464: mobile data, not venue Wi-Fi. |
| 2. R3 | H5: force-quit the official app; Home > PAIR BAND, press the band's button. | Home: Connected, battery, on wrist. | RISKS R3 steps; ask the band's owner before forgetting it anywhere. |
| 3. R1 | H6: Link > START STREAM. Settings > Live streams readout > OPEN, wait 40 s. | `bbi` about 1 event a second. | The decision point above. |
| 4. R2 | Signal: last three `bbi` tuples, unit guess, clock source, stamped beats. | Each stamped `dt` equals its `rr`. | Stamps jump or bunch: A sets `BeatHub.forceCumulative = true`, rebuilds, reinstalls. |
| 5. R4 | Signal: do `bbi` events come one by one or in clumps; how many seconds behind. | Under 1.5 s. | A sets `BeatHub.graceMs` to the delay + 1000 (`SensrCalm/Stream/BeatHub.swift`), rebuilds. Not the kit. |
| 6. R5/R6 | H7 to H8: hotspot, run_demo.ps1, Safari `/api/health`, token first then address, CHECK LAPTOP (Allow). | JSON in Safari; Link LIVE within 3 s. | -1009 Local Network permission; -1004 laptop network not Private or server down; -1001 use the hotspot; REFUSED token. |
| 7. R13 | Force-quit Even Keel with the stream on, reopen, tap STOP on the orange "Stream still running" block. | OFF at once; START STREAM works again within 20 s. | STOP is a cancel and is instant. (There is no upload button.) |
| 8. R8 (optional) | Settings > Band > TEST LIGHT, five times during a stream. | All return. | Leave the light cue off. Nothing depends on it. |

## 2:15 to 3:30. Make the stage path work on the band

There is one band and one phone. Every band session goes through the HUMAN wearer; agents never queue two.

| Agent | Package | Done when |
|---|---|---|
| A (phone, with the wearer) | P2 on the phone, then P3 step 5 | Breathe on the band with Link LIVE; the laptop's Breathe tab started by itself and draws the beats. P3 step 5's two sessions (one paced, one free) count as the first two of R9's five. |
| B | P5 to green, then the kit tests of P2 to P4 (`swift test --filter "Relay\|Breathe\|Rhythm"`) | `swift test` 0 failures. `breathRate` may be skipped after 2:30 (P5 step 5). Arousal, baseline and bursts are not used by the app: skip them if they are not green by 2:15. |
| C (Simulator) | P2 steps 3 to 5 (C2 above), then P3 steps 2 to 4 and P4 steps 2 to 4 only with a HUMAN clicking BEGIN (each run is 3 minutes; six runs take 20 minutes, so do at most `paced6` and `steady`) | FOLLOWING on `paced6`, NOTHING FLAGGED on `steady`; the fake relay shows `ek-sim-...` with `"start"`, `pacer_bpm` 6, `"stop"`. |

By **3:00**, R9: three paced and two free Breathe sessions on the wearer who will be on stage (counting P3
step 5's two), with Link on and the laptop's Breathe tab open. Write the passes per session in
`TEST_RESULTS.txt`. It is a result, not a bug: never change the threshold.

## Cut lines

`SPEC.md` section 10 has an older timetable; where they differ, this page wins.

| Time | If this is not true | Cut |
|---|---|---|
| 1:50 | XcodeGen project builds | Switch to `BUILD_ON_MAC.md` Path B. |
| 2:15 | `bbi` arrives on the phone (test 3, any stream source) | Phone shows the pacer only; laptop carries the demo with source RECORDING. Stop work on Link. |
| 2:30 | `breathRate` parity green | `XCTSkip` it; `breath_per_45s` stays null. |
| 3:00 | Link LIVE on the hotspot for 5 minutes | Phone-only demo: the phone's verdict and receipt; the laptop shows the session after SEND TO LAPTOP or not at all. |
| 3:30 | Rhythm check runs on the band | Leave RHYTHM CHECK out of the pitch (keep it in the app). |
| 4:00 | Everything above green | Stop adding. Only fixes for things seen in rehearsal. No stretch packages S1 or S2 today. Optional: a Release build (below), once. |
| 4:30 | Code freeze | Only crash and wording fixes. |
| 5:00 | No rebuilds | Keep the build on the phone. Do not rebuild after 5:00 unless it is broken. |

**Release build (optional, 4:00, agent A).** Same team and bundle id, so the Keychain sign-in and the pairing
survive the reinstall. Release has no simulated beats and no Simulator door. If it fails to build or behaves
differently, reinstall the Debug build (A6) and move on; Debug is fine on stage (simulated beats are off at
every launch).
```bash
cd ~/sensorbio/app/ios; UDID=PUT-THE-IPHONE-UDID-HERE
xcodebuild -project SensrCalm.xcodeproj -scheme SensrCalm -configuration Release \
  -destination "platform=iOS,id=$UDID" -derivedDataPath ~/ek-phone -clonedSourcePackagesDirPath ~/ek-spm \
  -allowProvisioningUpdates build 2>&1 | grep -E "error:|BUILD (SUCCEEDED|FAILED)"
xcrun devicectl device install app --device $UDID ~/ek-phone/Build/Products/Release-iphoneos/SensrCalm.app
```

## 4:00 to 5:00. Stage rehearsal (three full runs, then drills)

Runs at about 4:00, 4:20 and 4:40, drills at 4:50 (`TEST_PLAN.md` section 3). Then the band charges 5:00 to
5:35 (stream off; phone on a power bank).

**Laptop setup** is `webapp/REHEARSAL.md` sections 1 to 5 (run_demo.ps1 `-Rehearse`, Private network,
Sync, the stand-in phone, each screen, the seven pitch tabs, F11). Then section 7: Ctrl+C and start again
**without** `-Rehearse` (the stand-in must never run while the real phone streams). The token is new: the
HUMAN retypes it on the phone (Laptop link > TOKEN; the address stays unless the banner shows a new one).

**Phone setup:** hotspot on, laptop joined, Link LIVE, band on for 10 minutes, arm resting on the table,
Simulated beats Off (no SIMULATED chip anywhere), official Sensor Bio app force-quit, every other phone's
Bluetooth off, phone on a power bank, Do Not Disturb.

Run of show (a Breathe session is settle plus 3:00 plus 2.5 s, as long as the pitch):

| Pitch clock | Phone (wearer) | Laptop (operator) | Speaker |
|---|---|---|---|
| -1:10 | BREATHE > BEGIN. Settle takes 5 to 8 s; the pacer starts at about -1:00. | Breathe tab: press **Clear the log** before -1:10, then nothing. It starts by itself and its button turns to **Stop**; never press it. Press Start only if it still reads Start 5 s after the phone's pacer started. | (not on yet) |
| 0:00 | Breathes with the blue block. | Beats arrive live; windows fill. | Opening. |
| ~0:30 to 1:30 | | First window stamps land on both screens. | The receipt: what is checked, what passes. |
| ~2:03 | Verdict + receipt on the phone (FOLLOWING / NOT FOLLOWING / NOT ENOUGH SIGNAL). | Laptop verdict (its wording for not following is NOT PICKED UP). | Read the verdict as it lands, either way ("it is allowed to say no"). |
| 2:03 to 3:00 | | | What it is not (wellness, never checked on this band), the ask. |

After each run: the phone's Log has the session; `http://127.0.0.1:8770/api/live/sessions` lists the
`ek-breathe-...` session with `"stopped":true`. (`/api/live/status` moves on to a new `ek-link-...` session
at once while the stream stays on, so its `stopped` reads false: that is normal.) The two verdicts may differ
by one window: two scorings of the same beats. Allowed sentences: only those in `features/RESULTS.md` "Safe on
a slide" and the app's `Wording.swift`.

5:35: band on the wrist, START STREAM, Link LIVE, at least 10 minutes before the pitch. Nobody touches the build.

## Paste-ready prompts

Give each agent the prompt of its package from `WORK_PACKAGES.md` (P0 and P1 to agent A; P5 and the kit steps
of P2 to P4 to agent B; the app steps of P2, P3 and P4 to agent C, in that order), prefixed with this:

```
Read app/ios/SPEC/MAC_DAY.md first: the "FIRST HOUR, BLIND" list (do your own lines in it), the ownership
list at its top, and the cut lines. Then your package in app/ios/SPEC/WORK_PACKAGES.md. Answers from the phone
tests are in app/ios/TEST_RESULTS.txt. Agent B owns everything under app/ios/EvenKeelKit/; nobody else edits
it. Never edit a file another agent owns; if you must, say which line and why in your report. Anything that
needs a tap on the iPhone, the Apple ID, the SDK key, the band or the Windows laptop: ask the HUMAN.
```
