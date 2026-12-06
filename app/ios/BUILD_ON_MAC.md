# Sensr Calm: building on a Mac and running on an iPhone

This app was written on a Windows PC. It has **never been compiled**. Every SDK call was copied
from the SensorBioSDK **7.0.0** interface file (`SDK_INTERFACE.md`) or its example app, but expect
to fix a few compiler errors. The most likely ones, and their fixes, are listed in step 9.

- SDK: `https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary`, **exact version 7.0.0**
  (released 3 Dec 2026, the newest release as of 5 Dec 2026).
- App folder: `app/ios/` contains `project.yml` (XcodeGen), `SensrCalm/` (11 Swift files,
  `Info.plist`, an empty `Assets.xcassets`) and this file.

---

## 1. What you need

| Item | Requirement |
|---|---|
| Xcode | **16.3 or newer** (SDK requirement: Swift 6.1 toolchain). Use the newest Xcode the Mac can run. |
| Xcode vs. iPhone | Xcode can only install on an iOS version it knows. If the iPhone runs **iOS 26.x, you need Xcode 26.x**. Check *Settings > General > About > iOS Version* first. |
| macOS | Whatever that Xcode needs (Xcode 16.3 needs macOS Sequoia 15.2 or later; Xcode 26 needs a newer Sequoia or Tahoe; check the App Store page). |
| iPhone | **iOS 18.0 or later** (SDK minimum), a cable, Bluetooth on. |
| Apple ID | Any Apple ID. A free "Personal Team" is enough. |
| Network | The first package resolve downloads two binary frameworks from GitHub (tens of MB). |
| Optional | Homebrew + XcodeGen for Path A. |

Installing Xcode, signing in with an Apple ID and accepting Xcode's licence are things the Mac owner
does themselves.

## 2. Get the folder onto the Mac

Copy the whole `app/ios/` folder (git, USB stick or AirDrop). Nothing else from the repo is needed.

## 3. Create the Xcode project: pick one path

### Path A (recommended): XcodeGen

```bash
# once: install Homebrew from https://brew.sh if it isn't there, then
brew install xcodegen

cd path/to/app/ios
xcodegen generate          # writes SensrCalm.xcodeproj
open SensrCalm.xcodeproj
```

`project.yml` mirrors the SDK example app's own XcodeGen file: iOS 18.0, Swift 5 language mode,
`GCC_PREPROCESSOR_DEFINITIONS = $(inherited) FX_PLATFORM_UNIX=1`, our `Info.plist`, and the
package from GitHub at `exactVersion: 7.0.0`.

Wait for "Resolving Package Graph" to finish (top of the Xcode window). Then in the Project
navigator, **Package Dependencies** should list `SensorBioSDK 7.0.0`. If it is stuck:
*File > Packages > Reset Package Caches*.

Every `xcodegen generate` rewrites the project, so put your Team ID into `project.yml`
(`DEVELOPMENT_TEAM: XXXXXXXXXX`, line is commented out) or re-pick the team after each generate.

### Path B (no Homebrew): reuse the SDK's example project

The example app is a ready Xcode project that already links the SDK, so it can be gutted and
refilled:

```bash
git clone https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary.git
cd mobile_sensorbio_sdk_ios_binary
git checkout v7.0.0                  # the project's package is the local "..", i.e. this tag's Package.swift
open ExampleApp/ExampleApp.xcodeproj
```

In Xcode:

1. In the `ExampleApp` group, select **all 24 `.swift` files** and *Delete > Move to Trash*:
   `AppDateContext, CaloriesDetailView, ContentView, DashboardState, DashboardView, HRDetailView,
   HRVDetailView, InsightsState, InsightsView, MainTabView, Metric, PairDeviceState, PairDeviceView,
   ProfileView, RecoveryDetailView, RegisterFormState, RegisterView, RRDetailView, SDKExampleApp,
   SDKTokenExchange, SDKTokenSheet, SleepDetailView, StepsDetailView, TemperatureDetailView`.
   (Our `PairDevice.swift` and `SDKTokenExchange.swift` contain copies of the example's
   pairing and token code; leaving the originals in causes "invalid redeclaration" errors.)
   Keep `Info.plist` and `Assets.xcassets`.
