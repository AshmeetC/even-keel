import Foundation
import Observation
import UIKit
import SensorBioSDK

/// Which SDK recording carries the stream (Settings > Stream source). Which of
/// them makes `bbi` emit is silent in the SDK documents (CONTRACTS 4.2, RISKS R1).
enum StreamSource: String, CaseIterable {
    case activity, coherence, spotCheck

    var title: String {
        switch self {
        case .activity: return "Activity"
        case .coherence: return "Coherence"
        case .spotCheck: return "Spot check"
        }
    }

    var detail: String {
        switch self {
        case .activity: return "Open-ended activity recording. The default."
        case .coherence: return "Coherence recording, one hour long."
        case .spotCheck: return "Three-minute spot check that ends by itself. For testing which source carries beats."
        }
    }
}

enum StreamState: Equatable {
    case idle, starting, streaming, noBeats, stopping, failed(String)

    var word: String {
        switch self {
        case .idle: return "OFF"
        case .starting: return "STARTING"
        case .streaming: return "STREAMING"
        case .noBeats: return "NO BEATS"
        case .stopping: return "STOPPING"
        case .failed: return "FAILED"
        }
    }
}

/// SPEC section 4: one open-ended SDK recording runs under everything; Link,
/// Breathe and Rhythm lay their sessions over its beats and never start or stop
/// the band themselves (BREATHE and RHYTHM CHECK only call `start()` when it is off).
///
///     idle --start()--> starting --first beat--> streaming <--beats again-- noBeats
///                          | throws                  | no beat for 8 s ------^
///                          v                         v stop(upload:)
///                       failed(text)              stopping --> idle
///
/// The SDK's recording state enum is not printed in the documents, so this never
/// switches over it; it reads `sensorBio.activeRecording` (SDK L1503) instead,
/// once a second.
@Observable
final class RecordingController {
    static let shared = RecordingController()

    static let sourceKey = "stream.source"
    static let activityName = "Even Keel"
    static let minDuration: TimeInterval = 60
    static let coherenceDuration: TimeInterval = 3600
    static let spotCheckDuration: TimeInterval = 180

    var state: StreamState = .idle
    var startedAt: Date? = nil
    /// "Saving to Sensor Bio, up to a minute." while a stop with upload finalizes.
    var savingMessage: String? = nil
    /// True when a recording was already running at launch and was adopted; Home
    /// offers Continue and Stop while it is true.
    var adoptedAtLaunch: Bool = false

    private var storedSource: StreamSource

    /// Persisted in UserDefaults "stream.source". Takes effect at the next start.
    var source: StreamSource {
        get { storedSource }
        set {
            storedSource = newValue
            UserDefaults.standard.set(newValue.rawValue, forKey: RecordingController.sourceKey)
        }
    }

    /// Starting, streaming or noBeats.
    var isOn: Bool {
        switch state {
        case .starting, .streaming, .noBeats: return true
        case .idle, .stopping, .failed: return false
        }
    }

    var elapsed: TimeInterval {
        guard let startedAt else { return 0 }
        return max(0, Date().timeIntervalSince(startedAt))
    }

    /// SPEC section 4: under 60 s only the stop without upload is offered.
    var canUpload: Bool { isOn && elapsed >= RecordingController.minDuration }

    /// A hint while the stream starts but no beat has come (RISKS R1).
    var startingHint: String? {
        guard state == .starting, elapsed > 40 else { return nil }
        return "No beats after 40 s. Stop, choose another stream source in Settings, and start again."
    }

    /// Each start or adoption gets a number; a recording task that ends after the
    /// user stopped and restarted reports to a stale number and is ignored.
    @ObservationIgnored private var generation = 0
    /// The Task awaiting the SDK recording (record*(...) or awaitActiveRecordingCompletion()). Cancelling it
    /// cancels the recording (SDK L1378, L1509-1510); stop(upload: false) does that as well as the cancel call.
    @ObservationIgnored private var recordingTask: Task<Void, Never>? = nil
    @ObservationIgnored private var poller: Task<Void, Never>? = nil

