import Foundation
import Combine
import Observation
import SensorBioSDK
#if canImport(EvenKeelKit)
import EvenKeelKit
#endif

/// One place that mirrors the SDK's band state for SwiftUI, cleans the live
/// streams, and answers "can a session start right now, and if not, why not".
///
/// Every SDK symbol here is from SDK_INTERFACE.md v7.0.0:
/// §3.2 @Published state (haveDevice, pairedDevice, connected, bluetoothAvailable,
/// worn, batteryLevel, charging, recordingState), §3.4 streams (hr, hrv, rr, snr,
/// bbi, ppg; SDK L371-378), §6.2 userLED / hapticMotor (SDK L1298-1300),
/// §6.3 activeRecording / finishCurrentRecording / cancelCurrentRecording,
/// §6.3.1 isCoherenceAvailable.
///
/// Every stream subscription hops to the main queue (CONTRACTS 4.2: the SDK does
/// not say which queue the subjects emit on) and reads tuples as sample.0 / sample.1.
@Observable
final class BandMonitor {
    static let shared = BandMonitor()

    // Mirrors of SDK state
    var haveDevice: Bool = sensorBio.haveDevice
    var pairedDevice: SB_PairedDeviceState? = sensorBio.pairedDevice
    var connected: Bool = sensorBio.connected
    var bluetoothAvailable: Bool = sensorBio.bluetoothAvailable
    var worn: Bool? = sensorBio.worn
    var battery: Int? = sensorBio.batteryLevel
    var charging: Bool? = sensorBio.charging          // SDK L299
    var coherenceAvailable: Bool = sensorBio.isCoherenceAvailable

    /// Non-nil while the SDK has a recording in flight (ours or one restored after an app kill).
    var runningRecordingLabel: String? = nil

    // Latest cleaned live values
    var latestHR: Int? = nil
    var latestHRAt: Date? = nil
    var latestHRV: Int? = nil
    var latestHRVAt: Date? = nil
    var latestBandBreathing: Int? = nil
    var latestBandBreathingAt: Date? = nil
    /// Newest value of the SDK `snr` stream, dB (SDK L376).
    var latestSNR: Double? = nil
    var latestSNRAt: Date? = nil
    var lastHapticError: String? = nil
    var lastLEDError: String? = nil

    /// Cleaned live heart rate (bpm), on the main queue.
    let heartRate = PassthroughSubject<Int, Never>()
    /// Cleaned live breathing rate from the band's `rr` stream (breaths/min), on the main queue.
    let bandBreathing = PassthroughSubject<Int, Never>()

    /// Per-stream event meters for the Signal screen. Not observed: the Signal
    /// screen re-reads them on a timer, so 50 Hz `ppg` does not redraw every view.
    let meters = BandStreamMeters()

    @ObservationIgnored private var subscriptions: Set<AnyCancellable> = []
    @ObservationIgnored private var hapticInFlight = false
    @ObservationIgnored private var ledInFlight = false
    @ObservationIgnored private var bbiSwapLogged = false

