import Foundation

/// The relay's sending rules (CONTRACTS 1.3), as a value type with no clock and no network.
///
/// The app calls `seal(nowMs:)` once a second, sends `head()`, and reports the answer with `acked` or `failed`.
/// Time only enters through the `nowMs` arguments; there is no `Date()` in here.
///
/// 1. `seal` turns the pending beats into one immutable payload at the back of the queue. With no pending beats
///    an empty payload (a heartbeat) is sealed, but only when the queue is empty.
/// 2. The caller sends one request at a time: always `head()`; `acked` removes it.
/// 3. A network failure leaves the head untouched, so the retry is the same bytes (same `seq`, same `t_ms`).
/// 4. After 5 refusals (`ok:false`) of the same payload it is dropped and counted in `stats.dropped`.
/// 5. Draining pace is the caller's (100 ms between sends while more than one is queued).
/// 6. At most `maxQueued` payloads; past that the oldest is dropped and counted.
/// 7. A new session closes the old one with `"stop"`; its queued payloads stay ahead of the new session's,
///    which start again at `seq` 1 with `"start"`.
public struct RelayBatcher: Sendable {
    public static let refusalsBeforeDrop = 5

    public let maxBeatsPerPush: Int
    public let maxQueued: Int

    public private(set) var session: String?
    public private(set) var stats = RelayStats()

    private struct Entry: Sendable {
        let push: RelayPush
        var refusals: Int
    }

    private var queue: [Entry] = []
    private var pending: [RelayBeat] = []
    private var nextSeq = 1
    private var startPending = false          // the next payload sealed for `session` carries "start"
    private var pacerBpm: Double?
    private var hr: Double?
    private var snr: Double?
    private var worn: Bool?
    private var ppg: RelayPPG?
    private var lastBeatMs: Int64?            // newest beat accepted in this session (beats must ascend)
    private var lastClockMs: Int64?           // newest nowMs seen, for the "stop" payload startSession seals

    public init(maxBeatsPerPush: Int = 120, maxQueued: Int = 900) {
        self.maxBeatsPerPush = max(1, maxBeatsPerPush)
        self.maxQueued = max(1, maxQueued)
    }

    // MARK: Sessions

    /// Seals nothing; the next sealed payload has `seq` 1 and `"start"`. Ends a running session first.
    public mutating func startSession(_ id: String, pacerBpm: Double?) {
        if session != nil {
            // The contract gives startSession no clock: the old session's "stop" payload is stamped with the
            // newest time this batcher has seen. LinkStore calls endSession(nowMs:) itself before this.
            let fallback = lastClockMs ?? pending.last?.t_ms ?? 1
            endSession(nowMs: fallback)
        }
        session = id
        self.pacerBpm = pacerBpm
        nextSeq = 1
        startPending = true
        pending = []
        lastBeatMs = nil
        ppg = nil
    }

    /// Seals the session's last payload with `"stop"`, carrying any pending beats. A session that never sealed
    /// a payload gets its `"start"` payload first and then an empty `"stop"` one, so both events are sent.
    public mutating func endSession(nowMs: Int64) {
        guard session != nil else { return }
        lastClockMs = nowMs
        var chunks = chunked(pending)
        if chunks.isEmpty { chunks = [[]] }
        if startPending && chunks.count == 1 { chunks.append([]) }
        for (i, chunk) in chunks.enumerated() {
            var event: String? = nil
            if i == 0 && startPending { event = "start" }
            if i == chunks.count - 1 { event = "stop" }
            append(chunk, event: event, nowMs: nowMs)
            startPending = false
        }
        pending = []
        session = nil
        pacerBpm = nil
        lastBeatMs = nil
        ppg = nil
        stats.queued = queue.count
    }

    // MARK: Input

    /// Ignored when no session is running, when `rrMs` is outside 100...5000, or when the beat is not later
    /// than the last one accepted in this session.
    public mutating func add(_ beat: LiveBeat) {
        guard session != nil else { return }
        guard beat.rrMs >= 100 && beat.rrMs <= 5000 else { return }
        if let last = lastBeatMs, beat.tMs <= last { return }
        pending.append(RelayBeat(t_ms: beat.tMs, rr_ms: beat.rrMs))
        lastBeatMs = beat.tMs
    }

