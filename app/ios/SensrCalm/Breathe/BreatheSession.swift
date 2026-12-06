#if canImport(EvenKeelKit)
import EvenKeelKit
#endif
import Foundation
import Combine
import Observation

/// Runs one Breathe session (SPEC 6.1) over the always-on band stream:
///
/// ```
/// ready --BEGIN--> settle --5 beats in 8 s--> running(window 0..5) --180 s + 2.5 s--> verdict
///    ^                |  STOP / stream failed       |  STOP                             |
///    '----------------+-----------------------------+---------------DONE----------------'
/// ```
///
/// The rule lives in `BreatheEngine` (kit, CONTRACTS 6.3); this class only feeds it beats and time, keeps the
/// relay session in step (`LinkStore.begin` at t0, `end` at the finish or at STOP) and writes the log entry.
/// It never starts or stops the band recording except to switch the stream on at BEGIN when it is off (SPEC 4),
/// and STOP leaves the stream running.
@Observable
final class BreatheSession {
    static let shared = BreatheSession()

    enum Phase: Equatable { case ready, settle, running, verdict }

    /// Beats needed in the last 8 s before the session starts (SPEC 6.1).
    static let settleBeats = 5
    /// The log entry's relay block is refreshed this long after the finish, once the last pushes are answered.
    static let relayRefreshSeconds = 3

    private(set) var phase: Phase = .ready
    /// One line for the ready screen: why the last attempt ended. nil when there is nothing to say.
    private(set) var notice: String? = nil
    private(set) var engine: BreatheEngine? = nil
    private(set) var pacer: PacerClock? = nil
    private(set) var relayID: String? = nil
    private(set) var result: BreatheResult? = nil
    /// The entry written to the log at the finish (with its relay block once known).
    private(set) var record: SessionRecord? = nil
    /// True when this session ran on simulated beats (debug builds only).
    private(set) var simulated = false
    /// Phone clock (Unix ms) at the latest tick; the screens use it for "time left".
    private(set) var nowMs: Int64 = 0
    private(set) var settleStartedAt: Date? = nil
    /// Result of SEND TO LAPTOP, one line.
    private(set) var sendStatus: String? = nil
    private(set) var sending = false

    @ObservationIgnored private var hrSamples: [[Double]] = []
    @ObservationIgnored private var snrValues: [Double] = []
    @ObservationIgnored private var wornAll: Bool? = nil
    @ObservationIgnored private var lastSampledSecond = -1
    @ObservationIgnored private var loop: Task<Void, Never>? = nil
    @ObservationIgnored private var subscriptions: Set<AnyCancellable> = []

    private init() {
        // BeatHub publishes on the main queue (CONTRACTS 7); receive(on:) keeps that true whatever happens upstream.
        BeatHub.shared.beats
            .receive(on: DispatchQueue.main)
            .sink { [weak self] beat in self?.ingest(beat) }
            .store(in: &subscriptions)
    }

    static func currentMs() -> Int64 {
        Int64((Date().timeIntervalSince1970 * 1000).rounded())
    }

    // MARK: Derived values for the screens

    /// Seconds until the six windows are over (0 during the 2.5 s before the last window is scored).
    var secondsLeft: Double {
        guard let engine else { return 0 }
        return max(0, Double(engine.endMs - nowMs) / 1000)
    }

    /// Windows scored so far, and how many of them passed. Shown as counts, never as a verdict.
    var scoredCount: Int { engine?.windows.filter { $0.score != nil }.count ?? 0 }
    var passCount: Int { engine?.windows.filter { $0.passed == true }.count ?? 0 }

    /// True when the laptop acknowledged every payload of this session.
    var relayComplete: Bool { record?.relay?.complete == true }

    // MARK: Controls

    /// BEGIN: switch the stream on if it is off, then wait in Settle for the pulse.
    @MainActor
    func begin() {
        guard phase == .ready || phase == .verdict else { return }
        loop?.cancel()
        resetSession()
        notice = nil
        // Simulated beats need no band and no recording (debug builds, Simulator).
        if !BeatHub.shared.isSimulated && !RecordingController.shared.isOn {
            RecordingController.shared.start()
        }
        settleStartedAt = Date()
        nowMs = BreatheSession.currentMs()
        phase = .settle
        startLoop()
    }

    /// STOP: end without a verdict and without logging. The stream stays on.
    @MainActor
    func stop() {
        switch phase {
        case .settle:
            loop?.cancel()
            phase = .ready
            notice = nil
            resetSession()
        case .running:
            loop?.cancel()
            LinkStore.shared.end()
            LEDCue.shared.endSession()
            phase = .ready
            notice = "Stopped before the end. Nothing was saved. The band stream is still on."
            resetSession()
        case .ready, .verdict:
            break
        }
    }

    /// DONE on the verdict screen. The log entry stays.
    @MainActor
    func done() {
        loop?.cancel()
        phase = .ready
        notice = nil
        resetSession()
    }

    /// SEND TO LAPTOP: replays the saved beats as a `replay` session (CONTRACTS 2, LinkStore.replay).
    @MainActor
    func sendToLaptop() async {
        guard let rec = record, !sending else { return }
        sending = true
        sendStatus = "Sending to the laptop…"
        let ok = await LinkStore.shared.replay(rec)
        sending = false
        sendStatus = ok
            ? "Sent to the laptop as a replay of this session."
            : "The laptop did not take it. Check the Link screen, then try again, or share the log."
    }

