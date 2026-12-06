import Foundation

/// Small numeric helpers, ported line by line from features/js/_num.js (which matches the numpy calls used by the
/// Python modules). Internal: not part of the kit's public API.
///
/// Swift traps where JavaScript quietly yields NaN or undefined (empty ranges, out-of-range indices, Int(NaN)),
/// so every loop whose bound can be negative is a `while` loop and every Int(x) is guarded with isFinite.
enum Num {

    /// Math.max: NaN if either argument is NaN (Swift.max is not NaN-propagating).
    static func jsMax(_ a: Double, _ b: Double) -> Double {
        if a.isNaN || b.isNaN { return .nan }
        return a > b ? a : b
    }

    /// Math.min: NaN if either argument is NaN.
    static func jsMin(_ a: Double, _ b: Double) -> Double {
        if a.isNaN || b.isNaN { return .nan }
        return a < b ? a : b
    }

    /// Float64Array.from(a).sort(): ascending numeric order, NaN last.
    static func sortedNumeric(_ a: [Double]) -> [Double] {
        return a.sorted { lhs, rhs in
            if lhs.isNaN { return false }
            if rhs.isNaN { return true }
            return lhs < rhs
        }
    }

    /// _num.js median. Empty input gives NaN (the JS reads undefined).
    static func median(_ a: [Double]) -> Double {
        let s = sortedNumeric(a)
        let n = s.count
        if n == 0 { return .nan }
        let h = n / 2 // n >> 1
        return n % 2 == 1 ? s[h] : (s[h - 1] + s[h]) / 2
    }

    /// _num.js mean. Empty input gives NaN (0 / 0).
    static func mean(_ a: [Double]) -> Double {
        var s = 0.0
        for v in a { s += v }
        return s / Double(a.count)
    }

    /// _num.js std (population).
    static func std(_ a: [Double]) -> Double {
        let m = mean(a)
        var s = 0.0
        for v in a { s += (v - m) * (v - m) }
        return (s / Double(a.count)).squareRoot()
    }

    /// _num.js percentile: numpy's default "linear" method with the exact two-branch lerp of the JS.
    static func percentile(_ a: [Double], _ q: Double) -> Double {
        let s = sortedNumeric(a)
        if s.isEmpty { return .nan }
        let pos = (q / 100) * Double(s.count - 1)
        let loD = floor(pos)
        guard loD.isFinite else { return .nan }
        let lo = Int(loD)
        let hi = min(lo + 1, s.count - 1)
        let t = pos - loD
        return t >= 0.5 ? s[hi] - (s[hi] - s[lo]) * (1 - t) : s[lo] + (s[hi] - s[lo]) * t
    }

    /// _num.js cumsum.
    static func cumsum(_ a: [Double]) -> [Double] {
        var o = [Double](repeating: 0, count: a.count)
        var s = 0.0
        var i = 0
        while i < a.count {
            s += a[i]
            o[i] = s
            i += 1
        }
        return o
    }

    /// _num.js arange: count = max(0, ceil((stop - start) / step)), values start + i * step.
    static func arange(_ start: Double, _ stop: Double, _ step: Double) -> [Double] {
        let c = ceil((stop - start) / step)
        // c < 2^63: Int(c) traps above Int.max (breathRate caps the span first, so this is a last guard).
        guard c.isFinite, c > 0, c < Double(Int.max) else { return [] }
        let n = Int(c)
        var o = [Double](repeating: 0, count: n)
        var i = 0
        while i < n {
            o[i] = start + Double(i) * step
            i += 1
        }
        return o
    }

    /// _num.js interp (np.interp, xp increasing). The index j persists between samples, as in the JS.
    static func interp(_ x: [Double], _ xp: [Double], _ fp: [Double]) -> [Double] {
        var o = [Double](repeating: 0, count: x.count)
        var j = 0
        let n = xp.count
        var i = 0
        while i < x.count {
            let v = x[i]
            if n == 0 { o[i] = .nan; i += 1; continue } // the JS reads undefined here
            if v <= xp[0] { o[i] = fp[0]; i += 1; continue }
            if v >= xp[n - 1] { o[i] = fp[n - 1]; i += 1; continue }
            if n < 2 { o[i] = .nan; i += 1; continue } // only a NaN v gets here; the JS reads xp[1] undefined
            while j > 0 && xp[j] > v { j -= 1 }
            while j < n - 2 && xp[j + 1] <= v { j += 1 }
            let slope = (fp[j + 1] - fp[j]) / (xp[j + 1] - xp[j])
            o[i] = slope * (v - xp[j]) + fp[j]
            i += 1
        }
        return o
    }

