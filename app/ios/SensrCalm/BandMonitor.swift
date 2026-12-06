import Foundation
import Combine
import Observation
import SensorBioSDK

/// One place that mirrors the SDK's band state for SwiftUI, cleans the live
/// streams, and answers "can a session start right now, and if not, why not".
///
/// Every SDK symbol here is from SDK_INTERFACE.md v7.0.0:
/// §3.2 @Published state (haveDevice, pairedDevice, connected, bluetoothAvailable,
/// worn, batteryLevel, recordingState), §3.4 streams (hr, rr), §6.2 hapticMotor,
/// §6.3 activeRecording / finishCurrentRecording / cancelCurrentRecording,
/// §6.3.1 isCoherenceAvailable.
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
    var coherenceAvailable: Bool = sensorBio.isCoherenceAvailable

    /// Non-nil while the SDK has a recording in flight (ours or one restored after an app kill).
    var runningRecordingLabel: String? = nil

    // Latest cleaned live values
    var latestHR: Int? = nil
    var latestHRAt: Date? = nil
    var latestBandBreathing: Int? = nil
    var latestBandBreathingAt: Date? = nil
    var lastHapticError: String? = nil

    /// Cleaned live heart rate (bpm), on the main queue.
    let heartRate = PassthroughSubject<Int, Never>()
    /// Cleaned live breathing rate from the band's `rr` stream (breaths/min), on the main queue.
    let bandBreathing = PassthroughSubject<Int, Never>()

    @ObservationIgnored private var subscriptions: Set<AnyCancellable> = []
    @ObservationIgnored private var hapticInFlight = false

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
        sensorBio.$isCoherenceAvailable.receive(on: DispatchQueue.main)
            .sink { [weak self] value in self?.coherenceAvailable = value }.store(in: &subscriptions)
        // `activeRecording` is not @Published; re-read it whenever recordingState moves.
        // receive(on:) hops asynchronously, so the property has its new value by then.
        sensorBio.$recordingState.receive(on: DispatchQueue.main)
            .sink { [weak self] _ in self?.refreshRunningRecording() }.store(in: &subscriptions)

        // §3.4: `hr` is PassthroughSubject<(Int, Int), Never>, "timestamp + value", bpm.
        sensorBio.hr.receive(on: DispatchQueue.main)
            .sink { [weak self] sample in
                guard let self, let bpm = BandMonitor.plausible(sample, in: 25...230) else { return }
                self.latestHR = bpm
                self.latestHRAt = Date()
                self.heartRate.send(bpm)
            }
            .store(in: &subscriptions)
        // §3.4: `rr` is PassthroughSubject<(Int, Int), Never>, "timestamp + value", breaths/min.
        sensorBio.rr.receive(on: DispatchQueue.main)
            .sink { [weak self] sample in
                guard let self, let brpm = BandMonitor.plausible(sample, in: 2...60) else { return }
                self.latestBandBreathing = brpm
                self.latestBandBreathingAt = Date()
                self.bandBreathing.send(brpm)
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
            print("SensrCalm: stream tuple looked reversed: \(sample)")
            return sample.0
        }
        return nil
    }

    func refreshRunningRecording() {
        guard let rec = sensorBio.activeRecording else {
            runningRecordingLabel = nil
            return
        }
        if rec.isCoherence {
            runningRecordingLabel = "a Calm (coherence) session"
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
                return "The band is already running \(what). End it or discard it before starting another."
            case .notConnected:
                return "The band isn't connected right now. Keep it close and unlocked; it usually reconnects within a minute."
            case .notWorn:
                return "The band says it isn't on a wrist. Put it on snugly, sensor against the skin."
            }
        }

        /// Blockers stop a start; the others are warnings the wearer can override.
        var blocksStart: Bool {
            switch self {
            case .noBand, .bluetoothOff, .recordingRunning: return true
            case .notConnected, .notWorn: return false
            }
        }
    }

    var issues: [Issue] {
        var list: [Issue] = []
        if !haveDevice { list.append(.noBand) }
        if haveDevice && !bluetoothAvailable { list.append(.bluetoothOff) }
        if let running = runningRecordingLabel { list.append(.recordingRunning(running)) }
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
                return "The band is already running a recording. End or discard it on the home screen, then try again."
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
