#if canImport(EvenKeelKit)
import EvenKeelKit
#endif
import Foundation
import Combine
import Observation

/// The rhythm check (SPEC 7, CONTRACTS 6.4): ready -> settle -> running 180 s -> result.
///
/// It rides the one stream that is already running (SPEC 4) and never starts or stops the band itself except
/// asking RecordingController to start the stream when it is off. Settle ends when BeatHub has 5 beats in the
/// last 8 s; that instant is t0. At t0 a `rhythm` relay session starts (kind `sim` while beats are simulated),
/// and RhythmEngine gets every beat. A 250 ms ticker scores readings, samples heart rate and SNR once a second,
/// and on the engine's `.finished` ends the relay session, writes the log entry and shows the result. Three
/// seconds later the entry's relay block is refreshed from LinkStore (what the laptop acknowledged by then).
///
/// No SDK call is made here.
@Observable
final class RhythmSession {
    static let shared = RhythmSession()

    enum Phase: Equatable { case ready, settle, running, result }

    /// Beats needed in the last 8 s before t0 (same settle rule as Breathe).
    static let settleBeats = 5
    /// How many intervals the running trace shows.
    static let traceLength = 60

    private(set) var phase: Phase = .ready
    /// Set at t0; nil in ready and settle.
    private(set) var engine: RhythmEngine? = nil
    /// Phone clock at the last tick, Unix ms.
    private(set) var nowMs: Int64 = 0
    /// The last 60 raw intervals since t0, oldest first, for the live trace.
    private(set) var trace: [Int] = []
    private(set) var sessionID: String? = nil
    /// The logged entry, from the end of the check.
    private(set) var record: SessionRecord? = nil
    /// False until the relay block has been refreshed, 3 s after the end.
    private(set) var relayChecked = false
    /// Why settle is waiting, when the stream reports a failure.
    private(set) var streamProblem: String? = nil
    private(set) var replaying = false
    private(set) var replayStatus: String? = nil
    private(set) var replaySent = false

    @ObservationIgnored private var subscriptions: Set<AnyCancellable> = []
    @ObservationIgnored private var ticker: Task<Void, Never>? = nil
    @ObservationIgnored private var relayRefresh: Task<Void, Never>? = nil
    @ObservationIgnored private var hrSamples: [[Double]] = []
    @ObservationIgnored private var snrValues: [Double] = []
    @ObservationIgnored private var wornAll: Bool? = nil
    @ObservationIgnored private var lastSampledSecond = -1

    private init() {
        // BeatHub publishes on the main queue (CONTRACTS 7).
        BeatHub.shared.beats
            .receive(on: DispatchQueue.main)
            .sink { [weak self] beat in self?.ingest(beat) }
            .store(in: &subscriptions)
    }

    // MARK: Derived values for the screen

    /// Whole seconds left in the running phase.
    var secondsLeft: Int {
        guard let engine else { return 0 }
        let left = max(0, engine.endMs - nowMs)
        return Int((left + 999) / 1000)
    }

    var currentBurst: Int? { engine?.currentBurst(nowMs: nowMs) }

    var result: RhythmResult? { engine?.result }

    // MARK: Controls

    /// BEGIN: start the stream if it is off, then wait in settle for beats.
    @MainActor
    func begin() {
        guard phase == .ready || phase == .result else { return }
        resetState()
        phase = .settle
        // Same as Breathe: simulated beats need no band (a start() in the Simulator would only fail).
        if !BeatHub.shared.isSimulated && !RecordingController.shared.isOn {
            RecordingController.shared.start()
        }
        startTicker()
    }

    /// STOP before the end: the relay session closes, nothing is logged, back to ready. The stream stays on.
    @MainActor
    func stop() {
        if phase == .running {
            LinkStore.shared.end()
        }
        ticker?.cancel()
        ticker = nil
        resetState()
    }

    /// The screen's close control and DONE: stop if running, then back to ready for next time.
    @MainActor
    func close() {
        stop()
    }

    /// SEND TO LAPTOP: replay the saved beats as a `replay` session.
    @MainActor
    func replay() async {
        guard let record, !replaying else { return }
        replaying = true
        replayStatus = "Sending to the laptop..."
        let ok = await LinkStore.shared.replay(record)
        replaying = false
        replaySent = ok
        replayStatus = ok
            ? "Sent to the laptop as a replay."
            : "The laptop did not take the replay. Check the Link screen, then try again."
    }

