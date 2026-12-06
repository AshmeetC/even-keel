# Even Keel phone app: contracts

Everything two pieces of code must agree on. If code and this file disagree, this file wins; if this file and
`webapp\server.py` disagree about the relay, the server wins and this file gets fixed.

Line numbers written `SDK L372` point into `app/ios/SPEC/sdk/SDK_INTERFACE.md` (SensorBioSDK tag v7.0.0, saved
6 Dec 2026). "Silent" means the SDK documentation does not say, and a fallback is given.

Contents: 1 live relay · 2 session ids · 3 session log v2 · 4 SDK calls · 5 ported feature functions ·
6 kit engines (beat clock, pacer clock, Breathe, Rhythm, relay batcher) · 7 app-internal interfaces · 8 wording.

---

## 1. Live relay (fixed; the web app is built against it)

### 1.1 Push

`POST http://<laptop>:8770/api/live/push`, header `Content-Type: application/json`, and `X-EK-Token: <token>`
only when the token field in the app is not empty.

```json
{
  "session": "ek-breathe-mf3k2p9a",
  "seq": 17,
  "t_ms": 1796580017004,
  "beats": [ {"t_ms": 1796580016120, "rr_ms": 842}, {"t_ms": 1796580016951, "rr_ms": 831} ],
  "hr": 72,
  "snr": 11.4,
  "worn": true,
  "pacer_bpm": 6,
  "event": null
}
```

| Field | Type | Phone-side rule |
|---|---|---|
| `session` | string | One id per logical session, see section 2. |
| `seq` | integer | Starts at **1** for each new `session`, +1 for each new payload. A retried payload keeps its `seq`. |
| `t_ms` | integer | Phone clock (`Date().timeIntervalSince1970 * 1000`, rounded) when the payload was **built**. A retry does not change it. |
| `beats` | array | Zero or more. `t_ms` = Unix ms of the beat that ends the interval (section 6.1). `rr_ms` integer, 100...5000 only. Ascending `t_ms`. At most 120 per push. |
| `hr` | number or null | Newest value from the SDK `hr` stream if it is 10 s old or less, else `null`. |
| `snr` | number or null | Newest value from the SDK `snr` stream (dB) if 10 s old or less, else `null`. |
| `worn` | true, false or null | `sensorBio.worn` as is (`Bool?`). |
| `pacer_bpm` | number or null | `6` while a Breathe session is pacing, otherwise `null`. |
| `event` | `"start"`, `"stop"` or null | `"start"` on the first payload of a session id, `"stop"` on its last, else `null`. |
| `ppg` | object, optional | Only when "Send optical signal" is on **and** the measured sample rate is 48...52 Hz: `{"t0_ms": <Unix ms of first sample>, "hz": 50, "green": [..]}`. Otherwise the key is **absent** (not null). |

**Explicit nulls.** `hr`, `snr`, `worn`, `pacer_bpm` and `event` are always present; when unknown they are JSON
`null`. Swift's synthesized `Encodable` drops `nil` optionals, so `RelayPush` must have a hand-written
`encode(to:)` that calls `encodeNil(forKey:)`. There is a unit test for this (TEST_PLAN U-R1).

Answer: `{"ok":true,"server_ms":1796580017050}` or `{"ok":false,"error":"plain sentence"}`. The app shows the
sentence as it is. Treat any HTTP status the same way: parse the body if it is JSON, otherwise it is a failure.

### 1.2 What the laptop does with it (for understanding; the phone does not call these except status)

- `GET /api/live/stream` (Server-Sent Events, browsers): `hello {"server_ms"}`; `status {"connected","session","last_push_ms"}`
  on change and every 5 s; `beats {"session","seq","beats":[{"t_ms","rr_ms"}],"hr","snr","worn","pacer_bpm"}` per push
  (no `ppg` unless opened with `?ppg=1`). Note the browser never sees `event` or the push `t_ms`.
- `GET /api/live/status` -> `{"connected":bool,"last_push_ms":n|null,"session":id|null,"beats_buffered":n}`.
  The phone uses this for "Check laptop" and for the hotspot scan. No token is sent.
- "connected" = a push arrived in the last 5 s. The server holds the last 15 minutes in memory only.

### 1.3 Sending rules (implemented by `RelayBatcher`, section 6.5)

1. Every 1000 ms the pending beats are sealed into one immutable payload and appended to a queue.
   With no pending beats an **empty** payload is still sealed (a heartbeat keeps "connected" true), but only when
   the queue is empty.
2. One request at a time. Timeout 2 s. The head of the queue is sent; on `ok:true` it is removed.
3. On a network error, timeout or non-JSON answer the **same bytes** are sent again (same `seq`, same `t_ms`):
   after 250 ms, then every 1000 ms. New beats keep sealing into later payloads behind it.
4. On `ok:false` the same payload is retried every 3 s (the user may be fixing the token). After 5 refusals of the
   same payload it is dropped and counted in `dropped`.
5. With more than one payload queued, the queue drains with 100 ms between sends.
6. The queue holds at most 900 payloads (15 minutes, what the server keeps). Past that the oldest is dropped.
7. Switching session: the old session's last payload carries `"stop"`; the new one starts at `seq` 1 with `"start"`.
   Payloads of the old session still queued are sent first, in order.

Why exact retry: it is correct whether or not the server de-duplicates by `seq`. Not known: whether it does
(RISKS R12).

---

## 2. Session ids (phone-side convention; the server treats them as opaque)

`ek-<kind>-<8 lowercase base36 chars>` where the chars are the last 8 of `String(Int64(nowMs), radix: 36)`.

| kind | When | `pacer_bpm` |
|---|---|---|
| `link` | the stream is on and nothing else is running | null |
| `breathe` | from t0 of a Breathe session to its end | 6 |
| `rhythm` | the 3 minutes of a rhythm check | null |
| `replay` | "Send to laptop" of a saved recording; suffix is the saved id's suffix plus `-r<n>`; a simulated one is `ek-replay-sim-<suffix>-r<n>` (the server marks ids containing `-sim-` simulated) | as recorded |
| `sim` | debug builds only, simulated beats | as above |