    private init() {
        sensorBio.$haveDevice.receive(on: DispatchQueue.main)
            .sink { [weak self] value in self?.haveDevice = value }.store(in: &subscriptions)
        sensorBio.$pairedDevice.receive(on: DispatchQueue.main)
            .sink { [weak self] value in self?.pairedDevice = value }.store(in: &subscriptions)
        sensorBio.$connected.receive(on: DispatchQueue.main)
            .sink { [weak self] value in self?.connected = value }.store(in: &subscriptions)
        sensorBio.$bluetoothAvailable.receive(on: DispatchQueue.main)
            .sink { [weak self] value in self?.bluetoothAvailable = value }.store(in: &subscriptions)
        sensorBio.$worn.receive(on: DispatchQueue.main)
            .sink { [weak self] value in self?.worn = value }.store(in: &subscriptions)
        sensorBio.$batteryLevel.receive(on: DispatchQueue.main)
            .sink { [weak self] value in self?.battery = value }.store(in: &subscriptions)
        // SDK L299: `charging: Bool?` is in the @Published device telemetry table.
        sensorBio.$charging.receive(on: DispatchQueue.main)
            .sink { [weak self] value in self?.charging = value }.store(in: &subscriptions)
        sensorBio.$isCoherenceAvailable.receive(on: DispatchQueue.main)
            .sink { [weak self] value in self?.coherenceAvailable = value }.store(in: &subscriptions)
        // `activeRecording` is not @Published; re-read it whenever recordingState moves.
        // receive(on:) hops asynchronously, so the property has its new value by then.
        // VERIFY: SDK_INTERFACE.md L1411 (says recordingState is @Published; L1468 lists it
        // without the attribute). Fallback (WORK_PACKAGES P0): delete these two lines;
        // RecordingController polls sensorBio.activeRecording once a second and calls
        // refreshRunningRecording() itself, so nothing else changes.
        sensorBio.$recordingState.receive(on: DispatchQueue.main)
            .sink { [weak self] _ in self?.refreshRunningRecording() }.store(in: &subscriptions)

        // SDK L372: `hr` is PassthroughSubject<(Int, Int), Never>, "timestamp + value", bpm.
        sensorBio.hr.receive(on: DispatchQueue.main)
            .sink { [weak self] sample in
                guard let self else { return }
                self.meters.hr.record("(\(sample.0), \(sample.1))")
                guard let bpm = BandMonitor.plausible(sample, in: 25...230) else { return }
                self.latestHR = bpm
                self.latestHRAt = Date()
                self.heartRate.send(bpm)
            }
            .store(in: &subscriptions)
        // SDK L373: `hrv` is PassthroughSubject<(Int, Int), Never>, ms. Signal screen only.
        sensorBio.hrv.receive(on: DispatchQueue.main)
            .sink { [weak self] sample in
                guard let self else { return }
                self.meters.hrv.record("(\(sample.0), \(sample.1))")
                guard let ms = BandMonitor.plausible(sample, in: 1...3000) else { return }
                self.latestHRV = ms
                self.latestHRVAt = Date()
            }
            .store(in: &subscriptions)
        // SDK L374: `rr` is PassthroughSubject<(Int, Int), Never>, "timestamp + value", breaths/min.
        sensorBio.rr.receive(on: DispatchQueue.main)
            .sink { [weak self] sample in
                guard let self else { return }
                self.meters.rr.record("(\(sample.0), \(sample.1))")
                guard let brpm = BandMonitor.plausible(sample, in: 2...60) else { return }
                self.latestBandBreathing = brpm
                self.latestBandBreathingAt = Date()
                self.bandBreathing.send(brpm)
            }
            .store(in: &subscriptions)
        // SDK L376: `snr` is PassthroughSubject<(Int, Float), Never>, dB.
        sensorBio.snr.receive(on: DispatchQueue.main)
            .sink { [weak self] sample in
                guard let self else { return }
                self.meters.snr.record("(\(sample.0), \(sample.1))")
                let value = Double(sample.1)
                guard value.isFinite else { return }
                self.latestSNR = value
                self.latestSNRAt = Date()
            }
            .store(in: &subscriptions)
        // SDK L377: `bbi` is PassthroughSubject<(Int64, Int), Never>, ms. When it emits,
        // and the unit of the timestamp, are silent (CONTRACTS 4.2; RISKS R1, R2):
        // BeatHub batches and BeatClock decides the time base.
        // VERIFY: SDK_INTERFACE.md L377 (silent on when bbi emits and on the timestamp unit).
        // Fallback (CONTRACTS 4.2): Settings > Stream source (Activity, Coherence, Spot check),
        // BeatClock's unit guess and cumulative clock, the swap below for a reversed tuple.
        sensorBio.bbi.receive(on: DispatchQueue.main)
            .sink { [weak self] sample in
                guard let self else { return }
                self.meters.bbi.record("(\(sample.0), \(sample.1))")
                guard let beat = self.plausibleBeat(sample) else { return }
                BeatHub.shared.ingest(raw: beat.raw, rrMs: beat.rrMs)
            }
            .store(in: &subscriptions)
        // SDK L378: `ppg` is PassthroughSubject<(Int64, Float), Never>, raw. Channel and
        // rate are silent (CONTRACTS 4.2): BeatHub measures the rate.
        // VERIFY: SDK_INTERFACE.md L378 (channel, rate, one sample per event). Fallback
        // (CONTRACTS 4.2): rate measured over 5 s; the relay sends ppg only at 48...52 Hz.
        sensorBio.ppg.receive(on: DispatchQueue.main)
            .sink { [weak self] sample in
                guard let self else { return }
                self.meters.ppg.record("(\(sample.0), \(sample.1))")
                let value = Double(sample.1)
                guard value.isFinite else { return }
                // CONTRACTS 1.1: ppg.t0_ms is Unix ms. The stamp's unit is silent (SDK L378), so use it only when
                // it converts (BeatClock's magnitude rule) to within 5 s of the phone clock; else arrival time.
                let arrivalMs = BeatHub.unixMs()
                let tMs: Int64
                if let converted = BeatClock.unixMs(fromRaw: sample.0), abs(converted - arrivalMs) <= 5_000 {
                    tMs = converted
                } else {
                    tMs = arrivalMs
                }
                BeatHub.shared.optical.send((tMs: tMs, value: value))
            }
            .store(in: &subscriptions)

        refreshRunningRecording()
    }

