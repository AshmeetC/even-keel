import Foundation

// Rhythm check session rule (CONTRACTS 6.4). Pure Swift, Foundation only: no SDK, no SwiftUI, no Date().
//
// Four back-to-back 45 s readings ("bursts") from t0. A reading keeps the intervals of 300...2000 ms whose
// beat falls inside it (the same rule as window() in webapp\build_state.py). With 20 or more intervals it is
// scored with the no-fit SB.rhythmScore (features\js\rhythm.js rhythm_score) and SB.breathRate
// (features\js\breath.js breath_rate); otherwise both stay nil. A reading is "over the line" only when its
// score is strictly greater than 2.26353. Verdict: fewer than 3 scored -> notEnoughSignal; 2 or more over ->
// candidate; exactly 1 over -> singleReading; else noCandidate. One reading alone never makes a flag.
//
// The phone shows only this no-fit score. The learned model and its threshold stay on the laptop.

public struct RhythmRule: Equatable, Codable, Sendable {
    public var durationS = 180
    public var burstS = 45
    public var minBeats = 20
    public var rrMinMs = 300
    public var rrMaxMs = 2000
    /// SB.rhythmThreshold1In2000DevBand (features\js\rhythm.js THRESHOLD_1IN2000_DEV_BAND). Brittle; see RESULTS.md.
    public var thresholdNoFit = 2.26353
    public var minOver = 2
    public var minScored = 3
    /// Wait this long after a reading ends before scoring it, so late beats of the last second are in.
    public var graceMs: Int64 = 2500

    public init(durationS: Int = 180, burstS: Int = 45, minBeats: Int = 20, rrMinMs: Int = 300, rrMaxMs: Int = 2000,
                thresholdNoFit: Double = 2.26353, minOver: Int = 2, minScored: Int = 3, graceMs: Int64 = 2500) {
        self.durationS = durationS
        self.burstS = burstS
        self.minBeats = minBeats
        self.rrMinMs = rrMinMs
        self.rrMaxMs = rrMaxMs
        self.thresholdNoFit = thresholdNoFit
        self.minOver = minOver
        self.minScored = minScored
        self.graceMs = graceMs
    }

    /// 180 / 45 = 4 readings.
    public var bursts: Int { burstS > 0 ? durationS / burstS : 0 }
}

public enum RhythmVerdict: String, Codable, Sendable {
    case noCandidate = "no_candidate"
    case singleReading = "single_reading"
    case candidate
    case notEnoughSignal = "not_enough_signal"
}

public struct RhythmResult: Equatable, Sendable {
    public let scores: [Double?]
    public let nBeats: [Int]
    public let breathPer45s: [Double?]
    public let nOver: Int
    public let median: Double?
    public let verdict: RhythmVerdict

    public init(scores: [Double?], nBeats: [Int], breathPer45s: [Double?], nOver: Int, median: Double?, verdict: RhythmVerdict) {
        self.scores = scores
        self.nBeats = nBeats
        self.breathPer45s = breathPer45s
        self.nOver = nOver
        self.median = median
        self.verdict = verdict
    }

    /// How many readings had enough intervals to be scored.
    public var nScored: Int { scores.compactMap { $0 }.count }
}

public enum RhythmEvent: Equatable, Sendable {
    case burstScored(Int)
    case finished(RhythmResult)
}

/// One 45 s reading, for the running screen's slots.
public struct RhythmBurst: Equatable, Sendable {
    public let index: Int
    public let startMs: Int64
    public let endMs: Int64
    /// Usable intervals (300...2000 ms); nil until the reading is scored.
    public internal(set) var nBeats: Int?
    /// No-fit score; nil until scored, and nil after scoring when there were fewer than 20 intervals.
    public internal(set) var score: Double?
    public internal(set) var breathPerMin: Double?
    public internal(set) var isScored: Bool
}

public struct RhythmEngine: Sendable {
    public let rule: RhythmRule
    public let t0Ms: Int64
    public var endMs: Int64 { t0Ms + Int64(rule.durationS) * 1000 }

    public private(set) var bursts: [RhythmBurst]
    public private(set) var result: RhythmResult?

    /// Everything accepted, ascending by tMs, raw (not filtered to 300...2000).
    public var beats: [LiveBeat] { held }

    private var held: [LiveBeat] = []

