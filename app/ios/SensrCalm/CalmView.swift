import SwiftUI
import Combine
import Observation
import SensorBioSDK

// MARK: - Result

/// What the result screen says and what goes into the session log.
struct CalmResult: Equatable {
    var start: Date
    var duration: TimeInterval
    var heartRateStart: Double?        // mean bpm, first 30 s
    var heartRateEnd: Double?          // mean bpm, last 30 s
    var breathingStart: Double?        // median breaths/min, first 30 s of readings
    var breathingEnd: Double?          // median breaths/min, last 30 s
    var breathingSource: String?       // "coherence", "band_rr" or "coherence_session_mean"
    var meanAlignment: Double?         // SB_CoherenceReport.meanAlignment, 0...1
    var percentInHigh: Double?         // SB_CoherenceReport.percentInHigh, 0...100

    /// Settled = breathing at the end was 8 a minute or less. nil = no breathing rate.
    var settled: Bool? {
        guard let breathingEnd else { return nil }
        return breathingEnd <= CalmSession.settledThreshold
    }

    var headline: String {
        switch settled {
        case .some(true): return "You settled"
        case .some(false): return "Not settled this time"
        case .none: return "Couldn't tell this time"
        }
    }

    var breathingSentence: String {
        guard let end = breathingEnd else {
            return "The band didn't report a breathing rate, so the app can't say whether your breathing slowed to 8 a minute or less."
        }
        let endText = String(format: "%.0f", end)
        let window = breathingSource == "coherence_session_mean" ? "on average over the session" : "in the last 30 seconds"
        var text: String
        if end <= CalmSession.settledThreshold {
            text = "Your breathing slowed to about \(endText) a minute \(window). That is 8 or less, so it counts as settled."
        } else {
            text = "Your breathing was about \(endText) a minute \(window). That is above 8, so it didn't settle this time."
        }
        if let start = breathingStart, breathingSource != "coherence_session_mean" {
            text += " It started at about \(String(format: "%.0f", start)) a minute."
        }
        return text
    }

    var heartSentence: String {
        guard let a = heartRateStart, let b = heartRateEnd else {
            return "There wasn't enough heart rate data at the start and the end to compare."
        }
        let delta = b - a
        let from = String(format: "%.0f", a), to = String(format: "%.0f", b)
        if abs(delta) < 2 {
            return "Heart rate stayed about the same: \(from) bpm in the first 30 seconds, \(to) bpm in the last 30."
        } else if delta < 0 {
            return "Heart rate came down from \(from) bpm in the first 30 seconds to \(to) bpm in the last 30 (\(String(format: "%.0f", -delta)) lower)."
        } else {
            return "Heart rate went up from \(from) bpm in the first 30 seconds to \(to) bpm in the last 30 (\(String(format: "%.0f", delta)) higher)."
        }
    }
}

// MARK: - Session

/// Runs one Calm session: a 3-minute cardiac coherence session on the SDK
/// (§6.3.1 startCoherence) plus a breathing pacer on the band and the screen.
///
/// Pacer: 4 s in, 6 s out = 10 s per breath = 6 breaths a minute, the usual
/// "resonance" pace for slow-breathing practice, with the out-breath longer than
/// the in-breath. The band gets one cue at the start of each phase, and the two
/// cues feel different so they can be followed with eyes closed:
///   in-breath starts:  one steady 1 s buzz   (hapticMotor pulse: false, for: 1)
///   out-breath starts: 2 s of pulsing         (hapticMotor pulse: true,  for: 2)
/// The motor runs at most 3 s in every 10 s, which leaves most of each breath
/// free of motor vibration under the optical sensor.
@Observable
final class CalmSession {
    static let shared = CalmSession()

    static let sessionSeconds: TimeInterval = 180
    static let minSeconds: TimeInterval = 60
    static let inhaleSeconds: Double = 4
    static let exhaleSeconds: Double = 6
    static let settledThreshold: Double = 8
    static let activityName = "Calm"

    enum Phase: Equatable { case ready, running, results, failed(String) }
    enum Breath { case inhale, exhale }

    var phase: Phase = .ready
    var breath: Breath = .exhale
    var breathCount = 0
    var elapsed: TimeInterval = 0
    var reading: SB_CoherenceReading? = nil
    var result: CalmResult? = nil
    var saveStatus: String? = nil