    /// The interface documents the tuple as (timestamp, value). The fallback to
    /// `.0` only exists in case that order turns out reversed on device; it is
    /// logged so the team can see it in the Xcode console.
    private static func plausible(_ sample: (Int, Int), in range: ClosedRange<Int>) -> Int? {
        if range.contains(sample.1) { return sample.1 }
        if range.contains(sample.0) {
            print("EvenKeel: stream tuple looked reversed: \(sample)")
            return sample.0
        }
        return nil
    }

    /// CONTRACTS 4.2: the interval must be 100...5000 ms. If `.1` is not and `.0` is,
    /// the order is taken as reversed (printed once). Otherwise the event is dropped.
    private func plausibleBeat(_ sample: (Int64, Int)) -> (raw: Int64, rrMs: Int)? {
        if (100...5000).contains(sample.1) {
            return (raw: sample.0, rrMs: sample.1)
        }
        if (100...5000).contains(sample.0) {
            if !bbiSwapLogged {
                bbiSwapLogged = true
                print("EvenKeel: bbi tuple looked reversed, swapping: \(sample)")
            }
            return (raw: Int64(sample.1), rrMs: Int(sample.0))
        }
        return nil
    }

    func refreshRunningRecording() {
        guard let rec = sensorBio.activeRecording else {
            runningRecordingLabel = nil
            return
        }
        if rec.isCoherence {
            runningRecordingLabel = "a coherence recording"
        } else if let name = rec.activityName, !name.isEmpty {
            runningRecordingLabel = "an activity recording (\(name))"
        } else if let name = rec.sessionName, !name.isEmpty {
            runningRecordingLabel = "a recording (\(name))"
        } else {
            runningRecordingLabel = "a \(rec.kind.rawValue) recording"
        }
    }

    /// Live heart rate only if it arrived in the last 10 seconds.
    var freshHR: Int? {
        guard let at = latestHRAt, Date().timeIntervalSince(at) < 10 else { return nil }
        return latestHR
    }

    /// Live SNR (dB) only if it arrived in the last 10 seconds (CONTRACTS 1.1 `snr`).
    var freshSNR: Double? {
        guard let at = latestSNRAt, Date().timeIntervalSince(at) <= 10 else { return nil }
        return latestSNR
    }

    var freshBandBreathing: Int? {
        guard let at = latestBandBreathingAt, Date().timeIntervalSince(at) < 60 else { return nil }
        return latestBandBreathing
    }

    // MARK: Pre-flight

    enum Issue: Identifiable, Equatable {
        case noBand, bluetoothOff, recordingRunning(String), notConnected, notWorn

        var id: String {
            switch self {
            case .noBand: return "noBand"
            case .bluetoothOff: return "bluetoothOff"
            case .recordingRunning: return "recordingRunning"
            case .notConnected: return "notConnected"
            case .notWorn: return "notWorn"
            }
        }

        var message: String {
            switch self {
            case .noBand:
                return "No band is paired with this app yet. Pair it first (Settings > Pair band)."
            case .bluetoothOff:
                return "Bluetooth is off, or this app isn't allowed to use it. Turn it on in Control Center, or allow it in Settings > Privacy & Security > Bluetooth."
            case .recordingRunning(let what):
                return "The band is still running \(what) from before. Continue uses it for the stream; Stop discards it without saving."
            case .notConnected:
                return "The band isn't connected right now. Keep it close and unlocked; it usually reconnects within a minute."
            case .notWorn:
                return "The band says it isn't on a wrist. Put it on snugly, sensor against the skin."
            }
        }

        /// Blockers stop a start; the others are warnings the wearer can override.
        /// A recording left running is not a blocker: RecordingController.start()
        /// adopts it instead of starting another (SPEC section 4).
        var blocksStart: Bool {
            switch self {
            case .noBand, .bluetoothOff: return true
            case .recordingRunning, .notConnected, .notWorn: return false
            }
        }
    }

    var issues: [Issue] {
        var list: [Issue] = []
        if !haveDevice { list.append(.noBand) }
        if haveDevice && !bluetoothAvailable { list.append(.bluetoothOff) }
        // Only a recording the stream controller has not taken over is a problem.
        if let running = runningRecordingLabel, !RecordingController.shared.isOn,
           RecordingController.shared.state != .stopping {
            list.append(.recordingRunning(running))
        }
        if haveDevice && bluetoothAvailable && !connected { list.append(.notConnected) }
        if haveDevice && worn == false { list.append(.notWorn) }
        return list
    }

    var blockers: [Issue] { issues.filter { $0.blocksStart } }
    var warnings: [Issue] { issues.filter { !$0.blocksStart } }

    // MARK: Commands

    /// §6.3: End the recording in flight and submit it.
    func endRunningRecording() {
        sensorBio.finishCurrentRecording()
    }

    /// §6.3: Discard the recording in flight without submitting. @MainActor in the SDK.
    @MainActor
    func discardRunningRecording() {
        sensorBio.cancelCurrentRecording()
        refreshRunningRecording()
    }