One SDK recording stays up underneath; changing session id never stops or starts the band (SPEC section 4).
A Breathe session's first payload contains only beats with `t_ms >= t0`, so "first push of the session", "first
push with a pacer rate" and "first beat" all mean t0.

---

## 3. Session log v2 (`evenkeel.session_log.v2`)

File `session-log-v2.json` in the app's Documents folder (visible in Files, shared from the Log screen).
Top level: `schema`, `exported_at_ms`, `app`, `sessions` (newest first). Every session carries the same keys as
one entry of `recordings[]` in `webapp\data\state.json` (`t_ms`, `dur_s`, `paced_bpm`, `beat_s`, `rr_ms`,
`breath_per_45s`, `pacer`), so the web app can read a session as a recording, plus the older page's names
(`started_at`, `duration_s`, `pace_bpm`, `hr_before`, `hr_after`, `hr_samples`).

```json
{
  "schema": "evenkeel.session_log.v2",
  "exported_at_ms": 1796580300000,
  "app": {"name": "Even Keel", "version": "1.0 (1)", "sdk": "7.0.0"},
  "sessions": [
    {
      "id": "ek-breathe-mf3k2p9a",
      "kind": "breathe",
      "t_ms": 1796580000000,
      "started_at": "2026-12-06T18:00:00Z",
      "dur_s": 180.0,
      "duration_s": 180,
      "paced_bpm": 6,
      "pace_bpm": 6,
      "beat_clock": "cumulative",
      "beat_s": [0.812, 1.652, 2.471],
      "rr_ms": [812, 840, 819],
      "hr_samples": [[0, 73], [1, 73], [2, 72]],
      "hr_before": 73.2,
      "hr_after": 69.8,
      "snr_summary": {"n": 171, "median": 11.2, "min": 6.5, "max": 14.0},
      "worn_all": true,
      "pacer_rule": {"window_s": 30, "windows": 6, "threshold": 0.18677590798103294, "min_pass": 4},
      "pacer": {"6": {"scores": [0.41, 0.52, 0.12, 0.47, 0.39, 0.44],
                      "passed": [true, true, false, true, true, true],
                      "n_beats": [36, 35, 36, 37, 36, 35],
                      "n_pass": 5, "following": true}},
      "breath_per_45s": [6.1, 6.0, 5.9, 6.0],
      "rhythm": null,
      "verdict": "following",
      "relay": {"session": "ek-breathe-mf3k2p9a", "pushes_acked": 183, "beats_acked": 215, "complete": true},
      "note": null
    }
  ]
}
```

| Key | Type, unit | Notes |
|---|---|---|
| `id` | string | The relay session id of that session. |
| `kind` | `"breathe"`, `"rhythm"`, `"link"` | No button writes `link` entries in this build (a "Save last 3 minutes" control was planned, not built). |
| `t_ms` | integer, Unix ms | Session start (t0). |
| `started_at` | string | ISO-8601 UTC of `t_ms`. |
| `dur_s`, `duration_s` | number s, integer s | Same length, two names. |
| `paced_bpm`, `pace_bpm` | number or null | Breaths a minute paced. |
| `beat_clock` | `"band"` or `"cumulative"` | How beat times were made (section 6.1). |
| `beat_s` | [number] | Seconds from `t_ms` to each beat, 3 decimals, ascending, in `[0, dur_s)`. |
| `rr_ms` | [integer] | Interval ending at that beat. Same length as `beat_s`. Raw: 100...5000, **not** filtered to 300...2000. |
| `hr_samples` | [[integer s, number bpm]] | One per second from the SDK `hr` stream; seconds with no value are left out. |
| `hr_before`, `hr_after` | number or null | Mean of `hr_samples` in the first and last 30 s. |
| `snr_summary` | object or null | Count, median, min, max of the SDK `snr` values (dB) in the session. |
| `worn_all` | true, false, null | false if `worn` was ever false during the session; null if never reported. |
| `pacer_rule` | object or null | The rule used, copied from `BreatheRule`. |
| `pacer` | object or null | Keyed by the rate printed like Python `%g` (`"6"`). `following` uses `min_pass` 4. `n_beats` is extra. |
| `breath_per_45s` | [number or null] | `breath_rate` of each full 45 s with 20 or more usable intervals, 2 decimals. |
| `rhythm` | object or null | `{"window_s":45,"min_beats":20,"threshold_no_fit":2.26353,"scores":[n or null x4],"n_beats":[x4],"n_over":0,"median":1.84}` |
| `verdict` | string or null | Breathe: `following`, `not_following`, `not_enough_signal`. Rhythm: `no_candidate`, `single_reading`, `candidate`, `not_enough_signal`. |
| `relay` | object or null | What reached the laptop. `complete` = every payload of the session was acknowledged. |
| `note` | string or null | Free text. |

Rules: floats that are not finite are written as `null`. Only the newest 50 sessions keep `beat_s`, `rr_ms` and
`hr_samples`; older ones keep the rest with those three as empty arrays. No user id, organization id, key, token,
laptop address or contact detail is ever written. Encode with sorted keys and snake_case names exactly as above
(write `CodingKeys` by hand; do not rely on `convertToSnakeCase`, which does not produce `breath_per_45s`).

The v1 file (`session-log.json`, schema `sensrcalm.session_log.v1`) is no longer written. It is not migrated.

---

## 4. SDK calls the app makes (SensorBioSDK 7.0.0), quoted

`import SensorBioSDK`; singleton `public let sensorBio = SB_SDK.shared` (SDK L71-75, L242-247).

### 4.1 Configuration, session, pairing (already in the existing source)