    @ObservationIgnored private var startedAt: Date? = nil
    @ObservationIgnored private var endedAt: Date? = nil
    @ObservationIgnored private var hrSamples: [(Date, Double)] = []
    @ObservationIgnored private var coherenceBreathing: [(Date, Double)] = []
    @ObservationIgnored private var bandBreathing: [(Date, Double)] = []
    @ObservationIgnored private var subscriptions: Set<AnyCancellable> = []
    @ObservationIgnored private var sdkTask: Task<Void, Never>? = nil
    @ObservationIgnored private var clockTask: Task<Void, Never>? = nil
    @ObservationIgnored private var logEntryID: UUID? = nil

    private init() {
        BandMonitor.shared.heartRate
            .sink { [weak self] bpm in self?.ingestHeartRate(bpm) }
            .store(in: &subscriptions)
        BandMonitor.shared.bandBreathing
            .sink { [weak self] brpm in self?.ingestBandBreathing(brpm) }
            .store(in: &subscriptions)
        // §6.3.1: coherence emits on the main queue, per beat and once a second.
        sensorBio.coherence
            .receive(on: DispatchQueue.main)
            .sink { [weak self] reading in self?.ingestReading(reading) }
            .store(in: &subscriptions)
        // §6.3.1: the subject and the lookup method share a name, so the type is spelled out.
        let reports: PassthroughSubject<SB_CoherenceReport, Never> = sensorBio.coherenceReport
        reports
            .receive(on: DispatchQueue.main)
            .sink { [weak self] report in self?.ingestReport(report) }
            .store(in: &subscriptions)
    }

    // MARK: Controls

    @MainActor
    func start(hapticsOn: Bool, intensity: Int) {
        guard phase != .running else { return }
        reset()
        phase = .running
        let start = Date()
        startedAt = start

        var settings = SB_CoherenceSettings.default
        settings.inhaleSeconds = CalmSession.inhaleSeconds
        settings.exhaleSeconds = CalmSession.exhaleSeconds
        let coherenceSettings = settings

        sdkTask = Task { @MainActor [weak self] in
            do {
                try await sensorBio.startCoherence(
                    activityName: CalmSession.activityName,
                    settings: coherenceSettings,
                    duration: CalmSession.sessionSeconds,
                    minDuration: CalmSession.minSeconds
                )
                self?.sdkFinished(error: nil)
            } catch {
                self?.sdkFinished(error: error)
            }
        }
        clockTask = Task { @MainActor [weak self] in
            await self?.runClock(start: start, hapticsOn: hapticsOn, intensity: intensity)
        }
    }

    /// End before 3 minutes and keep what was recorded (SDK: endCoherence()).
    @MainActor
    func endEarly() {
        guard phase == .running else { return }
        sensorBio.endCoherence()
        finishLocally()
    }

    /// Stop and save nothing (SDK: cancelCurrentRecording()).
    @MainActor
    func discard() {
        clockTask?.cancel()
        sensorBio.cancelCurrentRecording()
        sdkTask?.cancel()
        reset()
    }

    @MainActor
    func reset() {
        clockTask?.cancel()
        clockTask = nil
        sdkTask = nil
        phase = .ready
        breath = .exhale
        breathCount = 0
        elapsed = 0
        reading = nil
        result = nil
        saveStatus = nil
        startedAt = nil
        endedAt = nil
        hrSamples = []
        coherenceBreathing = []
        bandBreathing = []
        logEntryID = nil
    }

    // MARK: Clock and pacer

    @MainActor
    private func runClock(start: Date, hapticsOn: Bool, intensity: Int) async {
        var nextCue = start
        var cueIsInhale = true
        while !Task.isCancelled && phase == .running {
            let now = Date()
            elapsed = now.timeIntervalSince(start)
            if elapsed >= CalmSession.sessionSeconds {
                // The SDK ends its own countdown at the same target and then
                // finalizes (post-stop sync, up to about a minute); show results now.
                finishLocally()
                break
            }
            if now >= nextCue {
                breath = cueIsInhale ? .inhale : .exhale
                breathCount += 1
                if hapticsOn {
                    let pulse = !cueIsInhale
                    let seconds = cueIsInhale ? 1 : 2
                    Task { @MainActor in
                        await BandMonitor.shared.buzz(pulse: pulse, intensity: intensity, seconds: seconds)
                    }
                }
                nextCue = nextCue.addingTimeInterval(cueIsInhale ? CalmSession.inhaleSeconds : CalmSession.exhaleSeconds)
                cueIsInhale.toggle()
            }
            try? await Task.sleep(for: .milliseconds(100))
        }
    }

