import Foundation

/// Breathing rate from one 45 s burst of intervals, no fitted parameters. Ported line by line from
/// features/js/breath.js (port of python/sbfeatures/breath.py, frozen breath-r1-ar-counting-7b825e28).
/// Answer = median of three estimates on the 4 Hz tachogram: breath counting, zero crossings, Burg AR pole.
extension SB {

    private static let breathFs = 4.0     // FS: tachogram resampling rate, Hz
    private static let breathFsAr = 2.0   // FS_AR: AR models are fitted on a 2 Hz decimation
    private static let breathFLo = 0.06   // F_LO, Hz
    private static let breathFHi = 0.70   // F_HI, Hz
    /// MAX_SPAN_S (breath.js REPORT #2): longest time axis accepted, 2 h.
    private static let breathMaxSpanS = 7200.0

    /// breath.js tachogram: clean the intervals, resample at 4 Hz, remove a quadratic trend. nil when fewer than
    /// 8 usable beats or they span less than 20 s.
    private static func breathTachogram(_ rrIn: [Double]) -> [Double]? {
        let rr = rrIn
        let t = Num.cumsum(rr).map { $0 / 1000 }
        var good = rr.map { $0 > 280 && $0 < 2200 }
        if good.filter({ $0 }).count >= 5 {
            var kept: [Double] = []
            var i = 0
            while i < rr.count { if good[i] { kept.append(rr[i]) }; i += 1 }
            let m = Num.median(kept)
            var filled = [Double](repeating: 0, count: rr.count)
            i = 0
            while i < rr.count { filled[i] = good[i] ? rr[i] : m; i += 1 }
            let med = Sig.medfilt(filled, 7)
            i = 0
            while i < rr.count {
                good[i] = good[i] && abs(rr[i] - med[i]) < 0.22 * med[i]
                i += 1
            }
        }
        var tg: [Double] = []
        var vg: [Double] = []
        var i = 0
        while i < rr.count {
            if good[i] { tg.append(t[i]); vg.append(rr[i]) }
            i += 1
        }
        if tg.count < 8 { return nil }
        // breath.js REPORT #1, #2: kept times must be strictly increasing (a NaN, infinite or negative interval
        // breaks that); REPORT #3: perfectly constant intervals have no breathing modulation.
        var k = 1
        while k < tg.count {
            if !(tg[k] > tg[k - 1]) { return nil }
            k += 1
        }
        if vg.allSatisfy({ $0 == vg[0] }) { return nil }
        let span = tg[tg.count - 1] - tg[0]
        if span < 20 { return nil }
        if !(span <= breathMaxSpanS) { return nil }   // REPORT #2
        let grid = Num.arange(tg[0], tg[tg.count - 1], 1 / breathFs)
        let x = Num.interp(grid, tg, vg)
        let gm = Num.mean(grid)
        let sc = Num.jsMax(span, 1)
        var A: [[Double]] = []
        A.reserveCapacity(grid.count)
        for g in grid {
            let tt = (g - gm) / sc
            A.append([1, tt, tt * tt])
        }
        let b = Num.lstsq(A, x)
        if b.count < 3 { return nil }
        var out = [Double](repeating: 0, count: x.count)
        i = 0
        while i < x.count {
            out[i] = x[i] - (A[i][0] * b[0] + A[i][1] * b[1] + A[i][2] * b[2])
            i += 1
        }
        return out
    }

    /// breath.js burg: Burg AR coefficients of the given order, a[0] = 1.
    private static func breathBurg(_ x: [Double], _ order: Int) -> [Double] {
        var a: [Double] = [1]
        var f: [Double] = x.count > 1 ? Array(x[1...]) : []          // x.slice(1)
        var b: [Double] = x.count > 1 ? Array(x[0..<(x.count - 1)]) : [] // x.slice(0, -1)
        var m = 0
        while m < order {
            var num = 0.0
            var den = 0.0
            var i = 0
            while i < f.count {
                num += b[i] * f[i]
                den += f[i] * f[i] + b[i] * b[i]
                i += 1
            }
            let k = den > 0 ? (-2 * num) / den : 0
            let a2 = a + [0]
            var next = [Double](repeating: 0, count: a2.count)
            i = 0
            while i < a2.count {
                next[i] = a2[i] + k * a2[a2.count - 1 - i]
                i += 1
            }
            a = next
            var fn: [Double] = []
            var bn: [Double] = []
            i = 1
            while i < f.count { fn.append(f[i] + k * b[i]); i += 1 }
            i = 0
            while i < f.count - 1 { bn.append(b[i] + k * f[i]); i += 1 }
            f = fn
            b = bn
            if f.isEmpty { break }
            m += 1
        }
        return a
    }

