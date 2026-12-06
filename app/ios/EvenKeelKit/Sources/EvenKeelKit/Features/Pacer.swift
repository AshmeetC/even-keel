import Foundation

/// Pacer check, ported line by line from features/js/pacer.js (port of python/sbfeatures/pacer.py, frozen
/// pacecheck-r1-sinusoid-15070ff1). Score = share of interval variance explained by a sinusoid at the pacer rate,
/// minus half of the larger share at the rate 1 a minute below and above.
extension SB {

    private static let pacerLow = -1.0       // LOW
    private static let pacerLambda = 0.5     // LAMBDA
    private static let pacerDeltaBpm = 1.0   // DELTA_BPM

    /// pacer.js r2At.
    private static func pacerR2At(_ rr: [Double], _ t: [Double], _ ss: Double, _ g: Double) -> Double {
        let w = (2 * Double.pi * g) / 60
        var X: [[Double]] = []
        X.reserveCapacity(rr.count)
        var i = 0
        while i < rr.count {
            X.append([1, cos(w * t[i]), sin(w * t[i])])
            i += 1
        }
        let b = Num.lstsq(X, rr)
        if b.count < 3 { return .nan }
        var rs = 0.0
        i = 0
        while i < rr.count {
            let r = rr[i] - (b[0] + X[i][1] * b[1] + X[i][2] * b[2])
            rs += r * r
            i += 1
        }
        return 1 - rs / ss
    }

    /// pacer.js pacer_score. Unitless, about -0.5...1; -1 for fewer than 6 usable intervals, a constant series or a
    /// result that is not finite. Beat times are the cumulative sum of ALL intervals, taken before the
    /// 0.6...1.6 x median filter.
    public static func pacerScore(_ rrMs: [Double], pacerBpm: Double) -> Double {
        let f = pacerBpm
        if rrMs.count < 6 { return pacerLow }
        let t0 = Num.cumsum(rrMs).map { $0 / 1000 }
        let med = Num.median(rrMs)
        var rr: [Double] = []
        var t: [Double] = []
        var i = 0
        while i < rrMs.count {
            let v = rrMs[i]
            if v > 0.6 * med && v < 1.6 * med {
                rr.append(v)
                t.append(t0[i])
            }
            i += 1
        }
        if rr.count < 6 { return pacerLow }
        // pacer.js REPORT #4: a huge, negative or non-finite interval stays in the time axis though it is dropped
        // from rr, leaving beat times that are not strictly increasing; no answer then. Never hit on valid input.
        var j = 1
        while j < t.count {
            if !(t[j] > t[j - 1]) { return pacerLow }
            j += 1
        }
        let m = Num.mean(rr)
        var ss = 0.0
        for v in rr { ss += (v - m) * (v - m) }
        if !(ss > 0) { return pacerLow }
        let neighbour = Num.jsMax(pacerR2At(rr, t, ss, f - pacerDeltaBpm), pacerR2At(rr, t, ss, f + pacerDeltaBpm))
        let s = pacerR2At(rr, t, ss, f) - pacerLambda * neighbour
        return s.isFinite ? s : pacerLow
    }

    /// pacer.js pacer_window_passes: score > threshold for the window length, strictly greater.
    /// Deliberate difference (CONTRACTS 5): a window length other than 15, 20, 30 or 45 s gives false.
    public static func pacerWindowPasses(_ rrMs: [Double], pacerBpm: Double, windowS: Int = 30) -> Bool {
        guard let threshold = pacerThreshold5PctDev[windowS] else { return false }
        return pacerScore(rrMs, pacerBpm: pacerBpm) > threshold
    }

    /// pacer.js pacer_session: one score per window, `following` when at least `minPass` windows pass.
    /// The reference default is 3; the app always passes 4.
    /// Deliberate difference (CONTRACTS 5): for a window length with no threshold the JS answers null for
    /// `passed`, `n_pass` and `following`; here every window is false, `nPass` 0 and `following` false (never
    /// true, whatever `minPass` is).
    public static func pacerSession(_ windowsRrMs: [[Double]], pacerBpm: Double, windowS: Int = 30, minPass: Int = 3) -> PacerSession {
        let scores = windowsRrMs.map { pacerScore($0, pacerBpm: pacerBpm) }
        guard let th = pacerThreshold5PctDev[windowS] else {
            return PacerSession(scores: scores, passed: [Bool](repeating: false, count: scores.count), nPass: 0,
                                following: false)
        }
        let passed = scores.map { $0 > th }
        let nPass = passed.filter { $0 }.count
        return PacerSession(scores: scores, passed: passed, nPass: nPass, following: nPass >= minPass)
    }
}
