import Foundation

/// Irregular-rhythm score, no fitted parameters. Ported line by line from features/js/rhythm.js (port of
/// python/sbfeatures/rhythm.py, frozen rhythm-r1-learned-band-negatives-68d96958). A screen that flags candidate
/// irregular-rhythm episodes; it is not a diagnosis.
extension SB {

    /// rhythm.js rhythm_score: entropy (nats, 0...ln 12) of the successive differences of interval / median,
    /// clipped to +-0.6, in 12 fixed bins. Deliberate difference (CONTRACTS 5): fewer than 2 intervals gives 0.
    public static func rhythmScore(_ rrMs: [Double]) -> Double {
        if rrMs.count < 2 { return 0 }
        let med = Num.median(rrMs)
        let x = rrMs.map { $0 / med }
        let nb = 12
        let lo = -0.6
        let hi = 0.6
        var edges: [Double] = []
        var i = 0
        while i <= nb {
            edges.append(i == nb ? hi : lo + Double(i) * ((hi - lo) / Double(nb)))
            i += 1
        }
        var cnt = [Int](repeating: 0, count: nb)
        i = 0
        while i < x.count - 1 {
            // rhythm.js REPORT #16: a NaN or infinite difference (or a zero median) gives no answer: 0.
            if !(x[i + 1] - x[i]).isFinite { return 0 }
            let d = Num.jsMin(hi, Num.jsMax(lo, x[i + 1] - x[i]))
            // numpy's uniform-bin rule with edge corrections (exactly as rhythm.js)
            let kD = floor(((d - lo) / (hi - lo)) * Double(nb))
            if kD.isFinite {
                var k = Int(kD)
                if k == nb { k -= 1 }
                if k >= 0 && k < nb {
                    if d < edges[k] {
                        k -= 1
                    } else if d >= edges[k + 1] && k != nb - 1 {
                        k += 1
                    }
                }
                // The JS writes an out-of-range k to an ignored array property; numpy drops it. Skip it here too.
                if k >= 0 && k < nb { cnt[k] += 1 }
            }
            // A NaN difference is not counted (JS cnt[NaN] is ignored; numpy's histogram drops NaN).
            i += 1
        }
        let n = Double(x.count - 1)
        var e = 0.0
        for c in cnt where c > 0 {
            let h = Double(c) / n
            e -= h * log(h)
        }
        return e
    }
}