    /// _num.js lstsq: least squares min ||X b - y|| by Householder QR. X is an array of rows.
    /// Sign rule as in the JS: alpha = A[k][k] > 0 ? -nrm : nrm.
    static func lstsq(_ X: [[Double]], _ y: [Double]) -> [Double] {
        let n = X.count
        if n == 0 { return [] }
        let p = X[0].count
        var A = X
        var b = y
        var k = 0
        while k < p {
            if k >= n { k += 1; continue } // nrm would be 0 in the JS: `continue`
            var nrm = 0.0
            var i = k
            while i < n { nrm += A[i][k] * A[i][k]; i += 1 }
            nrm = nrm.squareRoot()
            if nrm == 0 { k += 1; continue }
            let alpha = A[k][k] > 0 ? -nrm : nrm
            var v = [Double](repeating: 0, count: n)
            i = k
            while i < n { v[i] = A[i][k]; i += 1 }
            v[k] -= alpha
            var vv = 0.0
            i = k
            while i < n { vv += v[i] * v[i]; i += 1 }
            if vv == 0 { k += 1; continue }
            var j = k
            while j < p {
                var s = 0.0
                i = k
                while i < n { s += v[i] * A[i][j]; i += 1 }
                s = 2 * s / vv
                i = k
                while i < n { A[i][j] -= s * v[i]; i += 1 }
                j += 1
            }
            var s = 0.0
            i = k
            while i < n { s += v[i] * b[i]; i += 1 }
            s = 2 * s / vv
            i = k
            while i < n { b[i] -= s * v[i]; i += 1 }
            k += 1
        }
        var beta = [Double](repeating: 0, count: p)
        // _num.js REPORT #4: a rank-deficient X leaves a diagonal entry that is rounding noise instead of exactly 0;
        // entries at or below numpy's rcond cutoff (eps * max(n, p) * largest diagonal entry) count as 0.
        // Number.EPSILON == Double.ulpOfOne. Never reached on valid input.
        var dmax = 0.0
        k = 0
        while k < min(n, p) { dmax = jsMax(dmax, abs(A[k][k])); k += 1 }
        let tol = Double.ulpOfOne * Double(max(n, p)) * dmax
        k = p - 1
        while k >= 0 {
            if k >= n { beta[k] = 0; k -= 1; continue } // more columns than rows: never happens in the callers
            var s = b[k]
            var j = k + 1
            while j < p { s -= A[k][j] * beta[j]; j += 1 }
            beta[k] = (A[k][k] == 0 || abs(A[k][k]) <= tol) ? 0 : s / A[k][k]
            k -= 1
        }
        return beta
    }

    /// _num.js roots: roots of c[0] x^m + ... + c[m] (like np.roots), as eigenvalues of the balanced companion
    /// matrix by shifted QR (Numerical Recipes balanc + hqr), 1-based indexing kept by allocating n + 1.
    /// Deliberate difference (CONTRACTS 5): returns nil where the JS throws "hqr: too many iterations".
    static func roots(_ c: [Double]) -> (re: [Double], im: [Double])? {
        var a0 = 0
        while a0 < c.count && c[a0] == 0 { a0 += 1 }
        var e = c.count - 1
        var nz = 0
        while e > a0 && c[e] == 0 { e -= 1; nz += 1 }
        let p: [Double] = (e >= 0 && a0 <= e) ? Array(c[a0...e]) : []
        let n = p.count - 1
        var re: [Double] = []
        var im: [Double] = []
        var z = 0
        while z < nz { re.append(0); im.append(0); z += 1 }
        if n < 1 { return (re, im) }
        var a = [[Double]](repeating: [Double](repeating: 0, count: n + 1), count: n + 1)
        var j = 1
        while j <= n { a[1][j] = -p[j] / p[0]; j += 1 }
        var i = 2
        while i <= n { a[i][i - 1] = 1; i += 1 }
        balance(&a, n)
        var wr = [Double](repeating: 0, count: n + 1)
        var wi = [Double](repeating: 0, count: n + 1)
        guard hqr(&a, n, &wr, &wi) else { return nil }
        i = 1
        while i <= n { re.append(wr[i]); im.append(wi[i]); i += 1 }
        return (re, im)
    }

    /// _num.js balance (Numerical Recipes balanc), 1-based.
    private static func balance(_ a: inout [[Double]], _ n: Int) {
        let radix = 2.0
        let sqrdx = 4.0
        var last = false
        var sweeps = 0
        while !last {
            last = true
            sweeps += 1
            if sweeps > 10_000 { return } // safety net only; the JS has none (it converges in a few sweeps)
            var i = 1
            while i <= n {
                var r = 0.0
                var c = 0.0
                var j = 1
                while j <= n {
                    if j != i { c += abs(a[j][i]); r += abs(a[i][j]) }
                    j += 1
                }
                // JS `if (c && r)`: non-zero and not NaN. Infinite values are also skipped here, where the JS would
                // loop forever in `while (c > g)`.
                if c != 0 && r != 0 && c.isFinite && r.isFinite {
                    var g = r / radix
                    var f = 1.0
                    let s = c + r
                    while c < g { f *= radix; c *= sqrdx }
                    g = r * radix
                    while c > g { f /= radix; c /= sqrdx }
                    if (c + r) / f < 0.95 * s {
                        last = false
                        g = 1 / f
                        j = 1
                        while j <= n { a[i][j] *= g; j += 1 }
                        j = 1
                        while j <= n { a[j][i] *= f; j += 1 }
                    }
                }
                i += 1
            }
        }
    }

    /// _num.js SIGN(a, b).
    private static func nrSign(_ a: Double, _ b: Double) -> Double {
        return b >= 0 ? abs(a) : -abs(a)
    }

