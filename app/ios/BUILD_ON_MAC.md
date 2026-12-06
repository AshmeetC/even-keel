# Even Keel: building on a Mac and running on an iPhone

This app was written on a Windows PC and has **never been compiled**. Every SDK call was copied from
the SensorBioSDK **7.0.0** interface (`SPEC/sdk/SDK_INTERFACE.md`); calls or behaviour the author
could not confirm carry a `// VERIFY: SDK_INTERFACE.md L<line>` comment with the fallback next to it.
Expect a few compile errors; the table in section 7 lists the likely ones.

Read first: `SPEC/SPEC.md` (what the app is, screens, the stream, cut lines and times),
`SPEC/WORK_PACKAGES.md` (packages P0 to P5 with prompts for AI agents and a fix table each),
`SPEC/CONTRACTS.md` (relay JSON, log format, SDK calls, app interfaces), `SPEC/TEST_PLAN.md`,
`SPEC/RISKS.md` (unknowns, each with a five-minute test). The SDK's own documents are in `SPEC/sdk/`
(git-ignored: after a git clone, fetch them with `SPEC/FETCH_SDK_DOCS.md`). **On the day, follow
`SPEC/MAC_DAY.md` "FIRST HOUR, BLIND"**: it has every command; this page is the background.

- SDK: `https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary`, **exact version 7.0.0**.
- Folder and target are still named `SensrCalm`; the app shows as **Even Keel** on the phone.
- Layout: `project.yml` (XcodeGen), `SensrCalm/` (app sources, `Info.plist`, `Assets.xcassets`),
  `EvenKeelKit/` (local Swift package: features port, beat clock, engines, relay; no SDK),
  `Tools/fake_relay.py` (a stand-in for the laptop), `SPEC/`.
- Excluded from the build on purpose: `SensrCalm/CalmView.swift`, `SensrCalm/PaceView.swift`
  (old screens kept as reference) and `SensrCalm/Stretch/**` (stretch packages).

---

## 1. What you need

| Item | Requirement |
|---|---|
| Xcode | **16.3 or newer** (SDK requirement: Swift 6.1 toolchain). |
| Xcode vs. iPhone | Xcode installs only on an iOS it knows. iPhone on **iOS 26.x needs Xcode 26.x**. Check *Settings > General > About* on the phone first (RISKS R14). |
| iPhone | **iOS 18.0 or later**, a cable, Bluetooth on. |
| Apple ID | Any; a free Personal Team is enough. |
| Network | First package resolve downloads two binary frameworks (about 100 MB each). Start it first. |
| Tools | Homebrew + XcodeGen (`brew install xcodegen`), Python 3 for `Tools/fake_relay.py`. |

## 2. Get the folder onto the Mac

Copy the repository (git, USB stick or AirDrop): at least `app/ios/`, `features/` (agent B compares the Swift
port with `features/js/`; the allowed sentences are in `features/RESULTS.md`) and `webapp/` (the relay server
the phone talks to, for reading). `app/ios/` alone builds the app. A git clone has no `app/ios/SPEC/sdk/`:
run `SPEC/FETCH_SDK_DOCS.md`.

## 3. Kit tests first (agent B, no device, no SDK)

```bash
cd app/ios/EvenKeelKit
swift build
swift test 2>&1 | tee /tmp/ek-kit.log | tail -40
```

Each parity test prints `function: n cases, max abs error e`. Fix order and the usual causes:
`SPEC/WORK_PACKAGES.md` package P5. The vectors in `Tests/EvenKeelKitTests/Vectors/` are the truth;
never edit them or loosen a tolerance. If `Bundle.module` is not found, the test target needs
`resources: [.copy("Vectors")]` in `Package.swift`.

## 4. Generate and build the app (agent A)

### Path A (default): XcodeGen with the kit as a local package

```bash
cd app/ios
xcodegen generate          # writes SensrCalm.xcodeproj (with a shared SensrCalm scheme)
```

Put the Team ID into `project.yml` first (MAC_DAY step A3), then build and install from the command line
(MAC_DAY steps A4 to A6: `xcodebuild -resolvePackageDependencies`, `xcodebuild ... -derivedDataPath ~/ek-phone
-allowProvisioningUpdates build`, `xcrun devicectl device install app`).

`project.yml`: iOS 18.0, Swift 5 language mode (`SWIFT_VERSION: "5"`), `GCC_PREPROCESSOR_DEFINITIONS =
$(inherited) FX_PLATFORM_UNIX=1`, our `Info.plist`, SensorBioSDK from GitHub at `exactVersion: 7.0.0`,
and the local package `EvenKeelKit` (`packages: EvenKeelKit: {path: EvenKeelKit}` plus the target
dependency `- package: EvenKeelKit`).

Wait for "Resolving Package Graph". *Package Dependencies* should list `SensorBioSDK 7.0.0` and
`EvenKeelKit`. Stuck: *File > Packages > Reset Package Caches*. Every `xcodegen generate` rewrites the
project, so put the Team ID into `project.yml` (`DEVELOPMENT_TEAM`, commented out) or re-pick the team
after each generate.