```swift
public static var environment: Environment                                     // .staging | .production      SDK L218
public static var log: AnyPublisher<(LogLevel, String, String, String, Int), Never>                          // SDK L219
public static let version: String                                                                             // SDK L220
public static var sdkCredentials: SB_SDKCredentials?                                                          // SDK L908
public init(organizationId: String, sdkToken: String)            // SB_SDKCredentials                         SDK L975-979
public func registerUser(userId: String, email: String? = nil, birthday: DateComponents? = nil, sex: SB_Gender? = nil,
    heightCm: Float? = nil, weightKg: Float? = nil, imperialUnits: Bool = false,
    activationCode: String? = nil) async throws -> SB_RegisterUserOutcome                                     // SDK L910-919
public enum SB_RegisterUserOutcome: Sendable { case success(SB_Session); case failure(errorCode: String) }   // SDK L1011-1014
@discardableResult public func hydrateSession() async -> SB_HydrateSessionResult   // .signedIn(session) | .needsRegistration   SDK L923, L203-206
public func signOut() async throws          // also unlinks and unpairs the band, discards a running recording   SDK L924, L940
public func beginPairing()                                                                                    // SDK L1224
public func selectDevice(_ id: String)                                                                        // SDK L1225
public func endPairing()                                                                                      // SDK L1226
@Published public internal(set) var pairingState: SB_PairingState?                                            // SDK L1228
public enum SB_PairingState: Equatable, Sendable { case scanning([SB_DiscoveredDevice]); case connecting(SB_DiscoveredDevice);
    case awaitingConfirmation(SB_DiscoveredDevice); case paired(SB_PairedDeviceState); case failed(SB_PairingFailure) }   // SDK L1232-1238
public enum SB_PairingFailure: Equatable, Sendable { case bluetoothOff, scanTimeout, connectTimeout, connectionLost, notConfirmed, deviceUnavailable }   // SDK L1240-1243
public func removeDeviceFromPairedDevices(_ id: String)                                                       // SDK L1279
```

Published state read through `sensorBio.$name` (SDK L250-300): `session: SB_Session?`, `pairedDevice:
SB_PairedDeviceState?` (name, type, macAddress), `haveDevice: Bool`, `connected: Bool`, `bluetoothAvailable: Bool`,
`batteryLevel: Int?`, `charging: Bool?`, `worn: Bool?`. Subjects (SDK L356-362): `deviceLinkFailed`,
`subscriptionLost`, `reauthenticationRequired`.

### 4.2 Live streams

```swift
// Streaming biometrics — timestamp + value                                   SDK L371
public let hr:    PassthroughSubject<(Int, Int),     Never>                 // bpm           SDK L372
public let hrv:   PassthroughSubject<(Int, Int),     Never>                 // ms            SDK L373
public let rr:    PassthroughSubject<(Int, Int),     Never>                 // breaths/min   SDK L374
public let snr:   PassthroughSubject<(Int, Float),   Never>                 // dB            SDK L376
public let bbi:   PassthroughSubject<(Int64, Int),   Never>                 // ms            SDK L377
public let ppg:   PassthroughSubject<(Int64, Float), Never>                 // raw           SDK L378
```

The only prose about them: "`hr` is a live BLE passthrough: it emits only while the band is connected and
streaming" (SDK L1419) and pause "stops the device's manual PPG stream" (SDK L1415).

**Silent, with the fallback the code must implement:**

| Question | Fallback in code |
|---|---|
| Unit and epoch of the timestamp (first tuple element) | Never trusted blindly: `BeatClock` (6.1) guesses the unit from the magnitude and falls back to its own clock. |
| Tuple order really (timestamp, value) | `BandMonitor.plausible` already swaps for `hr`/`rr`. For `bbi`: the value must be 100...5000; if `.1` is not and `.0` is, swap and print once. |
| Which recordings make `bbi` emit, and how often | Setting "Stream source": Activity (default), Coherence, Spot check. Signal screen shows events per second per stream. RISKS R1. |
| Which queue the subjects emit on | Every subscription uses `.receive(on: DispatchQueue.main)`. |
| `ppg`: channel, sample rate, one sample per event or not | Rate is measured (events per second over 5 s). The relay sends `ppg` only at 48...52 Hz. Perfusion view is stretch. |
| Whether beats arrive one at a time or in bursts | `BeatClock` stamps batches (all beats that arrive within 60 ms). |

### 4.3 Recording (the stream)

```swift
@MainActor public func recordActivity(activityName: String, minDuration: TimeInterval) async throws          // SDK L1395-1399
@MainActor public func recordDetailedBiometrics(duration: TimeInterval, minDuration: TimeInterval) async throws   // SDK L1381-1385
@MainActor public func startCoherence(activityName: String, settings: SB_CoherenceSettings = .default,
    duration: TimeInterval = SB_CoherenceSettings.defaultDuration, minDuration: TimeInterval) async throws    // SDK L1558-1564
public func finishCurrentRecording()        // "user tapped End Recording"; persists the stop intent synchronously   SDK L1401
public func endCoherence()                  // end early; same as finishCurrentRecording()                     SDK L1566
public var activeRecording: SB_PersistedRecording? { get }                                                    // SDK L1503
public func awaitActiveRecordingCompletion() async throws                                                     // SDK L1504
@MainActor public func cancelCurrentRecording()                                                               // SDK L1505
public enum SB_RecordingError: Error { case alreadyRecording; case noPairedDevice; case bleStartFailed(underlying: Error);
    case bleStopFailed(underlying: Error); case tooShort(elapsed: TimeInterval, minimum: TimeInterval); case insufficientData }   // SDK L1477-1484
```

Facts the design leans on:
- `recordActivity` "is open-ended ... runs until `finishCurrentRecording()` flips or the calling `Task` cancels" (SDK L1407).
- A coherence session "is an activity recording with the coherence library running on its live beat-to-beat
  intervals. It runs like `recordActivity`: same band stream" (SDK L1555). So an activity recording carries live intervals.
- "Finalize runs for up to ~68s" (SDK L1432). So ending a recording to start another costs up to a minute.
- `cancelCurrentRecording()` "is synchronous. When it returns, `activeRecording` is `nil` and `recordingState` is
  `.idle`" and nothing is submitted (SDK L1511-1512).
- `recordingState` is `.idle` / `.recording(elapsed, target)` / `.finalizing(phase)`; `canFinalize` is true "once
  `elapsed >= minDuration` AND at least one HR sample has arrived" (SDK L1468-1469). The enum declaration itself is
  not printed in the document: do not `switch` over its cases; compare with `activeRecording != nil` instead.
