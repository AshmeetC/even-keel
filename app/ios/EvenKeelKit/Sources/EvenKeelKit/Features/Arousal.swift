import Foundation

/// Arousal step score in bpm. Ported line by line from features/js/arousal.js (port of
/// python/sbfeatures/arousal.py; frozen arousal-r1-temporal-4a4f2a70 and arousal-r1-freeform-d6b6cfa9).
/// Flags a candidate moment when heart rate stepped up; it is not a stress measurement.
extension SB {

    private static let arousalMaxGapS = 1200.0 // MAX_GAP_S (temporal)
    private static let arousalChainS = 720.0   // CHAIN_S (freeform)
    private static let arousalRefN = 2         // REF_N (freeform)

    /// arousal.js hrFreeform: 60000 / median of the intervals within 20% of the burst median (all of them if
    /// fewer than 5 qualify).
    private static func arousalHrFreeform(_ rr: [Double]) -> Double {
        let med = Num.median(rr)
        var good = rr.filter { abs($0 - med) < 0.2 * med }
        if good.count < 5 { good = rr }
        return 60000 / Num.median(good)
    }

    /// arousal.js arousal_step_scores: one score per burst, in input order. Bursts are processed in time order,
    /// ties by original index. `moving == nil` means every burst is still.
    public static func arousalStepScores(timesS: [Double], burstsRrMs: [[Double]], moving: [Bool]? = nil, variant: ArousalVariant = .temporal) -> [Double] {
        let n = timesS.count
        var mv = [Bool](repeating: false, count: n)
        if let moving = moving {
            var i = 0
            while i < n { mv[i] = i < moving.count ? moving[i] : false; i += 1 }
        }
        // arousal.js REPORT #8: finite times in time order (ties by index), then the non-finite ones by index.
        // Also keeps the comparator a strict weak ordering when a time is NaN.
        let order = Array(0..<n).sorted { a, b in
            let fa = timesS[a].isFinite, fb = timesS[b].isFinite
            if fa != fb { return fa }
            if fa && timesS[a] != timesS[b] { return timesS[a] < timesS[b] }
            return a < b
        }
        var out = [Double](repeating: 0, count: n)
        func burst(_ i: Int) -> [Double] { return i < burstsRrMs.count ? burstsRrMs[i] : [] }

        switch variant {
        case .temporal:
            var pt: Double? = nil
            var ph = 0.0
            for i in order {
                let t = timesS[i]
                let hr = 60000 / Num.median(burst(i))
                var s = 0.0
                if let prev = pt, t - prev >= 0, t - prev <= arousalMaxGapS { s = hr - ph }
                out[i] = s.isFinite ? s : 0   // arousal.js REPORT #7
                pt = t
                ph = hr
            }
            return out
        case .freeform:
            let t = order.map { timesS[$0] }
            let hr = order.map { arousalHrFreeform(burst($0)) }
            var still: [Int] = []
            for (k, i) in order.enumerated() {
                // arousal.js REPORT #8: no finite time, no score, and not a reference for later bursts.
                if !t[k].isFinite { continue }
                var chain: [Int] = []
                var tc = t[k]
                var q = still.count - 1
                while q >= 0 {
                    let j = still[q]
                    if tc - t[j] > arousalChainS || chain.count >= arousalRefN { break }
                    chain.append(j)
                    tc = t[j]
                    q -= 1
                }
                let s = chain.isEmpty ? 0 : hr[k] - Num.mean(chain.map { hr[$0] })
                out[i] = s.isFinite ? s : 0
                if !mv[i] { still.append(k) }
            }
            return out
        }
    }

    /// arousal.js arousal_flags: score > threshold of the variant.
    public static func arousalFlags(timesS: [Double], burstsRrMs: [[Double]], moving: [Bool]? = nil, variant: ArousalVariant = .temporal) -> [Bool] {
        let th = arousalThreshold5PctRestDev[variant] ?? Double.infinity
        return arousalStepScores(timesS: timesS, burstsRrMs: burstsRrMs, moving: moving, variant: variant).map { $0 > th }
    }
}
