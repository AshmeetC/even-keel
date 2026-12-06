import Foundation

/// Signal helpers, ported line by line from features/js/_sig.js (ports of python/sbfeatures/_sig.py, which match
/// scipy.signal 1.18). Internal: not part of the kit's public API.
enum Sig {

    /// _sig.js medfilt: running median of odd length k, zero padded at both ends (scipy.signal.medfilt).
    static func medfilt(_ x: [Double], _ k: Int) -> [Double] {
        let h = k / 2 // k >> 1
        let n = x.count
        var o = [Double](repeating: 0, count: n)
        var i = 0
        while i < n {
            var w: [Double] = []
            var j = i - h
            while j <= i + h {
                w.append(j >= 0 && j < n ? x[j] : 0)
                j += 1
            }
            o[i] = Num.median(w)
            i += 1
        }
        return o
    }

    /// _sig.js sinc.
    private static func sinc(_ v: Double) -> Double {
        if v == 0 { return 1 }
        let y = Double.pi * v
        return sin(y) / y
    }

    /// _sig.js firwinHalfBand: scipy.signal.firwin(numtaps, 0.5, window="hamming"), unit gain at 0 Hz.
    private static func firwinHalfBand(_ numtaps: Int) -> [Double] {
        var h = [Double](repeating: 0, count: numtaps)
        var s = 0.0
        var i = 0
        while i < numtaps {
            let m = Double(i) - 0.5 * Double(numtaps - 1)
            let fac = -Double.pi + (2 * Double.pi * Double(i)) / Double(numtaps - 1)
            h[i] = 0.5 * sinc(0.5 * m) * (0.54 + 0.46 * cos(i == numtaps - 1 ? Double.pi : fac))
            i += 1
        }
        for v in h { s += v }
        i = 0
        while i < numtaps { h[i] /= s; i += 1 }
        return h
    }

    /// _sig.js decimate2_fir: scipy.signal.decimate(x, 2, ftype="fir", zero_phase=True). Output length n/2 + n%2.
    static func decimate2Fir(_ x: [Double]) -> [Double] {
        let h = firwinHalfBand(41)
        let n = x.count
        let nOut = n / 2 + n % 2
        var o = [Double](repeating: 0, count: nOut)
        var k = 0
        while k < nOut {
            let c = 2 * k + 20
            var s = 0.0
            var j = 0
            while j < 41 {
                let idx = c - j
                if idx >= 0 && idx < n { s += h[j] * x[idx] }
                j += 1
            }
            o[k] = s
            k += 1
        }
        return o
    }

    /// A complex number as the JS [re, im] pairs.
    private struct Cx {
        var re: Double
        var im: Double
    }

    private static func mul(_ a: Cx, _ b: Cx) -> Cx {
        return Cx(re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re)
    }

    private static func div(_ a: Cx, _ b: Cx) -> Cx {
        let d = b.re * b.re + b.im * b.im
        return Cx(re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d)
    }

    private static func csqrt(_ a: Cx) -> Cx {
        let r = hypot(a.re, a.im)
        let re = ((r + a.re) / 2).squareRoot()
        let im = ((r - a.re) / 2).squareRoot()
        return Cx(re: re, im: a.im < 0 ? -im : im)
    }

    /// _sig.js butter2_bandpass_sos: scipy.signal.butter(2, [lo, hi], btype="band", fs=fs, output="sos").
    /// Each section is [b0, b1, b2, 1, a1, a2].
    static func butter2BandpassSos(_ lo: Double, _ hi: Double, _ fs: Double) -> [[Double]] {
        let p: [Cx] = [-1.0, 1.0].map { m in Cx(re: -cos(Double.pi * m / 4), im: -sin(Double.pi * m / 4)) }
        let w: [Double] = [lo, hi].map { v in 4 * tan(Double.pi * (2 * v / fs) / 2) }
        let bw = w[1] - w[0]
        let wo2 = w[0] * w[1]
        var pbp: [Cx] = []
        for sgn in [1.0, -1.0] {
            for q in p {
                let pl = Cx(re: q.re * bw / 2, im: q.im * bw / 2)
                let sq = mul(pl, pl)
                let s = csqrt(Cx(re: sq.re - wo2, im: sq.im))
                pbp.append(Cx(re: pl.re + sgn * s.re, im: pl.im + sgn * s.im))
            }
        }
        let pz: [Cx] = pbp.map { q in div(Cx(re: 4 + q.re, im: q.im), Cx(re: 4 - q.re, im: -q.im)) }
        var den = Cx(re: 1, im: 0)
        for q in pbp { den = mul(den, Cx(re: 4 - q.re, im: -q.im)) }
        let k = bw * bw * div(Cx(re: 16, im: 0), den).re
        let up = pz.filter { $0.im > 0 }
        var sos: [[Double]] = []
        for (i, q) in up.enumerated() {
            let b: [Double] = i == 0 ? [k, -2 * k, k] : [1, 2, 1]
            sos.append(b + [1, -2 * q.re, q.re * q.re + q.im * q.im])
        }
        return sos
    }

