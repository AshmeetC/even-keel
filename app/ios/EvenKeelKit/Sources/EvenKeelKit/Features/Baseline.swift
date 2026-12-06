import Foundation

/// Personal baseline. Ported line by line from features/js/baseline.js (port of python/sbfeatures/baseline.py;
/// frozen twin-r1-simplest-2b9e4c3b). Resting HR and HRV: the person's own average of earlier nights with an 80%
/// range. Sleep score: own average of (score - 15.3 x min(hours, 7)) plus 15.3 x min(tonight's hours, 7).
/// An association in observational data, not a causal effect.
extension SB {

    /// One target of baseline.js PARAMS, digit for digit.
    private struct BaselineParams {
        let groupMean: Double
        let k0: Double
        let pooled: Double
        let q: Double
        let slope: Double
    }

    private static let baselineRestingHr = BaselineParams(
        groupMean: 51.75057962962962, k0: 3.0, pooled: 3.135127885916399, q: 1.2948534797879259, slope: 0.0)
    private static let baselineRestingHrv = BaselineParams(
        groupMean: 66.10997592592591, k0: 3.0, pooled: 18.063062186851987, q: 1.2242535372448744, slope: 0.0)
    private static let baselineSleepScore = BaselineParams(
        groupMean: 82.79629629629629, k0: 1000000000.0, pooled: 7.1250566805510624, q: 1.0457656416314391,
        slope: 15.304816918952325)

    /// baseline.js hc: hours capped at PARAMS.cap, or nil.
    private static func baselineHoursCapped(_ h: Double?) -> Double? {
        guard let h = h else { return nil }
        return Num.jsMin(h, hoursCap)
    }

    /// baseline.js fc: point and 80% range for one target from the earlier nights.
    private static func baselineForecast(_ nights: [Night], _ hTonight: Double?, _ p: BaselineParams,
                                         _ value: (Night) -> Double?) -> Range80 {
        let b = p.slope
        let tonightCapped = baselineHoursCapped(hTonight)
        let use = b != 0 && tonightCapped != nil
        var ys: [Double] = []
        for m in nights {
            guard let y = value(m) else { continue }
            let hm = baselineHoursCapped(m.hoursAsleep)
            if !use || hm != nil {
                ys.append(y - (use ? b * (hm ?? 0) : 0))
            }
        }
        let k = ys.count
        var mean = 0.0
        if k > 0 {
            var s = 0.0
            for y in ys { s += y }
            mean = s / Double(k)
        }
        let pt = k > 0 ? mean + (use ? b * (tonightCapped ?? 0) : 0) : p.groupMean
        var v = p.pooled * p.pooled // p.pooled ** 2
        if k >= 2 {
            var s = 0.0
            for y in ys { s += (y - mean) * (y - mean) }
            v = s / Double(k - 1)
        }
        let km = Double(max(k - 1, 0))
        let s = ((p.k0 * (p.pooled * p.pooled) + km * v) / (p.k0 + km)).squareRoot()
        return Range80(value: pt, lo80: pt - p.q * s, hi80: pt + p.q * s)
    }

    /// baseline.js personal_baseline. `nights`: earlier nights, oldest first. No nights gives the group mean.
    /// The hours adjustment applies to the sleep score only, and only when tonight's hours are given.
    public static func personalBaseline(_ nights: [Night], hoursAsleepTonight: Double? = nil) -> Baseline {
        return Baseline(
            restingHr: baselineForecast(nights, hoursAsleepTonight, baselineRestingHr, { $0.restingHr }),
            restingHrv: baselineForecast(nights, hoursAsleepTonight, baselineRestingHrv, { $0.restingHrv }),
            sleepScore: baselineForecast(nights, hoursAsleepTonight, baselineSleepScore, { $0.sleepScore }))
    }
}
