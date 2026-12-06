import Foundation
import Combine
import Observation
#if canImport(EvenKeelKit)
import EvenKeelKit
#endif

/// The one source of beats for Link, Breathe, Rhythm and the Signal screen
/// (CONTRACTS 7). BandMonitor hands it every plausible `bbi` interval; it waits
/// until no interval has arrived for 60 ms, stamps that batch with `BeatClock`
/// (CONTRACTS 6.1), publishes each `LiveBeat` on `beats` and keeps the last
/// 15 minutes in a ring. Everything runs on the main queue.
@Observable
final class BeatHub {
    static let shared = BeatHub()

    /// RISKS R2: if the band's stamps jump backwards or bunch, set this to true.
    /// Raw times are then passed to BeatClock as 0 ("not a date"), which makes it
    /// choose `.cumulative` and stamp beats from the phone's arrival clock.
    static let forceCumulative = false
    /// RISKS R4 (MAC_DAY test 5): wait before a Breathe window or Rhythm reading is scored. If live beats arrive
    /// more than about 1.5 s late, set this to the measured delay + 1000. Change it here, never the kit's
    /// default (EvenKeelKit's tests assert 2500). Display timing only; the rule does not change.
    static let graceMs: Int64 = 2500
    /// CONTRACTS 6.1: one batch = every interval that arrived within 60 ms of each other.
    static let batchWindowMs = 60
    /// A batch is closed after this long even if intervals keep arriving.
    static let maxBatchSpanS: TimeInterval = 0.5
    /// The server keeps 15 minutes; so does the ring.
    static let ringMs: Int64 = 15 * 60 * 1000

    /// Stamped beats, main queue.
    let beats = PassthroughSubject<LiveBeat, Never>()
    /// Raw `ppg` samples as they arrive, main queue. Sent by BandMonitor.
    let optical = PassthroughSubject<(tMs: Int64, value: Double), Never>()

    var lastBeatAt: Date? = nil
    var beatsInLast8s: Int = 0
    /// Optical samples a second, measured over the last 5 s; nil until 5 s were seen or when none arrive.
    var opticalHz: Double? = nil
    var clockSource: BeatClock.Source? = nil
    /// DEBUG only (SimulatedBeats sets it); never persisted.
    var isSimulated: Bool = false

    // For the Signal screen
    var totalBeats: Int = 0
    var lastBatchSize: Int = 0
    /// The time unit the newest raw `bbi` stamp looks like, by magnitude (same rule as BeatClock).
    var lastRawUnit: String = "none yet"
    /// The newest stamped beats, oldest first, at most 5.
    var recentStamped: [LiveBeat] = []

    @ObservationIgnored private var clock = BeatClock()
    @ObservationIgnored private var pending: [(raw: Int64, rrMs: Int)] = []
    @ObservationIgnored private var pendingFirstArrival: Date? = nil
    @ObservationIgnored private var pendingLastArrivalMs: Int64 = 0
    @ObservationIgnored private var flushItem: DispatchWorkItem? = nil
    @ObservationIgnored private var ring: [LiveBeat] = []
    @ObservationIgnored private var arrivals: [Date] = []
    @ObservationIgnored private var opticalThisSecond = 0
    @ObservationIgnored private var opticalPerSecond: [Int] = []
    @ObservationIgnored private var subscriptions: Set<AnyCancellable> = []
    @ObservationIgnored private var ticker: Timer? = nil

    private init() {
        optical
            .sink { [weak self] _ in self?.opticalThisSecond += 1 }
            .store(in: &subscriptions)
        let timer = Timer(timeInterval: 1.0, repeats: true) { [weak self] _ in
            self?.tick()
        }
        RunLoop.main.add(timer, forMode: .common)
        ticker = timer
    }

    // MARK: Input

    /// Called by BandMonitor for every plausible `bbi` interval (100...5000 ms).
    /// Ignored while simulated beats are on, so the two never mix.
    func ingest(raw: Int64, rrMs: Int) {
        guard !isSimulated else { return }
        enqueue(raw: raw, rrMs: rrMs)
    }

