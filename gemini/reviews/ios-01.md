# Even Keel iOS Pre-Compile Code Review (`ios-01`)

- **Scope audited**: All 58 active Swift files under `app/ios/SensrCalm/` (27 active app files; excluded reference views `CalmView.swift` and `PaceView.swift` inspected separately for Path B hazards) and `app/ios/EvenKeelKit/` (22 source files + 9 test files + 9 JSON test vectors), plus `app/ios/project.yml`, `app/ios/SensrCalm/Info.plist`, `app/ios/EvenKeelKit/Package.swift`, and `app/ios/Tools/fake_relay.py`.
- **Authoritative references**: `app/ios/SPEC/{SPEC.md, CONTRACTS.md, MAC_DAY.md, WORK_PACKAGES.md, RISKS.md}`, `app/ios/SPEC/sdk/{SDK_INTERFACE.md, ExampleApp/}`, `features/js/{pacer.js, _num.js, _sig.js, breath.js, rhythm.js, arousal.js, baseline.js, bursts.js}`, `webapp/build_state.py`, and `webapp/server.py`.
- **Ordering**: Ranked from **highest to lowest estimated time cost on Mac Day** (blockers that stall Simulator testing, pairing, or the first build come first; edge-case parity and polish fixes come last).
- **Important baseline note**: Overall the codebase is unusually clean for uncompiled Swift—zero nonexistent types in active files, zero cross-file name collisions, zero missing `await`s, and zero force unwraps on band or network data. The highest-cost Mac Day traps are **two Simulator-mode blockers** (which completely break Agent C's P2/P3/P4 verification workflow), **two pairing-sheet lifecycle bugs** that leave the SDK pairing transaction open, a handful of **build/SDK/offline-queue hazards**, and **missing invalid-input guards** from `features/js/pacer.js` / `_num.js` / `breath.js` / `rhythm.js`.

---

## 1. Simulator testing for Breathe and Rhythm Check is blocked on `HomeView`
**Estimated Mac Day time cost: 30–60 min** (blocks Agent C's Simulator verification of P3 and P4 in `MAC_DAY.md` L42–43, L67 and `WORK_PACKAGES.md` P3 step 2 / P4 step 2).

- **File and lines**: `app/ios/SensrCalm/HomeView.swift:13-19`, `HomeView.swift:49`, `HomeView.swift:208-226`
- **What is wrong**:
  - `HomeView` disables both `BREATHE` (L217) and `RHYTHM CHECK` (L225) whenever `let blocked = !band.blockers.isEmpty` (L209).
  - On the iOS Simulator (or any phone without a paired band), `BandMonitor.shared.haveDevice` is `false`, so `band.blockers` always contains `.noBand`.
  - Turning on `Settings > Simulated beats (testing)` sets `BeatHub.shared.isSimulated = true`, which `BreatheView.swift:70-72` already respects (`hub.isSimulated || band.blockers.isEmpty`), **but `HomeView` never checks `BeatHub.shared.isSimulated`**. As a result, the wearer cannot tap `BREATHE` or `RHYTHM CHECK` in the Simulator at all, and L49 still renders the red `.noBand` `IssueSections` block while simulated beats are running.
- **Corrected code** (`app/ios/SensrCalm/HomeView.swift`):

```swift
// Around lines 13-19: add hub observation
    @State private var band = BandMonitor.shared
    @State private var hub = BeatHub.shared
    @State private var recorder = RecordingController.shared
```

```swift
// Line 49: hide band-pairing issues while simulated beats are active
                    if !hub.isSimulated {
                        IssueSections(issues: band.issues)
                    }
```

```swift
// Lines 208-210: allow entering Breathe and Rhythm Check under simulated beats
    private var buttons: some View {
        let blocked = !hub.isSimulated && !band.blockers.isEmpty
        return VStack(spacing: 14) {
```

---

## 2. Simulator cannot stream simulated beats over Link (`LinkStore` + `LinkView`)
**Estimated Mac Day time cost: 30–60 min** (blocks `MAC_DAY.md` L42–43, `SPEC.md` §10 cut line 1 *"the Simulator build pushes simulated beats to `fake_relay.py`"*, and `WORK_PACKAGES.md` P2 steps 3–5).

- **File and lines**:
  - `app/ios/SensrCalm/Link/LinkStore.swift:103-110`, `LinkStore.swift:222-238`, `LinkStore.swift:264-274`
  - `app/ios/SensrCalm/Link/LinkView.swift:59-61`, `LinkView.swift:136-155`
- **What is wrong**:
  - `LinkStore.reconcile(nowMs:)` (L223), `computeState(nowMs:)` (L266), and `end()` (L107) define `streaming` solely as `RecordingController.shared.isOn`.
  - In the Simulator (no paired band), tapping `START STREAM` in `LinkView` (L150) calls `RecordingController.shared.start()` → `sensorBio.recordActivity(...)` → immediately throws `SB_RecordingError.noPairedDevice` → `recorder.state` becomes `.failed(...)` and `recorder.isOn` stays `false`.
  - Because `LinkStore` never checks `BeatHub.shared.isSimulated`, it never opens an automatic `ek-sim-...` session, stays in `.idle` (`READY`), and pushes **zero** simulated beats to `Tools/fake_relay.py` or the laptop.
- **Corrected code** (`app/ios/SensrCalm/Link/LinkStore.swift`):

```swift
// Add helper inside LinkStore:
    @MainActor
    private var isStreaming: Bool {
        RecordingController.shared.isOn || BeatHub.shared.isSimulated
    }
```

```swift
// Line 107 in end():
        if isStreaming && RelayAddress.normalize(storedAddress) != nil {
            openSession(kind: "link", pacerBpm: nil, nowMs: now, auto: true)
        }
```

```swift
// Line 223 in reconcile(nowMs:):
        let streaming = isStreaming
```

```swift
// Line 266 in computeState(nowMs:):
        let streaming = isStreaming
```

- **Corrected code** (`app/ios/SensrCalm/Link/LinkView.swift`, lines 136-155):

```swift
    private var streamControls: some View {
        let simulated = BeatHub.shared.isSimulated
        return VStack(alignment: .leading, spacing: 10) {
            Text(simulated ? "Stream: SIMULATED" : "Stream: \(recorder.state.word)")
                .font(Theme.mono(15))
                .foregroundStyle(Theme.ink2)
            if simulated {
                Text("Simulated beats are driving the link (Settings > Simulated beats). No band recording is needed.")
                    .font(Theme.body)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                if case .failed(let text) = recorder.state {
                    Text(text)
                        .font(Theme.body)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if recorder.isOn {
                    Button("STOP") { recorder.stop(upload: false) }
                        .buttonStyle(PosterButtonStyle())
                } else {
                    Button("START STREAM") { recorder.start() }
                        .buttonStyle(PosterButtonStyle())
                        .disabled(recorder.state == .stopping)
                }
            }
        }
    }
```

---

## 3. Pairing sheet leaves SDK pairing transaction open on mid-pair teardown or swipe-down dismiss
**Estimated Mac Day time cost: 20–45 min** (hard-to-debug runtime trap: an unclosed pairing transaction suppresses BLE auto-reconnect per `SDK_INTERFACE.md` L1272 and can wedge band connectivity right after pairing).

- **File and lines**:
  - `app/ios/SensrCalm/BandIssueViews.swift:15-35`
  - `app/ios/SensrCalm/PairDevice.swift:90-119`
- **What is wrong**:
  1. In `BandIssueViews.swift:16-34`, `.sheet(isPresented: $presentingPair) { PairDeviceView() }` is attached **inside** `if !issues.isEmpty`. When the wearer starts pairing from `IssueSections` (e.g. on `HomeView` or `BreatheView`) and confirms the band's button press, `BandMonitor.haveDevice` becomes `true` and `connected` becomes `true`, making `issues` empty *while `PairDeviceView` is still showing the `.paired` screen* (before the user taps `Done`). SwiftUI tears down the `VStack` that owns `.sheet`, abruptly removing `PairDeviceView` without ever running `Done`'s `state.close()` (`sensorBio.endPairing()`).
  2. In `PairDevice.swift:90-119`, `PairDeviceView` only calls `state.close()` from the `Cancel` and `Done` toolbar buttons—it has neither `.onDisappear { state.close() }` nor `.interactiveDismissDisabled()`. Any swipe-down dismissal of the modal sheet (from `HomeView`, `SettingsView`, or `IssueSections`) leaves the SDK pairing transaction open indefinitely.
- **Corrected code** (`app/ios/SensrCalm/BandIssueViews.swift`, lines 15-35):

```swift
    var body: some View {
        Group {
            if !issues.isEmpty {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(issues) { issue in
                        PosterBlock(tone: issue.blocksStart ? Theme.heatRed : Theme.heatOrange) {
                            VStack(alignment: .leading, spacing: 10) {
                                Text(issue.blocksStart ? "Before you start" : "Check")
                                    .font(Theme.display(20))
                                    .textCase(.uppercase)
                                Text(issue.message)
                                    .font(Theme.body)
                                    .fixedSize(horizontal: false, vertical: true)
                                actions(for: issue)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }
            }
        }
        .sheet(isPresented: $presentingPair) { PairDeviceView() }
    }
```

- **Corrected code** (`app/ios/SensrCalm/PairDevice.swift`, lines 117-119):

```swift
            .task { state.start() }
            // endPairing() is idempotent from any state (PairDeviceState.close()), so calling it
            // on disappear closes the transaction even if the sheet is swiped down or torn down.
            .onDisappear { state.close() }
        }
```

---

## 4. Build, `project.yml`, `Info.plist`, and SDK/import fragility on the first Mac compile
**Estimated Mac Day time cost: 15–30 min** (each item is a 1–5 line fix, but hitting them during the first build/Simulator launch wastes critical P0 time).

### 4a. `SB_HydrateSessionResult` `==` comparison & main-thread `$session` delivery
- **File and lines**: `app/ios/SensrCalm/SensrCalmApp.swift:86`, `SensrCalmApp.swift:94`
- **What is wrong**:
  1. L94 writes `if result == .needsRegistration, RegisterFormState.hasSignedInBefore`. Although `SDK_INTERFACE.md` L189 and L2929 use `== .needsRegistration`, the declaration of `SB_HydrateSessionResult` is not printed in `SDK_INTERFACE.md` and is not used in `ExampleApp`. If the binary SDK's enum does not synthesize `Equatable` (e.g., if `.signedIn(SB_Session)` carries a non-`Equatable` payload), `==` fails to compile. Pattern matching (`if case .needsRegistration = result`) compiles regardless of `Equatable` conformance.
  2. L86 writes `.onReceive(sensorBio.$session) { session = $0 }` without `.receive(on: DispatchQueue.main)`. Every other SDK subject in the app hops to main (e.g. L101, L107); if the SDK clears `session` from a background network callback, SwiftUI mutates `@State` off the main thread.
- **Corrected code** (`app/ios/SensrCalm/SensrCalmApp.swift`, lines 86-97):

```swift
        .onReceive(sensorBio.$session.receive(on: DispatchQueue.main)) { session = $0 }
        // Launch and every foreground: the one session call a host makes (v7.0.0).
        .onChange(of: scenePhase, initial: true) { _, phase in
            guard phase == .active else { return }
            Task { @MainActor in
                let result = await sensorBio.hydrateSession()
                // A fresh install also answers .needsRegistration; only explain it
                // to someone who had signed in before on this phone.
                if case .needsRegistration = result, RegisterFormState.hasSignedInBefore {
                    notices.sessionNotice = "Your Sensor Bio session has ended. Tap Sign in to continue. Your band stays paired and nothing recorded is lost."
                }
            }
        }
```

### 4b. Explicit `product: EvenKeelKit` and `$(inherited)` in `project.yml`
- **File and lines**: `app/ios/project.yml:51-54`, `project.yml:71-75`
- **What is wrong**:
  1. L54 lists `- package: EvenKeelKit` without `product: EvenKeelKit` (unlike `SensorBioSDK` on L52-53). Older XcodeGen versions or multi-product packages require `product:` to link the library cleanly.
  2. L73 and L75 (commented out Stretch configs) set `SWIFT_ACTIVE_COMPILATION_CONDITIONS: "DEBUG EK_STRETCH"` without `$(inherited)`.
- **Corrected code** (`app/ios/project.yml`, lines 51-54 and 71-75):

```yaml
    dependencies:
      - package: SensorBioSDK
        product: SensorBioSDK
      - package: EvenKeelKit
        product: EvenKeelKit
```

```yaml
      # configs:
      #   Debug:
      #     SWIFT_ACTIVE_COMPILATION_CONDITIONS: "$(inherited) DEBUG EK_STRETCH"
      #   Release:
      #     SWIFT_ACTIVE_COMPILATION_CONDITIONS: "$(inherited) EK_STRETCH"
```

### 4c. `Info.plist` `UIRequiredDeviceCapabilities` includes `arm64` (blocks Intel Mac Simulators)
- **File and lines**: `app/ios/SensrCalm/Info.plist:48-51`
- **What is wrong**: `Info.plist` specifies `<key>UIRequiredDeviceCapabilities</key><array><string>arm64</string></array>` (not present in `SPEC/sdk/ExampleApp/ExampleApp/Info.plist`). Every iOS 18 physical iPhone is already `arm64`, so this adds nothing on device, **but** if any Mac used at the hackathon is Intel (`x86_64`), Xcode refuses to install the app on an `x86_64` Simulator when `arm64` is required.
- **Corrected code** (`app/ios/SensrCalm/Info.plist`): remove lines 48–51 (`UIRequiredDeviceCapabilities` key and array).

### 4d. Implicit transitive imports (`Combine` in `HomeView`, `Foundation` in `PacerBlockView` / `BreatheEngineTests`)
- **File and lines**:
  - `app/ios/SensrCalm/HomeView.swift:1-5`, `HomeView.swift:82` (`sensorBio.deviceLinkFailed.receive(on: DispatchQueue.main)` calls Combine's `Publisher.receive(on:)` without `import Combine`, relying on transitive re-export)
  - `app/ios/SensrCalm/Breathe/PacerBlockView.swift:1-5`, `PacerBlockView.swift:70` (calls `cos(...)` without `import Foundation`)
  - `app/ios/EvenKeelKit/Tests/EvenKeelKitTests/Breathe/BreatheEngineTests.swift:1-2`, `BreatheEngineTests.swift:19` (calls `sin(...)` without `import Foundation`)
- **Corrected code**: add `import Combine` at the top of `HomeView.swift`, and `import Foundation` at the top of `PacerBlockView.swift` and `BreatheEngineTests.swift`.

### 4e. Path B hazard: excluded reference files `CalmView.swift` and `PaceView.swift` will NOT compile
- **File and lines**: `app/ios/SensrCalm/CalmView.swift:248, 289, 628, 655, 695, 722`; `app/ios/SensrCalm/PaceView.swift:139, 195`
- **What is wrong**: `project.yml` correctly excludes both files, **but** if Agent A falls back to `BUILD_ON_MAC.md` Path B (dragging `SensrCalm/` into the SDK's `ExampleApp` project), failing to exclude `CalmView.swift` and `PaceView.swift` produces immediate compile errors: duplicate declarations of `IssueSections` and `LiveBanners` (now in `BandIssueViews.swift`), missing types `SessionLogEntry`, `TrustedContact`, `MessageComposer`, and force-unwraps `error!` at `CalmView.swift:289` and `PaceView.swift:139`.
- **Action**: Do not add `CalmView.swift` or `PaceView.swift` to any Xcode target (and keep `BandMonitor.swift:86-87`'s documented 2-line deletion fallback ready if `SB_SDK.$recordingState` is absent in the binary tag, though `SDK_INTERFACE.md` L1411 states it is `@Published`).

---

## 5. Offline Breathe/Rhythm sessions queue 180+ stale payloads in `LinkStore` and can drop a beat at `t0`
**Estimated Mac Day time cost: 15–30 min** (causes a live-demo head-of-line backlog flood when entering a laptop IP after any offline phone test, plus a 1–5 ms `t0` boundary drop).

- **File and lines**:
  - `app/ios/SensrCalm/Link/LinkStore.swift:94-99`, `LinkStore.swift:123-142`, `LinkStore.swift:157-163`
  - `app/ios/SensrCalm/Breathe/BreatheSession.swift:194`
  - `app/ios/SensrCalm/Rhythm/RhythmSession.swift:179`
- **What is wrong**:
  1. When no laptop address is configured (`LinkState.off`), `BreatheSession.startRunning` and `RhythmSession.startRunning` still call `LinkStore.shared.begin(...)`. `LinkStore` unconditionally calls `batcher.startSession(...)`, so `tickLoop` → `sealNow` seals ~182 payloads per 3-minute offline session into `batcher.queue` while `sendLoop` sleeps because `RelayAddress.normalize(storedAddress) == nil`. The moment a laptop address is later typed on Link, `sendLoop` immediately floods the laptop with 18–54+ seconds of old offline sessions ahead of live beats (and duplicates any session the wearer also sends with `SEND TO LAPTOP`).
  2. `LinkStore.begin(kind:pacerBpm:)` calls `LinkStore.nowMs()` a second time instead of using the engine's `t0`. If `now` advances by 1–5 ms after `t0`, `sessionStartMs > engine.t0Ms`, so `LinkStore.take(_:)` (L161: `if !autoSession && beat.tMs < sessionStartMs { return }`) drops a beat at `t0` that `BreatheEngine`/`RhythmEngine` kept.
- **Corrected code** (`app/ios/SensrCalm/Link/LinkStore.swift`, lines 94-142):

```swift
    /// Closes the running session with "stop" and opens a new one when a laptop address is set.
    /// Always returns a unique session id so offline sessions can still be logged and replayed later.
    @MainActor
    func begin(kind: String, pacerBpm: Double?, t0Ms: Int64? = nil) -> String {
        let now = t0Ms ?? LinkStore.nowMs()
        closeSession(nowMs: now)
        guard RelayAddress.normalize(storedAddress) != nil else {
            let issued = max(now, lastIssuedMs + 1)
            lastIssuedMs = issued
            return SessionID.make(kind: BeatHub.shared.isSimulated ? "sim" : kind, nowMs: issued)
        }
        return openSession(kind: kind, pacerBpm: pacerBpm, nowMs: now, auto: false)
    }
```

- And pass `t0Ms: t0` at `BreatheSession.swift:194` and `RhythmSession.swift:179`:

```swift
// BreatheSession.swift:194
relayID = LinkStore.shared.begin(kind: simulated ? "sim" : "breathe", pacerBpm: rule.pacerBpm, t0Ms: t0)

// RhythmSession.swift:179
sessionID = LinkStore.shared.begin(kind: kind, pacerBpm: nil, t0Ms: t0)
```

---

## 6. `SettingsView.signOut()` unpairs locally before `sensorBio.signOut()`, defeating server-side unlink
**Estimated Mac Day time cost: 10–25 min** (if anyone signs out and re-registers under another user ID on Mac Day, the band can stay server-linked to the old account and trigger `deviceLinkFailed`).

- **File and lines**: `app/ios/SensrCalm/SettingsView.swift:228-244`
- **What is wrong**: Lines 236–238 call `sensorBio.removeDeviceFromPairedDevices(device.macAddress)` *before* `try await sensorBio.signOut()` on L240. Per `SDK_INTERFACE.md` L940 and L1285, `signOut()` unlinks the paired device server-side *before* logout and then clears the local paired-device store. Removing the device locally first wipes `pairedDevice` so `signOut()` has no device left to unlink on Sensor Bio's server.
- **Corrected code** (`app/ios/SensrCalm/SettingsView.swift`, lines 230-244):

```swift
    @MainActor
    private func signOut() async {
        isSigningOut = true
        signOutError = nil
        defer { isSigningOut = false }
        recorder.stop(upload: false)
        // SDK_INTERFACE.md L940, L1285: signOut() unlinks the paired device server-side
        // before logout and then clears local paired state. Do not remove locally first.
        do {
            try await sensorBio.signOut()
        } catch {
            signOutError = error.localizedDescription
        }
    }
```

---

## 7. `RecordingController` does not store or cancel the in-flight recording `Task`
**Estimated Mac Day time cost: 10–20 min** (risks orphaned BLE start handshakes or `alreadyRecording` errors if `STOP` is tapped during `.starting`).

- **File and lines**: `app/ios/SensrCalm/Stream/RecordingController.swift:108-110`, `146-168`, `176-197`, `231-238`
- **What is wrong**: `start()` (L146) and `adopt()` (L231) launch unreferenced `Task`s. In `stop(upload: false)` (L186–196), `sensorBio.cancelCurrentRecording()` is called, but the caller's `Task` is never cancelled. `SDK_INTERFACE.md` L1509–1510 explicitly documents that cancelling the caller's `Task` forwards cancellation to `record*(...)` and `awaitActiveRecordingCompletion()`—critical if `STOP` is tapped during `.starting` while the BLE start is still in flight before `activeRecording` is set.
- **Corrected code** (`app/ios/SensrCalm/Stream/RecordingController.swift`):

```swift
// Line 109: add task handle
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var recordingTask: Task<Void, Never>? = nil
    @ObservationIgnored private var poller: Task<Void, Never>? = nil
```

```swift
// Line 146 in start(): store and replace the task
        recordingTask?.cancel()
        recordingTask = Task { @MainActor [weak self] in
            do {
                switch chosen {
                case .activity:
                    try await sensorBio.recordActivity(activityName: RecordingController.activityName,
                                                       minDuration: RecordingController.minDuration)
                case .coherence:
                    try await sensorBio.startCoherence(activityName: RecordingController.activityName,
                                                       settings: .default,
                                                       duration: RecordingController.coherenceDuration,
                                                       minDuration: RecordingController.minDuration)
                case .spotCheck:
                    try await sensorBio.recordDetailedBiometrics(duration: RecordingController.spotCheckDuration,
                                                                 minDuration: RecordingController.minDuration)
                }
                self?.recordingEnded(generation: gen, error: nil)
            } catch {
                self?.recordingEnded(generation: gen, error: error)
            }
        }
```

```swift
// Lines 186-191 in stop(upload: false): cancel task before cancelCurrentRecording()
        generation += 1
        recordingTask?.cancel()
        recordingTask = nil
        sensorBio.cancelCurrentRecording()
```

```swift
// Line 231 in adopt(): store the task
        recordingTask?.cancel()
        recordingTask = Task { @MainActor [weak self] in
            do {
                try await sensorBio.awaitActiveRecordingCompletion()
                self?.recordingEnded(generation: gen, error: nil)
            } catch {
                self?.recordingEnded(generation: gen, error: error)
            }
        }
```

---

## 8. Optical (`ppg`) relay forwards raw band timestamp verbatim as `t0_ms` without unit conversion
**Estimated Mac Day time cost: 10–20 min** (only triggers when "Send optical signal" is toggled on, but produces corrupt `t0_ms` if `sensorBio.ppg` emits ns, µs, s, or a relative counter).

- **File and lines**:
  - `app/ios/SensrCalm/BandMonitor.swift:150-158`
  - `app/ios/SensrCalm/Link/LinkStore.swift:165-171`, `LinkStore.swift:181-189`
- **What is wrong**: `BandMonitor.swift:156` sends `sample.0` verbatim from `sensorBio.ppg: PassthroughSubject<(Int64, Float), Never>` into `BeatHub.shared.optical`, and `LinkStore.swift:188` sends `RelayPPG(t0_ms: first.tMs, hz: 50, green: values)`. Just like `bbi`, the unit/epoch of `ppg`'s `Int64` timestamp is undocumented (`SDK_INTERFACE.md` L378), whereas `CONTRACTS.md` 1.1 requires `ppg.t0_ms` to be **Unix ms** of the first sample (and `webapp/server.py:569` expects Unix ms). If `ppg` uses nanoseconds (as the dashboard export `ts(ns)` does) or a relative counter, `t0_ms` is off by 1,000,000× or starts near 0.
- **Corrected code** (`app/ios/SensrCalm/BandMonitor.swift`, lines 150-158):

```swift
        sensorBio.ppg.receive(on: DispatchQueue.main)
            .sink { [weak self] sample in
                guard let self else { return }
                self.meters.ppg.record("(\(sample.0), \(sample.1))")
                let value = Double(sample.1)
                guard value.isFinite else { return }
                let arrivalMs = BeatHub.unixMs()
                let converted = BeatClock.unixMs(fromRaw: sample.0)
                let tMs: Int64
                if let converted, abs(converted - arrivalMs) <= 5_000 {
                    tMs = converted
                } else {
                    tMs = arrivalMs
                }
                BeatHub.shared.optical.send((tMs: tMs, value: value))
            }
            .store(in: &subscriptions)
```
*(Add `#if canImport(EvenKeelKit) import EvenKeelKit #endif` at the top of `BandMonitor.swift` so `BeatClock.unixMs(fromRaw:)` is in scope.)*

---

## 9. Logic differing from `features/js/pacer.js` and `features/js/_num.js`
**Estimated Mac Day time cost: 10–20 min** (on valid 300…2000 ms beats at 6 bpm the math and every constant match `pacer.js` identically, so the shipped vectors will pass; on malformed/edge inputs, Swift diverges from the hardened `features/js/pacer.js` and `_num.js`).

### 9a. Missing strictly-increasing beat-time check in `SB.pacerScore`
- **File and lines**: `app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Pacer.swift:53-54` vs `features/js/pacer.js:28-30`
- **What is wrong**: `pacer.js:30` checks `for (let i = 1; i < t.length; i++) if (!(t[i] > t[i - 1])) return LOW;` after the `0.6 * med ..< 1.6 * med` filter. Without this check in `Pacer.swift`, a huge (`1e20`), negative, or non-finite outlier interval dropped from `rr` still stays in `t0 = Num.cumsum(rrMs).map { $0 / 1000 }` and collapses or reverses `t`, yielding a bogus finite score instead of `-1.0`.
- **Corrected code** (`app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Pacer.swift`, lines 53-57):

```swift
        if rr.count < 6 { return pacerLow }
        var j = 1
        while j < t.count {
            if !(t[j] > t[j - 1]) { return pacerLow }
            j += 1
        }
        let m = Num.mean(rr)
```

### 9b. Missing rank-deficiency tolerance in `Num.lstsq` (called by `SB.pacerScore`)
- **File and lines**: `app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Num.swift:159-169` vs `features/js/_num.js:66-75`
- **What is wrong**: `Num.swift:166` divides whenever `A[k][k] != 0`, missing `_num.js:69-73`'s tolerance cutoff (`tol = eps * max(n, p) * dmax`). On a rank-deficient design matrix `X` (e.g., `pacerBpm == 0` or `pacerBpm == 1`, where `f - 1 == 0` makes `cos(0) == 1` collinear with the intercept and `sin(0) == 0`), Householder QR leaves ~1e-16 rounding noise on the diagonal; dividing by it blows up `beta` and corrupts `r2At` / `pacerScore`.
- **Corrected code** (`app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Num.swift`, lines 159-170):

```swift
        var beta = [Double](repeating: 0, count: p)
        var dmax = 0.0
        var dk = 0
        while dk < min(n, p) {
            let a = abs(A[dk][dk])
            if a > dmax { dmax = a }
            dk += 1
        }
        let tol = Double.ulpOfOne * Double(max(n, p)) * dmax
        k = p - 1
        while k >= 0 {
            if k >= n { beta[k] = 0; k -= 1; continue }
            var s = b[k]
            var j = k + 1
            while j < p { s -= A[k][j] * beta[j]; j += 1 }
            beta[k] = (A[k][k] == 0 || abs(A[k][k]) <= tol) ? 0 : s / A[k][k]
            k -= 1
        }
        return beta
```

### 9c. `SB.pacerSession` returns `following: true` for unknown `windowS` when `minPass <= 0` (and diverges from JS `null` return)
- **File and lines**: `app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Pacer.swift:65-81` vs `features/js/pacer.js:40-54`
- **What is wrong**: On a `windowS` other than `15, 20, 30, 45`, `pacer.js:43,50` returns `null` (so callers can distinguish "no threshold" from "did not pass"). `CONTRACTS.md` §5 and `FeatureParityTests.swift:67` intentionally keep Swift's `Bool` signature (`false` for unknown `windowS`), **but** L80 writes `following: nPass >= minPass` without checking `threshold != nil`, so `pacerSession(windows, pacerBpm: 6, windowS: 25, minPass: 0)` erroneously reports `following: true`. (Line 76's comment `// JS: s > undefined is false` is also outdated since `pacer.js` was hardened.)
- **Corrected code** (`app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Pacer.swift`, lines 72-81):

```swift
    public static func pacerSession(_ windowsRrMs: [[Double]], pacerBpm: Double, windowS: Int = 30, minPass: Int = 3) -> PacerSession {
        let scores = windowsRrMs.map { pacerScore($0, pacerBpm: pacerBpm) }
        guard let th = pacerThreshold5PctDev[windowS] else {
            return PacerSession(scores: scores, passed: [Bool](repeating: false, count: scores.count), nPass: 0, following: false)
        }
        let passed = scores.map { $0 > th }
        let nPass = passed.filter { $0 }.count
        return PacerSession(scores: scores, passed: passed, nPass: nPass, following: nPass >= minPass)
    }
```

---

## 10. Runtime trap / OOM / strict-weak-ordering hazards in the rest of the `EvenKeelKit` feature port
**Estimated Mac Day time cost: 10–15 min** (won't hit clean test vectors, but can trap or OOM-crash the app if a corrupt interval or `NaN` reaches `breathRate`, `rhythmScore`, `arousalStepScores`, or `cutBursts`).

### 10a. `Breath.swift` & `Num.arange` can fatally trap (`Int` overflow) or OOM on a huge interval
- **File and lines**: `app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Breath.swift:41-44` and `Num.swift:82-86` vs `features/js/breath.js:11, 25-31`
- **What is wrong**: `Breath.swift` omits `breath.js`'s `MAX_SPAN_S = 7200` guard, strictly-increasing `tg` guard, and constant-interval `vg` guard. In `Num.swift:85`, `let n = Int(c)` traps fatally if `c >= Double(Int.max)` (or exhausts iOS memory allocating a giant 4 Hz grid if one corrupt huge interval stretches `span`).
- **Corrected code** (`app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Breath.swift`, lines 11-12 and 41-45):

```swift
    private static let breathFHi = 0.70        // F_HI, Hz
    private static let breathMaxSpanS = 7200.0 // MAX_SPAN_S (breath.js L11)
```

```swift
        if tg.count < 8 { return nil }
        var k = 1
        while k < tg.count {
            if !(tg[k] > tg[k - 1]) { return nil }
            k += 1
        }
        if vg.allSatisfy({ $0 == vg[0] }) { return nil }
        let span = tg[tg.count - 1] - tg[0]
        if span < 20 || !(span <= breathMaxSpanS) { return nil }
        let grid = Num.arange(tg[0], tg[tg.count - 1], 1 / breathFs)
```

- **Corrected code** (`app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Num.swift`, lines 82-86):

```swift
    static func arange(_ start: Double, _ stop: Double, _ step: Double) -> [Double] {
        guard step.isFinite, step != 0 else { return [] }
        let c = ceil((stop - start) / step)
        guard c.isFinite, c > 0, c < Double(Int.max) else { return [] }
        let n = Int(c)
```

### 10b. `Arousal.swift` and `Bursts.swift` `.sorted` comparators violate strict weak ordering on `NaN`
- **File and lines**: `app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Arousal.swift:30-33`; `app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Bursts.swift:27-30`
- **What is wrong**: Both sort using `if a != b { return a < b }`. When either element is `NaN`, `NaN != NaN` is `true` while `NaN < NaN` is `false`, violating irreflexivity/transitivity—which can trap inside Swift's standard library sort.
- **Corrected code** (`Arousal.swift:30-33`):

```swift
        let order = Array(0..<n).sorted { a, b in
            let ta = timesS[a], tb = timesS[b]
            if ta.isNaN != tb.isNaN { return !ta.isNaN } // NaN last, total order
            if ta != tb && !ta.isNaN { return ta < tb }
            return a < b
        }
```

- **Corrected code** (`Bursts.swift:27-30`):

```swift
        pairs.sort { a, b in
            if a.t.isNaN != b.t.isNaN { return !a.t.isNaN }
            if !a.t.isNaN && a.t != b.t { return a.t < b.t }
            if a.rr.isNaN != b.rr.isNaN { return !a.rr.isNaN }
            return !a.rr.isNaN && a.rr < b.rr
        }
```

### 10c. `Rhythm.swift` does not return `0` on non-finite differences (`med == 0`, `±Inf`, `NaN`)
- **File and lines**: `app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Rhythm.swift:25-44` vs `features/js/rhythm.js:16`
- **What is wrong**: `rhythm.js:16` immediately returns `0` if `!Number.isFinite(x[i + 1] - x[i])`. `Rhythm.swift:26` clips `±Inf` into bins `0` or `11` and skips `NaN` while still dividing by full `n = Double(x.count - 1)`.
- **Corrected code** (`app/ios/EvenKeelKit/Sources/EvenKeelKit/Features/Rhythm.swift`, lines 25-28):

```swift
        while i < x.count - 1 {
            let diff = x[i + 1] - x[i]
            guard diff.isFinite else { return 0 }
            let d = Num.jsMin(hi, Num.jsMax(lo, diff))
```

---

## 11. Replaying a simulated session drops the `"sim"` tag (and `RhythmSession` omits simulated `note`)
**Estimated Mac Day time cost: 5–15 min** (demo-credibility hazard, `RISKS.md` R19: replayed simulated beats show up on the laptop as real band data without the `SIMULATED` chip).

- **File and lines**:
  - `app/ios/EvenKeelKit/Sources/EvenKeelKit/Models/SessionID.swift:22-31`
  - `app/ios/SensrCalm/Rhythm/RhythmSession.swift:211-218`
- **What is wrong**:
  1. `webapp/server.py:588` marks a session simulated via `sid.startswith("fake-") or sid.startswith("ek-sim-") or "-sim-" in sid`. When replaying a saved simulated session (`ek-sim-mxc5cg00`), `SessionID.replay(of: "ek-sim-mxc5cg00", n: 1)` strips `"sim"` and produces `"ek-replay-mxc5cg00-r1"`, so the laptop server sets `simulated: false` and displays fake beats as real band data. Producing `"ek-replay-sim-<suffix>-r<n>"` keeps both `session_kind == "replay"` (`ek-replay-`) and `is_simulated_id == True` (`-sim-`) while leaving real session IDs (`ek-breathe-...` → `ek-replay-...-r1`) unchanged for `SessionRecordTests.swift:284`.
  2. Unlike `BreatheSession.swift:249-251`, `RhythmSession.finish()` never sets `entry.note = "Simulated beats (testing), not from the band."` when `BeatHub.shared.isSimulated` (or `id.hasPrefix("ek-sim-")`) is true.
- **Corrected code** (`app/ios/EvenKeelKit/Sources/EvenKeelKit/Models/SessionID.swift`, lines 22-24):

```swift
    public static func replay(of savedID: String, n: Int) -> String {
        let prefix = savedID.hasPrefix("ek-sim-") ? "ek-replay-sim-" : "ek-replay-"
        return "\(prefix)\(savedSuffix(savedID))-r\(n)"
    }
```

- **Corrected code** (`app/ios/SensrCalm/Rhythm/RhythmSession.swift`, lines 214-218):

```swift
        var entry = SessionRecord.rhythm(id: id, engine: engine, hrSamples: hrSamples, snr: snrValues,
                                         wornAll: wornAll, relay: LinkStore.shared.relayBlock(for: id))
        if id.hasPrefix("ek-sim-") {
            entry.note = "Simulated beats (testing), not from the band."
        }
        record = entry
        SessionLogStore.shared.add(entry)
```

---

## 12. Medium/low-cost runtime edge cases and hygiene fixes
**Estimated Mac Day time cost: 5–10 min total** (safe to fix in parallel or after cut line 1).

### 12a. `LEDCue` can falsely shut itself off from a stale `Settings > Test light` error and lacks a session generation counter
- **File and lines**: `app/ios/SensrCalm/Breathe/LEDCue.swift:24-27`, `34-43`, `56-73`
- **What is wrong**: L67 tests `let failed = !ok && BandMonitor.shared.lastLEDError != nil`. If `Settings > TEST LIGHT` failed earlier, `lastLEDError` stays non-nil; a skipped call (`ledInFlight == true`, returning `false` without throwing) then falsely disables the cue for the entire Breathe session. Also, if a slow `userLED` call from an ended session returns after a new session begins, it clears `self.inFlight` and can set `offForSession = true` on the new session.
- **Corrected code** (`app/ios/SensrCalm/Breathe/LEDCue.swift`):

```swift
    @ObservationIgnored private var inFlight = false
    @ObservationIgnored private var offForSession = false
    @ObservationIgnored private var lastCuedBreath = -1
    @ObservationIgnored private var sessionGen = 0

    func beginSession() {
        sessionGen += 1
        inFlight = false
        offForSession = false
        statusText = nil
        lastCuedBreath = -1
    }

    func endSession() {
        sessionGen += 1
        inFlight = false
        lastCuedBreath = -1
    }

    @MainActor
    private func fire() {
        guard isEnabled, !offForSession, !inFlight else { return }
        inFlight = true
        let gen = sessionGen
        BandMonitor.shared.lastLEDError = nil
        Task { @MainActor in
            let ok = await BandMonitor.shared.led(red: false, green: false, blue: true, blink: false, seconds: 4)
            guard gen == self.sessionGen else { return }
            self.inFlight = false
            let failed = !ok && BandMonitor.shared.lastLEDError != nil
            if failed && !self.offForSession {
                self.offForSession = true
                self.statusText = "The band did not take the light command, so the light cue is off for this session."
            }
        }
    }
```

### 12b. `RhythmSession` Settle shows stale stream errors under simulated beats and never exits Settle on failure
- **File and lines**: `app/ios/SensrCalm/Rhythm/RhythmSession.swift:153-161`
- **What is wrong**: Unlike `BreatheSession.swift:169-176`, `RhythmSession.step()` checks `RecordingController.shared.state == .failed` without guarding `!BeatHub.shared.isSimulated`—showing a stale band error during simulated Settle.
- **Corrected code** (`app/ios/SensrCalm/Rhythm/RhythmSession.swift`, lines 153-161):

```swift
        case .settle:
            if !BeatHub.shared.isSimulated,
               case .failed(let text) = RecordingController.shared.state {
                streamProblem = text
            } else {
                streamProblem = nil
            }
            if BeatHub.shared.beatsInLast8s >= RhythmSession.settleBeats {
                startRunning(t0: now)
            }
```

### 12c. `BreatheView` shows "band is disconnected" during simulated sessions, and `LiveBanners` shows stale `Test buzz` errors
- **File and lines**: `app/ios/SensrCalm/Breathe/BreatheView.swift:145`, `194`; `app/ios/SensrCalm/BandIssueViews.swift:70-72`
- **What is wrong**: `BreatheView` hides `IssueSections` when `hub.isSimulated` (L98), but unconditionally renders `LiveBanners(band: band)` in Settle (L145) and Running (L194)—showing an orange *"The band is disconnected"* banner over simulated runs. Also `BandIssueViews.swift:70-72` displays `band.lastHapticError` inside Breathe even though Breathe never uses haptics (`SPEC.md` §6.3), so a failed `Settings > TEST BUZZ` sticks on screen during every Breathe session.
- **Corrected code** (`app/ios/SensrCalm/Breathe/BreatheView.swift`, lines 145 and 194):

```swift
            if !hub.isSimulated {
                LiveBanners(band: band)
            }
```
And remove lines 70–72 (`if let error = band.lastHapticError { banner(error) }`) from `BandIssueViews.swift` (Settings already displays `bandMessage` directly).

### 12d. `RelayReply.parse` and `LaptopStatus.parse` accept JSON numbers (`0`/`1`) as booleans
- **File and lines**: `app/ios/EvenKeelKit/Sources/EvenKeelKit/Relay/RelayTypes.swift:124`; `app/ios/SensrCalm/Link/RelayClient.swift:18`
- **What is wrong**: On Darwin Foundation, `JSONSerialization` decodes JSON booleans and numbers as `NSNumber`, and `NSNumber(value: 1) as? Bool` bridges to `true`. Thus `{"ok": 1}` or `{"connected": 0}` is accepted instead of returning `nil`.
- **Corrected code** (both files, checking CoreFoundation boolean type ID):

```swift
// Helper in RelayTypes.swift (and same check for dict["connected"] in RelayClient.swift:18):
guard let rawOK = dict["ok"] as? NSNumber,
      CFGetTypeID(rawOK) == CFBooleanGetTypeID() else { return nil }
let ok = rawOK.boolValue
```

### 12e. Small consistency / hygiene items
- **`app/ios/SensrCalm/SignInView.swift:228`**: `.navigationTitle("Sensr Calm")` should be `.navigationTitle("Even Keel")` (`SPEC.md` §2: visible app name is Even Keel).
- **`app/ios/SensrCalm/Stream/BeatHub.swift:120-127`**: `unitGuess(_ raw: Int64)` uses `raw.magnitude`, so negative numbers classify as `"s"`/`"ms"` instead of `"not a date"`, disagreeing with `BeatClock.unixMs(fromRaw:)` and `BeatClock.unitName(forRaw:)`. Replace its body with `BeatClock.unitName(forRaw: raw)`.
- **`app/ios/SensrCalm/SessionLog.swift:109`**: Hardcodes `sdk: "7.0.0"` instead of `SB_SDK.version` (harmless while pinned to `7.0.0`, but import `SensorBioSDK` or pass `SB_SDK.version` so it stays accurate if bumped).
- **`app/ios/EvenKeelKit/Sources/EvenKeelKit/Breathe/SessionRecord+Breathe.swift:27-30, 37-44`**: Unlike `SessionRecord+Rhythm.swift:21-33`, Breathe does not guard `beat.rrMs` in `100...5000` or clamp `hrSamples` to `0 <= pair[0] < durS` (harmless with live `BeatHub` inputs, good to match Rhythm).
- **`app/ios/EvenKeelKit/Sources/EvenKeelKit/Relay/RelayAddress.swift:29-33`**: `URLComponents.host` strips brackets from IPv6 literals (`[::1]` → `::1`), so `isPlainHost` rejects valid IPv6 literals (not hit on IPv4 hotspot/LAN). Fix by checking `host.contains(":")` and re-wrapping in `[...]` when formatting `URL(string: "\(scheme)://\(formattedHost):\(port)")`.

---

## Audited and Verified Clean (Checklist from Review Spec)

| Review category | Status | Verification notes |
|---|---|---|
| **SDK signatures (`SDK_INTERFACE.md` v7.0.0 & `ExampleApp`)** | **Pass** (except #4a, #6) | Checked every `sensorBio.*`, `SB_SDK.*`, and `SB_*` symbol across all 27 active app files (`SB_SDK.environment`, `.version`, `.sdkCredentials`, `.log`, `registerUser(userId:)`, `hydrateSession()`, `signOut()`, `beginPairing()`, `selectDevice(_:)`, `endPairing()`, `removeDeviceFromPairedDevices(_:)`, `recordActivity(activityName:minDuration:)`, `startCoherence(activityName:settings:duration:minDuration:)`, `recordDetailedBiometrics(duration:minDuration:)`, `finishCurrentRecording()`, `cancelCurrentRecording()`, `activeRecording`, `awaitActiveRecordingCompletion()`, `userLED(...)`, `hapticMotor(...)`, `$haveDevice`, `$pairedDevice`, `$connected`, `$bluetoothAvailable`, `$worn`, `$batteryLevel`, `$charging`, `$isCoherenceAvailable`, `$recordingState`, `$session`, `$pairingState`, `deviceLinkFailed`, `reauthenticationRequired`, `subscriptionLost`, `hr`, `hrv`, `rr`, `snr`, `bbi`, `ppg`, `SB_RecordingError`, `SB_AuthError`, `SB_PairingState`, `SB_PairingFailure`, `SB_PersistedRecording`). |
| **Missing `await` / wrong actor isolation** | **Pass** (in Swift 5 mode) | Every `async` SDK and app method is awaited (`hydrateSession`, `registerUser`, `signOut`, `recordActivity`, `startCoherence`, `recordDetailedBiometrics`, `awaitActiveRecordingCompletion`, `userLED`, `hapticMotor`, `mintToken`, `replay`, `checkLaptop`, `findOnHotspot`, `push`, `status`). Every `@MainActor` method is called from `@MainActor` tasks/methods or SwiftUI `View` bodies (which inherit `@MainActor` in Xcode 16+ iOS 18 SDK). Keep `SWIFT_VERSION: "5"` in `project.yml` (do not enable Swift 6 mode: nonisolated Combine sink handlers `ingest`/`take` mutate properties alongside `@MainActor` loops). |
| **Types that do not exist** | **Pass** (active files) | Every referenced type in all 58 active Swift files resolves to Swift stdlib, Apple frameworks, `SensorBioSDK` v7.0.0, `EvenKeelKit`, or `SensrCalm`. (Only excluded `CalmView.swift` and `PaceView.swift` reference removed types—see #4e.) |
| **Mismatched names between files** | **Pass** | Verified every `EvenKeelKit` API call from `SensrCalm` and every cross-file reference within `SensrCalm` and `EvenKeelKitTests`. Zero top-level type collisions if merged into one module (Path A fallback / Path B). |
| **Missing imports** | **Pass** (3 hygiene fixes in #4d) | All explicit framework imports (`SwiftUI`, `Foundation`, `Combine`, `Observation`, `UIKit`, `Security`, `OSLog`, `SensorBioSDK`, `EvenKeelKit`, `XCTest`) are present where required; 3 files rely on transitive re-exports (noted in #4d). |
| **`Info.plist` keys** | **Pass** (except #4c) | `NSBluetoothAlwaysUsageDescription`, `NSBluetoothPeripheralUsageDescription`, `NSLocalNetworkUsageDescription`, `NSCameraUsageDescription`, `UIBackgroundModes` (`bluetooth-central`), `UIFileSharingEnabled`, `LSSupportsOpeningDocumentsInPlace`, `UILaunchScreen`, `UISupportedInterfaceOrientations`, and `NSAppTransportSecurity` with `NSAllowsArbitraryLoads = true` **alone** (correctly omitting `NSAllowsLocalNetworking` so iOS does not ignore arbitrary loads) are all present and valid. |
| **`project.yml` entries** | **Pass** (2 small fixes in #4b) | `SWIFT_VERSION: "5"`, `IPHONEOS_DEPLOYMENT_TARGET: "18.0"`, `GCC_PREPROCESSOR_DEFINITIONS: "$(inherited) FX_PLATFORM_UNIX=1"`, `SensorBioSDK` `exactVersion: 7.0.0`, `excludes: [Info.plist, CalmView.swift, PaceView.swift, "Stretch/**"]`, and `GENERATE_INFOPLIST_FILE: NO` all match `SPEC.md` and `ExampleApp/project.yml`. |
| **Force unwraps on band or network data** | **Pass** | **Zero** `!`, `as!`, or `try!` on any band stream or network payload across all 58 active Swift files. The only `!` force unwraps in active code are 3 hardcoded `https://` URL literals in `SDKTokenExchange.swift:134-136`. |
| **Retain cycles in long-lived streams** | **Pass** | Every Combine `.sink`, `Timer`, `DispatchWorkItem`, and `Task` loop captures `[weak self]`. `LinkStore.shared`, `BeatHub.shared`, and `RecordingController.shared` hold process-lifetime background loops/timers by design as singletons. (Per-recording `Task` cancellation is addressed in #7; pairing sheet teardown in #3.) |
| **`features/js/pacer.js` constants, thresholds & window rules** | **Pass** (hardening gaps in #9) | `pacerBpm = 6.0`, `inhaleFraction = 0.4`, `windowS = 30`, `windows = 6`, `minPass = 4`, `rrMinMs = 300`, `rrMaxMs = 2000`, `graceMs = 2500`, `thinBeats = 15`, `thinWindowsForNoSignal = 3`, `LAMBDA = 0.5`, `DELTA_BPM = 1.0`, `LOW = -1.0`, and all four `THRESHOLD_5PCT_DEV` entries (`15: 0.32715010578445225`, `20: 0.2678233254987359`, `30: 0.18677590798103294`, `45: 0.11108151527914456`) match `features/js/pacer.js` and `webapp/build_state.py` digit-for-digit. Beat times are correctly accumulated via `cumsum` before the `0.6...1.6 × median` outlier filter, and window boundaries use `[start, end)` matching `webapp/build_state.py`'s `window()`. |