    @MainActor
    private func finishLocally() {
        guard phase == .running, let start = startedAt else { return }
        clockTask?.cancel()
        let end = Date()
        endedAt = end
        elapsed = min(end.timeIntervalSince(start), CalmSession.sessionSeconds)
        let computed = computeResult(start: start, end: end)
        result = computed
        phase = .results
        if saveStatus == nil {
            saveStatus = "Saving to your Sensor Bio timeline… (the band syncs first; this can take up to a minute)"
        }
        let entry = SessionLogEntry(
            kind: "calm",
            startTime: start,
            durationSeconds: Int(computed.duration.rounded()),
            heartRateStart: computed.heartRateStart,
            heartRateEnd: computed.heartRateEnd,
            breathingRateStart: computed.breathingStart,
            breathingRateEnd: computed.breathingEnd,
            breathingSource: computed.breathingSource,
            settled: computed.settled,
            meanAlignment: computed.meanAlignment
        )
        logEntryID = entry.id
        SessionLogStore.shared.add(entry)
    }

    @MainActor
    private func sdkFinished(error: Error?) {
        sdkTask = nil
        switch phase {
        case .ready, .failed:
            return   // discarded, or already reported
        case .running:
            if let error {
                clockTask?.cancel()
                if elapsed >= CalmSession.minSeconds {
                    finishLocally()
                    saveStatus = "Not saved to Sensor Bio: \(RecordingErrorText.describe(error))"
                } else if error is CancellationError {
                    reset()
                } else {
                    phase = .failed(RecordingErrorText.describe(error))
                }
            } else {
                // The SDK finished before our clock (it counts from when the band started).
                finishLocally()
                saveStatus = "Saved to your Sensor Bio timeline."
            }
        case .results:
            saveStatus = error == nil
                ? "Saved to your Sensor Bio timeline."
                : "Not saved to Sensor Bio: \(RecordingErrorText.describe(error!))"
        }
    }

    // MARK: Inputs

    private func ingestHeartRate(_ bpm: Int) {
        guard phase == .running else { return }
        hrSamples.append((Date(), Double(bpm)))
    }

    private func ingestBandBreathing(_ brpm: Int) {
        guard phase == .running else { return }
        bandBreathing.append((Date(), Double(brpm)))
    }

    private func ingestReading(_ r: SB_CoherenceReading) {
        guard phase == .running else { return }
        reading = r
        if let bpm = r.breathsPerMinute, bpm >= 2, bpm <= 30 {
            coherenceBreathing.append((Date(), bpm))
        }
    }

    private func ingestReport(_ report: SB_CoherenceReport) {
        // Only take the report for the session this screen ran.
        guard var current = result, let start = startedAt,
              abs(report.startDate.timeIntervalSince(start)) < 120 else { return }
        current.meanAlignment = report.meanAlignment
        current.percentInHigh = report.percentInHigh
        if current.breathingEnd == nil, let mean = report.breathsPerMinute {
            current.breathingEnd = mean
            current.breathingSource = "coherence_session_mean"
        }
        result = current
        if let id = logEntryID,
           var entry = SessionLogStore.shared.entries.first(where: { $0.id == id }) {
            entry.meanAlignment = current.meanAlignment
            entry.breathingRateEnd = current.breathingEnd
            entry.breathingSource = current.breathingSource
            entry.settled = current.settled
            SessionLogStore.shared.update(entry)
        }
    }

    // MARK: Maths

