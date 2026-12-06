import SwiftUI
import Combine
import Observation
import SensorBioSDK

/// "Pace" mode: an activity recording (§6.3 recordActivity) with a heart-rate
/// ceiling. If live heart rate stays above the wearer's limit for 20 seconds,
/// the band vibrates once (§6.2 hapticMotor) and the screen shows it.
/// At most one vibration per minute.
///
/// "Stays above" means every heart-rate sample for 20 s was above the limit and
/// no gap longer than 5 s occurred (a gap restarts the 20 s).
@Observable
final class PaceSession {
    static let shared = PaceSession()

    static let holdSeconds: TimeInterval = 20
    static let minGapBetweenAlerts: TimeInterval = 60
    static let staleAfter: TimeInterval = 5
    static let minSeconds: TimeInterval = 60
    static let activityName = "Pace"

    enum Phase: Equatable { case ready, running, saving, done(String), failed(String) }

    var phase: Phase = .ready
    var elapsed: TimeInterval = 0
    var limit: Int = 150
    var aboveFor: TimeInterval? = nil
    var alerts: [Date] = []
    var bannerVisible = false

    @ObservationIgnored private var intensity: Int = 100
    @ObservationIgnored private var startedAt: Date? = nil
    @ObservationIgnored private var aboveSince: Date? = nil
    @ObservationIgnored private var lastHRAt: Date? = nil
    @ObservationIgnored private var lastAlertAt: Date? = nil
    @ObservationIgnored private var hrSamples: [(Date, Double)] = []
    @ObservationIgnored private var brSamples: [(Date, Double)] = []
    @ObservationIgnored private var subscriptions: Set<AnyCancellable> = []
    @ObservationIgnored private var sdkTask: Task<Void, Never>? = nil
    @ObservationIgnored private var clockTask: Task<Void, Never>? = nil

    private init() {
        BandMonitor.shared.heartRate
            .sink { [weak self] bpm in self?.ingestHeartRate(bpm) }
            .store(in: &subscriptions)
        BandMonitor.shared.bandBreathing
            .sink { [weak self] brpm in
                guard let self, self.phase == .running else { return }
                self.brSamples.append((Date(), Double(brpm)))
            }
            .store(in: &subscriptions)
    }

    @MainActor
    func start(limit: Int, intensity: Int) {
        guard phase != .running && phase != .saving else { return }
        reset()
        self.limit = limit
        self.intensity = max(intensity, 80)   // an alert should be felt during movement
        phase = .running
        let start = Date()
        startedAt = start

        sdkTask = Task { @MainActor [weak self] in
            do {
                try await sensorBio.recordActivity(activityName: PaceSession.activityName,
                                                   minDuration: PaceSession.minSeconds)
                self?.sdkFinished(error: nil)
            } catch {
                self?.sdkFinished(error: error)
            }
        }
        clockTask = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                guard let self, self.phase == .running else { break }
                self.tick(now: Date(), start: start)
                try? await Task.sleep(for: .seconds(1))
            }
        }
    }

    /// End and submit (SDK: finishCurrentRecording()). Finalize includes a
    /// post-stop sync, so `recordActivity` returns up to about a minute later.
    @MainActor
    func stop() {
        guard phase == .running else { return }
        sensorBio.finishCurrentRecording()
        clockTask?.cancel()
        writeLog()
        phase = .saving
    }

    /// Stop and submit nothing (SDK: cancelCurrentRecording()).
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
        elapsed = 0
        aboveFor = nil
        alerts = []
        bannerVisible = false
        startedAt = nil
        aboveSince = nil
        lastHRAt = nil
        lastAlertAt = nil
        hrSamples = []
        brSamples = []
    }

    @MainActor
    private func sdkFinished(error: Error?) {
        sdkTask = nil
        switch phase {
        case .ready, .done, .failed:
            return
        case .running:
            // Ended without our Stop button (for example from the home screen).
            clockTask?.cancel()
            if elapsed >= PaceSession.minSeconds { writeLog() }
            if let error {
                if error is CancellationError { reset() } else { phase = .failed(RecordingErrorText.describe(error)) }
            } else {
                phase = .done("Recording ended and was saved to your Sensor Bio timeline.")
            }
        case .saving:
            phase = error == nil
                ? .done("Saved to your Sensor Bio timeline and the session log.")
                : .failed("Kept in the session log on this phone, but not saved to Sensor Bio: \(RecordingErrorText.describe(error!))")
        }
    }

    // MARK: Rule

    private func ingestHeartRate(_ bpm: Int) {
        guard phase == .running else { return }
        let now = Date()
        hrSamples.append((now, Double(bpm)))
        lastHRAt = now
        if bpm > limit {
            if aboveSince == nil { aboveSince = now }
        } else {
            aboveSince = nil
        }
        evaluate(now: now)
    }

    private func tick(now: Date, start: Date) {
        elapsed = now.timeIntervalSince(start)
        if let last = lastHRAt, now.timeIntervalSince(last) > PaceSession.staleAfter {
            aboveSince = nil   // no fresh data: we can't say it "stayed above"
        }
        evaluate(now: now)
    }

    private func evaluate(now: Date) {
        aboveFor = aboveSince.map { now.timeIntervalSince($0) }
        if let lastAlert = alerts.last {
            bannerVisible = now.timeIntervalSince(lastAlert) < 10
        }
        guard let since = aboveSince, now.timeIntervalSince(since) >= PaceSession.holdSeconds else { return }
        if let last = lastAlertAt, now.timeIntervalSince(last) < PaceSession.minGapBetweenAlerts { return }
        lastAlertAt = now
        alerts.append(now)
        bannerVisible = true
        let strength = intensity
        Task { @MainActor in
            await BandMonitor.shared.buzz(pulse: false, intensity: strength, seconds: 1)
        }
    }

    // MARK: Log

    private func writeLog() {
        guard let start = startedAt else { return }
        let end = Date()
        let first30 = start...start.addingTimeInterval(30)
        let last30 = end.addingTimeInterval(-30)...end
        func mean(_ v: [Double]) -> Double? { v.isEmpty ? nil : v.reduce(0, +) / Double(v.count) }
        func median(_ v: [Double]) -> Double? {
            guard !v.isEmpty else { return nil }
            let s = v.sorted(), m = s.count / 2
            return s.count % 2 == 0 ? (s[m - 1] + s[m]) / 2 : s[m]
        }
        let entry = SessionLogEntry(
            kind: "pace",
            startTime: start,
            durationSeconds: Int(end.timeIntervalSince(start).rounded()),
            heartRateStart: mean(hrSamples.filter { first30.contains($0.0) }.map { $0.1 }),
            heartRateEnd: mean(hrSamples.filter { last30.contains($0.0) }.map { $0.1 }),
            breathingRateStart: median(brSamples.filter { first30.contains($0.0) }.map { $0.1 }),
            breathingRateEnd: median(brSamples.filter { last30.contains($0.0) }.map { $0.1 }),
            breathingSource: brSamples.isEmpty ? nil : "band_rr",
            settled: nil,
            meanAlignment: nil,
            paceAlerts: alerts.count,
            hrLimit: limit
        )
        SessionLogStore.shared.add(entry)
    }
}