    // MARK: Loop

    @MainActor
    private func startLoop() {
        loop?.cancel()
        loop = Task { @MainActor [weak self] in
            while !Task.isCancelled {
                guard let self, self.step() else { return }
                try? await Task.sleep(for: .milliseconds(250))
            }
        }
    }

    /// One 250 ms tick. Returns false when the loop should end.
    @MainActor
    private func step() -> Bool {
        let now = BreatheSession.currentMs()
        nowMs = now
        switch phase {
        case .ready, .verdict:
            return false
        case .settle:
            // The stream failed to start: back to ready. Ignored during the first second, while a fresh start()
            // may not have replaced an old failed state yet, and with simulated beats (no band needed).
            if !BeatHub.shared.isSimulated,
               let since = settleStartedAt, Date().timeIntervalSince(since) > 1,
               case .failed(let text) = RecordingController.shared.state {
                notice = "The band stream did not start: \(text)"
                phase = .ready
                resetSession()
                return false
            }
            if BeatHub.shared.beatsInLast8s >= BreatheSession.settleBeats {
                startRunning(t0: now)
            }
            return true
        case .running:
            runTick(now: now)
            return phase == .running
        }
    }

    /// t0: the instant Settle ends.
    @MainActor
    private func startRunning(t0: Int64) {
        var rule = BreatheRule()
        rule.graceMs = BeatHub.graceMs          // RISKS R4: the app's one knob; kit default untouched
        simulated = BeatHub.shared.isSimulated
        engine = BreatheEngine(rule: rule, t0Ms: t0)
        pacer = PacerClock(t0Ms: t0, bpm: rule.pacerBpm, inhaleFraction: rule.inhaleFraction)
        relayID = LinkStore.shared.begin(kind: simulated ? "sim" : "breathe", pacerBpm: rule.pacerBpm, t0Ms: t0)
        hrSamples = []
        snrValues = []
        wornAll = nil
        lastSampledSecond = -1
        LEDCue.shared.beginSession()
        phase = .running
        runTick(now: t0)
    }

    @MainActor
    private func runTick(now: Int64) {
        guard var current = engine else { return }
        let events = current.tick(nowMs: now)
        engine = current

        if now < current.endMs {
            // Once a second: heart rate and SNR, only when fresh (BandMonitor's 10 s rule).
            let second = Int((now - current.t0Ms) / 1000)
            if second > lastSampledSecond {
                lastSampledSecond = second
                if let hr = BandMonitor.shared.freshHR {
                    hrSamples.append([Double(second), Double(hr)])
                }
                if let snr = BandMonitor.shared.freshSNR, snr.isFinite {
                    snrValues.append(snr)
                }
            }
            // worn_all: false if ever false, nil if never reported, else true.
            switch BandMonitor.shared.worn {
            case .some(false): wornAll = false
            case .some(true): if wornAll == nil { wornAll = true }
            case .none: break
            }
            if let pacer {
                LEDCue.shared.update(phase: pacer.phase(atMs: now))
            }
        }

        for event in events {
            if case .finished(let finished) = event {
                finish(finished)
            }
        }
    }

    @MainActor
    private func finish(_ finished: BreatheResult) {
        guard phase == .running, let current = engine, let id = relayID else { return }
        loop?.cancel()
        LinkStore.shared.end()
        LEDCue.shared.endSession()
        result = finished
        var rec = SessionRecord.breathe(id: id, engine: current, hrSamples: hrSamples, snr: snrValues,
                                        wornAll: wornAll, relay: LinkStore.shared.relayBlock(for: id))
        if simulated {
            rec.note = "Simulated beats (testing), not from the band."
        }
        SessionLogStore.shared.add(rec)
        record = rec
        phase = .verdict

        // The last pushes ("stop") are answered within a second or two; then record what reached the laptop.
        Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(BreatheSession.relayRefreshSeconds))
            self?.refreshRelay(id: id)
        }
    }

    @MainActor
    private func refreshRelay(id: String) {
        guard let block = LinkStore.shared.relayBlock(for: id) else { return }
        // Update the stored entry (not a stale copy), whether or not the verdict screen is still open.
        let fallback: SessionRecord? = record?.id == id ? record : nil
        guard var stored = SessionLogStore.shared.sessions.first(where: { $0.id == id }) ?? fallback else { return }
        stored.relay = block
        SessionLogStore.shared.update(stored)
        if record?.id == id {
            record = stored
        }
    }

    // MARK: Inputs

    private func ingest(_ beat: LiveBeat) {
        guard phase == .running else { return }
        // The engine keeps only beats with t0 <= tMs < end and drops repeated stamps.
        engine?.add(beat)
    }

    private func resetSession() {
        engine = nil
        pacer = nil
        relayID = nil
        result = nil
        record = nil
        simulated = false
        settleStartedAt = nil
        sendStatus = nil
        sending = false
        hrSamples = []
        snrValues = []
        wornAll = nil
        lastSampledSecond = -1
    }
}