    public init(rule: RhythmRule = .init(), t0Ms: Int64) {
        self.rule = rule
        self.t0Ms = t0Ms
        let burstMs = Int64(rule.burstS) * 1000
        var list: [RhythmBurst] = []
        for k in 0..<max(0, rule.bursts) {
            let start = t0Ms + burstMs * Int64(k)
            list.append(RhythmBurst(index: k, startMs: start, endMs: start + burstMs,
                                    nBeats: nil, score: nil, breathPerMin: nil, isScored: false))
        }
        self.bursts = list
        self.result = nil
    }

    /// Keeps a beat when t0Ms <= tMs < endMs and no beat with the same tMs is already held.
    public mutating func add(_ beat: LiveBeat) {
        guard beat.tMs >= t0Ms, beat.tMs < endMs else { return }
        if let last = held.last, beat.tMs > last.tMs {
            held.append(beat)
            return
        }
        if held.contains(where: { $0.tMs == beat.tMs }) { return }
        // Out of order (rare): insert where it belongs so `beats` stays ascending.
        let index = held.firstIndex(where: { $0.tMs > beat.tMs }) ?? held.count
        held.insert(beat, at: index)
    }

    /// Scores each reading once, the first time nowMs >= its end + graceMs. Emits `.finished` once, after the last.
    public mutating func tick(nowMs: Int64) -> [RhythmEvent] {
        var events: [RhythmEvent] = []
        for k in bursts.indices where !bursts[k].isScored {
            guard nowMs >= bursts[k].endMs + rule.graceMs else { continue }
            let rr = intervals(of: k)
            bursts[k].nBeats = rr.count
            if rr.count >= rule.minBeats {
                let score = SB.rhythmScore(rr)
                bursts[k].score = score.isFinite ? score : nil
                let breath = SB.breathRate(rr)
                if let breath, breath.isFinite {
                    bursts[k].breathPerMin = breath
                } else {
                    bursts[k].breathPerMin = nil
                }
            } else {
                bursts[k].score = nil
                bursts[k].breathPerMin = nil
            }
            bursts[k].isScored = true
            events.append(.burstScored(k))
        }
        if result == nil, !bursts.isEmpty, bursts.allSatisfy({ $0.isScored }) {
            let finished = makeResult()
            result = finished
            events.append(.finished(finished))
        }
        return events
    }

    /// 0...3 while running; nil before t0 and from endMs on.
    public func currentBurst(nowMs: Int64) -> Int? {
        guard nowMs >= t0Ms, nowMs < endMs, rule.burstS > 0 else { return nil }
        let k = Int((nowMs - t0Ms) / (Int64(rule.burstS) * 1000))
        return k < bursts.count ? k : nil
    }

    /// Intervals of reading k: beats with start <= tMs < end and rrMinMs <= rrMs <= rrMaxMs, in time order.
    public func intervals(of k: Int) -> [Double] {
        guard bursts.indices.contains(k) else { return [] }
        let start = bursts[k].startMs
        let end = bursts[k].endMs
        var rr: [Double] = []
        for beat in held where beat.tMs >= start && beat.tMs < end && beat.rrMs >= rule.rrMinMs && beat.rrMs <= rule.rrMaxMs {
            rr.append(Double(beat.rrMs))
        }
        return rr
    }

    private func makeResult() -> RhythmResult {
        let scores = bursts.map { $0.score }
        let scored = scores.compactMap { $0 }
        // Over the line means strictly greater than the threshold; equal is not over.
        let nOver = scored.filter { $0 > rule.thresholdNoFit }.count
        let verdict: RhythmVerdict
        if scored.count < rule.minScored {
            verdict = .notEnoughSignal
        } else if nOver >= rule.minOver {
            verdict = .candidate
        } else if nOver >= 1 {
            verdict = .singleReading
        } else {
            verdict = .noCandidate
        }
        return RhythmResult(scores: scores,
                            nBeats: bursts.map { $0.nBeats ?? 0 },
                            breathPer45s: bursts.map { $0.breathPerMin },
                            nOver: nOver,
                            median: RhythmEngine.medianOf(scored),
                            verdict: verdict)
    }

    /// numpy.median: middle value, or the mean of the two middle values; nil for no values.
    static func medianOf(_ values: [Double]) -> Double? {
        guard !values.isEmpty else { return nil }
        let sorted = values.sorted()
        let mid = sorted.count / 2
        if sorted.count % 2 == 1 { return sorted[mid] }
        return (sorted[mid - 1] + sorted[mid]) / 2
    }
}