    public mutating func setVitals(hr: Double?, snr: Double?, worn: Bool?) {
        self.hr = hr
        self.snr = snr
        self.worn = worn
    }

    /// Attached to the next sealed payload only. A block with a value that is not finite is ignored.
    public mutating func setPPG(_ ppg: RelayPPG?) {
        if let ppg, !ppg.green.allSatisfy({ $0.isFinite }) {
            self.ppg = nil
            return
        }
        self.ppg = ppg
    }

    // MARK: Sealing (rule 1)

    public mutating func seal(nowMs: Int64) {
        lastClockMs = nowMs
        guard session != nil else { return }
        if pending.isEmpty {
            // Heartbeat: keeps "connected" true on the laptop, but never piles up behind a backlog.
            guard queue.isEmpty else { return }
            append([], event: startPending ? "start" : nil, nowMs: nowMs)
            startPending = false
        } else {
            for chunk in chunked(pending) {
                append(chunk, event: startPending ? "start" : nil, nowMs: nowMs)
                startPending = false
            }
            pending = []
        }
        stats.queued = queue.count
    }

    // MARK: Sending (rules 2 to 4)

    /// The payload to send now: the oldest in the queue. Calling it again without `acked` returns an equal
    /// payload, so its `jsonData()` bytes are equal too.
    public func head() -> RelayPush? {
        queue.first?.push
    }

    /// The server answered `ok:true` for the payload (`session`, `seq`). Ignored unless that is the head.
    public mutating func acked(seq: Int, session: String, sentAtMs: Int64, nowMs: Int64, serverMs: Int64?) {
        guard let first = queue.first, first.push.seq == seq, first.push.session == session else { return }
        queue.removeFirst()
        lastClockMs = nowMs
        let rtt = max(0, nowMs - sentAtMs)
        stats.pushesAcked += 1
        stats.beatsAcked += first.push.beats.count
        stats.lastAckMs = nowMs
        stats.lastRttMs = Int(rtt)
        if let serverMs {
            stats.clockOffsetMs = serverMs - (sentAtMs + rtt / 2)
        }
        stats.consecutiveFailures = 0
        stats.queued = queue.count
    }

    /// The send of (`session`, `seq`) failed. `refused` = the server said `ok:false`; otherwise it was a network
    /// error, a timeout or an answer that was not JSON. Ignored unless that payload is the head.
    public mutating func failed(seq: Int, session: String, refused: Bool) {
        guard let first = queue.first, first.push.seq == seq, first.push.session == session else { return }
        stats.consecutiveFailures += 1
        if refused {
            queue[0].refusals += 1
            if queue[0].refusals >= RelayBatcher.refusalsBeforeDrop {
                queue.removeFirst()
                stats.dropped += 1
            }
        }
        stats.queued = queue.count
    }

    // MARK: Private

    private func chunked(_ beats: [RelayBeat]) -> [[RelayBeat]] {
        var out: [[RelayBeat]] = []
        var i = 0
        while i < beats.count {
            let end = min(i + maxBeatsPerPush, beats.count)
            out.append(Array(beats[i..<end]))
            i = end
        }
        return out
    }

    /// Builds one payload for the running session and puts it at the back of the queue (rule 6 cap).
    private mutating func append(_ beats: [RelayBeat], event: String?, nowMs: Int64) {
        guard let id = session else { return }
        let push = RelayPush(session: id, seq: nextSeq, t_ms: nowMs, beats: beats, hr: hr, snr: snr, worn: worn,
                             pacer_bpm: pacerBpm, event: event, ppg: ppg)
        ppg = nil
        nextSeq += 1
        queue.append(Entry(push: push, refusals: 0))
        while queue.count > maxQueued {
            queue.removeFirst()
            stats.dropped += 1
        }
        stats.queued = queue.count
    }
}