    private func computeResult(start: Date, end: Date) -> CalmResult {
        let first30 = start...start.addingTimeInterval(30)
        let last30 = end.addingTimeInterval(-30)...end

        let hrStart = mean(hrSamples.filter { first30.contains($0.0) }.map { $0.1 })
        let hrEnd = mean(hrSamples.filter { last30.contains($0.0) }.map { $0.1 })

        // Breathing: coherence readings first (the SDK's breathsPerMinute), the
        // band's rr stream if coherence found no breathing wave. The first
        // coherence reading needs about 18 s, so "start" is the first 30 s of readings.
        var source: String? = nil
        var brStart: Double? = nil
        var brEnd = median(coherenceBreathing.filter { last30.contains($0.0) }.map { $0.1 })
        if brEnd != nil {
            source = "coherence"
            if let firstAt = coherenceBreathing.first?.0 {
                let window = firstAt...firstAt.addingTimeInterval(30)
                brStart = median(coherenceBreathing.filter { window.contains($0.0) }.map { $0.1 })
            }
        } else {
            brEnd = median(bandBreathing.filter { last30.contains($0.0) }.map { $0.1 })
            if brEnd != nil {
                source = "band_rr"
                if let firstAt = bandBreathing.first?.0 {
                    let window = firstAt...firstAt.addingTimeInterval(30)
                    brStart = median(bandBreathing.filter { window.contains($0.0) }.map { $0.1 })
                }
            }
        }

        return CalmResult(
            start: start,
            duration: min(end.timeIntervalSince(start), CalmSession.sessionSeconds),
            heartRateStart: hrStart,
            heartRateEnd: hrEnd,
            breathingStart: brStart,
            breathingEnd: brEnd,
            breathingSource: source,
            meanAlignment: nil,
            percentInHigh: nil
        )
    }

    private func mean(_ values: [Double]) -> Double? {
        values.isEmpty ? nil : values.reduce(0, +) / Double(values.count)
    }

    private func median(_ values: [Double]) -> Double? {
        guard !values.isEmpty else { return nil }
        let sorted = values.sorted()
        let mid = sorted.count / 2
        return sorted.count % 2 == 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
    }

    // MARK: Display helpers

    /// Wording for each SB_CoherenceReason (§6.3.1 says display is the app's job,
    /// and that .holdSteady needs wording that suits a wrist band).
    static func reasonText(_ reason: SB_CoherenceReason) -> String {
        switch reason {
        case .learning: return "Learning your rhythm…"
        case .rebuilding: return "Lost a few beats; starting the reading again."
        case .waitingFresh: return "Waiting for fresh beats from the band."
        case .holdSteady: return "Rest your arm and keep the band snug."
        case .lowVariation: return "Little rhythm change yet; keep following the pacer."
        case .early: return "First reading coming up…"
        case .active: return ""
        @unknown default: return ""
        }
    }

    static func alignmentBand(_ value: Double) -> String {
        let s = SB_CoherenceSettings.default
        if value >= s.highMin { return "high" }
        if value >= s.mediumMin { return "medium" }
        return "low"
    }
}

// MARK: - Views