- A recording survives an app kill and is restored on launch (SDK L1489-1494).

### 4.4 Band LED (optional cue) and motor (not used while measuring)

```swift
public func userLED(red: Bool = false, green: Bool = false, blue: Bool = false,
                    blink: Bool = false, for seconds: Int) async throws                                       // SDK L1298-1299
public func hapticMotor(pulse: Bool = false, intensity: Int, for seconds: Int) async throws                   // SDK L1300
```

Silent: whether either is accepted during a recording, the intensity range (the Android file says 0...100),
and whether the LED light reaches the photodiode. See SPEC 6.3 and RISKS R8.

---

## 5. Ported feature functions (Swift package `EvenKeelKit`, namespace `SB`)

Source of truth: `features\js\*.js` (port these line by line; they already match Python to 6e-14) and
`features\python\sbfeatures\*.py`. All inputs and outputs are `Double` unless stated. Intervals are milliseconds.
Nothing here filters intervals to 300...2000; callers do (sections 6.3, 6.4).

```swift
public enum SB {
    public static let pacerThreshold5PctDev: [Int: Double] =
        [15: 0.32715010578445225, 20: 0.2678233254987359, 30: 0.18677590798103294, 45: 0.11108151527914456]
    public static let rhythmThreshold1In2000DevBand: Double = 2.26353
    public static let arousalThreshold5PctRestDev: [ArousalVariant: Double] = [.temporal: 15.212474, .freeform: 15.300573]
    public static let burstGapS: Double = 30.0
    public static let sleepScorePerHour: Double = 15.304816918952325
    public static let hoursCap: Double = 7.0

    public enum ArousalVariant: String, Sendable { case temporal, freeform }
    public struct PacerSession: Equatable, Sendable { public let scores: [Double]; public let passed: [Bool]; public let nPass: Int; public let following: Bool }
    public struct Night: Equatable, Sendable { public var restingHr: Double?; public var restingHrv: Double?; public var sleepScore: Double?; public var hoursAsleep: Double? ; public init(...) }
    public struct Range80: Equatable, Sendable { public let value: Double; public let lo80: Double; public let hi80: Double }
    public struct Baseline: Equatable, Sendable { public let restingHr: Range80; public let restingHrv: Range80; public let sleepScore: Range80 }
    public struct Burst: Equatable, Sendable { public let tStart: Double; public let tEnd: Double; public let rrMs: [Double] }

    public static func pacerScore(_ rrMs: [Double], pacerBpm: Double) -> Double
    public static func pacerWindowPasses(_ rrMs: [Double], pacerBpm: Double, windowS: Int = 30) -> Bool
    public static func pacerSession(_ windowsRrMs: [[Double]], pacerBpm: Double, windowS: Int = 30, minPass: Int = 3) -> PacerSession
    public static func breathRate(_ rrMs: [Double]) -> Double?
    public static func rhythmScore(_ rrMs: [Double]) -> Double
    public static func arousalStepScores(timesS: [Double], burstsRrMs: [[Double]], moving: [Bool]? = nil, variant: ArousalVariant = .temporal) -> [Double]
    public static func arousalFlags(timesS: [Double], burstsRrMs: [[Double]], moving: [Bool]? = nil, variant: ArousalVariant = .temporal) -> [Bool]
    public static func personalBaseline(_ nights: [Night], hoursAsleepTonight: Double? = nil) -> Baseline
    public static func cutBursts(timesS: [Double], rrMs: [Double], gapS: Double = SB.burstGapS) -> [Burst]
}
```

| Function | Returns, unit | Edge cases (must match the reference) | Tolerance vs vectors |
|---|---|---|---|
| `pacerScore` | Unitless, about -0.5...1. Share of interval variance explained by a sinusoid at the pacer rate, minus 0.5 x the larger share at rate -1 and +1 a minute. | Fewer than 6 intervals -> `-1`. After keeping intervals strictly between 0.6 and 1.6 x the median, fewer than 6 -> `-1`. Sum of squares not `> 0` (constant series) -> `-1`. Result not finite -> `-1`. Beat time `t` is the cumulative sum of **all** intervals / 1000, computed before the outlier filter. | 1e-6 absolute |
| `pacerWindowPasses` | Bool: `score > threshold[windowS]`. Strictly greater. | `windowS` not 15, 20, 30 or 45 -> `false` (the reference would fail; the app only uses 30). | exact |
| `pacerSession` | Scores and passes per window, `nPass`, `following = nPass >= minPass`. | Default `minPass` 3 as in the reference. **The app always passes 4.** Any number of windows. | scores 1e-6, rest exact |
| `breathRate` | Breaths a minute, clamped to 3...45, or `nil`. Median of the finite ones of: breath counting, zero crossings, Burg AR pole. | `nil` when fewer than 8 usable beats or they span less than 20 s. Usable: 280 < rr < 2200 and within 22% of a 7-point median filter (zero-padded ends) when 5 or more pass the first test. All three estimates not finite -> `nil`. `roots` not converging in 300 iterations per eigenvalue (exceptional shift at every tenth iteration: `its > 0 && its % 10 == 0`, as `_num.js` `hqr`): skip that AR order (the JS throws; Swift must not). | 1e-6 absolute |
| `rhythmScore` | Nats, 0...ln 12 (2.4849). Entropy of successive differences of interval/median, clipped to +-0.6, 12 bins. | Fewer than 2 intervals -> `0`. Bin rule: `k = floor((d - lo)/(hi - lo) * 12)`, `k == 12 -> 11`, then the two edge corrections exactly as `rhythm.js`. Edges are `lo + i * ((hi - lo)/12)` with the last one exactly `hi`. | 1e-9 absolute |
| `arousalStepScores` | bpm per burst, in input order. | Sort by time, ties by original index (stable). `temporal`: `60000/median(rr)` minus the previous burst's, 0 if first or gap < 0 or > 1200 s. `freeform`: median of intervals within 20% of the median (all of them if fewer than 5 qualify), minus the mean of up to 2 previous **still** bursts chained within 720 s; 0 if none; not finite -> 0. `moving == nil` means all still. | 1e-9 absolute |
| `arousalFlags` | `score > threshold[variant]`. | | exact |
| `personalBaseline` | Value and 80% range for resting HR (bpm), HRV (ms), sleep score (points). | Constants copied digit for digit from `baseline.js` `PARAMS`. No nights -> group mean. Hours are capped at 7.0; the hours adjustment applies to sleep score only and only when tonight's hours are given. | 1e-9 absolute |
| `cutBursts` | Bursts in time order; `tStart`, `tEnd` in the unit of `timesS` (seconds). | Remove exact duplicate (time, interval) pairs, sort by time then interval, new burst when the gap between consecutive times is `> gapS`. Empty in -> empty out. Intervals are not filtered. | times 1e-9, intervals exact |

