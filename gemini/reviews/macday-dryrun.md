# Mac Day Dry-Run Review (`app/ios/SPEC/MAC_DAY.md`)

**Perspective:** An AI coding agent handed a Mac, an iPhone, and a Sensor Bio wrist band at 1:00 PM today (Sunday, 6 Dec 2026) with the goal of having the iOS app running and streaming live to the Windows pitch laptop well before 5:30 PM.

**Files audited against the runbook:**
- iOS specs: `app/ios/SPEC/MAC_DAY.md`, `app/ios/SPEC/WORK_PACKAGES.md`, `app/ios/SPEC/RISKS.md`, `app/ios/SPEC/TEST_PLAN.md`, `app/ios/SPEC/SPEC.md`, `app/ios/SPEC/CONTRACTS.md`, `app/ios/SPEC/FETCH_SDK_DOCS.md`, `app/ios/BUILD_ON_MAC.md`, `.gitignore`.
- iOS project & code: `app/ios/project.yml`, `app/ios/SensrCalm/Info.plist`, `app/ios/SensrCalm/**/*.swift`, `app/ios/EvenKeelKit/Package.swift`, `app/ios/EvenKeelKit/Sources/**/*.swift`, `app/ios/EvenKeelKit/Tests/**/*`, `app/ios/Tools/fake_relay.py`, `app/ios/SPEC/sdk/{Package.swift,SDK_INTERFACE.md,ExampleApp/project.yml}`.
- Laptop side: `webapp/API.md`, `webapp/run_demo.ps1`, `webapp/REHEARSAL.md`, `webapp/server.py`, `webapp/js/screens/breathe.js`, `webapp/js/screens/breathe/live.js`, `webapp/js/screens/rhythm/checks.js`, `SUBMISSION/pitch.md`.

---

## Executive Verdict

The Swift code itself is unusually well prepared for a never-compiled project: `EvenKeelKit` has zero symbol collisions with `SensrCalm`, every app file that references kit types wraps `import EvenKeelKit` in `#if canImport(EvenKeelKit)`, all 9 test vector JSON files exist under `app/ios/EvenKeelKit/Tests/EvenKeelKitTests/Vectors/`, and `RelayPush` matches `webapp/server.py`'s wire parser.

**However, an AI coding agent cannot execute `MAC_DAY.md` as written without stalling repeatedly in the first hour and risking a live stage failure at 5:30 PM.** Five concrete defects stand out immediately:

1. **Agent C is hard-blocked at 1:15 PM by a sign-in wall in the Simulator** (`SensrCalmApp.swift` L80-84) that is never mentioned before 1:45 PM, has no `#if DEBUG` bypass, and cannot be driven via CLI because there are no XCUITests or launch arguments.
2. **`MAC_DAY.md` L125 tells the laptop operator to click Start when the phone pacer begins** — which is now **wrong and dangerous**: `webapp/js/screens/breathe.js` L490-520 auto-starts on `"event":"start"` and immediately flips that button to **Stop** (L592, L638). Obeying `MAC_DAY.md` wipes the live session on stage.
3. **Every copy path drops files the runbook assumes exist:** copying only `app/ios/` (per `MAC_DAY.md` L43 & `BUILD_ON_MAC.md` L36) leaves out `features/js/*.js` (required by Agent B in P5) and `features/RESULTS.md`; cloning via `git` drops `app/ios/SPEC/sdk/` (git-ignored at `.gitignore` L41), and `MAC_DAY.md` never mentions `FETCH_SDK_DOCS.md`.
4. **All CLI commands for Xcode signing, device discovery, iPhone install, Simulator launch, and isolated `DerivedData` are missing**, `xcodegen generate` silently erases any GUI-picked `DEVELOPMENT_TEAM`, and the paste-ready prompts assign `EvenKeelKit`'s Relay/Breathe/Rhythm files to both Agent B and Agent C.
5. **The laptop startup instruction (`MAC_DAY.md` L46) ignores `webapp/run_demo.ps1`**, invokes bare `python` instead of the venv, forgets port-8770 cleanup, and gives the opposite Windows Firewall instruction from `webapp/API.md`, `webapp/run_demo.ps1`, and `webapp/REHEARSAL.md`.

---

## 1. Step-by-Step Walk-Through of `MAC_DAY.md`

Verdict key:
- **Yes** — an AI coding agent can execute this step directly with the commands and context provided.
- **Partially** — doable only if the agent infers missing commands/paths or gets unstated human help.
- **No (Blocked)** — cannot be executed as written without changing the order, the code, or getting an unlisted human action.
- **No (Wrong / Dangerous)** — executing as written fails or breaks the demo.

### Hand-Over State (`MAC_DAY.md` L9–36)

| Check | Verdict | What actually exists on disk |
|---|---|---|
| L13–15: *"the web Rhythm screen does not read live sessions"* | **No (Stale)** | False against current `webapp/`. `webapp/js/screens/rhythm/checks.js` (imported by `rhythm.js`) polls `GET /api/live/sessions` every 20 s and scores `kind === "rhythm"` (`ek-rhythm-...`) in the browser with `rhythm_score_learned`. However, `checks.js` L4 & L71 explicitly ignores `kind === "replay"` (`ek-replay-...`) and `ek-sim-...` — so `SEND TO LAPTOP` after an offline Rhythm check will **not** appear on the web Rhythm screen, and `RhythmCheckView.swift` L255-256 carries the stale comment. |
| L24–26: *"web Breathe... anchors its six windows on the first beats that arrive after someone presses its own start, not on the phone's `'start'` push"* | **No (Stale / Dangerous)** | False against current `webapp/js/screens/breathe.js` L5–8, L463, L490–520. On `source=live`, `onLiveEvent("start")` calls `beginLive()` automatically for `AUTO = Set(["breathe", "sim", "replay", "fake"])` (L34), anchors at `firstBeat.t_ms - firstBeat.rr_ms` (L463), and changes the button label to **Stop** (L592). Phone `t0` and web `firstBeat.t_ms - firstBeat.rr_ms` can still differ by up to ~1 beat interval, not by button-press timing. |
| L15–17, L27–36: Code claims (`Info.plist`, `SimulatedBeats`, `PairDevice`, `hydrateSession`, `LinkStore`) | **Yes (Verified)** | Verified on disk: `Info.plist` L31-35 ships `NSAllowsArbitraryLoads = true` alone; `LinkStore.swift` L114 treats `BeatHub.shared.isSimulated` as streaming; `HomeView.swift` L215 enables BREATHE/RHYTHM CHECK under simulated beats; `SensrCalmApp.swift` L95 uses `if case .needsRegistration`; `SessionID.replay` produces `ek-replay-sim-...` for simulated IDs. |

### 1:00 to 1:15 — Install and Start the Slow Things (`MAC_DAY.md` L38–46)

| Row / Step | Executable as written? | Findings |
|---|---|---|
| **L42 (Person at Mac):** Check iOS version, Xcode 16.3+ / 26.x, Developer Mode on, cable in | **Partially** | Correctly marked for a person, but omits **four prerequisites** that silently stop Agent A: (1) accepting the Xcode license (`sudo xcodebuild -license accept`) and confirming `xcode-select -p` points to Xcode.app (not CommandLineTools); (2) confirming the iOS Simulator/device platform runtime is downloaded in Xcode (`xcodebuild -showsdks`, `xcrun simctl list runtimes`); (3) **Developer Mode forces an iPhone reboot** plus **Trust This Computer** passcode entry; (4) signing into an Apple ID in Xcode GUI (*Xcode > Settings > Accounts*) so automatic signing can provision. |
| **L43 (Person at Mac):** `brew install xcodegen`; copy `app/ios/` to the Mac | **No (Missing files either way)** | **Transfer trap:** If you copy only `app/ios/` (USB/AirDrop, as L43 and `BUILD_ON_MAC.md` L36 advise), Agent B loses `features/js/*.js` (required in `WORK_PACKAGES.md` P5 L352 & L378) and the team loses `features/RESULTS.md` (`MAC_DAY.md` L133). If you transfer via `git clone`, `.gitignore` L41 excludes `app/ios/SPEC/sdk/`, so every `SDK L<n>` reference in `CONTRACTS.md` and `// VERIFY:` comments breaks unless someone runs `app/ios/SPEC/FETCH_SDK_DOCS.md` (which `MAC_DAY.md` never mentions). Also assumes Homebrew is on PATH (on Apple Silicon, `/opt/homebrew/bin` may not be in a non-login shell). |
| **L44 (Agent A):** `cd app/ios && xcodegen generate && open SensrCalm.xcodeproj` | **Partially** | `open SensrCalm.xcodeproj` opens a GUI window that an AI coding agent cannot click. No CLI command is given to trigger SPM resolution (`xcodebuild -resolvePackageDependencies -project SensrCalm.xcodeproj -scheme SensrCalm`), no SDK URL/tag is stated in `MAC_DAY.md`, and `project.yml` L68 leaves `DEVELOPMENT_TEAM` commented out — so every `xcodegen generate` destroys any Team ID picked in Xcode GUI. |
| **L45 (Agent B):** `cd app/ios/EvenKeelKit && swift build && swift test 2>&1 \| tail -60` | **Yes** | The cleanest command in the runbook. Minor snag: `tail -60` truncates early failure output if multiple parity suites fail; better to pipe through `tee /tmp/kit_test.log` so Agent B can read failing case names without re-running. |
| **L46 (Laptop owner, Windows):** `python webapp\server.py --host 0.0.0.0 --live-token <long random>`, allow Public & Private, hotspot, `ipconfig` | **No (Wrong command & firewall conflict)** | Four bugs in one cell: (1) bare `python` is wrong — `webapp/API.md` L9 & L15 require `E:\sensorbio\research\venv\Scripts\python.exe` (otherwise `httpx`/numpy/pandas/lightgbm fail to load and `/api/health` reports `"sync": false`); (2) does not mention stopping the already-running server on port 8770 (`server.py` uses `SO_EXCLUSIVEADDRUSE` and exits non-zero if 8770 is busy); (3) ignores `webapp\run_demo.ps1`, which `API.md` L12, `REHEARSAL.md` L11/110, and `SUBMISSION/pitch.md` L3 mandate; (4) tells the owner to allow Python on Public networks "when Windows asks", contradicting `API.md` L48-50, `run_demo.ps1` L123-125, and `REHEARSAL.md` L24-25 (which state Python is already allowed on **Private** and blocked on **Public**, so the no-admin fix is switching the hotspot/Wi-Fi profile to **Private**). |