    private init() {
        let saved = UserDefaults.standard.string(forKey: RecordingController.sourceKey)
        storedSource = saved.flatMap { StreamSource(rawValue: $0) } ?? .activity
        poller = Task { @MainActor [weak self] in
            self?.adoptAtLaunchIfRunning()
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                guard let self else { return }
                self.poll()
            }
        }
    }

    // MARK: Commands

    /// Starts the stream with the chosen source, or adopts a recording that is
    /// already running (SPEC section 4). Does nothing while on or stopping.
    @MainActor
    func start() {
        if isOn || state == .stopping { return }
        adoptedAtLaunch = false
        savingMessage = nil
        BeatHub.shared.resetClock()
        if sensorBio.activeRecording != nil {      // SDK L1503
            adopt()
            return
        }

        generation += 1
        let gen = generation
        let chosen = source
        state = .starting
        startedAt = Date()
        updateIdleTimer()

        recordingTask?.cancel()
        recordingTask = Task { @MainActor [weak self] in
            do {
                switch chosen {
                case .activity:
                    // SDK L1395-1399. Open-ended: returns after finishCurrentRecording() (SDK L1407).
                    try await sensorBio.recordActivity(activityName: RecordingController.activityName,
                                                       minDuration: RecordingController.minDuration)
                case .coherence:
                    // SDK L1558-1564. duration 3600: the default is 300 (SDK L1613).
                    try await sensorBio.startCoherence(activityName: RecordingController.activityName,
                                                       settings: .default,
                                                       duration: RecordingController.coherenceDuration,
                                                       minDuration: RecordingController.minDuration)
                case .spotCheck:
                    // SDK L1381-1385. Ends by itself after 3 minutes.
                    try await sensorBio.recordDetailedBiometrics(duration: RecordingController.spotCheckDuration,
                                                                 minDuration: RecordingController.minDuration)
                }
                self?.recordingEnded(generation: gen, error: nil)
            } catch {
                self?.recordingEnded(generation: gen, error: error)
            }
        }
    }

    /// `upload: false` discards at once (SDK L1505, synchronous per L1512): nothing goes
    /// to the Sensor Bio timeline; the app's own log keeps its sessions.
    /// `upload: true` asks the SDK to finish and submit (SDK L1401); finalize takes up
    /// to about 68 s (SDK L1432) and the state stays `stopping` until the record call returns.
    @MainActor
    func stop(upload: Bool) {
        adoptedAtLaunch = false
        if upload {
            guard isOn else { return }
            state = .stopping
            savingMessage = "Saving to Sensor Bio, up to a minute."
            sensorBio.finishCurrentRecording()     // SDK L1401
            updateIdleTimer()
            return
        }
        generation += 1                             // the running task's ending is no longer ours to report
        recordingTask?.cancel()
        recordingTask = nil
        // SDK L1505, synchronous (L1512). Called even if activeRecording reads nil, so a
        // recording whose start is still in flight is cancelled too.
        // VERIFY: SDK_INTERFACE.md L1505-1512 (silent on a call with nothing in flight; a no-op
        // is assumed). Fallback: wrap it in `if sensorBio.activeRecording != nil { ... }`.
        sensorBio.cancelCurrentRecording()
        state = .idle
        startedAt = nil
        savingMessage = nil
        updateIdleTimer()
        BandMonitor.shared.refreshRunningRecording()
    }

    /// Home's "Continue" after a launch adoption: keep the stream, hide the offer.
    @MainActor
    func keepAdopted() {
        adoptedAtLaunch = false
    }

    // MARK: Internals

    @MainActor
    private func adoptAtLaunchIfRunning() {
        guard state == .idle, sensorBio.activeRecording != nil else { return }
        adopt()
        adoptedAtLaunch = true
    }

    /// SPEC section 4: a recording that is already running (restored after an app kill,
    /// SDK L1489-1494) is attached to with awaitActiveRecordingCompletion() (SDK L1504)
    /// instead of starting another.
    @MainActor
    private func adopt() {
        guard let rec = sensorBio.activeRecording else { return }
        generation += 1
        let gen = generation
        startedAt = rec.startDate                   // SDK L1535
        if rec.isStopRequested {                    // SDK L1540: it is finalizing, not streaming
            state = .stopping
            savingMessage = "Saving to Sensor Bio, up to a minute."
        } else {
            state = .starting
        }
        updateIdleTimer()

        recordingTask?.cancel()
        recordingTask = Task { @MainActor [weak self] in
            do {
                try await sensorBio.awaitActiveRecordingCompletion()   // SDK L1504
                self?.recordingEnded(generation: gen, error: nil)
            } catch {
                self?.recordingEnded(generation: gen, error: error)
            }
        }
    }

    @MainActor
    private func recordingEnded(generation gen: Int, error: Error?) {
        guard gen == generation else { return }
        savingMessage = nil
        startedAt = nil
        adoptedAtLaunch = false
        if let error {
            state = .failed(RecordingErrorText.describe(error))
        } else {
            state = .idle
        }
        updateIdleTimer()
        BandMonitor.shared.refreshRunningRecording()
    }

    /// Once a second: refresh the band's running-recording label and move between
    /// starting, streaming and noBeats on BeatHub's count of beats in the last 8 s.
    @MainActor
    private func poll() {
        BandMonitor.shared.refreshRunningRecording()
        let hub = BeatHub.shared
        switch state {
        case .starting:
            if let last = hub.lastBeatAt, let started = startedAt, last >= started, hub.beatsInLast8s > 0 {
                state = .streaming
            }
        case .streaming:
            if hub.beatsInLast8s == 0 { state = .noBeats }
        case .noBeats:
            if hub.beatsInLast8s > 0 { state = .streaming }
        case .idle, .stopping, .failed:
            break
        }
    }

    /// SPEC section 4: the screen stays awake while the stream is on.
    @MainActor
    private func updateIdleTimer() {
        UIApplication.shared.isIdleTimerDisabled = isOn || state == .stopping
    }
}