Private helpers to port (file `Num.swift`, `Sig.swift`): `median`, `mean`, `std` (population), `percentile` (numpy
"linear", with the exact two-branch lerp of `_num.js`), `cumsum`, `arange` (`count = max(0, ceil((stop - start)/step))`),
`interp` (the index `j` persists between samples), `lstsq` (Householder QR, `alpha = A[k][k] > 0 ? -nrm : nrm`),
`roots` (balanced companion matrix + shifted QR `hqr`; keep the 1-based indexing by allocating `n + 1`; note
`wi[nn--] = 0` assigns then decrements; at most 300 iterations, exceptional shift when `its > 0 && its % 10 == 0`), `medfilt`, `decimate2_fir` (41-tap half-band Hamming, output length
`n/2 + n%2`), `butter2_bandpass_sos`, `sosfiltfilt` (pad `3 * (2 * sections + 1)` = 15 samples, odd extension; return
all-NaN if the input has 15 or fewer samples), `find_peaks` (plateaus: middle index, left-biased).

### 5.1 Test vectors

Generated by `app/ios/EvenKeelKit/Tools/make_swift_vectors.py` from the **Python** reference, from **synthetic**
interval series only (seeded `random.Random(18)`; no dataset, no band data). Written to
`app/ios/EvenKeelKit/Tests/EvenKeelKitTests/Vectors/<name>.json`:

```json
{"function": "pacer_score", "generated_by": "make_swift_vectors.py", "seed": 18,
 "cases": [ {"name": "paced6_hr60_rsa50", "args": [[1010.0, 985.0], 6.0], "expected": 0.412} ]}
```

`args` are positional, in the Python argument order; `expected` is the Python return value (`null` for `None`,
objects for dicts with the Python key names). Files and minimum case counts: `pacer_score` 60, `pacer_session` 10
(both `min_pass` 3 and 4), `breath_rate` 40, `rhythm_score` 40, `arousal_step_scores` 12, `personal_baseline` 12,
`cut_bursts` 3, plus two end-to-end files for the engines of section 6: `breathe_session` 8 and `rhythm_session` 8.

`breathe_session` case: `{"args": {"t0_ms": n, "pacer_bpm": 6.0, "beats": [[t_ms, rr_ms], ...]}, "expected":
{"n_beats": [6], "scores": [6], "passed": [6], "n_pass": n, "following": bool, "verdict": "..."}}`.
`rhythm_session` case: `{"args": {"t0_ms": n, "beats": [...]}, "expected": {"n_beats": [4], "scores": [4, null where
unscored], "breath_per_45s": [4], "n_over": n, "median": x or null, "verdict": "..."}}`.
The script computes these with the window rules of 6.3 and 6.4 written out in Python (the same rule as
`window()` in `webapp\build_state.py`) and `sb.pacer_session(windows, 6.0, 30, 4)`, `sb.rhythm_score`, `sb.breath_rate`.

---

## 6. Kit engines (pure Swift, Foundation only, no SDK, no SwiftUI)

### 6.1 `LiveBeat` and `BeatClock`

```swift
public struct LiveBeat: Equatable, Codable, Sendable { public let tMs: Int64; public let rrMs: Int; public let source: BeatClock.Source }
public struct BeatClock: Sendable {
    public enum Source: String, Codable, Sendable { case band, cumulative }
    public init(bandToleranceMs: Int64 = 5_000, resyncMs: Int64 = 1_500)
    /// One batch = every interval that arrived within 60 ms of each other, oldest first.
    public mutating func stamp(batch: [(raw: Int64, rrMs: Int)], arrivalMs: Int64) -> [LiveBeat]
    public mutating func reset()
    public private(set) var source: Source?          // decided on the first batch, kept until reset()
}
```

Rules, in order:
1. Drop intervals outside 100...5000 before stamping.
2. Convert `raw` by magnitude: `>= 1e17` ns (/1e6); `1e14..<1e17` microseconds (/1e3); `1e11..<1e14` ms; `1e8..<1e11`
   seconds (x1000); anything else is not a date.
3. First batch after `reset()`: if every converted value is within `bandToleranceMs` of `arrivalMs` and they ascend,
   `source = .band`; else `source = .cumulative`.
4. `.band`: `tMs` = converted value. If a later value is not greater than the last emitted `tMs` or is more than
   `bandToleranceMs` from `arrivalMs`, switch to `.cumulative` for good (until `reset()`).
5. `.cumulative`: chain candidates `c_i = last tMs + sum of rr up to i`. If there is a last `tMs` and
   `|c_last - arrivalMs| <= resyncMs`, use the chain (so `tMs` differences equal the intervals). Otherwise resync:
   newest beat `= arrivalMs`, each older one `= next - next.rrMs`; any value not greater than the last emitted `tMs`
   becomes last + 1.
6. Output is strictly ascending in `tMs`.

### 6.2 `PacerClock`

```swift
public struct PacerClock: Equatable, Sendable {
    public let t0Ms: Int64; public let bpm: Double; public let inhaleFraction: Double     // 6, 0.4 -> 4 s in, 6 s out
    public struct Phase: Equatable, Sendable { public let isInhale: Bool; public let progress: Double; public let secondsLeft: Double; public let breathIndex: Int }
    public func phase(atMs: Int64) -> Phase       // before t0: isInhale false, progress 0, breathIndex -1
    public var cycleMs: Double { 60_000 / bpm }
}
```

