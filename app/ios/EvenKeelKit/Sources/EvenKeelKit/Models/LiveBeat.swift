import Foundation

/// One heartbeat as the rest of the app sees it (CONTRACTS 6.1).
///
/// - `tMs`: Unix milliseconds of the beat that ends the interval.
/// - `rrMs`: the interval ending at that beat, in milliseconds (100...5000 once stamped).
/// - `source`: how `tMs` was made: the band's own timestamp, or chained from the intervals.
public struct LiveBeat: Equatable, Codable, Sendable {
    public let tMs: Int64
    public let rrMs: Int
    public let source: BeatClock.Source

    public init(tMs: Int64, rrMs: Int, source: BeatClock.Source) {
        self.tMs = tMs
        self.rrMs = rrMs
        self.source = source
    }
}
