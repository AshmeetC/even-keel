import Foundation

/// Cut a stream of (time s, interval ms) pairs into bursts. Ported line by line from features/js/bursts.js (port of
/// python/sbfeatures/bursts.py, the way engine.py does it).
extension SB {

    private struct BurstPair: Hashable {
        let t: Double
        let rr: Double
    }

    /// bursts.js cut_bursts: drop exact duplicate (time, interval) pairs, sort by time then interval, and start a new
    /// burst where consecutive beat times are more than `gapS` apart. Intervals are not filtered. Empty in, empty out.
    public static func cutBursts(timesS: [Double], rrMs: [Double], gapS: Double = SB.burstGapS) -> [Burst] {
        // bursts.js REPORT #13: a NaN gap gives no answer; a pair with a non-finite time or interval is dropped.
        if gapS.isNaN { return [] }
        var seen = Set<BurstPair>()
        var pairs: [BurstPair] = []
        let n = min(timesS.count, rrMs.count)
        var i = 0
        while i < n {
            if !timesS[i].isFinite || !rrMs[i].isFinite { i += 1; continue }
            let pair = BurstPair(t: timesS[i], rr: rrMs[i])
            if !seen.contains(pair) {
                seen.insert(pair)
                pairs.append(pair)
            }
            i += 1
        }
        pairs.sort { a, b in
            if a.t != b.t { return a.t < b.t }
            return a.rr < b.rr
        }
        var out: [Burst] = []
        var tStart = 0.0
        var tEnd = 0.0
        var rr: [Double] = []
        var open = false
        i = 0
        while i < pairs.count {
            if !open || pairs[i].t - pairs[i - 1].t > gapS {
                if open { out.append(Burst(tStart: tStart, tEnd: tEnd, rrMs: rr)) }
                tStart = pairs[i].t
                tEnd = pairs[i].t
                rr = []
                open = true
            }
            rr.append(pairs[i].rr)
            tEnd = pairs[i].t
            i += 1
        }
        if open { out.append(Burst(tStart: tStart, tEnd: tEnd, rrMs: rr)) }
        return out
    }
}