struct CalmView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var session = CalmSession.shared
    @State private var band = BandMonitor.shared
    @AppStorage("pacer.haptics") private var hapticsOn: Bool = true
    @AppStorage("pacer.intensity") private var intensity: Double = 60
    @State private var confirmWarnings = false

    var body: some View {
        NavigationStack {
            content
                .navigationTitle("Calm")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) {
                        if session.phase != .running {
                            Button("Close") {
                                if session.phase != .ready { session.reset() }
                                dismiss()
                            }
                        }
                    }
                }
        }
        .interactiveDismissDisabled(session.phase == .running)
    }

    @ViewBuilder
    private var content: some View {
        switch session.phase {
        case .ready:
            readyView
        case .running:
            runningView
        case .results:
            if let result = session.result {
                CalmResultView(result: result, saveStatus: session.saveStatus) {
                    session.reset()
                    dismiss()
                }
            }
        case .failed(let message):
            List {
                Section {
                    Label(message, systemImage: "exclamationmark.triangle.fill").foregroundStyle(.orange)
                }
                Section {
                    Button("Try again") { session.reset() }
                }
            }
        }
    }

    private var readyView: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Three minutes of slow breathing, about 6 breaths a minute.")
                        .font(.headline)
                    Text("Breathe in for 4 seconds when the band gives one steady buzz. Breathe out for 6 seconds when it pulses. The circle on screen follows the same rhythm.")
                    Text("Sit still and rest your arm; the band reads your pulse at the wrist.")
                        .foregroundStyle(.secondary)
                }
                .padding(.vertical, 4)
            }

            if !band.coherenceAvailable {
                Section {
                    Text("Your organization hasn't switched on the cardiac coherence algorithm for phones. The session still runs and shows live readings, but no coherence package is uploaded.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }

            IssueSections(issues: band.issues)

            Section {
                Toggle("Vibrate the band as a pacer", isOn: $hapticsOn)
                Button {
                    if band.warnings.isEmpty {
                        session.start(hapticsOn: hapticsOn, intensity: Int(intensity))
                    } else {
                        confirmWarnings = true
                    }
                } label: {
                    HStack {
                        Spacer()
                        Label("Start Calm", systemImage: "wind").font(.title3.bold())
                        Spacer()
                    }
                    .padding(.vertical, 6)
                }
                .disabled(!band.blockers.isEmpty)
            }
        }
        .confirmationDialog("Start anyway?", isPresented: $confirmWarnings, titleVisibility: .visible) {
            Button("Start anyway") { session.start(hapticsOn: hapticsOn, intensity: Int(intensity)) }
        } message: {
            Text(band.warnings.map { $0.message }.joined(separator: "\n"))
        }
    }

    private var runningView: some View {
        ScrollView {
            VStack(spacing: 20) {
                PacerView(breath: session.breath, count: session.breathCount)
                    .padding(.top, 12)

                Text("\(clockText(CalmSession.sessionSeconds - session.elapsed)) left")
                    .font(.title3.monospacedDigit())
                    .foregroundStyle(.secondary)

                HStack(spacing: 12) {
                    StatTile(title: "Heart rate",
                             value: band.freshHR.map { "\($0)" } ?? "–",
                             unit: "bpm")
                    StatTile(title: "Breathing",
                             value: breathingText,
                             unit: "/min",
                             detail: band.freshBandBreathing.map { "band: \($0)/min" })
                    StatTile(title: "Alignment",
                             value: session.reading?.alignment.map { "\(Int(($0 * 100).rounded()))" } ?? "–",
                             unit: "%",
                             detail: session.reading?.alignment.map { CalmSession.alignmentBand($0) })
                }
                .padding(.horizontal)

                if let reading = session.reading {
                    let text = CalmSession.reasonText(reading.reason)
                    if !text.isEmpty {
                        Text(text).font(.callout).foregroundStyle(.secondary)
                    }
                } else {
                    Text("Waiting for the first beats…").font(.callout).foregroundStyle(.secondary)
                }

                LiveBanners(band: band)
                    .padding(.horizontal)

                VStack(spacing: 10) {
                    Button {
                        session.endEarly()
                    } label: {
                        Text("End now and save").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    Button(role: .destructive) {
                        session.discard()
                    } label: {
                        Text("Stop without saving").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                }
                .padding(.horizontal)

                Text("Wellness feature, not a medical device.")
                    .font(.caption2).foregroundStyle(.tertiary)
            }
            .padding(.bottom, 24)
        }
    }

    private var breathingText: String {
        if let bpm = session.reading?.breathsPerMinute { return String(format: "%.1f", bpm) }
        return "–"
    }
}

struct PacerView: View {
    let breath: CalmSession.Breath
    let count: Int

    var body: some View {
        let inhale = breath == .inhale
        ZStack {
            Circle()
                .stroke(Color.teal.opacity(0.3), lineWidth: 2)
                .frame(width: 240, height: 240)
            Circle()
                .fill(Color.teal.opacity(0.35))
                .frame(width: 240, height: 240)
                .scaleEffect(inhale ? 1.0 : 0.45)
                .animation(.easeInOut(duration: inhale ? CalmSession.inhaleSeconds : CalmSession.exhaleSeconds), value: count)
            Text(count == 0 ? "Get ready" : (inhale ? "Breathe in" : "Breathe out"))
                .font(.title2.weight(.semibold))
        }
        .accessibilityElement(children: .combine)
    }
}

struct StatTile: View {
    let title: String
    let value: String
    let unit: String
    var detail: String? = nil

    var body: some View {
        VStack(spacing: 4) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text(value).font(.title.weight(.semibold).monospacedDigit())
                Text(unit).font(.caption).foregroundStyle(.secondary)
            }
            Text(detail ?? " ").font(.caption2).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 10)
        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
    }
}