### 6.3 `BreatheEngine` (the session rule; same numbers as `features\js\pacer.js` and `state.json.thresholds`)

```swift
public struct BreatheRule: Equatable, Codable, Sendable {
    public var pacerBpm = 6.0, inhaleFraction = 0.4
    public var windowS = 30, windows = 6, minPass = 4
    public var threshold = 0.18677590798103294          // SB.pacerThreshold5PctDev[30]
    public var rrMinMs = 300, rrMaxMs = 2000            // window() in webapp\build_state.py
    public var graceMs: Int64 = 2500                    // wait this long after a window ends before scoring it
    public var thinBeats = 15, thinWindowsForNoSignal = 3
}
public enum BreatheVerdict: String, Codable, Sendable { case following, notFollowing = "not_following", notEnoughSignal = "not_enough_signal" }
public struct BreatheWindow: Equatable, Sendable { public let index: Int; public let startMs: Int64; public let endMs: Int64
    public internal(set) var nBeats: Int; public internal(set) var score: Double?; public internal(set) var passed: Bool? }
public struct BreatheResult: Equatable, Sendable { public let scores: [Double]; public let passed: [Bool]; public let nBeats: [Int]
    public let nPass: Int; public let following: Bool; public let verdict: BreatheVerdict }
public enum BreatheEvent: Equatable, Sendable { case windowScored(Int), finished(BreatheResult) }
public struct BreatheEngine: Sendable {
    public init(rule: BreatheRule = .init(), t0Ms: Int64)
    public let rule: BreatheRule; public let t0Ms: Int64
    public var endMs: Int64 { t0Ms + Int64(rule.windowS * rule.windows) * 1000 }
    public private(set) var windows: [BreatheWindow]; public private(set) var result: BreatheResult?
    public mutating func add(_ beat: LiveBeat)
    public mutating func tick(nowMs: Int64) -> [BreatheEvent]
    public func currentWindow(nowMs: Int64) -> Int?        // 0...5 while running, nil before t0 and after the end
    public var beats: [LiveBeat] { get }                   // everything accepted, ascending, raw (not 300...2000 filtered)
}
```

- `add` keeps a beat when `t0Ms <= tMs < endMs` and no beat with the same `tMs` is already held. Beats are kept
  raw; the 300...2000 filter is applied when a window is scored.
- Window `k` (0...5) = beats with `t0Ms + 30000k <= tMs < t0Ms + 30000(k + 1)` and `300 <= rrMs <= 2000`, in order.
- `tick` scores window `k` once, the first time `nowMs >= window.endMs + graceMs`:
  `score = SB.pacerScore(rr, pacerBpm: 6)`, `passed = score > threshold`. Fewer than 6 intervals gives -1 and fails.
- When window 5 is scored: `nPass` = passes; `following = nPass >= 4`; verdict = `notEnoughSignal` if 3 or more
  windows have `nBeats < 15`, else `following` or `notFollowing`. Emits `.finished` once.
- Deterministic: time only enters through `nowMs` and beat stamps. No `Date()` inside.

### 6.4 `RhythmEngine`

```swift
public struct RhythmRule: Equatable, Codable, Sendable {
    public var durationS = 180, burstS = 45, minBeats = 20, rrMinMs = 300, rrMaxMs = 2000
    public var thresholdNoFit = 2.26353, minOver = 2, minScored = 3; public var graceMs: Int64 = 2500 }
public enum RhythmVerdict: String, Codable, Sendable { case noCandidate = "no_candidate", singleReading = "single_reading", candidate, notEnoughSignal = "not_enough_signal" }
public struct RhythmResult: Equatable, Sendable { public let scores: [Double?]; public let nBeats: [Int]; public let breathPer45s: [Double?]
    public let nOver: Int; public let median: Double?; public let verdict: RhythmVerdict }
public enum RhythmEvent: Equatable, Sendable { case burstScored(Int), finished(RhythmResult) }
public struct RhythmEngine: Sendable {     // same shape as BreatheEngine: init(rule:t0Ms:), add, tick(nowMs:), beats, result, endMs
}
```

- Burst `k` (0...3) = beats with `t0 + 45000k <= tMs < t0 + 45000(k + 1)` and `300 <= rrMs <= 2000`.
- Scored when it has 20 or more intervals: `SB.rhythmScore(rr)` and `SB.breathRate(rr)`; otherwise both `nil`.
- `nOver` = scored bursts with `score > 2.26353`. `median` = median of the scored ones.
- Verdict: fewer than 3 scored -> `notEnoughSignal`; `nOver >= 2` -> `candidate`; `nOver == 1` -> `singleReading`;
  else `noCandidate`.

### 6.5 Relay types and `RelayBatcher`

```swift
public struct RelayBeat: Equatable, Codable, Sendable { public let t_ms: Int64; public let rr_ms: Int }
public struct RelayPPG: Equatable, Codable, Sendable { public let t0_ms: Int64; public let hz: Int; public let green: [Double] }
public struct RelayPush: Equatable, Codable, Sendable { public var session: String; public var seq: Int; public var t_ms: Int64
    public var beats: [RelayBeat]; public var hr: Double?; public var snr: Double?; public var worn: Bool?
    public var pacer_bpm: Double?; public var event: String?; public var ppg: RelayPPG?
    public func jsonData() throws -> Data }                 // explicit nulls, `ppg` omitted when nil, no pretty printing
public struct RelayReply: Equatable, Sendable { public let ok: Bool; public let serverMs: Int64?; public let error: String?
    public static func parse(_ data: Data) -> RelayReply? } // nil when not JSON or no "ok"
public enum RelayAddress { public static func normalize(_ typed: String) -> URL? }
    // "172.20.10.2" -> http://172.20.10.2:8770 ; keeps a typed port ; strips path, spaces, trailing slash ; https kept ; "" -> nil
public struct RelayStats: Equatable, Sendable { public var pushesAcked = 0, beatsAcked = 0, queued = 0, dropped = 0, consecutiveFailures = 0
    public var lastAckMs: Int64?; public var lastRttMs: Int?; public var clockOffsetMs: Int64? }
public struct RelayBatcher: Sendable {
    public init(maxBeatsPerPush: Int = 120, maxQueued: Int = 900)
    public private(set) var session: String?; public private(set) var stats: RelayStats
    public mutating func startSession(_ id: String, pacerBpm: Double?)   // seals nothing; the next sealed payload has seq 1 and "start"; ends a running session first
    public mutating func endSession(nowMs: Int64)                        // seals one last payload with "stop" (with any pending beats)
    public mutating func add(_ beat: LiveBeat)                           // ignored when no session
    public mutating func setVitals(hr: Double?, snr: Double?, worn: Bool?)
    public mutating func setPPG(_ ppg: RelayPPG?)                        // attached to the next sealed payload only
    public mutating func seal(nowMs: Int64)                              // rule 1 of section 1.3
    public func head() -> RelayPush?
    public mutating func acked(seq: Int, session: String, sentAtMs: Int64, nowMs: Int64, serverMs: Int64?)
    public mutating func failed(seq: Int, session: String, refused: Bool) // refused = server said ok:false
}
```