    // MARK: Beats

    private func ingest(_ beat: LiveBeat) {
        guard phase == .running, let t0 = engine?.t0Ms, beat.tMs >= t0 else { return }
        engine?.add(beat)
        trace.append(beat.rrMs)
        if trace.count > RhythmSession.traceLength {
            trace.removeFirst(trace.count - RhythmSession.traceLength)
        }
    }

    // MARK: Ticker

    @MainActor
    private func startTicker() {
        ticker?.cancel()
        ticker = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                guard let self else { return }
                self.step()
                if self.phase == .ready || self.phase == .result { return }
                try? await Task.sleep(for: .milliseconds(250))
            }
        }
    }

    @MainActor
    private func step() {
        let now = RhythmSession.clockMs()
        nowMs = now
        switch phase {
        case .settle:
            // Simulated beats start no recording, so an old failed state is not this session's problem.
            if !BeatHub.shared.isSimulated,
               case .failed(let text) = RecordingController.shared.state {
                streamProblem = text
            } else {
                streamProblem = nil
            }
            if BeatHub.shared.beatsInLast8s >= RhythmSession.settleBeats {
                startRunning(t0: now)
            }
        case .running:
            sampleVitals(now: now)
            let events = engine?.tick(nowMs: now) ?? []
            for event in events {
                if case .finished = event {
                    finish()
                    return
                }
            }
        case .ready, .result:
            break
        }
    }

    @MainActor
    private func startRunning(t0: Int64) {
        let kind = BeatHub.shared.isSimulated ? "sim" : "rhythm"
        sessionID = LinkStore.shared.begin(kind: kind, pacerBpm: nil, t0Ms: t0)
        engine = RhythmEngine(rule: RhythmRule(graceMs: BeatHub.graceMs), t0Ms: t0)   // RISKS R4 knob
        trace = []
        hrSamples = []
        snrValues = []
        wornAll = nil
        lastSampledSecond = -1
        streamProblem = nil
        phase = .running
    }

    /// Once a second: heart rate as [second, bpm] when fresh, SNR when fresh, and whether the band said worn.
    @MainActor
    private func sampleVitals(now: Int64) {
        guard let engine else { return }
        let second = Int((now - engine.t0Ms) / 1000)
        guard second > lastSampledSecond, second >= 0, second < engine.rule.durationS else { return }
        lastSampledSecond = second
        let band = BandMonitor.shared
        if let hr = band.freshHR {
            hrSamples.append([Double(second), Double(hr)])
        }
        if let snr = band.freshSNR {
            let value = Double(snr)
            if value.isFinite { snrValues.append(value) }
        }
        if let worn = band.worn {
            wornAll = (wornAll ?? true) && worn
        }
    }

    @MainActor
    private func finish() {
        guard let engine, let id = sessionID else { return }
        LinkStore.shared.end()
        var entry = SessionRecord.rhythm(id: id, engine: engine, hrSamples: hrSamples, snr: snrValues,
                                         wornAll: wornAll, relay: LinkStore.shared.relayBlock(for: id))
        if id.hasPrefix("ek-sim-") {
            entry.note = "Simulated beats (testing), not from the band."   // same note as Breathe
        }
        record = entry
        SessionLogStore.shared.add(entry)
        relayChecked = false
        phase = .result

        relayRefresh?.cancel()
        relayRefresh = Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(3))
            guard let self, !Task.isCancelled, var latest = self.record, latest.id == id else { return }
            if let block = LinkStore.shared.relayBlock(for: id) {
                latest.relay = block
                self.record = latest
                SessionLogStore.shared.update(latest)
            }
            self.relayChecked = true
        }
    }

    // MARK: State

    @MainActor
    private func resetState() {
        relayRefresh?.cancel()
        relayRefresh = nil
        phase = .ready
        engine = nil
        nowMs = RhythmSession.clockMs()
        trace = []
        sessionID = nil
        record = nil
        relayChecked = false
        streamProblem = nil
        replaying = false
        replayStatus = nil
        replaySent = false
        hrSamples = []
        snrValues = []
        wornAll = nil
        lastSampledSecond = -1
    }

    static func clockMs() -> Int64 {
        Int64((Date().timeIntervalSince1970 * 1000).rounded())
    }
}