2. Drag the 11 `.swift` files from `app/ios/SensrCalm/` into the `ExampleApp` group.
   Tick *Copy items if needed* and target *ExampleApp*.
3. Replace the contents of `ExampleApp/ExampleApp/Info.plist` with `app/ios/SensrCalm/Info.plist`
   (same Bluetooth keys and background mode, plus Files-app sharing for the session log).
4. Target *ExampleApp > Signing & Capabilities*: change **Team** (the committed `2V6RCD4SM4` is
   Sensor Bio's own team and will not sign for you) and **Bundle Identifier** (for example
   `io.hackathon.team18.sensrcalm`).

The app will be called "ExampleApp" on the home screen unless you rename the product; that is
harmless.

### Path C: new project by hand

1. *File > New > Project > iOS > App*. Product Name `SensrCalm`, Interface **SwiftUI**, Language
   **Swift**, Storage None, no tests.
2. Delete the generated `SensrCalmApp.swift` and `ContentView.swift`. Drag in the 11 `.swift`
   files and `Info.plist` from `app/ios/SensrCalm/` (copy items, target ticked).
3. *File > Add Package Dependencies…*, URL
   `https://github.com/GetSensr-io/mobile_sensorbio_sdk_ios_binary.git`, Dependency Rule
   **Exact Version `7.0.0`**, add the **SensorBioSDK** library to the SensrCalm target.
4. Target *Build Settings* (All, Combined):
   - *iOS Deployment Target* = **18.0**
   - *Swift Language Version* = **Swift 5**
   - *Preprocessor Macros* (`GCC_PREPROCESSOR_DEFINITIONS`), Debug and Release: add
     **`FX_PLATFORM_UNIX=1`** (the SDK example sets this; headers inside the framework `#error`
     without it).
   - *Generate Info.plist File* = **No**, *Info.plist File* = `SensrCalm/Info.plist`.
   - If Xcode put `Info.plist` into *Build Phases > Copy Bundle Resources*, remove it there.
5. Alternatively keep Xcode's generated Info.plist and add, in the target's *Info* tab:
   `NSBluetoothAlwaysUsageDescription`, `NSBluetoothPeripheralUsageDescription`,
   `UIFileSharingEnabled = YES`, `LSSupportsOpeningDocumentsInPlace = YES`; and in
   *Signing & Capabilities > + Capability > Background Modes* tick **Uses Bluetooth LE accessories**
   (that is `UIBackgroundModes = bluetooth-central`).

## 4. What the SDK needs in Info.plist (already in our file)

| Key | Value | Why |
|---|---|---|
| `NSBluetoothAlwaysUsageDescription` | text | Without it there is no Bluetooth prompt and BLE is denied. |
| `NSBluetoothPeripheralUsageDescription` | text | Legacy key, the SDK says include it anyway. |
| `UIBackgroundModes` | `bluetooth-central` | Keeps the band connected and syncing when the app is in the background. |

No `BGTaskScheduler` identifiers, `fetch` or `processing` modes are needed (SDK_INTERFACE.md §1.4).
Messages and the contact picker need no Info.plist keys: the contact picker runs outside the app,
so no Contacts permission is asked for. `UIFileSharingEnabled` + `LSSupportsOpeningDocumentsInPlace`
only make `session-log.json` visible in the Files app.

## 5. Signing with a personal team

1. *Xcode > Settings > Accounts > +* and add the Apple ID.
2. Target > *Signing & Capabilities*: tick *Automatically manage signing*, Team =
   "<name> (Personal Team)".
3. If Xcode says the bundle identifier is not available, change it to something personal.