`clockOffsetMs = serverMs - (sentAtMs + rtt/2)`; shown on the Link screen, used for nothing else.

---

## 7. App-internal interfaces (so separately written files compile together)

All are `@Observable final class` singletons used from the main actor, in the app target.

```swift
// BeatHub.swift (band package). The one source of beats for Link, Breathe, Rhythm and the Signal screen.
final class BeatHub { static let shared: BeatHub
    let beats: PassthroughSubject<LiveBeat, Never>                 // main queue
    let optical: PassthroughSubject<(tMs: Int64, value: Double), Never>   // main queue, raw `ppg` samples
    var lastBeatAt: Date?; var beatsInLast8s: Int; var opticalHz: Double?; var clockSource: BeatClock.Source?
    var isSimulated: Bool                                          // DEBUG only; never persisted
    func recent(sinceMs: Int64) -> [LiveBeat]                      // from a 15-minute ring buffer
    func ingest(raw: Int64, rrMs: Int)                             // called by BandMonitor; batches 60 ms, stamps, publishes
}
// BandMonitor.swift (band package): existing members stay; added:
    var latestSNR: Double?; var freshSNR: Double? { get }          // 10 s freshness
    var charging: Bool?
    func led(red: Bool, green: Bool, blue: Bool, blink: Bool, seconds: Int) async -> Bool
// RecordingController.swift (band package)
enum StreamSource: String, CaseIterable { case activity, coherence, spotCheck }
enum StreamState: Equatable { case idle, starting, streaming, noBeats, stopping, failed(String) }
final class RecordingController { static let shared: RecordingController
    var state: StreamState; var startedAt: Date?; var source: StreamSource   // persisted in UserDefaults "stream.source"
    var isOn: Bool { get }                                          // starting, streaming or noBeats
    @MainActor func start(); @MainActor func stop(upload: Bool) }
// LinkStore.swift (link package)
enum LinkState: Equatable { case off, idle, connecting, live, retrying(sinceMs: Int64), refused(String), blocked(String) }
final class LinkStore { static let shared: LinkStore
    var state: LinkState; var stats: RelayStats; var addressText: String   // UserDefaults "link.address"
    var sessionID: String?
    @MainActor func begin(kind: String, pacerBpm: Double?, t0Ms: Int64? = nil) -> String  // new relay session id; t0Ms = the engine's t0; with no address nothing is queued (id still returned)
    @MainActor func end()                                                   // "stop", then back to a link session if the stream is on
    func relayBlock(for sessionID: String) -> RelayBlock?                   // kept for the last 20 sessions; complete = ended and every payload acknowledged
    @MainActor func replay(_ record: SessionRecord) async -> Bool           // new id "ek-replay-<suffix>-r<n>" ("ek-replay-sim-..." for a simulated one), batches of 60 beats, 100 ms apart
    @MainActor func checkLaptop() async -> String                           // GET /api/live/status, returns a sentence for the screen
    @MainActor func findOnHotspot() async -> Bool }                         // 172.20.10.2...14 and 192.168.137.1, fills addressText
// SessionLog.swift (rhythm and log package)
final class SessionLogStore { static let shared: SessionLogStore
    var sessions: [SessionRecord]; var lastError: String?; let fileURL: URL
    func add(_ record: SessionRecord); func update(_ record: SessionRecord); func clear() }
// Theme.swift (shared models package): colours, fonts, PosterBlock, PosterButtonStyle, StampView, Chip, ReceiptRows. See SPEC section 9.
```

`SessionRecord` (kit, `Models/SessionRecord.swift`) is the Codable for one entry of section 3: plain data, every
key of section 3 as a `public var` with the Swift name in camelCase (`tMs`, `startedAt`, `durS`, `durationS`,
`pacedBpm`, `paceBpm`, `beatClock`, `beatS`, `rrMs`, `hrSamples: [[Double]]`, `hrBefore`, `hrAfter`,
`snrSummary: SnrSummary?`, `wornAll`, `pacerRule: PacerRule?`, `pacer: [String: PacerBlock]?`,
`breathPer45s: [Double?]?`, `rhythm: RhythmBlock?`, `verdict: String?`, `relay: RelayBlock?`, `note`), with nested
Codables `SnrSummary { n: Int; median, min, max: Double }`, `PacerRule { windowS, windows: Int; threshold: Double; minPass: Int }`,
`PacerBlock { scores: [Double?]; passed: [Bool]; nBeats: [Int]; nPass: Int; following: Bool }`,
`RhythmBlock { windowS, minBeats: Int; thresholdNoFit: Double; scores: [Double?]; nBeats: [Int]; nOver: Int; median: Double? }`, a memberwise
`public init` with defaults of nil or empty, and `SessionLogFile { schema, exportedAtMs, app, sessions }` with
`static func encode(_:) throws -> Data` and `static func decode(_:) throws -> SessionLogFile`.
The builders are extensions owned by the engine packages:
`static func SessionRecord.breathe(id: String, engine: BreatheEngine, hrSamples: [[Double]], snr: [Double], wornAll: Bool?, relay: RelayBlock?) -> SessionRecord`
(file `Breathe/SessionRecord+Breathe.swift`) and
`static func SessionRecord.rhythm(id: String, engine: RhythmEngine, hrSamples: [[Double]], snr: [Double], wornAll: Bool?, relay: RelayBlock?) -> SessionRecord`
(file `Rhythm/SessionRecord+Rhythm.swift`). `RelayBlock { session: String; pushesAcked: Int; beatsAcked: Int; complete: Bool }`.

