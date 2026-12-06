import Foundation

/// The breathing pacer's clock (CONTRACTS 6.2). At 6 breaths a minute with `inhaleFraction` 0.4 one breath is
/// 10 s: 4 s in, then 6 s out. Both the pacer drawing and the Breathe engine read time from here, so they
/// cannot drift apart. Deterministic: time only enters through `atMs`.
public struct PacerClock: Equatable, Sendable {
    public let t0Ms: Int64
    public let bpm: Double
    public let inhaleFraction: Double

    public struct Phase: Equatable, Sendable {
        /// True during the in-breath.
        public let isInhale: Bool
        /// 0 at the start of the current phase, rising to 1 at its end.
        public let progress: Double
        /// Seconds until the current phase ends (before t0: seconds until t0).
        public let secondsLeft: Double
        /// 0 for the first breath after t0; -1 before t0.
        public let breathIndex: Int

        public init(isInhale: Bool, progress: Double, secondsLeft: Double, breathIndex: Int) {
            self.isInhale = isInhale
            self.progress = progress
            self.secondsLeft = secondsLeft
            self.breathIndex = breathIndex
        }
    }

    public init(t0Ms: Int64, bpm: Double = 6, inhaleFraction: Double = 0.4) {
        self.t0Ms = t0Ms
        self.bpm = bpm
        self.inhaleFraction = inhaleFraction
    }

    /// Milliseconds per breath.
    public var cycleMs: Double { 60_000 / bpm }

    /// Before t0: `isInhale` false, `progress` 0, `breathIndex` -1.
    public func phase(atMs: Int64) -> Phase {
        let elapsed = Double(atMs - t0Ms)
        let cycle = cycleMs
        if elapsed < 0 || !cycle.isFinite || cycle <= 0 {
            return Phase(isInhale: false, progress: 0, secondsLeft: max(0, -elapsed) / 1000, breathIndex: -1)
        }

        let index = Int((elapsed / cycle).rounded(.down))
        let within = elapsed - Double(index) * cycle
        let fraction = min(max(inhaleFraction, 0), 1)
        let inhaleMs = cycle * fraction
        let exhaleMs = cycle - inhaleMs

        if within < inhaleMs {
            return Phase(isInhale: true,
                         progress: within / inhaleMs,
                         secondsLeft: (inhaleMs - within) / 1000,
                         breathIndex: index)
        }
        let progress = exhaleMs > 0 ? (within - inhaleMs) / exhaleMs : 1
        return Phase(isInhale: false,
                     progress: min(max(progress, 0), 1),
                     secondsLeft: max(0, cycle - within) / 1000,
                     breathIndex: index)
    }
}