    /// breath.js arMag: median over AR orders 4...20 of the in-band pole with the largest modulus, per minute.
    /// Deliberate difference (CONTRACTS 5): an order whose roots do not converge is skipped (the JS throws).
    private static func breathArMag(_ x: [Double]) -> Double {
        var xd = Sig.decimate2Fir(x)
        let m = Num.mean(xd)
        xd = xd.map { $0 - m }
        let s = Num.std(xd) + 1e-9
        xd = xd.map { $0 / s }
        var fr: [Double] = []
        var p = 4
        while p <= 20 {
            if p >= xd.count / 3 { break } // Math.floor(xd.length / 3), non-negative
            guard let r = Num.roots(breathBurg(xd, p)) else { p += 1; continue }
            var best = -1.0
            var bf = Double.nan
            var i = 0
            while i < r.re.count {
                let f = (atan2(r.im[i], r.re[i]) / (2 * Double.pi)) * breathFsAr
                let mag = hypot(r.re[i], r.im[i])
                if f >= breathFLo && f <= breathFHi && mag > best {
                    best = mag
                    bf = f
                }
                i += 1
            }
            if best >= 0 { fr.append(bf * 60) }
            p += 1
        }
        return fr.isEmpty ? .nan : Num.median(fr)
    }

    /// breath.js countFeats: breath counting (peak-trough cycles, 0.2 threshold) and positive zero crossings on the
    /// band-passed tachogram. Returns (count, zeroCrossings), either may be NaN.
    private static func breathCountFeats(_ x: [Double]) -> (Double, Double) {
        let y = Sig.sosfiltfilt(Sig.butter2BandpassSos(breathFLo, breathFHi, breathFs), x)
        var up: [Int] = []
        var i = 0
        while i < y.count - 1 {
            if y[i] < 0 && !(y[i + 1] < 0) { up.append(i) }
            i += 1
        }
        // np.signbit also treats -0.0 as negative; y is never exactly -0 in practice (same note as the JS)
        let zc = up.count >= 2 ? (60 * Double(up.count - 1)) / (Double(up[up.count - 1] - up[0]) / breathFs) : Double.nan
        let pk = Sig.findPeaks(y)
        let tr = Sig.findPeaks(y.map { -$0 })
        var cnt = Double.nan
        if pk.count >= 2 && tr.count >= 1 {
            let thp = 0.2 * Num.percentile(pk.map { y[$0] }, 75)
            let tht = 0.2 * Num.percentile(tr.map { y[$0] }, 25)
            let P = pk.filter { y[$0] > thp }
            let T = tr.filter { y[$0] < tht }
            var durs: [Double] = []
            i = 0
            while i < P.count - 1 {
                let a = P[i]
                let b = P[i + 1]
                if T.filter({ $0 > a && $0 < b }).count == 1 {
                    durs.append(Double(b - a) / breathFs)
                }
                i += 1
            }
            if !durs.isEmpty { cnt = 60 / Num.mean(durs) }
        }
        return (cnt, zc)
    }

    /// breath.js breath_rate: breaths a minute, clamped to 3...45, or nil when fewer than 8 usable beats, a span
    /// under 20 s, or no finite estimate.
    public static func breathRate(_ rrMs: [Double]) -> Double? {
        guard let x = breathTachogram(rrMs) else { return nil }
        let (cnt, zc) = breathCountFeats(x)
        let v = [cnt, zc, breathArMag(x)].filter { $0.isFinite }
        if v.isEmpty { return nil }
        return Num.jsMin(45, Num.jsMax(3, Num.median(v)))
    }
}