Free-team limits: the app stops launching after 7 days (just run it from Xcode again), and at most
3 such apps per phone. Background Modes work on a free team.

## 6. Run on the iPhone

1. Plug the iPhone in, unlock it, tap **Trust** on the phone.
2. iOS 16+: *Settings > Privacy & Security > Developer Mode* > on, restart, confirm. (The switch
   appears only after Xcode has seen the phone once.)
3. In Xcode's toolbar choose the iPhone as the run destination, press **Cmd+R**.
4. First launch only: if the phone says "Untrusted Developer", open *Settings > General >
   VPN & Device Management*, tap your Apple ID, **Trust**, then launch again.
5. When asked, **allow Bluetooth**.

The Simulator builds (the SDK has a simulator slice) but has no Bluetooth: only the sign-in screen
can be tried there.

## 7. What to type into the app

1. **Environment**: *Production*, unless the SDK Key was made on staging. A change needs an app
   restart.
2. **SDK Key**: the team's `sbsk_…` key from the Sensor Bio dashboard (*Developer Settings*).
   Type or paste it on the phone. Do not put it in code, chat or git. With *Remember key on this
   phone* on, it is kept in the iOS Keychain only (never in UserDefaults or a file); turn it off to
   keep it in memory only. *Settings > Forget the saved SDK key* removes it.
3. **User ID**: any stable name, for example `team18-alex`. Same ID later = same user and data.
4. Tap **Sign in**. The app trades the key for a single-use token with Sensor Bio
   (`POST /sdk/v1/token`) and calls `registerUser`.
5. *Settings > Pair band*, then press the button on the band when the screen asks.
6. *Settings > Someone to text*: choose a contact (or type a number) and adjust the message.

## 8. First things to test on the phone, in this order

Write down what happens at each step; most of these are things nobody has checked yet.

1. **Does a band that is already paired with the official Sensor Bio app pair with this one?**
   - Leave the official app as it is. In Sensr Calm: *Settings > Pair band*.
   - Note: is the band in the list? Does "Connecting" finish? Does the band blink and accept the
     button press? Do you reach "All set"?
   - If the band never shows up or the connect times out: force-quit the official app (swipe it
     away), and if needed turn its Bluetooth access off (*Settings > Privacy & Security >
     Bluetooth*), then tap **Retry**. A band usually talks to one phone app at a time.
   - Only if it still fails: look in *iOS Settings > Bluetooth > My Devices*. Forgetting the band
     there, or unpairing it in the official app, may affect the official app's account; ask the
     band's owner before doing that.
   - If Home shows "Sensor Bio refused to link this band…", the server rejected the link
     (`deviceLinkFailed`, serial-enforced subscription): the band's subscription belongs to another
     organization. Report the exact text.
   - Afterwards, check whether the official app still connects. Keep it closed during the demo.
2. **Status line on Home**: Connected, battery %, "on wrist". Check whether a heart rate appears
   on Home before any recording starts (the live `hr` stream may only run during a recording;
   unknown).
3. **Vibration**: *Settings > Pacer > Test: one steady buzz* and *Test: two seconds of pulses*.
   Do both reach the band, do they feel different, is the strength right? If the screen shows
   "The band didn't take the vibration command", note the error.
4. **Calm, full 3 minutes**, band snug, arm resting:
   - Do the band cues line up with the circle (steady buzz = breathe in 4 s, pulses = breathe out 6 s)?
   - Heart rate tile updates? Breathing tile appears (needs the coherence library to find a
     breathing wave)? Alignment appears after about 18 s?
   - Do the band cues still arrive *during* the recording? (Untested: whether the band accepts
     motor commands while it streams for a recording.)
   - Result screen wording; then "Saving to your Sensor Bio timeline…" should change to "Saved"
     within about a minute.
   - Then repeat once with *Vibrate the band as a pacer* off and compare: if alignment is much
     lower or "Rest your arm and keep the band snug" shows a lot with vibration on, the motor is
     disturbing the optical sensor; lower the strength.
   - *Settings > Account* shows whether coherence is enabled for the org. If it says No, the SDK
     still runs the session and shows readings but uploads no coherence package.
