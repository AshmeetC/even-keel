import Foundation

// Breathe session rule (CONTRACTS 6.3). Pure Swift, Foundation only: no SDK, no SwiftUI, no Date().
// Time enters only through `tick(nowMs:)` and the beat stamps, so the same beats and ticks always give
// the same result (TEST_PLAN U-B1 to U-B4).
//
// The numbers are fixed and validated. They are the constants of features/js/pacer.js
// (THRESHOLD_5PCT_DEV[30], pacer_session) and of state.json.thresholds (pacer_window_s 30,
// pacer_windows 6, pacer_min_pass 4). Never change them to make a session pass.

/// The rule a Breathe session is scored with. Copied into the session log as `pacer_rule`.
public struct BreatheRule: Equatable, Codable, Sendable {
    public var pacerBpm = 6.0
    public var inhaleFraction = 0.4
    public var windowS = 30
    public var windows = 6
    public var minPass = 4
    /// SB.pacerThreshold5PctDev[30], features/js/pacer.js THRESHOLD_5PCT_DEV[30].
    public var threshold = 0.18677590798103294
    /// Usable intervals for scoring: `window()` in webapp/build_state.py keeps 300 <= rr <= 2000.
    public var rrMinMs = 300
    public var rrMaxMs = 2000
    /// Wait this long after a window ends before scoring it (beats arrive late over Bluetooth, RISKS R4).
    public var graceMs: Int64 = 2500
    /// A window with fewer usable beats than this is "thin"; this many thin windows give NOT ENOUGH SIGNAL.
    public var thinBeats = 15
    public var thinWindowsForNoSignal = 3

    public init() {}
}

public enum BreatheVerdict: String, Codable, Sendable {
    case following
    case notFollowing = "not_following"
    case notEnoughSignal = "not_enough_signal"
}

/// One 30-second window. `nBeats` counts usable beats (300...2000 ms) as they arrive; `score` and
/// `passed` stay nil until the window is scored at `endMs + graceMs`.
public struct BreatheWindow: Equatable, Sendable {
    public let index: Int
    public let startMs: Int64
    public let endMs: Int64
    public internal(set) var nBeats: Int
    public internal(set) var score: Double?
    public internal(set) var passed: Bool?
}

public struct BreatheResult: Equatable, Sendable {
    public let scores: [Double]
    public let passed: [Bool]
    public let nBeats: [Int]
    public let nPass: Int
    public let following: Bool
    public let verdict: BreatheVerdict

    public init(scores: [Double], passed: [Bool], nBeats: [Int], nPass: Int, following: Bool, verdict: BreatheVerdict) {
        self.scores = scores
        self.passed = passed
        self.nBeats = nBeats
        self.nPass = nPass
        self.following = following
        self.verdict = verdict
    }
}

public enum BreatheEvent: Equatable, Sendable {
    case windowScored(Int)
    case finished(BreatheResult)
}

public struct BreatheEngine: Sendable {
    public let rule: BreatheRule
    public let t0Ms: Int64
    public private(set) var windows: [BreatheWindow]
    /// nil until the last window is scored. No verdict exists before that.
    public private(set) var result: BreatheResult?

    /// Every accepted beat, ascending by `tMs`, raw (not filtered to 300...2000).
    private var held: [LiveBeat] = []

    public init(rule: BreatheRule = .init(), t0Ms: Int64) {
        self.rule = rule
        self.t0Ms = t0Ms
        let windowMs = Int64(rule.windowS) * 1000
        var list: [BreatheWindow] = []
        for k in 0..<max(0, rule.windows) {
            list.append(BreatheWindow(index: k,
                                      startMs: t0Ms + windowMs * Int64(k),
                                      endMs: t0Ms + windowMs * Int64(k + 1),
                                      nBeats: 0,
                                      score: nil,
                                      passed: nil))
        }
        self.windows = list
        self.result = nil
    }

    public var endMs: Int64 { t0Ms + Int64(rule.windowS * rule.windows) * 1000 }