struct PaceView: View {
    @State private var session = PaceSession.shared
    @State private var band = BandMonitor.shared
    @AppStorage("pace.limit") private var limit: Int = 150
    @AppStorage("pacer.intensity") private var intensity: Double = 60
    @State private var confirmWarnings = false

    var body: some View {
        content
            .navigationTitle("Pace")
            .navigationBarBackButtonHidden(session.phase == .running || session.phase == .saving)
    }

    @ViewBuilder
    private var content: some View {
        switch session.phase {
        case .ready:
            readyView
        case .running:
            runningView
        case .saving:
            VStack(spacing: 12) {
                ProgressView()
                Text("Saving… the band syncs first, which can take up to a minute.")
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.secondary)
            }
            .padding()
        case .done(let message), .failed(let message):
            List {
                Section { Text(message) }
                Section { Button("Done") { session.reset() } }
            }
        }
    }

    private var readyView: some View {
        List {
            Section {
                Stepper(value: $limit, in: 80...210, step: 5) {
                    LabeledContent("Heart-rate limit", value: "\(limit) bpm")
                }
            } footer: {
                Text("While you record an activity, if your heart rate stays above this for 20 seconds the band buzzes once and the screen shows it. At most one buzz a minute.")
            }

            IssueSections(issues: band.issues)

            Section {
                Button {
                    if band.warnings.isEmpty {
                        session.start(limit: limit, intensity: Int(intensity))
                    } else {
                        confirmWarnings = true
                    }
                } label: {
                    HStack {
                        Spacer()
                        Label("Start activity", systemImage: "figure.run").font(.title3.bold())
                        Spacer()
                    }
                    .padding(.vertical, 6)
                }
                .disabled(!band.blockers.isEmpty)
            }
        }
        .confirmationDialog("Start anyway?", isPresented: $confirmWarnings, titleVisibility: .visible) {
            Button("Start anyway") { session.start(limit: limit, intensity: Int(intensity)) }
        } message: {
            Text(band.warnings.map { $0.message }.joined(separator: "\n"))
        }
    }

    private var runningView: some View {
        ScrollView {
            VStack(spacing: 18) {
                Text(clockText(session.elapsed))
                    .font(.title3.monospacedDigit())
                    .foregroundStyle(.secondary)
                    .padding(.top, 12)

                VStack(spacing: 2) {
                    Text(band.freshHR.map { "\($0)" } ?? "–")
                        .font(.system(size: 72, weight: .bold).monospacedDigit())
                        .foregroundStyle((band.freshHR ?? 0) > session.limit ? Color.red : Color.primary)
                    Text("bpm · limit \(session.limit)").foregroundStyle(.secondary)
                }

                if let above = session.aboveFor {
                    ProgressView(value: min(above, PaceSession.holdSeconds), total: PaceSession.holdSeconds) {
                        Text("Above limit for \(Int(above)) s")
                    }
                    .tint(.red)
                    .padding(.horizontal)
                }

                if session.bannerVisible, let last = session.alerts.last {
                    Label("Over \(session.limit) bpm for 20 s. The band buzzed at \(last.formatted(date: .omitted, time: .standard)).",
                          systemImage: "heart.fill")
                        .font(.headline)
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(12)
                        .background(Color.red, in: RoundedRectangle(cornerRadius: 12))
                        .padding(.horizontal)
                }

                Text("\(session.alerts.count) alert\(session.alerts.count == 1 ? "" : "s") so far")
                    .foregroundStyle(.secondary)

                LiveBanners(band: band).padding(.horizontal)

                VStack(spacing: 10) {
                    Button {
                        session.stop()
                    } label: {
                        Text("End and save").frame(maxWidth: .infinity)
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

                Text("Recordings shorter than 1 minute are not saved to Sensor Bio. Wellness feature, not a medical device.")
                    .font(.caption2).foregroundStyle(.tertiary)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal)
            }
            .padding(.bottom, 24)
        }
    }
}