    /// §6.2 hapticMotor(pulse:intensity:for:). Intensity is 0...100 per the Android
    /// interface ("intensity is 0..100%"); the iOS file gives no range. Skips a
    /// cue if the previous one is still being written, so cues never pile up.
    /// Only reachable from Settings > Test buzz (SPEC 6.3: no vibration in a session).
    @MainActor
    @discardableResult
    func buzz(pulse: Bool, intensity: Int, seconds: Int) async -> Bool {
        guard !hapticInFlight else { return false }
        hapticInFlight = true
        defer { hapticInFlight = false }
        do {
            try await sensorBio.hapticMotor(pulse: pulse, intensity: max(0, min(100, intensity)), for: max(1, seconds))
            lastHapticError = nil
            return true
        } catch {
            lastHapticError = "The band didn't take the vibration command (\(error.localizedDescription)). Follow the screen instead."
            return false
        }
    }

    /// SDK L1298-1299: userLED(red:green:blue:blink:for:) async throws. Same in-flight
    /// guard as `buzz`: a call made while the previous one has not returned is skipped
    /// and answers false. Whether the band accepts it during a recording is silent
    /// (CONTRACTS 4.4, RISKS R8).
    // VERIFY: SDK_INTERFACE.md L1298-1299 (signature confirmed; acceptance during a
    // recording and effect on the optical reading are silent). Fallback: leave the cue off.
    @MainActor
    @discardableResult
    func led(red: Bool = false, green: Bool = false, blue: Bool = false, blink: Bool = false, seconds: Int) async -> Bool {
        guard !ledInFlight else { return false }
        ledInFlight = true
        defer { ledInFlight = false }
        do {
            try await sensorBio.userLED(red: red, green: green, blue: blue, blink: blink, for: max(1, seconds))
            lastLEDError = nil
            return true
        } catch {
            lastLEDError = "The band didn't take the light command (\(error.localizedDescription))."
            return false
        }
    }
}

// MARK: - Stream meters (Signal screen)

/// Counts events of one SDK stream and keeps its last three raw tuples as text.
/// Written and read on the main queue only.
final class StreamMeter {
    let name: String
    private(set) var total = 0
    private(set) var lastTuples: [String] = []
    private var times: [Date] = []

    init(_ name: String) {
        self.name = name
    }

    func record(_ tuple: String) {
        let now = Date()
        total += 1
        times.append(now)
        while let first = times.first, now.timeIntervalSince(first) > 5 {
            times.removeFirst()
        }
        lastTuples.append(tuple)
        if lastTuples.count > 3 { lastTuples.removeFirst(lastTuples.count - 3) }
    }

    /// Events in the last 5 seconds.
    func eventsInLast5s(now: Date = Date()) -> Int {
        times.filter { now.timeIntervalSince($0) <= 5 }.count
    }

    /// Events per second, averaged over the last 5 seconds.
    func perSecond(now: Date = Date()) -> Double {
        Double(eventsInLast5s(now: now)) / 5.0
    }
}

final class BandStreamMeters {
    let hr = StreamMeter("hr")
    let hrv = StreamMeter("hrv")
    let rr = StreamMeter("rr")
    let snr = StreamMeter("snr")
    let bbi = StreamMeter("bbi")
    let ppg = StreamMeter("ppg")

    var all: [StreamMeter] { [hr, hrv, rr, snr, bbi, ppg] }
}

/// Readable text for the errors a recording can throw (§6.3 SB_RecordingError).
enum RecordingErrorText {
    static func describe(_ error: Error) -> String {
        if error is CancellationError {
            return "The session was stopped and not saved."
        }
        if let rec = error as? SB_RecordingError {
            switch rec {
            case .alreadyRecording:
                return "The band is already running a recording. Stop it on the home screen, then try again."
            case .noPairedDevice:
                return "No band is paired. Pair it in Settings first."
            case .bleStartFailed(let underlying):
                return "The band didn't start recording. Check that Bluetooth is on and the band is close and charged. (\(underlying.localizedDescription))"
            case .bleStopFailed(let underlying):
                return "The band didn't confirm the stop; it will be retried when it next connects. (\(underlying.localizedDescription))"
            case .tooShort(let elapsed, let minimum):
                return "Too short to save: \(Int(elapsed)) s recorded, at least \(Int(minimum)) s needed."
            case .insufficientData:
                return "Not enough beat-to-beat data to score this recording."
            @unknown default:
                return "Recording error: \(String(describing: rec))"
            }
        }
        if error is SB_AuthError {
            return RegisterFormState.describe(error)
        }
        return error.localizedDescription
    }
}

/// mm:ss
func clockText(_ seconds: TimeInterval) -> String {
    let s = max(0, Int(seconds.rounded()))
    return String(format: "%d:%02d", s / 60, s % 60)
}