    /// Everything accepted, ascending, raw.
    public var beats: [LiveBeat] { held }

    /// Keeps a beat when `t0Ms <= tMs < endMs` and no beat with the same `tMs` is already held.
    public mutating func add(_ beat: LiveBeat) {
        guard beat.tMs >= t0Ms, beat.tMs < endMs else { return }
        // Binary search for the insertion point (beats normally arrive ascending; this keeps order anyway).
        var lo = 0
        var hi = held.count
        while lo < hi {
            let mid = (lo + hi) / 2
            if held[mid].tMs < beat.tMs { lo = mid + 1 } else { hi = mid }
        }
        if lo < held.count && held[lo].tMs == beat.tMs { return }
        held.insert(beat, at: lo)
        if isUsable(beat), let k = windowIndex(forMs: beat.tMs), windows[k].score == nil {
            windows[k].nBeats += 1
        }
    }

    /// Scores each window once, the first time `nowMs >= window.endMs + graceMs`. When the last window
    /// is scored, computes the result and emits `.finished` once.
    public mutating func tick(nowMs: Int64) -> [BreatheEvent] {
        var events: [BreatheEvent] = []
        for k in windows.indices where windows[k].score == nil {
            guard nowMs >= windows[k].endMs + rule.graceMs else { continue }
            let rr = intervals(inWindow: k)
            // features/js/pacer.js pacer_session: score = pacer_score(w, pacer_bpm); passed = score > threshold.
            // pacer_score gives -1 for fewer than 6 intervals, so such a window fails.
            let score = SB.pacerScore(rr, pacerBpm: rule.pacerBpm)
            windows[k].nBeats = rr.count
            windows[k].score = score
            windows[k].passed = score > rule.threshold
            events.append(.windowScored(k))
        }
        if result == nil, !windows.isEmpty, windows.allSatisfy({ $0.score != nil }) {
            let finished = makeResult()
            result = finished
            events.append(.finished(finished))
        }
        return events
    }

    /// 0...windows-1 while running, nil before t0 and from `endMs` on.
    public func currentWindow(nowMs: Int64) -> Int? {
        windowIndex(forMs: nowMs)
    }

    // MARK: Private

    private func windowIndex(forMs ms: Int64) -> Int? {
        guard ms >= t0Ms, ms < endMs, rule.windowS > 0 else { return nil }
        let k = Int((ms - t0Ms) / (Int64(rule.windowS) * 1000))
        return k < windows.count ? k : nil
    }

    private func isUsable(_ beat: LiveBeat) -> Bool {
        beat.rrMs >= rule.rrMinMs && beat.rrMs <= rule.rrMaxMs
    }

    /// Window k = beats with `startMs <= tMs < endMs` and `rrMinMs <= rr <= rrMaxMs`, in order
    /// (`window()` in webapp/build_state.py). A beat exactly on a boundary belongs to the later window.
    private func intervals(inWindow k: Int) -> [Double] {
        let w = windows[k]
        var rr: [Double] = []
        for beat in held where beat.tMs >= w.startMs && beat.tMs < w.endMs && isUsable(beat) {
            rr.append(Double(beat.rrMs))
        }
        return rr
    }

    private func makeResult() -> BreatheResult {
        // Same as features/js/pacer.js pacer_session(windows, pacer_bpm, 30, min_pass 4).
        let scores = windows.map { $0.score ?? -1.0 }
        let passed = windows.map { $0.passed ?? false }
        let nBeats = windows.map { $0.nBeats }
        let nPass = passed.filter { $0 }.count
        let following = nPass >= rule.minPass
        let thin = nBeats.filter { $0 < rule.thinBeats }.count
        let verdict: BreatheVerdict
        if thin >= rule.thinWindowsForNoSignal {
            verdict = .notEnoughSignal
        } else {
            verdict = following ? .following : .notFollowing
        }
        return BreatheResult(scores: scores, passed: passed, nBeats: nBeats,
                             nPass: nPass, following: following, verdict: verdict)
    }
}