/// Band problems that can appear mid-session (not worn, disconnected, haptic failed).
struct LiveBanners: View {
    let band: BandMonitor

    var body: some View {
        VStack(spacing: 8) {
            if band.worn == false {
                banner("The band says it's off your wrist. Readings pause until it's back on.", "hand.raised.fill")
            }
            if !band.connected {
                banner("The band is disconnected. It keeps recording and catches up when it reconnects.", "antenna.radiowaves.left.and.right.slash")
            }
            if let error = band.lastHapticError {
                banner(error, "waveform.slash")
            }
        }
    }

    private func banner(_ text: String, _ icon: String) -> some View {
        Label(text, systemImage: icon)
            .font(.footnote)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(10)
            .background(Color.orange.opacity(0.15), in: RoundedRectangle(cornerRadius: 10))
    }
}

/// Shows pre-flight blockers (red) and warnings (orange), with the actions the SDK allows.
struct IssueSections: View {
    let issues: [BandMonitor.Issue]
    @State private var presentingPair = false

    var body: some View {
        if !issues.isEmpty {
            Section("Before you start") {
                ForEach(issues) { issue in
                    VStack(alignment: .leading, spacing: 8) {
                        Label(issue.message, systemImage: issue.blocksStart ? "xmark.octagon.fill" : "exclamationmark.triangle.fill")
                            .foregroundStyle(issue.blocksStart ? Color.red : Color.orange)
                            .font(.footnote)
                        switch issue {
                        case .noBand:
                            Button("Pair band") { presentingPair = true }
                        case .recordingRunning:
                            HStack {
                                Button("End and save") { BandMonitor.shared.endRunningRecording() }
                                    .buttonStyle(.bordered)
                                Button("Discard", role: .destructive) { BandMonitor.shared.discardRunningRecording() }
                                    .buttonStyle(.bordered)
                            }
                        default:
                            EmptyView()
                        }
                    }
                }
            }
            .sheet(isPresented: $presentingPair) { PairDeviceView() }
        }
    }
}

struct CalmResultView: View {
    let result: CalmResult
    let saveStatus: String?
    let onDone: () -> Void

    @AppStorage("contact.name") private var contactName: String = ""
    @AppStorage("contact.phone") private var contactPhone: String = ""
    @AppStorage("contact.message") private var contactMessage: String = TrustedContact.defaultMessage
    @State private var composeError: String? = nil

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 10) {
                    Text(result.headline).font(.title2.bold())
                    Text(result.breathingSentence)
                    Text(result.heartSentence)
                    if let mean = result.meanAlignment {
                        Text("Average alignment with your breathing rhythm: \(Int((mean * 100).rounded()))%.")
                            .foregroundStyle(.secondary)
                    }
                    Text("Session length: \(clockText(result.duration)).")
                        .font(.footnote).foregroundStyle(.secondary)
                }
                .padding(.vertical, 4)
            }

            if result.settled != true {
                Section {
                    if contactPhone.isEmpty {
                        Text("You can choose someone to text in Settings > Someone to text. Then this button appears here.")
                            .foregroundStyle(.secondary)
                    } else {
                        Button {
                            composeError = MessageComposer.present(to: contactPhone, body: contactMessage)
                        } label: {
                            Label("Text \(contactName.isEmpty ? contactPhone : contactName)", systemImage: "message.fill")
                                .font(.headline)
                        }
                        if let composeError {
                            Text(composeError).font(.footnote).foregroundStyle(.orange)
                        }
                    }
                } header: {
                    Text("Text someone")
                } footer: {
                    Text("Opens Messages with a draft. Nothing is sent unless you press send.")
                }
            }

            if let saveStatus {
                Section {
                    Text(saveStatus).font(.footnote).foregroundStyle(.secondary)
                }
            }

            Section {
                Button("Done", action: onDone)
            } footer: {
                Text("Saved to the session log on this phone. Wellness feature, not a medical device.")
            }
        }
    }
}