### 1:15 to 1:45 — First Build (A), Kit Green (B), Simulator (C) (`MAC_DAY.md` L48–75)

| Row / Step | Executable as written? | Findings |
|---|---|---|
| **L50 (Agent A):** Package P0 — build for the phone, fix errors with P0 table | **Partially** | Missing every CLI command an agent needs: finding the Team ID (`security find-identity`), listing the connected iPhone's UDID (`xcrun devicectl list devices`), building with automatic provisioning (`xcodebuild ... -destination 'platform=iOS,id=<UDID>' -allowProvisioningUpdates build`), and installing/launching (`xcrun devicectl device install app` / `launch`). Also omits the free Personal Team **3-app limit** (`BUILD_ON_MAC.md` L116), bundle-ID collision handling (`project.yml` L61 `io.hackathon.team18.sensrcalm`), and the human-only **Untrusted Developer** + **Bluetooth permission** steps on the iPhone. |
| **L51 (Agent B):** Package P5 then kit halves of P2–P4 (`swift test --filter Relay`, `Breathe`, `Rhythm`) | **No (Wrong syntax + ownership conflict)** | (1) `swift test --filter Relay, Breathe, Rhythm` (even written with backticks around only `swift test --filter Relay`, `Breathe`, `Rhythm`) is ambiguous/invalid as a single CLI command; SwiftPM takes one regex (`swift test --filter "Relay|Breathe|Rhythm"`) or three invocations. (2) Directly contradicts `MAC_DAY.md` L140 and `WORK_PACKAGES.md` L214/272/326, which assign `EvenKeelKit`'s Relay/Breathe/Rhythm source and test files to **Agent C**. (3) P5 L352/L378 tells Agent B to compare against `features/js/*.js`, which does not exist on the Mac if L43 was followed literally. |
| **L52–54 (Agent C):** Build for Simulator; run P2 steps 3–5 with `fake_relay.py` and `Settings > Simulated beats` | **No (Blocked on 4 counts)** | **(1) Sign-in wall:** `RootView` (`SensrCalmApp.swift` L80-84) shows `SignInView` until `sensorBio.session != nil`. There is **no** Settings button on `SignInView`, **no** `#if DEBUG` bypass, and **no** launch argument. Agent C cannot reach `Settings > Simulated beats` or `Link` without a human signing into the Simulator with the secret SDK key (not scheduled until 1:45 PM, and on the Mac's venue Wi-Fi which may hit HTTP 464 per `RISKS.md` R15!). **(2) No CLI Simulator commands or isolated DerivedData:** sharing `SensrCalm.xcodeproj` default DerivedData with Agent A causes Xcode build-database lock errors and SPM cache contention. **(3) No UI automation:** there are zero XCUITests; an AI agent cannot tap `Settings > Simulated beats`, type `127.0.0.1`, or read `REFUSED` on screen without a human clicking the Simulator. **(4) Typing-order race in P2 step 3:** turning on Simulated beats *before* typing `127.0.0.1` and typing the address *before* the token makes `RelayAddress.normalize("1")` succeed on keystroke 1 (`http://1:8770`, `RelayAddress.swift` L16-26), firing `seq 1 ("start")` immediately without a token and risking 5 refusals (`401`) dropping `seq 1` before `demo` is typed. |
| **L55 (1:50 fallback):** `BUILD_ON_MAC.md` Path B | **No (GUI-only + buggy instructions)** | Requires human drag-and-drop in Xcode GUI. Worse, `BUILD_ON_MAC.md` L100 says drag "every `.swift` file and folder of `app/ios/SensrCalm/` except `CalmView.swift`, `PaceView.swift` and `Stretch/`" — forgetting to exclude **`Assets.xcassets`** (a folder!) and **`Info.plist`**, causing duplicate resource build errors with `ExampleApp`'s kept `Assets.xcassets`/`Info.plist` (L99). Also ticking **"Copy items if needed"** (L101) copies every file into a separate `mobile_sensorbio_sdk_ios_binary/` folder, silently cutting Agent A off from Agents B and C's edits in `app/ios/`. |
| **L57–75 (10-row build error table)** | **Partially** | Technically solid and well-matched to the code, with two agent-usability gaps: (1) Row 7 says *"Cmd-click the symbol to open the binary's generated interface"* — GUI-only; a CLI agent should inspect the `.swiftinterface` files inside `SourcePackages/artifacts/mobile_sensorbio_sdk_ios_binary/SensorBioSDK/SensorBioSDK.xcframework/`. (2) Row 3 (`No such module 'EvenKeelKit'`) tells Agent A to edit `project.yml` and run `xcodegen generate`, which wipes GUI Team ID unless `DEVELOPMENT_TEAM` is already in `project.yml`. (Note: Row 4 `$recordingState` is accurately pre-marked with `// VERIFY` in `BandMonitor.swift` L85-90; Row 6 `.sink` is already 1-arg across all 6 streams in `BandMonitor.swift`.) |

### 1:45 to 2:15 — The Five-Minute Tests (`MAC_DAY.md` L77–90)

| Test | Executable as written? | Findings |
|---|---|---|
| **L79 (Results file):** Write every answer into `app/ios/TEST_RESULTS.txt` | **Partially (Path conflict)** | File does not exist yet; `MAC_DAY.md` L79 & L145 say `app/ios/TEST_RESULTS.txt`, while `TEST_PLAN.md` L4-5 & `BUILD_ON_MAC.md` L134 say `app/ios/SPEC/TEST_RESULTS.txt`, and `RISKS.md` L5 says `TEST_RESULTS.txt`. Agents reading the wrong path will miss the answers. |
| **L83 (1. R14/R15):** Sign in on mobile data, production, SDK key typed on phone, `team18-stage` | **No (Human-only, incomplete steps)** | Must be done by the human holding the SDK key. Missing: (1) tell the person to **turn iPhone Wi-Fi off temporarily** (iOS prefers Wi-Fi over cellular when both are on, triggering HTTP 464 on venue Wi-Fi); (2) exact screen/fields in `SignInView.swift` L162-217 (`Environment`: Production, `SDK Key` field, `User ID`: `team18-stage`, `Remember key on this phone` ON, tap **Sign in**); (3) warning that if anyone also signed into the Simulator, do **not** use `team18-stage` there (a later Simulator sign-out calls `signOut()`, unlinking the band server-side per `SettingsView.swift` L228-239). |
| **L84 (2. R3):** Force-quit official app, `Settings > Pair band`, press band button | **No (Human-only)** | Requires physical band button press and iOS app switcher force-quit. Minor UI note: `HomeView.swift` L120 shows a `PAIR BAND` button directly on Home when unpaired (no need to enter Settings first), and iOS prompts for Bluetooth permission on first launch/pair. |
| **L85 (3. R1):** `Link > START STREAM`, `Settings > Signal`, wait 40 s | **Partially (Human operates phone)** | Human must tap the `Laptop link` block on Home (`HomeView.swift` L188-190), tap `START STREAM`, go back, tap the gear icon (`Settings`), tap `Live streams readout > OPEN` (`SettingsView.swift` L164-168), and read counts to Agent A. |
| **L86 (4. R2):** Signal tuples, unit guess, clock source; if broken set `BeatHub.forceCumulative = true`, rebuild | **Partially** | Human reads Signal screen; Agent A edits `app/ios/SensrCalm/Stream/BeatHub.swift` and rebuilds/reinstalls to the iPhone (CLI install command still missing). |
| **L87 (5. R4):** Check clumping/delay; raise `BreatheRule.graceMs` and `RhythmRule.graceMs` to `delay + 1000` | **No (Hidden test-breakage trap)** | **Unstated breakage:** `BreatheEngineTests.swift` L48 (`XCTAssertEqual(rule.graceMs, 2500)`), L110-114 (exact `2499`/`2500` ms tick assertions), L31/L75 (`endMs + 3000`), and `RhythmEngineTests.swift` L30 (`endMs + 3000`) all assume default `graceMs == 2500`! Mutating the defaults in `EvenKeelKit` breaks `swift test` if `delay + 1000 > 2500`. Instead, override `rule.graceMs` in `BreatheSession.swift` L190 and `RhythmSession.swift` L182, leaving kit defaults intact. |
| **L88 (6. R5/R6):** Safari `http://<laptop>:8770/api/live/status`, then Link: address, token, `CHECK LAPTOP` (Allow) | **Partially (Order & verification trap)** | Human must open Safari, tap Link, type fields, and answer Allow. **Two traps:** (1) Stream is ALREADY running from Test 3! Typing the address *before* the token in `LinkView.swift` L171-199 immediately fires pushes without a token -> `401 REFUSED` (and risks dropping `seq 1` after 5 refusals). Type **TOKEN first**, or tap `STOP` before typing the address. (2) `CHECK LAPTOP` calls unauthenticated `GET /api/live/status` (`LinkStore.swift` L448) — it proves reachability and triggers Local Network permission, **not** token validity! |
| **L89 (7. R13):** Kill app with stream on, reopen, STOP; *"Never 'stop and upload' after 5 PM"* | **Partially (Phantom UI control)** | Human kills/reopens app and taps `STOP` on Home's `Stream still running` orange banner (`HomeView.swift` L166-184). Note: **no "Stop and upload" button exists anywhere in `SensrCalm/`** (`RecordingController.stop(upload: true)` and `canUpload` / `savingMessage` are unreferenced by any View). Warning against it is harmless, but agents looking for it in UI tests will waste time. |
| **L90 (8. R8 optional):** `Settings > Band > TEST LIGHT`, 5x during stream | **No (Human-only)** | Human must tap phone and visually confirm the physical band's blue LED lights up 5 times while reading SNR on Signal. |

### 2:15 to 3:30 — Make the Stage Path Work on the Band (`MAC_DAY.md` L92–101)

| Row / Step | Executable as written? | Findings |
|---|---|---|
| **L96 (Agent A):** P2 on phone, then P3 step 5 (Breathe on band + Link LIVE + laptop Breathe drawing beats) | **Partially** | Depends on human wearing band & running full 3-min Breathe sessions (P3 step 5 requires 1 paced + 1 free = ~6.5 min, plus P3 step 6 AirDrop of `session-log-v2.json` to the Mac). Does not mention verifying that Tab 2 (`#/breathe?source=live&rate=6`) **auto-starts** on `"event":"start"` without clicking Start. |
| **L97 (Agent B):** P5 to green, then P4 kit tests | **Partially (Ownership conflict)** | Same file-ownership collision with Agent C (`MAC_DAY.md` L140 + `WORK_PACKAGES.md` L326) and missing `features/js/*.js` if only `app/ios/` was copied. Skip cut lines (2:15 for arousal/baseline/bursts, 2:30 for `breathRate`) are clear and executable. |
| **L98 (Agent C, Simulator):** P3 steps 2–4, then P4 steps 2–4 | **No (Blocked + wall-clock mismatch)** | Still blocked by Simulator sign-in + manual Simulator clicking. Moreover, **there is no 30 s debug duration** (`BreatheRule.durationS` = 180 s, `RhythmRule.durationS` = 180 s). Running P3 steps 2–3 (`paced6`, `free`, `dropouts`) + P4 steps 2–4 (`steady`, `irregular`, plus stopping `fake_relay.py` mid-check for `SEND TO LAPTOP`) requires **6 full 3-minute real-time sessions (~19–22 minutes of pure waiting)**, directly contradicting `WORK_PACKAGES.md` L256 (*"Acceptance (2 minutes, simulated beats). BEGIN to verdict takes 3:03"*) and L311 (*"a 30 s debug duration if the build has one"*). Also note: in P4 step 4, restarting `fake_relay.py` before tapping `SEND TO LAPTOP` causes `LinkStore.sendLoop()` to drain queued `ek-sim-...` payloads concurrently with `replay()` sending `ek-replay-sim-...-r1` over the same 1-connection `URLSession`. |
| **L100–101 (By 3:00, R9):** 3 paced + 2 free Breathe sessions on stage wearer with Link on and laptop recording | **No (Human-only + single-band bottleneck)** | 100% human wearer + laptop operator. Five 3-minute sessions = **16+ minutes of continuous band time** (plus 10 min pre-wear per `RISKS.md` R9) squeezed into the same 2:15–3:00 window where Agent A needs the **same single band and phone** for P2 and P3! |

### Cut Lines (`MAC_DAY.md` L103–113)

| Cut Line | Executable as written? | Findings |
|---|---|---|
| **1:50 / 2:15 / 2:30 / 3:00 / 3:30** | **Partially** | Clear go/no-go criteria, except 1:50 Path B has the bugs above, and timestamps drift from `SPEC.md` L310–322 (which sets Cut line 1 at 2:00, Cut line 2 at 3:00, Cut line 3 at 4:00). |
| **4:00 (No stretch today)** | **Disagrees with `SPEC.md`** | `MAC_DAY.md` L112 categorically bans S1 and S2 today (*"No stretch packages S1 or S2 today"*); `SPEC.md` L319 says *"4:00 Cut line 3... Only now may anyone open `Stretch/`"* and sets code freeze at 4:30. |
| **5:00 ("Release-style build on the phone")** | **No (Missing instructions)** | Never explains how to produce a Release build (either Xcode GUI *Product > Scheme > Edit Scheme > Run > Build Configuration = Release* or CLI `xcodebuild -configuration Release`), nor warns that installing a Release build **removes `SimulatedBeats`** (`#if DEBUG` in `SimulatedBeats.swift` L1 & `SettingsView.swift` L205) — which is great for stage safety — and must keep the exact same `PRODUCT_BUNDLE_IDENTIFIER` so Keychain sign-in and band pairing survive! |

### 4:00 to 5:15 — Stage Rehearsal & Run of Show (`MAC_DAY.md` L115–136)

| Step | Executable as written? | Findings |
|---|---|---|
| **L117–119 (Setup)** | **No (Incomplete & conflicts with laptop docs)** | Repeats `--host 0.0.0.0 --live-token` instead of `webapp\run_demo.ps1`. Omits mandatory laptop prep from `REHEARSAL.md` & `SUBMISSION/pitch.md`: (1) Private network check; (2) pre-show `Sync band` + reload Tab 1 (`REHEARSAL.md` L32–45); (3) **Clear the log** on Breathe (`REHEARSAL.md` L83); (4) opening all 7 pitch tabs in order while in front and pressing **F11** (`SUBMISSION/pitch.md` L7–19); (5) restarting without `-Rehearse` and **reopening every pitch tab by retyping its URL, not F5** (`REHEARSAL.md` L107–116). |
| **L125 (`-1:00` Run of Show)** | **No (Actively Dangerous!)** | Tells laptop operator: *"Breathe screen, source 'Band live', **press start** the moment the phone's pacer starts."* In `webapp/js/screens/breathe.js` L490–520, L592 & L638, Tab 2 auto-starts on `"event":"start"` and turns that button into **Stop** — clicking it calls `stop()` (`restart()`), erasing the live session on stage! Also, tapping BEGIN at `-1:00` ignores the 5–8 s Settle phase (`TEST_PLAN.md` L109-110 starts BEGIN at **T-1:10** so pacer starts at T-1:00 and verdict lands at ~2:03 instead of ~2:11). |
| **L131–133 (Post-run check)** | **No (Wrong check & missing file)** | Claims `GET /api/live/status` shows `stopped: true` after a Breathe run. **False when the band stream stays on:** `BreatheSession.finish()` calls `LinkStore.shared.end()` (`BreatheSession.swift` L244), which sends `"stop"` on `ek-breathe-...` and **immediately opens a new `ek-link-...` session** (`LinkStore.swift` L123-125). One second later, `server.py` L613–625 sets `self.current` to `ek-link-...`, so `/api/live/status` reports `stopped: false`! Check `GET /api/live/sessions` instead. Also L133 cites `features/RESULTS.md`, absent on the Mac under L43's copy rule. |
| **L135–136 (5:15 charge / 5:30 hands off)** | **No (Human + schedule clash)** | Human-only, and clashes with `TEST_PLAN.md` L101 (*"By 5:15 PM: Band above 60%, snug, on the wrist for 10 minutes already"*) and L95/L137 (rehearsals at 4:30 and 5:00 + drills at 4:30 collide with charging the band 4:30–5:10). |

### Paste-Ready Prompts (`MAC_DAY.md` L138–147)

| Step | Executable as written? | Findings |
|---|---|---|
| **L140–147** | **No (File-ownership collision)** | Assigns P0+P1 to A, **P5 to B**, and **P2+P3+P4 to C** — contradicting L51 & L97 (*"Agent B: P5 then the kit halves of P2 to P4"*). Worse, the P2, P3, and P4 prompts in `WORK_PACKAGES.md` L214, L272, L326 all tell Agent C *"You own ... EvenKeelKit/Sources/EvenKeelKit/{Relay,Breathe,Rhythm}/*.swift and their tests"*. Running Agent B per L51/L97 and Agent C per L140 guarantees simultaneous edits to the same kit files, violating L146 (*"Never edit a file another agent owns"*). Also L145 says `app/ios/TEST_RESULTS.txt`, disagreeing with `TEST_PLAN.md` L4-5 & `BUILD_ON_MAC.md` L134. |

---

## 2. Commands Missing, Wrong, or Assuming Unstated Things

| Area | What `MAC_DAY.md` says (or omits) | What is missing, wrong, or unstated |
|---|---|---|
| **Tool & iOS version checks** | "iPhone Settings > General > About: iOS version. Xcode must know it (iOS 26.x needs Xcode 26.x; Xcode 16.3+ in any case)." (L42) | No commands to verify the Mac setup: `xcode-select -p`, `xcodebuild -version`, `sudo xcodebuild -license accept`, `xcrun devicectl list devices` (shows exact iOS version + pairing/Developer Mode status), `xcrun simctl list devices available`, `swift --version`, `which xcodegen` (on Apple Silicon check `export PATH="/opt/homebrew/bin:$PATH"`). |
| **SDK package URL & tag** | Omitted completely from `MAC_DAY.md`; L44 just says `xcodegen generate`. | Actual URL in `project.yml` L16 is `https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary.git` with `exactVersion: 7.0.0` (git tag **`v7.0.0`**, commit `b0be4f8e1ed4a7048bd75d436df1c466f4f27942` per `FETCH_SDK_DOCS.md` L6; downloads two binary zips `SensorBioSDK.xcframework.zip` + `PSP.xcframework.zip` from GitHub Releases per `SPEC/sdk/Package.swift` L41–66). An agent needs this URL/tag for `FETCH_SDK_DOCS.md`, Path B, or troubleshooting SPM cache errors. |
| **Signing & Team ID** | `MAC_DAY.md` never mentions `DEVELOPMENT_TEAM`, Apple ID login, bundle ID conflicts, or the free-team 3-app cap. | `project.yml` L68 has `# DEVELOPMENT_TEAM: ABCDE12345` commented out and `PRODUCT_BUNDLE_IDENTIFIER: io.hackathon.team18.sensrcalm` (L61). Every `xcodegen generate` resets GUI signing unless `DEVELOPMENT_TEAM` is uncommented in `project.yml`. Agent cannot log into an Apple ID (human must do *Xcode > Settings > Accounts > +* once), but can inspect existing identities with `security find-identity -v -p codesigning` and extract the 10-char Team ID (OU) from the certificate, or read `defaults read com.apple.dt.Xcode IDEProvisioningTeams`. |
| **Device trust & Developer Mode** | L42 says only *"Developer Mode on. Cable in."* | Omits: (1) Developer Mode requires an **iPhone reboot**; (2) plugging in requires unlocking iPhone + tapping **Trust** + entering passcode; (3) free Personal Team first install fails launch with **"Untrusted Developer"** until *Settings > General > VPN & Device Management > Trust* (`BUILD_ON_MAC.md` L114-115); (4) first launch prompts for **Bluetooth** permission; (5) free teams cap at **3 signed apps** on one iPhone (`BUILD_ON_MAC.md` L116). |
| **CLI iPhone build & install (Agent A)** | Only `open SensrCalm.xcodeproj` (L44) and "Build for the phone" (L50). | Missing entirely: `xcodebuild -resolvePackageDependencies -project SensrCalm.xcodeproj -scheme SensrCalm`, then `xcodebuild -project SensrCalm.xcodeproj -scheme SensrCalm -destination "platform=iOS,id=<UDID>" -derivedDataPath /tmp/ek-phone -allowProvisioningUpdates build`, then `xcrun devicectl device install app --device <UDID> /tmp/ek-phone/Build/Products/Debug-iphoneos/SensrCalm.app` and `xcrun devicectl device process launch --device <UDID> <BUNDLE_ID>`. |
| **CLI Simulator build & run (Agent C)** | "build for the Simulator" (L52). | Missing entirely, AND needs its own `-derivedDataPath` + `-clonedSourcePackagesDirPath` so Agent C does not collide with Agent A's build DB: find an available Simulator UDID (`xcrun simctl list devices available | grep iPhone`), then `xcodebuild -project SensrCalm.xcodeproj -scheme SensrCalm -destination "platform=iOS Simulator,id=<SIM_UDID>" -derivedDataPath /tmp/ek-sim -clonedSourcePackagesDirPath /tmp/ek-spm CODE_SIGNING_ALLOWED=NO build`, then `xcrun simctl boot <SIM_UDID>`, `open -a Simulator`, `xcrun simctl install booted /tmp/ek-sim/Build/Products/Debug-iphonesimulator/SensrCalm.app`, `xcrun simctl launch booted <BUNDLE_ID>`. |
| **Where the SDK key is entered** | L83 says only *"SDK key typed on the phone"*. | Never tells the operator/agent **where**: on first launch, `RootView` (`SensrCalmApp.swift` L80-84) opens `SignInView` (`SignInView.swift` L146-230) directly — pick **Production** under *Environment*, paste the team's SDK key into the `SDK Key` field (tap the eye icon to verify), enter `team18-stage` in *User ID*, leave *Remember key on this phone (Keychain)* ON, tap **Sign in**. Turn iPhone Wi-Fi off first so iOS actually uses mobile data. |
| **`swift test --filter` syntax** | L51 writes `` `swift test --filter Relay`, `Breathe`, `Rhythm` ``. | Passing comma-separated names to `--filter` fails in SwiftPM. Must run `swift test --filter "Relay|Breathe|Rhythm"` or three separate `swift test --filter <Name>` commands. |
| **Inspecting SDK binary interface** | L70 says *"Cmd-click the symbol to open the binary's generated interface"*. | GUI-only. A CLI agent can search `find ~/Library/Developer/Xcode/DerivedData /tmp/ek-phone -name "SensorBioSDK.swiftinterface"` and read the generated `.swiftinterface` directly. |
| **Release build at 5:00 PM** | L113 says *"Release-style build on the phone"*. | Never gives the command (`-configuration Release` in `xcodebuild`, or Xcode *Edit Scheme > Run > Release*), nor confirms that Release strips `#if DEBUG` (`SimulatedBeats`) while keeping the same bundle ID so Keychain session and band pairing stay intact. |
| **Laptop server startup (Windows)** | L46: `python webapp\server.py --host 0.0.0.0 --live-token <long random>` | Wrong interpreter (needs `E:\sensorbio\research\venv\Scripts\python.exe`), skips stopping an existing server on port 8770, and ignores `powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1` (`webapp/run_demo.ps1` L17, `API.md` L12, `REHEARSAL.md` L110). |
| **Laptop firewall (Windows)** | L46: *"Allow Python on Public and Private networks."* | Assumes a Windows Firewall popup will appear (it will not if a rule already exists, and `New-NetFirewallRule` needs Admin). Per `run_demo.ps1` L121-126 & `API.md` L48-50, Python is already allowed on **Private** and blocked on **Public** — the actual command/step is marking the hotspot/Wi-Fi **Private** in Windows *Settings > Network and Internet*. |

---

## 3. Files a Step Names That Do Not Exist (or Disappear on Copy)

| File / Path Named | Where Named | Status on Disk / Under Copy Rules |
|---|---|---|
| `app/ios/TEST_RESULTS.txt` | `MAC_DAY.md` L79, L145 | **Does not exist** (needs to be created at 1:45 PM, and path conflicts with `app/ios/SPEC/TEST_RESULTS.txt` below). |
| `app/ios/SPEC/TEST_RESULTS.txt` | `TEST_PLAN.md` L4-5, `BUILD_ON_MAC.md` L134 | **Does not exist** (conflicting path for the same log file). |
| `app/ios/SensrCalm/Stretch/**` (`TwoSensor/{CameraPulse,TwoSensorView}.swift`, `Perfusion/{PerfusionMeter,PerfusionView}.swift`) | `project.yml` L50, `SPEC.md` L250-273, `WORK_PACKAGES.md` L391, L412, L431, `BUILD_ON_MAC.md` L19, L101 | **Does not exist** on disk (expected because stretch is unbuilt, but `BUILD_ON_MAC.md` L101 tells Path B users to exclude a folder that is not there, and `project.yml` L50 excludes a non-existent glob — benign in XcodeGen, confusing when checking exclusions). |
| `app/ios/SPEC/sdk/**` (`SDK_INTERFACE.md`, `README.md`, `Package.swift`, `ExampleApp/`) | `BUILD_ON_MAC.md` L4, L11, L181; `WORK_PACKAGES.md` L16; `RISKS.md` L4; `CONTRACTS.md` L6; all `// VERIFY:` comments | **Exists locally on Windows, but vanishes if the Mac pulls via `git`!** `.gitignore` L41 ignores `app/ios/SPEC/sdk/`. Must run `app/ios/SPEC/FETCH_SDK_DOCS.md` L30-38 on the Mac if using git. `MAC_DAY.md` never mentions `FETCH_SDK_DOCS.md`. |
| `features/js/{_num,_sig,pacer,breath,rhythm,arousal,baseline,bursts}.js` | `WORK_PACKAGES.md` P5 L352 & L378; `SPEC.md` L205 | **Exists in repo root, but vanishes on the Mac if you copy only `app/ios/`** per `MAC_DAY.md` L43 & `BUILD_ON_MAC.md` L36 (*"Copy the whole `app/ios/` folder... Nothing else from the repository is needed."*). |
| `features/RESULTS.md` | `MAC_DAY.md` L133; `SPEC.md` L25; `BUILD_ON_MAC.md` L188; `RISKS.md` L17, L35 | **Exists in repo root, but vanishes on the Mac if you copy only `app/ios/`**. |
| `ROADMAP.md`, `webapp/server.py`, `webapp/js/screens/breathe.js` | `RISKS.md` R12 (L20) & L36; `WORK_PACKAGES.md` L268 | **Exist in repo root, but vanish on the Mac if you copy only `app/ios/`**. |
| `webapp/js/screens/breathe.js` function `onPush` | `WORK_PACKAGES.md` L268 | **Does not exist in current `breathe.js`** — refactored into `createLive` (`webapp/js/screens/breathe/live.js`) + `onLiveBeats` / `onLiveEvent` (`breathe.js` L467, L512). |
| `webapp/REHEARSAL.md` L64: `tools\x0cake_phone.py` | `webapp/REHEARSAL.md` L64 | **Corrupted path typo** — contains a literal form-feed character (`\f`, ASCII 0x0C) instead of `\f` in `tools\fake_phone.py`, rendering as `tools` + control char + `ake_phone.py`. |

---

## 4. Places Two Documents Disagree

| # | Topic | Document A says | Document B / Actual Code says | Impact |
|---|---|---|---|---|
| 1 | **Web Breathe auto-start & button press** | `MAC_DAY.md` L24–26, L125 & `WORK_PACKAGES.md` L268: web does NOT auto-start on `"start"`, operator must *"press start the moment the phone's pacer starts"*. | `webapp/js/screens/breathe.js` L5–8, L490–520, L592, L638; `REHEARSAL.md` L50–51; `SUBMISSION/pitch.md` L28–29: Tab 2 **auto-starts** on `"event":"start"` and changes the button to **Stop**. *"Press Start only if it still reads Start after 5 seconds."* | **Critical (Stage killer):** following `MAC_DAY.md` cancels the live session on stage. |
| 2 | **Web Rhythm screen & live sessions** | `MAC_DAY.md` L13–15, `WORK_PACKAGES.md` L307–309, `RhythmCheckView.swift` L255–256: web Rhythm does **not** read live sessions; only scores `state.json`. | `SPEC.md` L85, L245–246 & actual `webapp/js/screens/rhythm/checks.js` L1–122: web Rhythm **does** poll `/api/live/sessions` and scores `kind === "rhythm"` (`ek-rhythm-...`) with the learned model — but **ignores** `ek-replay-...` and `ek-sim-...` (L4, L71). | Operator/agents get contradictory facts; `SEND TO LAPTOP` replay after an offline Rhythm check will not show up on the web Rhythm screen. |
| 3 | **Laptop startup command & token** | `MAC_DAY.md` L46 & L117: `python webapp\server.py --host 0.0.0.0 --live-token <long random>`. | `webapp/API.md` L9–15, `webapp/run_demo.ps1` L25/55–59/83–85, `REHEARSAL.md` L11/110, `SUBMISSION/pitch.md` L3: use `powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1` (runs venv Python, checks port 8770 & firewall, generates an easy-to-type 8-char `EK_LIVE_TOKEN`). | Bare `python` breaks sync; manually typing a "long random" token on the phone wastes time and causes typos. |
| 4 | **Windows Firewall rule** | `MAC_DAY.md` L46, `WORK_PACKAGES.md` L205, `RISKS.md` R6 (L14), `SPEC.md` L178, `LinkView.swift` L233, `LinkStore.swift` L515: *"allow Python on **Public** networks"*. | `webapp/API.md` L48–50 & L197, `webapp/run_demo.ps1` L75 & L123–125, `REHEARSAL.md` L24–25 & L92–93: firewall already allows Python on **Private** and blocks **Public**; fix is marking the Wi-Fi/hotspot **Private** in Windows Settings (no Admin required). | Wrong troubleshooting path on a locked-down or non-admin Windows prompt. |
| 5 | **Hotspot vs venue Wi-Fi plan** | `MAC_DAY.md` L46/117 & `RISKS.md` R7 (L15): *"Use the phone hotspot as the only plan."* | `webapp/REHEARSAL.md` L3, L29–30, L92: defaults to **venue Wi-Fi** and treats hotspot only as section 6 fallback. | Laptop owner and Mac team set up two different networks at 5:15 PM unless aligned. |
| 6 | **`Info.plist` ATS key** | `webapp/API.md` L184: set `NSAppTransportSecurity` → `NSAllowsLocalNetworking = YES`. | `MAC_DAY.md` L15–16, `SPEC.md` L165–169, `WORK_PACKAGES.md` L94–95 & L204, `SensrCalm/Info.plist` L31–35: ship `NSAllowsArbitraryLoads = true` **alone**; adding `NSAllowsLocalNetworking` causes iOS to ignore `NSAllowsArbitraryLoads` and fail with `-1022`. | Following `API.md` breaks plain HTTP pushes to numeric IPs. |
| 7 | **`TEST_RESULTS.txt` path** | `MAC_DAY.md` L79 & L145: `app/ios/TEST_RESULTS.txt`. | `TEST_PLAN.md` L4–5 & `BUILD_ON_MAC.md` L134: `app/ios/SPEC/TEST_RESULTS.txt`. (`RISKS.md` L5: `TEST_RESULTS.txt`.) | Agents A, B, and C write/read two different paths. |
| 8 | **Agent B vs Agent C ownership of kit P2–P4** | `MAC_DAY.md` L51 & L97: Agent B owns P5 **plus the kit halves of P2, P3, and P4** (`Relay`, `Breathe`, `Rhythm`). | `MAC_DAY.md` L140 & `WORK_PACKAGES.md` L214, L272, L326: Agent B gets only P5; **Agent C** owns `EvenKeelKit/.../{Relay,Breathe,Rhythm}/*.swift` and their tests. | Two agents edit the same files concurrently. |
| 9 | **Copying `app/ios/` only vs full repo** | `MAC_DAY.md` L43 & `BUILD_ON_MAC.md` L36: *"Copy the whole `app/ios/` folder... Nothing else from the repository is needed."* | `WORK_PACKAGES.md` P5 L352 & L378 requires `features/js/*.js`; `MAC_DAY.md` L133 requires `features/RESULTS.md`; `RISKS.md` R12 requires `webapp/server.py` & `breathe.js`. | Agent B has no JS reference to debug Swift parity failures. |
| 10 | **Pitch cue clock (`-1:00` vs `T-1:10`)** | `MAC_DAY.md` L125 & `SUBMISSION/pitch.md` L27–29: tap `BEGIN` at `-1:00`. | `TEST_PLAN.md` L109–110: tap `BEGIN` at **`T-1:10`** so Settle (5 beats in 8 s) finishes and the pacer starts at `T-1:00` (landing verdict at `T+2:03` instead of `~T+2:10`). | Starting `BEGIN` at `-1:00` slips the verdict into the 2:15 Tab 5 transition in `SUBMISSION/pitch.md` L42–43. |
| 11 | **Cut lines, stretch, and rehearsal times** | `MAC_DAY.md` L112 & L115: no stretch today at 4:00; 3 rehearsals from 4:00–5:15; charge band 4:30–5:10 / 5:15. | `SPEC.md` L319–320: 4:00 is when you *may open `Stretch/`*, code freeze at 4:30. `TEST_PLAN.md` L95, L101, L137: rehearsals at **3:30, 4:30, 5:00**, drills at **4:30**, band **already on wrist for 10 min by 5:15**. | Band cannot simultaneously charge 4:30–5:10 and run the 4:30 drills + 4:30/5:00 rehearsals + 5:05–5:15 pre-wear! |
| 12 | **Post-run `/api/live/status` `stopped` check** | `MAC_DAY.md` L131: after a Breathe run, `GET /api/live/status` shows `stopped: true`. | `BreatheSession.swift` L244 + `LinkStore.swift` L123–125 + `server.py` L613–625: `end()` immediately opens a new `ek-link-...` session, replacing `self.current` with `stopped: false`. | Rehearsal operators think the stop push failed when it actually succeeded. |
| 13 | **"Stop and upload" UI button** | `MAC_DAY.md` L89, `WORK_PACKAGES.md` L132, `RISKS.md` R13, `BUILD_ON_MAC.md` L142, `SPEC.md` L120–122: describe / warn against *"Stop and upload"*. | Actual Swift UI (`HomeView.swift`, `LinkView.swift`, `SettingsView.swift`): **no UI control calls `stop(upload: true)`** (`RecordingController.canUpload` & `savingMessage` are unused in Views). | Minor confusion during P1 step 6 / Test 7. |
| 14 | **P3 & P4 test duration** | `WORK_PACKAGES.md` L256 (*"Acceptance (2 minutes, simulated beats). BEGIN to verdict takes 3:03"*); L311 (*"with a 30 s debug duration if the build has one"*). | `BreatheEngine.swift` & `RhythmEngine.swift`: both are hardcoded to **180 s** (+ 2.5 s grace + ~5–8 s settle). No 30 s debug switch exists. | Simulator QA takes ~20 min instead of ~4 min. |
| 15 | **Safari reachability URL** | `MAC_DAY.md` L88 & `RISKS.md` R6 (L14): `http://<laptop>:8770/api/live/status`. | `run_demo.ps1` L116, `REHEARSAL.md` L18, `API.md` L198: `http://<laptop>:8770/api/health`. | `/api/health` returns `ok:true` even on an **un-restarted old server** without live routes; `/api/live/status` is the stricter check. |
| 16 | **Relay `seq` start & retry semantics** | `webapp/API.md` L88 & L189–190: `seq` starts at `0`, increments on every retry, folds failed beats into next push. | `CONTRACTS.md` 1.1 & 1.3 & `RelayBatcher.swift`: `seq` starts at `1`, exact-byte retry with the **same `seq`**. | Safe at runtime (`server.py` L541 accepts `seq >= 0` and deduplicates repeated `seq`), but reading `API.md` L189 could tempt an agent to break `RelayBatcher` tests. |
| 17 | **Pacer `min_pass` in `API.md`** | `webapp/API.md` L175: `pacer_session(windows, paced_bpm, 30, 3)` (`min_pass = 3`). | `SPEC.md` L204, `BreatheEngine.swift` (`BreatheRule.minPass = 4`), `breathe.js` L44 (`state.thresholds.pacer_min_pass = 4`): **4 of 6**. | Stale doc note in `API.md`; both phone and web code agree on `4`. |
| 18 | **Breathe "not following" verdict wording** | Phone `Wording.swift` & `MAC_DAY.md` L98: `NOT FOLLOWING`. | Web `breathe.js` L36 & `REHEARSAL.md` L54: `NOT PICKED UP`. | Presenter should expect the two screens to show different wording for a non-passing run. |
| 19 | **S1 `NSCameraUsageDescription` & `#if EK_STRETCH` entry points** | `WORK_PACKAGES.md` L412–414 tells S1 agent to ask Agent A to add `NSCameraUsageDescription`; `SPEC.md` L252–253 says Home shows stretch entries `#if EK_STRETCH`. | `SensrCalm/Info.plist` L36–37 **already ships `NSCameraUsageDescription`**; `HomeView.swift` has **no** `#if EK_STRETCH` navigation entries (only `SettingsView.swift` L21–24, L105–114 has toggles). | Only matters if stretch is opened (already cut in `MAC_DAY.md` L112). |
| 20 | **Minor contract/code mismatches** | `CONTRACTS.md` L151 mentions `"Save last 3 minutes"` (`kind: "link"` log entry); L119–120 example shows `1796580000000` as `22:00:00Z`; `TEST_PLAN.md` U-M10 bans `"diagnos"` substring. | No "Save last 3 minutes" button exists; `1796580000000` is `18:00:00Z` (`BreatheEngineTests.swift` L229); `Wording.Rhythm.candidateBody` contains `"It is not a diagnosis."` (explicitly exempted in `WordingTests.swift`); `SessionLog.swift` L109 hardcodes SDK `"7.0.0"` while `SettingsView.swift` L177 reads `SB_SDK.version`. | Benign if known; worth noting so agents don't file false bugs. |

---

## 5. Steps That Need a Human and Are NOT Marked as Such

`MAC_DAY.md` explicitly assigns only L42–43 ("Person at the Mac"), L46 ("Laptop owner"), and L77 ("agent A with the wearer") to humans. Every item below is assigned to an **agent** (or unmarked) even though an AI coding agent **cannot** perform it:

1. **Xcode Apple ID login & Signing Team approval** (L50, Agent A): Adding an Apple ID in *Xcode > Settings > Accounts* requires interactive credentials and Apple 2FA.
2. **iPhone Trust This Computer, Developer Mode reboot, Untrusted Developer trust, and Bluetooth prompt** (L42/L50, Agent A): All require physical touches and passcode entry on the iPhone.
3. **Path B Xcode GUI project surgery** (L55, Agent A): Deleting 24 files and dragging folders into `ExampleApp.xcodeproj` in `BUILD_ON_MAC.md` L97–107 is GUI-only.
4. **Signing into the iOS Simulator for Agent C** (L52–54, Agent C): `SensrCalmApp.swift` L80–84 blocks `HomeView` (and `Settings > Simulated beats`) behind `SignInView`. Entering the secret SDK key (`WORK_PACKAGES.md` L20 forbids giving it to agents) requires a human to type/paste it into the Simulator — and if the Mac is on venue Wi-Fi, switching the Mac to a phone hotspot to bypass HTTP 464.
5. **Driving the Simulator UI for all of P2, P3, and P4** (L52–54 & L98, Agent C): There are no XCUITests or launch arguments. Clicking `Settings > Simulated beats`, switching modes (`paced6`, `free`, `dropouts`, `steady`, `irregular`), typing `127.0.0.1` + `demo`, tapping `BEGIN`, reading verdict banners, and tapping `SEND TO LAPTOP` all require a human at the Simulator window (for ~20+ minutes across 6 sessions!).
6. **Operating the iPhone during Tests 1–8 and P2/P3 phone steps** (L83–90 & L96, Agent A): Typing SDK key, turning Wi-Fi off for mobile data, force-quitting the official Sensor Bio app, pressing the physical band button, opening Safari, tapping Allow on the Local Network prompt, killing/reopening the app, watching the band LED, and AirDropping `session-log-v2.json` to the Mac.
7. **Running the 5 R9 sessions on the stage wearer** (L100–101, unmarked): 15+ minutes of a real person wearing the band, sitting still, pacing breathing for 3 runs, and breathing freely for 2 runs.
8. **Switching Windows network profile to Private** (L46/L117, Laptop owner): Requires clicking *Settings > Network and Internet > Wi-Fi/Hotspot > Private network* (or approving a UAC prompt for `New-NetFirewallRule`).
9. **Checking the iPhone's Personal Hotspot keep-alive & carrier plan** (L46/L117): Confirming the phone's SIM plan actually permits Personal Hotspot, enabling *Maximize Compatibility*, and keeping the Hotspot settings screen open until the laptop joins (`SPEC.md` L175–181).
10. **Switching Xcode to Release configuration at 5:00 PM** (L113, unmarked) and **charging the band + keeping it on the wearer's wrist** (L135–136, unmarked).

---

## 6. Order Problems (Steps That Depend on a Later Step or Fail From Ordering)

1. **Agent C needs Sign-In at 1:15 PM, before Sign-In is scheduled at 1:45 PM (and without exposing the key to agents).**
   `MAC_DAY.md` L52–54 tells Agent C to run P2 steps 3–5 in the Simulator at 1:15 PM, but `SignInView` blocks all access to `Settings` and `Link` until authenticated, and `MAC_DAY.md` does not schedule SDK sign-in until 1:45 PM (L83) — and only on the iPhone, never on the Simulator.
2. **P2 step 3 & Test 6 type the Laptop Address while the stream is already on — and *before* typing the Token.**
   In `WORK_PACKAGES.md` L181 (*"Settings > Simulated beats on; Link: address `127.0.0.1`, token `demo`"*) and `MAC_DAY.md` L85→L88 (START STREAM in Test 3, then Link address → token in Test 6), `LinkStore` reacts on **every keystroke** of `addressText` (`LinkView.swift` L171-172, `LinkStore.swift` L38-45, L238-254). Typing `"1"` normalizes to `http://1:8770`, opens a session, and begins firing failing requests; finishing `127.0.0.1` immediately sends `seq 1 ("start")` with an **empty token**, getting HTTP `401 REFUSED` (and dropping `seq 1` after 5 refusals / 15 s) before the user types the token. **Fix:** Always enter `TOKEN` *before* `LAPTOP ADDRESS`, or enter both *before* turning on Simulated beats / `START STREAM`.
3. **Turning on Phone Hotspot at 1:00 PM (L46) clashes with Sign-In on mobile data / venue Wi-Fi download (L44, L83).**
   At 1:00 PM, the Mac needs fast Wi-Fi for the 200 MB SDK download + XcodeGen, while L46 tells the laptop owner to turn on the **phone's hotspot** and join it immediately — draining the phone's battery for 4.5 hours (`RISKS.md` R17) and consuming mobile data if the laptop downloads anything. Even worse, turning Wi-Fi off on the iPhone to force mobile data for Test 1 (L83) can interrupt an active Personal Hotspot! Run Test 1 (sign-in on mobile data) **before** turning on Personal Hotspot for Test 6 (L88).
4. **`xcodegen generate` after GUI Team selection wipes `DEVELOPMENT_TEAM`.**
   `MAC_DAY.md` L44 runs `xcodegen generate` before signing is configured, and Row 3 (L66) / `BUILD_ON_MAC.md` L81 run `xcodegen generate` again if `EvenKeelKit` fails to resolve — erasing any Team ID chosen in Xcode GUI unless `DEVELOPMENT_TEAM` is written into `project.yml` L68 first.
5. **Agent A and Agent C building `SensrCalm.xcodeproj` concurrently without separate `-derivedDataPath`.**
   L50 (Agent A builds for iPhone) and L52 (Agent C builds for Simulator) share the same project and default `~/Library/Developer/Xcode/DerivedData`, causing `database is locked` failures or clobbered SPM builds if Agent A re-runs `xcodegen generate`.
6. **Raising `BreatheRule.graceMs` / `RhythmRule.graceMs` at 2:00 PM (Test 5, L87) breaks Agent B's `swift test` (running 1:15–3:30).**
   If Test 5 measures BLE delay > 2 s and Agent A raises the kit's default `graceMs`, `BreatheEngineTests.swift` L31, L48, L75, L110–114 and `RhythmEngineTests.swift` L30 all immediately fail.
7. **R9 (5 full Breathe sessions by 3:00 PM, L100) + P2/P3 on-phone work (2:15–3:30, L96) compete for the single band and phone.**
   Five Breathe sessions + 10 min pre-wear take ~26 minutes alone; scheduling them "by 3:00" inside a 45-minute window that also holds P2 phone Link testing, P3 step 5 (2 more Breathe sessions!), and P3 step 6 AirDrop leaves zero slack. (Combined: P3 step 5's 1 paced + 1 free session *should count as the first 2 of R9's 5 sessions*!)
8. **Charging the band 4:30–5:10 (`MAC_DAY.md` L135) collides with 4:30 drills, 4:30/5:00 rehearsals (`TEST_PLAN.md` L95, L137), and "on the wrist for 10 minutes already by 5:15" (`TEST_PLAN.md` L101).**
   If the band charges 4:30–5:10, it cannot be worn for 4:30 drills, 5:00 rehearsal, or 5:05–5:15 pre-wear. Do rehearsals at **3:45 and 4:15**, charge **4:30–5:00**, put the band on at **5:05**, and run one final quiet sanity check (not full draining stream) at **5:15**.
9. **Path B ("Copy items if needed") splits the source tree before Agents B and C finish.**
   Switching to Path B at 1:50 PM with *Copy items if needed* (`BUILD_ON_MAC.md` L101) copies `SensrCalm/` and `EvenKeelKit/Sources/` into a separate clone folder, so any parity or UI fix Agents B/C make in `app/ios/` after 1:50 PM never enters the phone build.

---

## 7. The Five Things Most Likely to Burn 30 Minutes (With One-Paragraph Fixes)

### Burner 1: Agent C Deadlocked Behind the Simulator Sign-In Wall + 20 Minutes of Real-Time Clicking
**Why it burns 30+ minutes:** At 1:15 PM, Agent C builds for the Simulator, launches the app, and hits `SignInView` (`SensrCalmApp.swift` L80–84) with no way to reach `Settings > Simulated beats` or `Link`. Neither Agent C nor the runbook expects sign-in on the Simulator; asking the key holder interrupts Agent A's phone setup, Simulator uses the Mac's venue Wi-Fi (risking HTTP 464), and even after sign-in there is no UI automation and no 30 s debug duration — forcing a human to click through six 3-minute sessions (~20 minutes of wall clock) to finish P2–P4.

**One-paragraph instruction to add to `MAC_DAY.md`:**
> **Simulator bypass (before Agent C starts at 1:15 PM):** Do not sign into the Simulator with the production SDK key or `team18-stage` (which requires the human key holder, fails with HTTP 464 on venue Wi-Fi, and risks unlinking the real band if anyone signs out). Instead, in `SensrCalmApp.swift` under `#if DEBUG && targetEnvironment(simulator)`, add a single `"Skip sign-in (Simulator)"` button or launch-argument flag (`-EK_SIM_BYPASS`) that routes `RootView` directly to `HomeView(session: nil)` (making `session: SB_Session?` optional in `HomeView` and `SettingsView` with `"Simulator"` as display name), and add a `-EK_SIM_MODE <mode>` / `-EK_RELAY <url>` / `-EK_TOKEN <tok>` debug launch argument so Agent C can drive `fake_relay.py` tests headless via `xcrun simctl launch`. Never put `#if DEBUG` bypasses in Release builds, and verify all 3-minute Breathe/Rhythm verdicts via `EvenKeelKit` unit tests (`swift test`) instead of sitting through six 3-minute Simulator runs — run only **one** 3-minute Simulator Breathe run end to end to verify the live UI, pacer clock, and relay framing.

### Burner 2: Clicking "Start" on the Web Breathe Screen Wipes the Live Session on Stage
**Why it burns 30+ minutes:** `MAC_DAY.md` L24–26 and L125 explicitly instruct the laptop operator to press **Start** on the web Breathe screen the moment the phone's pacer begins, and L131 tells the operator to expect `stopped: true` from `/api/live/status` afterward. In reality, `webapp/js/screens/breathe.js` L490–520 auto-starts on `"event":"start"` and immediately flips that button to **Stop** (L592, L638), so pressing it kills the live session — and after a finished session `LinkStore.end()` opens a new `ek-link-...` session so `/api/live/status` reports `stopped: false`. During rehearsal, the team can burn 30 minutes chasing a "dropped stream bug" that is actually operator self-cancellation plus a stale status check.

**One-paragraph instruction to add to `MAC_DAY.md`:**
> **Web Breathe auto-start & verification:** The laptop's Breathe tab (`http://127.0.0.1:8770/#/breathe?source=live&rate=6`) starts **automatically** when the phone sends `"event":"start"` for an `ek-breathe-...` session and flips its button from `Waiting for the phone` to **`Stop`**. **Never press that button once beats are arriving** — only press `Start` if it still literally reads `Start` 5 seconds after the phone's pacer starts (same rule as `webapp/REHEARSAL.md` and `SUBMISSION/pitch.md`). Tap `BEGIN` on the phone at **`T-1:10`** (not `-1:00`) so the 5–8 s Settle phase finishes by `T-1:00` and the verdict lands at `T+2:03`. After a rehearsal run, verify the finished Breathe session via `GET http://127.0.0.1:8770/api/live/sessions` (not `/api/live/status`, which immediately switches back to `ek-link-...` with `stopped: false` while the band stream stays on), and always click **Clear the log** on the web Breathe tab before going on stage.

### Burner 3: Broken Laptop Server Startup, Port 8770 Conflict, and Windows Firewall Public/Private Mismatch
**Why it burns 30+ minutes:** Following `MAC_DAY.md` L46 (`python webapp\server.py --host 0.0.0.0 --live-token <long random>`) hits up to four failures in sequence: (1) an already-running server owns port 8770 so startup exits immediately; (2) bare `python` lacks the venv packages so sync silently disables; (3) the hotspot network defaults to **Public** in Windows, where Windows Firewall silently blocks Python without popping up an Allow dialog, causing `-1004` / `-1001` errors on the phone; (4) typing a long random token into `LinkView` *after* typing the address while the stream is running causes immediate `401 REFUSED` pushes and typos.

**One-paragraph instruction to add to `MAC_DAY.md`:**
> **Windows laptop startup (replace L46 and L117):** Stop any existing server on port 8770, join the phone's Personal Hotspot (Maximize Compatibility ON), and immediately mark that hotspot **Private** in Windows (*Settings > Network and Internet > Wi-Fi > hotspot properties > Network profile: Private* — no admin rights needed; Windows Firewall on this laptop already allows Python on Private and blocks Public). Start the server with **`powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1`** (never bare `python`, and never `-Rehearse` before walking on stage); it uses the venv Python, checks port 8770 and the Private/Public network profile, and prints the exact laptop URL and an easy-to-type 8-character token. On the phone's `Link` screen, always type the **TOKEN first** and the **LAPTOP ADDRESS second** (or tap `STOP` before editing the address) so live typing does not fire unauthenticated pushes, then verify `http://<laptop>:8770/api/live/status` in phone Safari and tap `CHECK LAPTOP` (answer Allow).

### Burner 4: Missing Files From Copying Only `app/ios/` or Pulling via `git`
**Why it burns 30+ minutes:** `MAC_DAY.md` L43 and `BUILD_ON_MAC.md` L36 tell the Mac person *"Copy `app/ios/`... Nothing else from the repository is needed."* If transferred via USB/AirDrop, Agent B hits a parity failure in `EvenKeelKit`, opens `WORK_PACKAGES.md` P5 L352, and discovers `features/js/*.js` does not exist on the Mac (nor does `features/RESULTS.md` or `webapp/server.py`). Conversely, if transferred via `git clone`, `.gitignore` L41 drops `app/ios/SPEC/sdk/`, so when Agent A hits an SDK compile error and follows `// VERIFY: SDK_INTERFACE.md L1411`, the entire `SPEC/sdk/` folder is missing and `MAC_DAY.md` never points to `FETCH_SDK_DOCS.md`.

**One-paragraph instruction to add to `MAC_DAY.md`:**
> **Transferring the project to the Mac (replace L43):** Transfer the **entire repository** (not just `app/ios/`), or if copying by USB/AirDrop, copy **`app/ios/`**, **`features/js/`**, **`features/RESULTS.md`**, and **`webapp/server.py`** together so Agent B has the JS parity reference and everyone has the allowed wording. If the Mac received the repo via `git clone` or `git pull`, immediately run the 7-line bash block in `app/ios/SPEC/FETCH_SDK_DOCS.md` (which fetches `README.md`, `SDK_INTERFACE.md`, `Package.swift`, and `ExampleApp/` from `https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary.git` at tag **`v7.0.0`**, commit `b0be4f8e1ed4a7048bd75d436df1c466f4f27942`) before Agent A touches any `// VERIFY:` comment.

### Burner 5: Missing Signing Setup, `xcodegen` Resetting Team ID, and Multi-Agent Build/Ownership Collisions
**Why it burns 30+ minutes:** `project.yml` L68 leaves `DEVELOPMENT_TEAM` commented out, `MAC_DAY.md` provides zero CLI `xcodebuild`/`devicectl`/`simctl` commands, Agents A and C share one `SensrCalm.xcodeproj` and default `DerivedData`, Path B copies files into a separate repo while forgetting to exclude `Assets.xcassets`/`Info.plist`, and Agents B and C are both assigned `EvenKeelKit`'s Relay/Breathe/Rhythm files across `MAC_DAY.md` L51/L97 vs L140. Any one of these triggers a 15–30 minute debugging loop of signing errors, `database is locked`, duplicate `AppIcon` errors, or overwritten edits.

**One-paragraph instruction to add to `MAC_DAY.md`:**
> **Xcode signing, CLI isolation, and file ownership (before 1:15 PM):** Have the Mac owner sign into their Apple ID in *Xcode > Settings > Accounts* once, find their 10-character Team ID (`security find-identity -v -p codesigning`), uncomment `DEVELOPMENT_TEAM: <TEAM_ID>` in `app/ios/project.yml` L68 (and change `PRODUCT_BUNDLE_IDENTIFIER` on L61 if Xcode reports it taken) **before** running `xcodegen generate`, so future regenerations never wipe signing. Agent A builds exclusively to `-derivedDataPath /tmp/ek-phone` (real iPhone via `xcodebuild ... -allowProvisioningUpdates` + `xcrun devicectl device install app`), and Agent C builds exclusively to `-derivedDataPath /tmp/ek-sim` (Simulator with `CODE_SIGNING_ALLOWED=NO`). Enforce one clean ownership split: **Agent B owns ALL of `app/ios/EvenKeelKit/`** (P5 features + Relay/Breathe/Rhythm kit sources & `swift test`), and **Agent C owns only `app/ios/SensrCalm/{Link,Breathe,Rhythm,SessionLog.swift}` + `Tools/fake_relay.py`** (never edit `EvenKeelKit/` from Agent C). If Path B is triggered at 1:50 PM, uncheck *"Copy items if needed"* (reference files in `app/ios/` directly) and exclude `Info.plist`, `Assets.xcassets`, `CalmView.swift`, and `PaceView.swift` when adding `SensrCalm/`.

---

## 8. Corrected, Shortened First-Hour Checklist (1:00 PM – 2:00 PM)

Every item is tagged `[HUMAN]`, `[AGENT A]`, `[AGENT B]`, `[AGENT C]`, or `[LAPTOP]` so an agent can execute its own lines blind and know exactly when to hand off to a person.

### 1:00 – 1:15 PM: Preflight, Transfer, SDK Fetch, and Parallel Starts

1. **[HUMAN — Mac + iPhone]** Check iPhone *Settings > General > About* (iOS version), turn on *Settings > Privacy & Security > Developer Mode* (**reboot iPhone**), plug iPhone into Mac by cable, unlock, tap **Trust**. Open Xcode once, accept license, sign into an Apple ID in *Xcode > Settings > Accounts > +* (if none signed in).
2. **[HUMAN or AGENT A — Mac]** Transfer the **whole repo** (not only `app/ios/`) so `features/js/` and `features/RESULTS.md` are present. If pulled via `git`, fetch the git-ignored SDK docs:
   ```bash
   export PATH="/opt/homebrew/bin:$PATH"
   xcode-select -p && xcodebuild -version && xcrun devicectl list devices
   command -v xcodegen >/dev/null || brew install xcodegen
   # Only if app/ios/SPEC/sdk/SDK_INTERFACE.md is missing:
   # run the bash snippet in app/ios/SPEC/FETCH_SDK_DOCS.md (tag v7.0.0)
   ```
3. **[AGENT B — Mac, immediately, no Xcode/device needed]** Run all `EvenKeelKit` tests and save full output; start P5 fixes in priority order (`pacerScore`, `pacerSession`, `rhythmScore`, `breathRate`). **Agent B owns all of `app/ios/EvenKeelKit/`.**
   ```bash
   cd app/ios/EvenKeelKit
   swift build && swift test 2>&1 | tee /tmp/kit_test.log
   grep -E "max abs error|failed|Executed" /tmp/kit_test.log
   ```
4. **[AGENT A — Mac]** Discover Team ID and iPhone UDID, write `DEVELOPMENT_TEAM` into `app/ios/project.yml` L68, generate the Xcode project, and start the ~200 MB SDK binary download immediately (URL `https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary.git`, exact version `7.0.0` / tag `v7.0.0`):
   ```bash
   security find-identity -v -p codesigning
   xcrun devicectl list devices   # copy iPhone UDID + confirm iOS version <= Xcode SDK
   # Uncomment DEVELOPMENT_TEAM: <10-CHAR-ID> in app/ios/project.yml L68
   cd app/ios
   xcodegen generate
   xcodebuild -resolvePackageDependencies \
     -project SensrCalm.xcodeproj -scheme SensrCalm \
     -clonedSourcePackagesDirPath /tmp/ek-spm
   ```
5. **[LAPTOP — Windows, keep off hotspot until 1:45 to save phone battery]** Stop any old server on port 8770, check current network profile, and do a quick local smoke test (you will restart on the phone's hotspot at 1:50 PM):
   ```powershell
   powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1
   # Confirm banner prints: "sync ready" and no red "PUBLIC network" warning.
   # If PUBLIC warning appears: Settings > Network & Internet > this Wi-Fi > Private.
   ```

### 1:15 – 1:40 PM: First Compile on iPhone (A), Kit Parity (B), Simulator Prep (C)

6. **[AGENT A — Mac]** Build for the connected iPhone using an isolated `DerivedData` path; fix compile errors one by one using `MAC_DAY.md` L62–73 (never switch to Swift 6 mode; if inspecting SDK binary signatures, search `/tmp/ek-spm` for `SensorBioSDK.swiftinterface`; if bundle ID `io.hackathon.team18.sensrcalm` is taken, update `project.yml` L61 and re-run `xcodegen generate`):
   ```bash
   cd app/ios
   xcodebuild -project SensrCalm.xcodeproj -scheme SensrCalm \
     -destination "platform=iOS,id=<IPHONE_UDID>" \
     -derivedDataPath /tmp/ek-phone \
     -clonedSourcePackagesDirPath /tmp/ek-spm \
     -allowProvisioningUpdates build
   ```
   Once green, install and launch on the iPhone:
   ```bash
   xcrun devicectl device install app --device <IPHONE_UDID> \
     /tmp/ek-phone/Build/Products/Debug-iphoneos/SensrCalm.app
   xcrun devicectl device process launch --device <IPHONE_UDID> <BUNDLE_ID>
   ```
7. **[HUMAN — iPhone]** If iOS says **Untrusted Developer**, go to *Settings > General > VPN & Device Management* and trust the Apple ID, then relaunch Even Keel. Tap **Allow** on the Bluetooth prompt.
8. **[AGENT B — Mac]** After P5 (`pacerScore`, `pacerSession`, `rhythmScore`, `breathRate`), run the kit tests for P2–P4 cleanly:
   ```bash
   cd app/ios/EvenKeelKit
   swift test --filter "Relay|Breathe|Rhythm"
   ```
9. **[AGENT C — Mac, only after Agent A's first build compiles]** Add the `#if DEBUG && targetEnvironment(simulator)` sign-in bypass in `SensrCalmApp.swift` (or have a human sign into Simulator with a **separate** user ID like `team18-sim` — never `team18-stage`), then build and launch on Simulator using **isolated** `DerivedData` and run `fake_relay.py`:
   ```bash
   cd app/ios
   xcrun simctl list devices available | grep iPhone   # pick one available <SIM_UDID>
   xcodebuild -project SensrCalm.xcodeproj -scheme SensrCalm \
     -destination "platform=iOS Simulator,id=<SIM_UDID>" \
     -derivedDataPath /tmp/ek-sim \
     -clonedSourcePackagesDirPath /tmp/ek-spm \
     CODE_SIGNING_ALLOWED=NO build
   xcrun simctl boot <SIM_UDID> 2>/dev/null || true
   open -a Simulator
   xcrun simctl install booted /tmp/ek-sim/Build/Products/Debug-iphonesimulator/SensrCalm.app
   xcrun simctl launch booted <BUNDLE_ID>
   python3 Tools/fake_relay.py --port 8770 --token demo
   ```
   **[HUMAN + AGENT C — Simulator]** In Simulator: open `Link`, type **TOKEN `demo` FIRST**, then **LAPTOP ADDRESS `127.0.0.1` SECOND**, *then* go to `Settings > Simulated beats` and pick `Paced 6 a minute`. Verify `fake_relay.py` prints `ek-sim-...`, `seq 1` (`event: "start"`), `seq 2`, `seq 3` with zero contract warnings; test stop/restart (`RETRYING` -> `LIVE`) and wrong token (`REFUSED`).
10. **[CUT LINE — 1:50 PM]** If `SensrCalm.xcodeproj` still does not build, switch to `BUILD_ON_MAC.md` Path B (`git clone --depth 1 --branch v7.0.0 https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary.git`), **untick** *"Copy items if needed"*, and exclude `Info.plist`, `Assets.xcassets`, `CalmView.swift`, and `PaceView.swift` when adding `SensrCalm/`.

### 1:40 – 2:00 PM: Phone Sign-In, Band Pairing, Stream Truth, and First Live Link

11. **[AGENT A]** Create **one** canonical results file: `app/ios/TEST_RESULTS.txt` (do not also use `app/ios/SPEC/TEST_RESULTS.txt`). Log every answer below with timestamp.
12. **[HUMAN — iPhone, Test 1: Sign-In]** Turn iPhone **Wi-Fi OFF** briefly so iOS uses mobile data (avoids HTTP 464). In Even Keel's `SignInView`: keep **Production**, paste the team's SDK key into `SDK Key`, enter `team18-stage` in `User ID`, keep *Remember key on this phone* ON, tap **Sign in**. Confirm `HomeView` appears. **Never tap Sign Out afterwards** (it unlinks the band).
13. **[HUMAN — iPhone + Band, Test 2: Pairing]** Force-quit the official Sensor Bio app from the iOS app switcher. Wear the band snug two fingers above the wrist bone. Tap **PAIR BAND** on Home, press the band's physical button when prompted. Confirm Home shows `Connected`, battery %, and `on wrist`.
14. **[HUMAN + AGENT A, Tests 3–5: Stream Truth]** Tap Home's `Laptop link` card -> **START STREAM**, then go back -> gear icon (`Settings`) -> `Live streams readout > OPEN` (`Signal`). Wait up to 40 s and record in `app/ios/TEST_RESULTS.txt`:
    - `bbi` events/sec (expect ~1/s; if 0 at 40 s: `STOP`, *Settings > Stream source > Coherence*, `START`, then `Spot check`; escalate at 2:15 cut line if none emit);
    - last 3 raw `bbi` tuples, `BeatClock` unit guess & source (`band` or `cumulative`), and whether stamped `dt == rr` (if timestamps jump/bunch, Agent A sets `BeatHub.forceCumulative = true` and reinstalls);
    - clumping/delay in seconds (if >3 s, override `rule.graceMs` in `BreatheSession.swift` / `RhythmSession.swift` — **do not** mutate the `EvenKeelKit` default `2500`, which breaks `swift test`);
    - `ppg` rate and `snr` range.
15. **[HUMAN + LAPTOP, Test 6: Real Laptop Link Over Hotspot]**
    - **[HUMAN — iPhone]** Turn **Personal Hotspot ON** (*Maximize Compatibility* ON); stay on the Hotspot settings screen until the laptop connects.
    - **[LAPTOP — Windows]** Join the phone's hotspot, mark that network **Private** in Windows Settings, Ctrl+C the earlier server, and run `powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1`. Read out the printed IP (`172.20.10.x`) and 8-character token. Open `http://127.0.0.1:8770/#/breathe?source=live&rate=6` in Chrome/Edge (do **not** press Start).
    - **[HUMAN — iPhone]** Open Safari to `http://<laptop>:8770/api/live/status` -> confirm JSON. In Even Keel's `Link` screen, tap **STOP** briefly (or enter **TOKEN first**, then **LAPTOP ADDRESS**), tap **CHECK LAPTOP** -> answer **Allow** on the Local Network prompt -> tap **CHECK LAPTOP** again (`The laptop answered...`) -> tap **START STREAM**. Confirm `Link` turns yellow **`LIVE`** within 3 s and `/api/live/status` shows `"connected": true` with `beats_buffered` climbing.
16. **[HUMAN — iPhone, Test 7: Crash Recovery]** Force-quit Even Keel while streaming, reopen it, confirm Home shows the orange **`Stream still running`** block, tap **`STOP`** (instant cancel), then confirm **`START STREAM`** works again within 20 s. Record pass/fail in `app/ios/TEST_RESULTS.txt`.