### Fallback: kit sources straight in the app target

If the local package does not resolve within 10 minutes:

1. In `project.yml` delete the `EvenKeelKit:` entry under `packages:` and the line
   `- package: EvenKeelKit` under the target's `dependencies:`.
2. Add under the target's `sources:` (next to `- path: SensrCalm`):
   ```yaml
         - path: EvenKeelKit/Sources/EvenKeelKit
   ```
3. `xcodegen generate` again.

Every app file that uses kit types imports it as
`#if canImport(EvenKeelKit)` / `import EvenKeelKit` / `#endif`, so the same sources compile either way.
Kit types are `public`, which is harmless inside one module. A name clash between kit and app
("invalid redeclaration") is fixed by renaming the app's one.

### Path B (no XcodeGen, or still not compiling at 1:50): the SDK's example project

```bash
git clone https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary.git
cd mobile_sensorbio_sdk_ios_binary
git checkout v7.0.0
open ExampleApp/ExampleApp.xcodeproj
```

1. In the `ExampleApp` group delete **all 24 example `.swift` files** (Move to Trash). Our
   `PairDevice.swift` and `SDKTokenExchange.swift` contain copies of the example's code; leaving the
   originals causes "invalid redeclaration". Keep its `Info.plist` and `Assets.xcassets`.
2. Drag in every `.swift` file and folder of `app/ios/SensrCalm/` **except** `CalmView.swift`,
   `PaceView.swift`, `Info.plist` and `Assets.xcassets` (the example keeps its own; two of each fail the
   build). **Untick** *Copy items if needed* (copies would cut this build off from the other agents' fixes in
   `app/ios/`), target *ExampleApp*. (`Stretch/` does not exist yet.)
3. Drag in the folder `app/ios/EvenKeelKit/Sources/EvenKeelKit` the same way (the kit as plain sources,
   *Copy items if needed* unticked).
4. Replace the contents of `ExampleApp/ExampleApp/Info.plist` with `app/ios/SensrCalm/Info.plist`.
5. Target *Build Settings*: *Swift Language Version* = **5**; *Preprocessor Macros* keep
   **`FX_PLATFORM_UNIX=1`** (the example already sets it).
