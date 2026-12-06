import Foundation

/// Turns the band's live beat-to-beat intervals into beats with Unix-millisecond times (CONTRACTS 6.1).
///
/// The SDK does not say what the first element of a `bbi` tuple is (SDK_INTERFACE.md L377, CONTRACTS 4.2), so the
/// clock never trusts it blindly. It guesses the unit from the magnitude, uses the band's times only while they
/// stay ascending and within `bandToleranceMs` of the phone's arrival time, and otherwise chains the intervals
/// from the last beat it emitted, re-anchoring on the arrival time when the chain drifts by more than `resyncMs`.
///
/// Rules, in order (CONTRACTS 6.1):
/// 1. Drop intervals outside 100...5000 ms before stamping.
/// 2. Convert `raw` by magnitude: >= 1e17 ns, 1e14..<1e17 microseconds, 1e11..<1e14 ms, 1e8..<1e11 s, else not a date.
/// 3. First batch after `reset()`: `.band` if every converted value is within `bandToleranceMs` of `arrivalMs`
///    and they ascend, else `.cumulative`.
/// 4. `.band`: `tMs` = converted value. A later value that is not greater than the last emitted `tMs`, or is
///    more than `bandToleranceMs` from `arrivalMs`, switches the clock to `.cumulative` until `reset()`.
/// 5. `.cumulative`: chain `last tMs + running sum of rr` when the newest chained value is within `resyncMs` of
///    `arrivalMs`; otherwise resync: newest beat = `arrivalMs`, each older one = next - next.rrMs, and any value
///    not greater than the last emitted `tMs` becomes last + 1.
/// 6. Output is strictly ascending in `tMs`.
///
/// Deterministic: time only enters through `arrivalMs`. No `Date()` inside.
public struct BeatClock: Sendable {
    public enum Source: String, Codable, Sendable {
        case band
        case cumulative
    }

    /// Intervals kept by rule 1, in milliseconds.
    public static let rrRangeMs: ClosedRange<Int> = 100...5000

    public let bandToleranceMs: Int64
    public let resyncMs: Int64

    /// Decided on the first batch that has at least one interval in 100...5000 ms; kept until `reset()`
    /// (except for the one-way switch from `.band` to `.cumulative` of rule 4).
    public private(set) var source: Source?

    /// The `tMs` of the last beat emitted, or nil after `reset()`.
    public private(set) var lastMs: Int64?

    public init(bandToleranceMs: Int64 = 5_000, resyncMs: Int64 = 1_500) {
        self.bandToleranceMs = bandToleranceMs
        self.resyncMs = resyncMs
        self.source = nil
        self.lastMs = nil
    }

    public mutating func reset() {
        source = nil
        lastMs = nil
    }

    /// One batch = every interval that arrived within 60 ms of each other, oldest first.
    /// `arrivalMs` is the phone clock (Unix ms) when the batch arrived.
    public mutating func stamp(batch: [(raw: Int64, rrMs: Int)], arrivalMs: Int64) -> [LiveBeat] {
        // Rule 1.
        var raws: [Int64] = []
        var rrs: [Int] = []
        for item in batch where BeatClock.rrRangeMs.contains(item.rrMs) {
            raws.append(item.raw)
            rrs.append(item.rrMs)
        }
        if rrs.isEmpty { return [] }

        // Rule 2.
        let converted = raws.map { BeatClock.unixMs(fromRaw: $0) }

        // Rule 3.
        if source == nil {
            source = bandTimes(converted, arrivalMs: arrivalMs, after: nil) == nil ? .cumulative : .band
        }

        // Rule 4.
        if source == .band {
            if let times = bandTimes(converted, arrivalMs: arrivalMs, after: lastMs) {
                return emit(times: times, rrs: rrs, source: .band)
            }
            source = .cumulative
        }

        // Rule 5.
        return emit(times: cumulativeTimes(rrs, arrivalMs: arrivalMs), rrs: rrs, source: .cumulative)
    }

    // MARK: - Unit guess (rule 2)

    /// The raw timestamp converted to Unix milliseconds by its magnitude, or nil when it cannot be a date.
    public static func unixMs(fromRaw raw: Int64) -> Int64? {
        if raw >= 100_000_000_000_000_000 { return raw / 1_000_000 }   // >= 1e17: nanoseconds
        if raw >= 100_000_000_000_000 { return raw / 1_000 }           // 1e14..<1e17: microseconds
        if raw >= 100_000_000_000 { return raw }                       // 1e11..<1e14: milliseconds
        if raw >= 100_000_000 { return raw * 1_000 }                   // 1e8..<1e11: seconds
        return nil                                                     // anything else is not a date
    }

    /// The unit rule 2 guesses for a raw timestamp, for the Signal screen: "ns", "us", "ms", "s" or "not a date".
    public static func unitName(forRaw raw: Int64) -> String {
        if raw >= 100_000_000_000_000_000 { return "ns" }
        if raw >= 100_000_000_000_000 { return "us" }
        if raw >= 100_000_000_000 { return "ms" }
        if raw >= 100_000_000 { return "s" }
        return "not a date"
    }

    // MARK: - Private

    /// The converted values when they can be used as band times (rules 3 and 4): every value is a date, each is
    /// greater than the one before it (starting from `last` when given), and each is within `bandToleranceMs`
    /// of `arrivalMs`. Otherwise nil.
    private func bandTimes(_ converted: [Int64?], arrivalMs: Int64, after last: Int64?) -> [Int64]? {
        var times: [Int64] = []
        var previous = last
        for value in converted {
            guard let t = value else { return nil }
            if let p = previous, t <= p { return nil }
            if abs(t - arrivalMs) > bandToleranceMs { return nil }
            times.append(t)
            previous = t
        }
        return times
    }

    /// Rule 5: chain from the last emitted beat when the chain is within `resyncMs` of the arrival time,
    /// otherwise anchor the newest beat on the arrival time and walk back by the intervals.
    private func cumulativeTimes(_ rrs: [Int], arrivalMs: Int64) -> [Int64] {
        if let last = lastMs {
            var chained: [Int64] = []
            var c = last
            for rr in rrs {
                c += Int64(rr)
                chained.append(c)
            }
            if let newest = chained.last, abs(newest - arrivalMs) <= resyncMs {
                return chained
            }
        }

        // Resync: newest = arrivalMs, each older one = next - next.rrMs.
        var times = [Int64](repeating: 0, count: rrs.count)
        var next = arrivalMs
        var i = rrs.count - 1
        while i >= 0 {
            times[i] = next
            next -= Int64(rrs[i])
            i -= 1
        }

        // Any value not greater than the last emitted tMs becomes last + 1 (and the output stays strictly
        // ascending, rule 6).
        var previous = lastMs
        for k in times.indices {
            if let p = previous, times[k] <= p { times[k] = p + 1 }
            previous = times[k]
        }
        return times
    }

    private mutating func emit(times: [Int64], rrs: [Int], source: Source) -> [LiveBeat] {
        var out: [LiveBeat] = []
        out.reserveCapacity(times.count)
        for k in times.indices {
            out.append(LiveBeat(tMs: times[k], rrMs: rrs[k], source: source))
        }
        if let newest = times.last { lastMs = newest }
        return out
    }
}