    #if DEBUG
    /// SimulatedBeats feeds its beats through the same batching and clock.
    /// `raw` is the beat's phone time in Unix ms, so BeatClock chooses `.band`.
    func ingestSimulated(raw: Int64, rrMs: Int) {
        guard isSimulated else { return }
        enqueue(raw: raw, rrMs: rrMs)
    }
    #endif

    /// Turns simulated beats on or off. Either way the clock starts over.
    func setSimulated(_ on: Bool) {
        isSimulated = on
        resetClock()
    }

    /// Forget the batch in progress and let BeatClock decide its time base again.
    /// RecordingController calls this when a stream starts.
    func resetClock() {
        flushItem?.cancel()
        flushItem = nil
        pending = []
        pendingFirstArrival = nil
        clock.reset()
        clockSource = nil
    }

    // MARK: Output

    /// Beats from the 15-minute ring with `tMs >= sinceMs`, ascending.
    func recent(sinceMs: Int64) -> [LiveBeat] {
        ring.filter { $0.tMs >= sinceMs }
    }

    /// Phone clock in Unix ms, as every relay `t_ms` is written (CONTRACTS 1.1).
    static func unixMs(_ date: Date = Date()) -> Int64 {
        Int64((date.timeIntervalSince1970 * 1000).rounded())
    }

    /// CONTRACTS 6.1 rule 2, for display only: what unit a raw stamp looks like. Same rule as BeatClock uses
    /// (a negative stamp is "not a date" there too).
    static func unitGuess(_ raw: Int64) -> String {
        BeatClock.unitName(forRaw: raw)
    }

    // MARK: Batching

    private func enqueue(raw: Int64, rrMs: Int) {
        let now = Date()
        lastRawUnit = BeatHub.unitGuess(raw)
        pending.append((raw: BeatHub.forceCumulative ? 0 : raw, rrMs: rrMs))
        pendingLastArrivalMs = BeatHub.unixMs(now)
        if pendingFirstArrival == nil { pendingFirstArrival = now }

        flushItem?.cancel()
        flushItem = nil
        if let first = pendingFirstArrival, now.timeIntervalSince(first) >= BeatHub.maxBatchSpanS {
            flush()
            return
        }
        let item = DispatchWorkItem { [weak self] in self?.flush() }
        flushItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(BeatHub.batchWindowMs), execute: item)
    }

    private func flush() {
        flushItem?.cancel()
        flushItem = nil
        guard !pending.isEmpty else { return }
        let batch = pending
        let arrivalMs = pendingLastArrivalMs
        pending = []
        pendingFirstArrival = nil

        let stamped = clock.stamp(batch: batch, arrivalMs: arrivalMs)
        clockSource = clock.source
        lastBatchSize = batch.count
        guard !stamped.isEmpty else { return }

        let now = Date()
        for beat in stamped {
            ring.append(beat)
            arrivals.append(now)
        }
        totalBeats += stamped.count
        lastBeatAt = now
        recentStamped = Array((recentStamped + stamped).suffix(5))
        pruneRing()
        recount(now: now)
        for beat in stamped {
            beats.send(beat)
        }
    }

    // MARK: Housekeeping

    private func tick() {
        recount(now: Date())
        opticalPerSecond.append(opticalThisSecond)
        opticalThisSecond = 0
        if opticalPerSecond.count > 5 {
            opticalPerSecond.removeFirst(opticalPerSecond.count - 5)
        }
        let sum = opticalPerSecond.reduce(0, +)
        let hz: Double? = (opticalPerSecond.count == 5 && sum > 0) ? Double(sum) / 5.0 : nil
        if hz != opticalHz { opticalHz = hz }
    }

    private func recount(now: Date) {
        while let first = arrivals.first, now.timeIntervalSince(first) > 8 {
            arrivals.removeFirst()
        }
        if beatsInLast8s != arrivals.count { beatsInLast8s = arrivals.count }
    }

    private func pruneRing() {
        guard let newest = ring.last else { return }
        let cutoff = newest.tMs - BeatHub.ringMs
        if let keepFrom = ring.firstIndex(where: { $0.tMs >= cutoff }), keepFrom > 0 {
            ring.removeFirst(keepFrom)
        }
    }
}