6. *Signing & Capabilities*: your **Team** (the committed one is Sensor Bio's) and a personal
   **Bundle Identifier**.

## 5. Signing and running on the iPhone

1. *Xcode > Settings > Accounts > +*, add the Apple ID. Target > *Signing & Capabilities*: automatic
   signing, your team. "Failed to register bundle identifier": change it to something personal.
2. Plug in the iPhone, unlock, **Trust**. *Settings > Privacy & Security > Developer Mode* on, restart.
3. Choose the iPhone as run destination, **Cmd+R**. "Untrusted Developer": *Settings > General >
   VPN & Device Management*, trust, launch again. Allow **Bluetooth** when asked.
4. Free-team builds stop launching after 7 days; at most 3 such apps per phone.

Without the GUI: MAC_DAY steps A5 and A6 (`xcodebuild ... -destination "platform=iOS,id=<UDID>"`, then
`xcrun devicectl device install app` and `xcrun devicectl device process launch`). The Simulator: MAC_DAY
steps C1 and C2; a Debug build launched with `-EKSkipSignIn YES` skips sign-in in the Simulator only.

The Simulator builds too (the SDK has a simulator slice) but has no Bluetooth. Debug builds have
*Settings > Simulated beats (testing)*, which feeds the whole app (Signal, Link, Breathe, Rhythm) without
a band; every screen then shows a striped SIMULATED chip. It is off at every launch and does not exist in
Release builds.

## 6. What to type, then the first checks

1. Sign in: **Production** (unless the key is a staging key), the team's SDK key typed or pasted **on
   the phone** (kept only in the Keychain; never in code, chat or git), a user id such as `team18-stage`.
   Sign in on mobile data (RISKS R15). Do not sign out afterwards: sign-out unpairs the band.
2. *Settings > Pair band*; press the band's button when asked. Force-quit the official Sensor Bio app
   first (RISKS R3).
3. Home: Connected, battery, "on wrist" (P0 acceptance).
4. *Link > START STREAM* (or BREATHE, which starts it), then *Settings > Signal*. Within 20 s `bbi` should
   show about one event a second. Write down what WORK_PACKAGES **P1** steps 3 and 4 ask (events per
   second, the last three raw tuples, the unit guessed, the clock source, `ppg` rate) into
   `TEST_RESULTS.txt` (in `app/ios/`). No `bbi` after 40 s: STOP, *Settings > Stream source > Coherence*, START;
   then *Spot check* (RISKS R1).
5. Laptop: `python3 Tools/fake_relay.py --port 8770 --token demo` on the Mac for the Simulator, then
   the real laptop over the phone's hotspot: the laptop joins the hotspot, marks it Private, runs
   `powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1` and reads out the address and token it
   prints. On the phone type the token first, then the address. The first request triggers the Local
   Network prompt: answer Allow.
6. Then TEST_PLAN section 2 (D1 to D18) in order.

Stream controls (SPEC section 4): STOP discards the recording at once (`cancelCurrentRecording()`).
This build has no "Stop and upload" button (an upload would take up to about a minute; never after 5 PM). If
the app is killed while streaming, Home offers **Continue** or **Stop** for the recording that kept
running. The screen stays awake while the stream is on.

## 7. If it doesn't build (WORK_PACKAGES P0)

| Symptom | Fix |
|---|---|
| `No such module 'SensorBioSDK'` | *File > Packages > Reset Package Caches*; target > *General > Frameworks* must list SensorBioSDK. |
| `#error` in `fx_datatypes.h` | Preprocessor Macros must contain `FX_PLATFORM_UNIX=1` (it is in `project.yml`). |
| `No such module 'EvenKeelKit'` | `project.yml` needs `packages: EvenKeelKit: {path: EvenKeelKit}` and the target dependency `- package: EvenKeelKit`. If the local package will not resolve in 10 minutes: the fallback in section 4 (kit sources in the target). |
| `invalid redeclaration` of a kit type in the app | A name clash between kit and app: rename the app's one. |
| Errors in `CalmView.swift` or `PaceView.swift` | They must be excluded: `sources: - path: SensrCalm, excludes: [Info.plist, CalmView.swift, PaceView.swift, "Stretch/**"]`. |
| `Cannot find 'IssueSections'` / `'LiveBanners'` | They live in `SensrCalm/BandIssueViews.swift` now; make sure it is in the target. |
| Concurrency errors ("captured var", "sending", "main actor-isolated") | Swift Language Version must be 5 for the app. In the kit, `Package.swift` must say `swift-tools-version: 5.9` and no `swiftLanguageModes: [.v6]`. For a single call: wrap in `Task { @MainActor in ... }`. |
| `Value of type 'SB_SDK' has no member '$recordingState'` | Delete that subscription in `BandMonitor` (two lines, marked VERIFY); `RecordingController` polls `sensorBio.activeRecording` once a second and refreshes the label itself. |
| A `switch` over an SDK enum is "not exhaustive" or has an unknown case | Add `@unknown default:` reusing the nearest branch (`default:` if a case is simply missing). |
| Closure "expects 1 argument, but 2 were used" on a stream `sink` | Take one parameter `sample` and use `sample.0`, `sample.1`. |
| `Bundle.module` not found in kit tests | The test target needs `resources: [.copy("Vectors")]`. |
| "Failed to register bundle identifier" | Change `PRODUCT_BUNDLE_IDENTIFIER` to something personal. |
| "Untrusted Developer" on the phone | *Settings > General > VPN & Device Management* > trust. Developer Mode on (Privacy & Security). |
| Sign-in: "Token exchange failed (HTTP 401)" | The whole key was not pasted, or wrong environment. |
| Sign-in fails with 464 or an HTTP/1 note | The phone is on a network that downgrades HTTP/2; use mobile data. |
| The band never shows in the pairing list | Force-quit the official Sensor Bio app; RISKS R3. |
| Request error -1009 at once (Safari works) | Local Network permission: *Settings > Privacy & Security > Local Network > Even Keel* on. Not listed: `NSLocalNetworkUsageDescription` missing; add, rebuild, delete and reinstall. |
| Request error -1022 | ATS: replace the `NSAppTransportSecurity` dictionary in `Info.plist` with `NSAllowsArbitraryLoads = true` only (not both keys). |

If a symbol seems missing, the SDK README says: do **not** add another package to supply it. Do not
rewrite a whole file to fix one line; hand a file back to its package owner after fixing it.

## 8. Where things are

| What | Where |
|---|---|
| Screens, stream, Link, Breathe, Rhythm, look, timetable | `SPEC/SPEC.md` |
| Work packages, agent prompts, fix tables | `SPEC/WORK_PACKAGES.md` |
| Relay JSON, session log v2, SDK calls with line numbers, app interfaces, wording | `SPEC/CONTRACTS.md` |
| Unit tests, phone checklist, stage rehearsal and fallbacks | `SPEC/TEST_PLAN.md` |
| Unknowns and five-minute tests | `SPEC/RISKS.md` |
| The SDK's interface, README, example app | `SPEC/sdk/` |
| Stream state machine | `SensrCalm/Stream/RecordingController.swift` |
| Beat batching and clock, 15-minute ring | `SensrCalm/Stream/BeatHub.swift` (one constant `forceCumulative` for RISKS R2) |
| Live stream readout | `SensrCalm/Stream/SignalView.swift` (Settings > Signal) |
| SDK subscriptions, LED and buzz helpers | `SensrCalm/BandMonitor.swift` |

Wellness feature. Not a medical device. Nothing here is medical advice. The app "flags a candidate
episode" and uses only the wording of CONTRACTS section 8 and `features\RESULTS.md`.