    /// _num.js hqr: eigenvalues of an upper Hessenberg matrix, 1-based. Returns false where the JS throws.
    private static func hqr(_ a: inout [[Double]], _ n: Int, _ wr: inout [Double], _ wi: inout [Double]) -> Bool {
        var nn = 0, m = 0, l = 0, k = 0, j = 0, its = 0, i = 0, mmin = 0
        var z = 0.0, y = 0.0, x = 0.0, w = 0.0, v = 0.0, u = 0.0, t = 0.0, s = 0.0, r = 0.0, q = 0.0, p = 0.0
        var anorm = 0.0
        i = 1
        while i <= n {
            j = max(i - 1, 1)
            while j <= n { anorm += abs(a[i][j]); j += 1 }
            i += 1
        }
        nn = n
        while nn >= 1 {
            its = 0
            repeat {
                l = nn
                while l >= 2 {
                    s = abs(a[l - 1][l - 1]) + abs(a[l][l])
                    if s == 0 { s = anorm }
                    if abs(a[l][l - 1]) + s == s { a[l][l - 1] = 0; break }
                    l -= 1
                }
                x = a[nn][nn]
                if l == nn {
                    wr[nn] = x + t
                    wi[nn] = 0 // JS: wi[nn--] = 0 (assign, then decrement)
                    nn -= 1
                } else {
                    y = a[nn - 1][nn - 1]
                    w = a[nn][nn - 1] * a[nn - 1][nn]
                    if l == nn - 1 {
                        p = 0.5 * (y - x)
                        q = p * p + w
                        z = abs(q).squareRoot()
                        x += t
                        if q >= 0 {
                            z = p + nrSign(z, p)
                            wr[nn] = x + z
                            wr[nn - 1] = wr[nn]
                            if z != 0 && !z.isNaN { wr[nn] = x - w / z } // JS `if (z)`
                            wi[nn] = 0
                            wi[nn - 1] = 0
                        } else {
                            wr[nn] = x + p
                            wr[nn - 1] = wr[nn]
                            wi[nn] = z
                            wi[nn - 1] = -z
                        }
                        nn -= 2
                    } else {
                        if its == 300 { return false } // JS: throw new Error("hqr: too many iterations")
                        if its > 0 && its % 10 == 0 {
                            t += x
                            i = 1
                            while i <= nn { a[i][i] -= x; i += 1 }
                            s = abs(a[nn][nn - 1]) + abs(a[nn - 1][nn - 2])
                            x = 0.75 * s
                            y = x
                            w = -0.4375 * s * s
                        }
                        its += 1
                        m = nn - 2
                        while m >= l {
                            z = a[m][m]
                            r = x - z
                            s = y - z
                            p = (r * s - w) / a[m + 1][m] + a[m][m + 1]
                            q = a[m + 1][m + 1] - z - r - s
                            r = a[m + 2][m + 1]
                            s = abs(p) + abs(q) + abs(r)
                            p /= s
                            q /= s
                            r /= s
                            if m == l { break }
                            u = abs(a[m][m - 1]) * (abs(q) + abs(r))
                            v = abs(p) * (abs(a[m - 1][m - 1]) + abs(z) + abs(a[m + 1][m + 1]))
                            if u + v == v { break }
                            m -= 1
                        }
                        i = m + 2
                        while i <= nn {
                            a[i][i - 2] = 0
                            if i != m + 2 { a[i][i - 3] = 0 }
                            i += 1
                        }
                        k = m
                        while k <= nn - 1 {
                            if k != m {
                                p = a[k][k - 1]
                                q = a[k + 1][k - 1]
                                r = 0
                                if k != nn - 1 { r = a[k + 2][k - 1] }
                                x = abs(p) + abs(q) + abs(r)
                                if x != 0 { p /= x; q /= x; r /= x }
                            }
                            s = nrSign((p * p + q * q + r * r).squareRoot(), p)
                            if s != 0 {
                                if k == m {
                                    if l != m { a[k][k - 1] = -a[k][k - 1] }
                                } else {
                                    a[k][k - 1] = -s * x
                                }
                                p += s
                                x = p / s
                                y = q / s
                                z = r / s
                                q /= p
                                r /= p
                                j = k
                                while j <= nn {
                                    p = a[k][j] + q * a[k + 1][j]
                                    if k != nn - 1 {
                                        p += r * a[k + 2][j]
                                        a[k + 2][j] -= p * z
                                    }
                                    a[k + 1][j] -= p * y
                                    a[k][j] -= p * x
                                    j += 1
                                }
                                mmin = nn < k + 3 ? nn : k + 3
                                i = l
                                while i <= mmin {
                                    p = x * a[i][k] + y * a[i][k + 1]
                                    if k != nn - 1 {
                                        p += z * a[i][k + 2]
                                        a[i][k + 2] -= p * r
                                    }
                                    a[i][k + 1] -= p * q
                                    a[i][k] -= p
                                    i += 1
                                }
                            }
                            k += 1
                        }
                    }
                }
            } while l < nn - 1
        }
        return true
    }
}