5. **Text someone**: run Calm and breathe normally (or tap *End now and save* after more than a
   minute) so it does not settle. Tap **Text <name>**: Messages should open with the number and text
   filled in. Press **Cancel** unless you mean to send it.
6. **Pace**: set the limit low (for example 70 bpm), start, walk around. After 20 s above the
   limit the band should buzz once and a red banner appear; confirm no second buzz within a
   minute. *End and save*.
7. **Unhappy paths**:
   - Bluetooth off in Control Center: Home shows "Bluetooth is off…", Calm/Pace Start is disabled,
     pairing says to turn it on.
   - Band off the wrist: "not on wrist" on Home and a warning before Start.
   - Start Pace, kill the app (swipe up), reopen: Home should say a recording is running and offer
     *End and save* / *Discard*.
   - Session expiry and subscription loss cannot be forced from the phone; the code paths are there
     (`reauthenticationRequired`, `hydrateSession() == .needsRegistration`, `subscriptionLost`).
8. **Session log**: *Session log > Share log (JSON)*, AirDrop it to the Mac and open it. It is
   also in the Files app under *On My iPhone > Sensr Calm* (or "ExampleApp" for Path B).

## 9. If it doesn't build

| Error | Fix |
|---|---|
| `No such module 'SensorBioSDK'` | Package not resolved or not linked: *File > Packages > Reset Package Caches*; target *General > Frameworks, Libraries…* must list SensorBioSDK. |
| `#error` in `fx_datatypes.h` | `FX_PLATFORM_UNIX=1` missing from Preprocessor Macros. |
| `Ambiguous use of 'coherenceReport'` (CalmView.swift, `CalmSession.init`) | The SDK has a subject and a method with this name; the explicit type on that line should pick the subject. If it still fails, delete that subscription (the `let reports` line and the 4 lines after it): only the "average alignment" sentence and its log field are lost. |
| A `switch` over `SB_CoherenceReason` or `SB_RecordingError` reports a missing or unknown case | Replace the failing `case` lines with `default:`. Case names were copied from SDK_INTERFACE.md §6.3 / §6.3.1. |
| `Value of type 'SB_SDK' has no member '$recordingState'` (BandMonitor.swift) | Delete that 2-line subscription; the "recording already running" check then only refreshes when Home reappears. |
| `Reference to captured var … in concurrently-executing code` or other concurrency errors | Make sure *Swift Language Version* is **5**, not 6. |
| Warnings "default will never be executed" | Harmless. |
| Signing: "Failed to register bundle identifier" | Change the bundle identifier. |

If a symbol seems missing, the SDK README says: do **not** add another package to supply it.

## Appendix: why the pacer vibrates the way it does

6 breaths a minute (4 s in, 6 s out) is the usual slow "resonance" breathing pace, with the
out-breath longer than the in-breath. The band gives one cue at the start of each phase, and the
two cues feel different so they can be followed with eyes closed: one steady 1 s buzz starts the
in-breath, 2 s of pulses start the out-breath (`hapticMotor(pulse:intensity:for:)`; the iOS file
does not define `pulse`, the Android file says pulse = pulsed vs. solid and intensity = 0–100 %).
The motor is on at most 3 s of every 10 s. `SB_CoherenceSettings` is set to inhale 4 / exhale 6 so
the uploaded session records what the wearer was shown.

"Settled" means the breathing rate in the last 30 s of the session (median of the coherence
library's `breathsPerMinute`; the band's `rr` stream if coherence found none; the session mean from
the coherence report as a last resort) was **8 a minute or less**. Heart rate change is the mean
of the first 30 s against the mean of the last 30 s of the live `hr` stream.

This is a wellness feature. It does not diagnose anything.