    /// _sig.js sosfilt (direct form II transposed, per section, with initial state zi).
    private static func sosfilt(_ sos: [[Double]], _ x: [Double], _ zi: [[Double]]) -> [Double] {
        var y = x
        var s = 0
        while s < sos.count {
            let sec = sos[s]
            let b0 = sec[0], b1 = sec[1], b2 = sec[2], a1 = sec[4], a2 = sec[5]
            var z0 = zi[s][0]
            var z1 = zi[s][1]
            var o = [Double](repeating: 0, count: y.count)
            var n = 0
            while n < y.count {
                let xn = y[n]
                let yn = b0 * xn + z0
                z0 = b1 * xn - a1 * yn + z1
                z1 = b2 * xn - a2 * yn
                o[n] = yn
                n += 1
            }
            y = o
            s += 1
        }
        return y
    }

    /// _sig.js sosfiltZi (scipy.signal.sosfilt_zi).
    private static func sosfiltZi(_ sos: [[Double]]) -> [[Double]] {
        var scale = 1.0
        var out: [[Double]] = []
        for sec in sos {
            let b0 = sec[0], b1 = sec[1], b2 = sec[2], a1 = sec[4], a2 = sec[5]
            let B0 = b1 - a1 * b0
            let B1 = b2 - a2 * b0
            let z0 = (B0 + B1) / (1 + a1 + a2)
            out.append([scale * z0, scale * (B1 - a2 * z0)])
            scale *= (b0 + b1 + b2) / (1 + a1 + a2)
        }
        return out
    }

    /// _sig.js sosfiltfilt: scipy.signal.sosfiltfilt with odd padding of 3 * (2 * sections + 1) samples.
    /// Deliberate difference (CONTRACTS 5): with that many samples or fewer the result is all NaN (the JS reads
    /// past the end of the array; the breath tachogram always has 80 or more samples).
    static func sosfiltfilt(_ sos: [[Double]], _ x: [Double]) -> [Double] {
        let n = 3 * (2 * sos.count + 1)
        let L = x.count
        if L <= n { return [Double](repeating: .nan, count: L) }
        var ext: [Double] = []
        ext.reserveCapacity(L + 2 * n)
        var i = n
        while i >= 1 { ext.append(2 * x[0] - x[i]); i -= 1 }
        for v in x { ext.append(v) }
        i = L - 2
        while i >= L - n - 1 { ext.append(2 * x[L - 1] - x[i]); i -= 1 }
        let zi = sosfiltZi(sos)
        let e0 = ext[0]
        var y = sosfilt(sos, ext, zi.map { [$0[0] * e0, $0[1] * e0] })
        let yl = y[y.count - 1]
        y = Array(sosfilt(sos, Array(y.reversed()), zi.map { [$0[0] * yl, $0[1] * yl] }).reversed())
        return Array(y[n..<(y.count - n)])
    }

    /// _sig.js find_peaks: scipy.signal.find_peaks(x) with no conditions; a flat top reports its middle index,
    /// left-biased ((i + j - 1) >> 1).
    static func findPeaks(_ x: [Double]) -> [Int] {
        var out: [Int] = []
        var i = 1
        let iMax = x.count - 1
        while i < iMax {
            if x[i - 1] < x[i] {
                var j = i + 1
                while j < iMax && x[j] == x[i] { j += 1 }
                if x[j] < x[i] {
                    out.append((i + j - 1) / 2)
                    i = j
                }
            }
            i += 1
        }
        return out
    }
}