Screens other files navigate to (all take no arguments):
`struct LinkView: View`, `struct LinkBadge: View` (the state word in its colour, for Home), `struct BreatheView: View`
and `struct RhythmCheckView: View` (both presented with `fullScreenCover`, each has its own close control),
`struct SessionLogView: View`, `struct SignalView: View`.

Simulated beats (`Stream/SimulatedBeats.swift`, compiled only `#if DEBUG`): `enum SimMode: String, CaseIterable
{ case off, paced6, free, dropouts, steady, irregular }`, `SimulatedBeats.shared.mode` (in memory only, `off` at
launch). When not `off` it feeds `BeatHub.shared.ingest`-equivalent stamped beats once per beat, sets
`BeatHub.shared.isSimulated = true`, and relay session ids use kind `sim`. `paced6`: 60 bpm with a 60 ms swing at
0.1 Hz; `free`: 72 bpm with a 25 ms swing at 0.25 Hz; `dropouts`: `paced6` with no beats in seconds 30...120 of
every 180; `steady`: 65 bpm with 15 ms noise; `irregular`: intervals uniform in 450...1100 ms.

Theme (`Theme/Theme.swift`, `Theme/PosterComponents.swift`), signatures other packages call:

```swift
enum Theme {
    static let paper, paperHi, paperLo, receipt, ink, ink2, ink3, onInk: Color
    static let heatBlue, heatPink, heatRed, heatOrange, heatYellow: Color
    static let stampHeld, stampWeak, stampStopped: Color
    static func display(_ size: CGFloat) -> Font        // black weight, condensed width; use with .textCase(.uppercase)
    static func mono(_ size: CGFloat) -> Font
    static let body: Font
}
struct PosterScreen<Content: View>: View { init(_ title: String, @ViewBuilder content: () -> Content) }   // paper page, scrolls, title, SIMULATED chip when BeatHub.shared.isSimulated
struct PosterBlock<Content: View>: View { init(tone: Color, onTone: Color = Theme.ink, @ViewBuilder content: () -> Content) }   // 3 pt ink border, hard 5 pt shadow
struct PosterButtonStyle: ButtonStyle { init(quiet: Bool = false) }
struct StampView: View { init(_ text: String, color: Color = Theme.stampHeld, large: Bool = false) }
struct Chip: View { init(_ text: String, simulated: Bool = false) }
struct ReceiptSheet<Content: View>: View { init(title: String, @ViewBuilder content: () -> Content) }
struct ReceiptRow: View { init(_ label: String, _ value: String) }
struct PosterRule: View { init() }                                                                          // 3 pt ink line
```

Test support for vectors (kit tests, `Tests/EvenKeelKitTests/Features/VectorSupport.swift`, used by every test
that reads a vector file):

```swift
enum Vectors {
    static func cases(_ name: String) throws -> [[String: Any]]      // reads Vectors/<name>.json via Bundle.module, returns its "cases"
    static func doubles(_ any: Any?) -> [Double]                     // JSON array of numbers -> [Double]
    static func double(_ any: Any?) -> Double?                       // NSNull or missing -> nil
}
```

App files reach the kit with:

```swift
#if canImport(EvenKeelKit)
import EvenKeelKit
#endif
```

so the same sources compile whether the kit is a package or its files are added straight to the app target.

---

## 8. Wording (kit `Wording.swift`; the only place user-facing claims are written)

Never: "detects", "diagnoses", "AF", "arrhythmia", "stress", "calm score", "normal", "healthy", "all clear".

| Key | Text |
|---|---|
| `breathe.following.title` | FOLLOWING |
| `breathe.following.body` | In %d of 6 half-minute windows your heartbeat timing rose and fell at the pacer's rate. 4 are needed. |
| `breathe.notFollowing.title` | NOT FOLLOWING |
| `breathe.notFollowing.body` | In %d of 6 half-minute windows your heartbeat timing rose and fell at the pacer's rate. 4 are needed. This checks the rhythm, not how you feel. |
| `breathe.noSignal.title` | NOT ENOUGH SIGNAL |
| `breathe.noSignal.body` | The band lost beats in %d of 6 windows. Rest your arm, keep the band snug and try again. |
| `breathe.receipt` | Checked on one public ECG study: a 30-second window recognised breathing at the pacer rate in about 9 of 10 cases while flagging about 5% of people breathing freely or 1 a minute off. Never yet checked on this band. About 1 in 4 people whose heart rhythm naturally swings near 6 a minute pass without pacing. |
| `rhythm.noCandidate.title` | NOTHING FLAGGED |
| `rhythm.noCandidate.body` | None of %d readings crossed the line. A low score is not reassurance: this check has never been shown on a real case on this band. |
| `rhythm.single.title` | ONE READING OVER THE LINE |
| `rhythm.single.body` | 1 of %d readings crossed the line. One reading alone is never treated as a flag. Sit still and run the check again. |
| `rhythm.candidate.title` | CANDIDATE EPISODE |
| `rhythm.candidate.body` | %d of %d readings crossed the line. This flags a candidate irregular-rhythm episode worth a second look. It is not a diagnosis. |
| `rhythm.noSignal.title` | NOT ENOUGH SIGNAL |
| `rhythm.noSignal.body` | Fewer than 3 of 4 readings had enough clean beats. Rest your arm and try again. |
| `rhythm.method` | No-fit score: how unpredictable each beat-to-beat change is (entropy, 0 to 2.48). The line at 2.26 is where 1 in 2000 readings from band wearers fell during development. It is brittle. The learned model runs on the laptop, on the band's synced readings. |
| `footer.wellness` | Wellness feature. Not a medical device. Nothing here is medical advice. |
| `sim.chip` | SIMULATED |
