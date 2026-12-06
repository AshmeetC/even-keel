import Foundation

// Session log v2 (`evenkeel.session_log.v2`), CONTRACTS sections 3 and 7.
//
// Every JSON name is written by hand in `CodingKeys` (no `convertToSnakeCase`: it would not produce
// `breath_per_45s`). Every key is always written: nil is written as JSON null, never left out. Numbers that are
// not finite are written as null. `SessionLogFile.encode` sorts keys.
//
// The builders `SessionRecord.breathe(...)` and `SessionRecord.rhythm(...)` are extensions in
// `Breathe/SessionRecord+Breathe.swift` and `Rhythm/SessionRecord+Rhythm.swift`, owned by the engine packages.

/// One entry of `sessions[]` in the session log file. Plain data.
public struct SessionRecord: Equatable, Codable, Sendable, Identifiable {
    /// The relay session id of that session (CONTRACTS 2).
    public var id: String
    /// "breathe", "rhythm" or "link".
    public var kind: String
    /// Session start (t0), Unix ms.
    public var tMs: Int64
    /// ISO-8601 UTC of `tMs`, e.g. "2026-12-06T18:00:00Z".
    public var startedAt: String
    /// Length in seconds (`dur_s`).
    public var durS: Double
    /// The same length as a whole number of seconds (`duration_s`).
    public var durationS: Int
    public var pacedBpm: Double?
    public var paceBpm: Double?
    /// "band" or "cumulative": how beat times were made (`BeatClock.Source.rawValue`).
    public var beatClock: String?
    /// Seconds from `tMs` to each beat, 3 decimals, ascending, in [0, dur_s).
    public var beatS: [Double]
    /// Interval ending at each beat, raw 100...5000 ms (not filtered to 300...2000). Same length as `beatS`.
    public var rrMs: [Int]
    /// `[[second, bpm]]`, one per second from the SDK `hr` stream; seconds without a value are left out.
    public var hrSamples: [[Double]]
    public var hrBefore: Double?
    public var hrAfter: Double?
    public var snrSummary: SnrSummary?
    public var wornAll: Bool?
    public var pacerRule: PacerRule?
    /// Keyed by the rate printed like Python `%g` ("6"); see `SessionRecord.rateKey(_:)`.
    public var pacer: [String: PacerBlock]?
    public var breathPer45s: [Double?]?
    public var rhythm: RhythmBlock?
    /// Breathe: following, not_following, not_enough_signal. Rhythm: no_candidate, single_reading, candidate,
    /// not_enough_signal.
    public var verdict: String?
    public var relay: RelayBlock?
    public var note: String?

    /// `startedAt` nil means "write the ISO-8601 UTC time of `tMs`".
    public init(id: String = "",
                kind: String = "",
                tMs: Int64 = 0,
                startedAt: String? = nil,
                durS: Double = 0,
                durationS: Int = 0,
                pacedBpm: Double? = nil,
                paceBpm: Double? = nil,
                beatClock: String? = nil,
                beatS: [Double] = [],
                rrMs: [Int] = [],
                hrSamples: [[Double]] = [],
                hrBefore: Double? = nil,
                hrAfter: Double? = nil,
                snrSummary: SnrSummary? = nil,
                wornAll: Bool? = nil,
                pacerRule: PacerRule? = nil,
                pacer: [String: PacerBlock]? = nil,
                breathPer45s: [Double?]? = nil,
                rhythm: RhythmBlock? = nil,
                verdict: String? = nil,
                relay: RelayBlock? = nil,
                note: String? = nil) {
        self.id = id
        self.kind = kind
        self.tMs = tMs
        self.startedAt = startedAt ?? SessionRecord.isoUTC(ms: tMs)
        self.durS = durS
        self.durationS = durationS
        self.pacedBpm = pacedBpm
        self.paceBpm = paceBpm
        self.beatClock = beatClock
        self.beatS = beatS
        self.rrMs = rrMs
        self.hrSamples = hrSamples
        self.hrBefore = hrBefore
        self.hrAfter = hrAfter
        self.snrSummary = snrSummary
        self.wornAll = wornAll
        self.pacerRule = pacerRule
        self.pacer = pacer
        self.breathPer45s = breathPer45s
        self.rhythm = rhythm
        self.verdict = verdict
        self.relay = relay
        self.note = note
    }

    // MARK: Nested blocks

    /// Count, median, min and max of the SDK `snr` values (dB) in the session.
    public struct SnrSummary: Equatable, Codable, Sendable {
        public var n: Int
        public var median: Double
        public var min: Double
        public var max: Double

        public init(n: Int, median: Double, min: Double, max: Double) {
            self.n = n
            self.median = median
            self.min = min
            self.max = max
        }

        /// The summary of the finite values, or nil when there are none. Median as numpy: the mean of the two
        /// middle values for an even count.
        public static func summarize(_ values: [Double]) -> SnrSummary? {
            let sorted = values.filter { $0.isFinite }.sorted()
            guard let lowest = sorted.first, let highest = sorted.last else { return nil }
            let mid = sorted.count / 2
            let median = sorted.count % 2 == 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
            return SnrSummary(n: sorted.count, median: median, min: lowest, max: highest)
        }

        enum CodingKeys: String, CodingKey {
            case n, median, min, max
        }

        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            n = try c.decodeIfPresent(Int.self, forKey: .n) ?? 0
            median = try c.decodeIfPresent(Double.self, forKey: .median) ?? .nan
            min = try c.decodeIfPresent(Double.self, forKey: .min) ?? .nan
            max = try c.decodeIfPresent(Double.self, forKey: .max) ?? .nan
        }

        public func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(n, forKey: .n)
            try c.encodeNumber(median, forKey: .median)
            try c.encodeNumber(min, forKey: .min)
            try c.encodeNumber(max, forKey: .max)
        }
    }

    /// The Breathe rule used, copied from `BreatheRule`.
    public struct PacerRule: Equatable, Codable, Sendable {
        public var windowS: Int
        public var windows: Int
        public var threshold: Double
        public var minPass: Int

        public init(windowS: Int, windows: Int, threshold: Double, minPass: Int) {
            self.windowS = windowS
            self.windows = windows
            self.threshold = threshold
            self.minPass = minPass
        }

        enum CodingKeys: String, CodingKey {
            case windowS = "window_s"
            case windows
            case threshold
            case minPass = "min_pass"
        }

        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            windowS = try c.decodeIfPresent(Int.self, forKey: .windowS) ?? 0
            windows = try c.decodeIfPresent(Int.self, forKey: .windows) ?? 0
            threshold = try c.decodeIfPresent(Double.self, forKey: .threshold) ?? .nan
            minPass = try c.decodeIfPresent(Int.self, forKey: .minPass) ?? 0
        }

        public func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(windowS, forKey: .windowS)
            try c.encode(windows, forKey: .windows)
            try c.encodeNumber(threshold, forKey: .threshold)
            try c.encode(minPass, forKey: .minPass)
        }
    }

    /// One pacer rate's results: per-window scores, passes and beat counts.
    public struct PacerBlock: Equatable, Codable, Sendable {
        public var scores: [Double?]
        public var passed: [Bool]
        public var nBeats: [Int]
        public var nPass: Int
        public var following: Bool

        public init(scores: [Double?], passed: [Bool], nBeats: [Int], nPass: Int, following: Bool) {
            self.scores = scores
            self.passed = passed
            self.nBeats = nBeats
            self.nPass = nPass
            self.following = following
        }

        enum CodingKeys: String, CodingKey {
            case scores
            case passed
            case nBeats = "n_beats"
            case nPass = "n_pass"
            case following
        }

        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            scores = try c.decodeIfPresent([Double?].self, forKey: .scores) ?? []
            passed = try c.decodeIfPresent([Bool].self, forKey: .passed) ?? []
            nBeats = try c.decodeIfPresent([Int].self, forKey: .nBeats) ?? []
            nPass = try c.decodeIfPresent(Int.self, forKey: .nPass) ?? 0
            following = try c.decodeIfPresent(Bool.self, forKey: .following) ?? false
        }

        public func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encodeOptionalNumberArray(scores, forKey: .scores)
            try c.encode(passed, forKey: .passed)
            try c.encode(nBeats, forKey: .nBeats)
            try c.encode(nPass, forKey: .nPass)
            try c.encode(following, forKey: .following)
        }
    }

    /// The rhythm check's readings: `{"window_s":45,"min_beats":20,"threshold_no_fit":2.26353,"scores":[..x4],
    /// "n_beats":[x4],"n_over":0,"median":1.84}`.
    public struct RhythmBlock: Equatable, Codable, Sendable {
        public var windowS: Int
        public var minBeats: Int
        public var thresholdNoFit: Double
        public var scores: [Double?]
        public var nBeats: [Int]
        public var nOver: Int
        public var median: Double?

        public init(windowS: Int, minBeats: Int, thresholdNoFit: Double, scores: [Double?], nBeats: [Int],
                    nOver: Int, median: Double?) {
            self.windowS = windowS
            self.minBeats = minBeats
            self.thresholdNoFit = thresholdNoFit
            self.scores = scores
            self.nBeats = nBeats
            self.nOver = nOver
            self.median = median
        }

        enum CodingKeys: String, CodingKey {
            case windowS = "window_s"
            case minBeats = "min_beats"
            case thresholdNoFit = "threshold_no_fit"
            case scores
            case nBeats = "n_beats"
            case nOver = "n_over"
            case median
        }

        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            windowS = try c.decodeIfPresent(Int.self, forKey: .windowS) ?? 0
            minBeats = try c.decodeIfPresent(Int.self, forKey: .minBeats) ?? 0
            thresholdNoFit = try c.decodeIfPresent(Double.self, forKey: .thresholdNoFit) ?? .nan
            scores = try c.decodeIfPresent([Double?].self, forKey: .scores) ?? []
            nBeats = try c.decodeIfPresent([Int].self, forKey: .nBeats) ?? []
            nOver = try c.decodeIfPresent(Int.self, forKey: .nOver) ?? 0
            median = try c.decodeIfPresent(Double.self, forKey: .median)
        }

        public func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(windowS, forKey: .windowS)
            try c.encode(minBeats, forKey: .minBeats)
            try c.encodeNumber(thresholdNoFit, forKey: .thresholdNoFit)
            try c.encodeOptionalNumberArray(scores, forKey: .scores)
            try c.encode(nBeats, forKey: .nBeats)
            try c.encode(nOver, forKey: .nOver)
            try c.encodeNumber(median, forKey: .median)
        }
    }

    /// What reached the laptop. `complete` = every payload of the session was acknowledged.
    public struct RelayBlock: Equatable, Codable, Sendable {
        public var session: String
        public var pushesAcked: Int
        public var beatsAcked: Int
        public var complete: Bool

        public init(session: String, pushesAcked: Int, beatsAcked: Int, complete: Bool) {
            self.session = session
            self.pushesAcked = pushesAcked
            self.beatsAcked = beatsAcked
            self.complete = complete
        }

        enum CodingKeys: String, CodingKey {
            case session
            case pushesAcked = "pushes_acked"
            case beatsAcked = "beats_acked"
            case complete
        }

        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            session = try c.decodeIfPresent(String.self, forKey: .session) ?? ""
            pushesAcked = try c.decodeIfPresent(Int.self, forKey: .pushesAcked) ?? 0
            beatsAcked = try c.decodeIfPresent(Int.self, forKey: .beatsAcked) ?? 0
            complete = try c.decodeIfPresent(Bool.self, forKey: .complete) ?? false
        }

        public func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(session, forKey: .session)
            try c.encode(pushesAcked, forKey: .pushesAcked)
            try c.encode(beatsAcked, forKey: .beatsAcked)
            try c.encode(complete, forKey: .complete)
        }
    }

    // MARK: Helpers for the builders

    /// ISO-8601 UTC with whole seconds, e.g. 1796580000000 -> "2026-12-06T18:00:00Z".
    public static func isoUTC(ms: Int64) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime]
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        let wholeSeconds = ms >= 0 ? ms / 1000 : -((-ms + 999) / 1000)
        return formatter.string(from: Date(timeIntervalSince1970: Double(wholeSeconds)))
    }

    /// A pacer rate as a `pacer` key, printed like Python `%g`: 6.0 -> "6", 5.5 -> "5.5".
    public static func rateKey(_ bpm: Double) -> String {
        String(format: "%g", bpm)
    }

    // MARK: Codable

    enum CodingKeys: String, CodingKey {
        case id
        case kind
        case tMs = "t_ms"
        case startedAt = "started_at"
        case durS = "dur_s"
        case durationS = "duration_s"
        case pacedBpm = "paced_bpm"
        case paceBpm = "pace_bpm"
        case beatClock = "beat_clock"
        case beatS = "beat_s"
        case rrMs = "rr_ms"
        case hrSamples = "hr_samples"
        case hrBefore = "hr_before"
        case hrAfter = "hr_after"
        case snrSummary = "snr_summary"
        case wornAll = "worn_all"
        case pacerRule = "pacer_rule"
        case pacer
        case breathPer45s = "breath_per_45s"
        case rhythm
        case verdict
        case relay
        case note
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        kind = try c.decodeIfPresent(String.self, forKey: .kind) ?? ""
        tMs = try c.decodeIfPresent(Int64.self, forKey: .tMs) ?? 0
        startedAt = try c.decodeIfPresent(String.self, forKey: .startedAt) ?? SessionRecord.isoUTC(ms: tMs)
        durS = try c.decodeIfPresent(Double.self, forKey: .durS) ?? .nan
        durationS = try c.decodeIfPresent(Int.self, forKey: .durationS) ?? 0
        pacedBpm = try c.decodeIfPresent(Double.self, forKey: .pacedBpm)
        paceBpm = try c.decodeIfPresent(Double.self, forKey: .paceBpm)
        beatClock = try c.decodeIfPresent(String.self, forKey: .beatClock)
        let beats = try c.decodeIfPresent([Double?].self, forKey: .beatS) ?? []
        beatS = beats.map { $0 ?? .nan }
        rrMs = try c.decodeIfPresent([Int].self, forKey: .rrMs) ?? []
        let samples = try c.decodeIfPresent([[Double?]].self, forKey: .hrSamples) ?? []
        hrSamples = samples.map { row in row.map { $0 ?? .nan } }
        hrBefore = try c.decodeIfPresent(Double.self, forKey: .hrBefore)
        hrAfter = try c.decodeIfPresent(Double.self, forKey: .hrAfter)
        snrSummary = try c.decodeIfPresent(SnrSummary.self, forKey: .snrSummary)
        wornAll = try c.decodeIfPresent(Bool.self, forKey: .wornAll)
        pacerRule = try c.decodeIfPresent(PacerRule.self, forKey: .pacerRule)
        pacer = try c.decodeIfPresent([String: PacerBlock].self, forKey: .pacer)
        breathPer45s = try c.decodeIfPresent([Double?].self, forKey: .breathPer45s)
        rhythm = try c.decodeIfPresent(RhythmBlock.self, forKey: .rhythm)
        verdict = try c.decodeIfPresent(String.self, forKey: .verdict)
        relay = try c.decodeIfPresent(RelayBlock.self, forKey: .relay)
        note = try c.decodeIfPresent(String.self, forKey: .note)
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(kind, forKey: .kind)
        try c.encode(tMs, forKey: .tMs)
        try c.encode(startedAt, forKey: .startedAt)
        try c.encodeNumber(durS, forKey: .durS)
        try c.encode(durationS, forKey: .durationS)
        try c.encodeNumber(pacedBpm, forKey: .pacedBpm)
        try c.encodeNumber(paceBpm, forKey: .paceBpm)
        try c.encodeOrNull(beatClock, forKey: .beatClock)
        try c.encodeNumberArray(beatS, forKey: .beatS)
        try c.encode(rrMs, forKey: .rrMs)
        let samples: [[Double?]] = hrSamples.map { row in row.map { $0.isFinite ? $0 : nil } }
        try c.encode(samples, forKey: .hrSamples)
        try c.encodeNumber(hrBefore, forKey: .hrBefore)
        try c.encodeNumber(hrAfter, forKey: .hrAfter)
        try c.encodeOrNull(snrSummary, forKey: .snrSummary)
        try c.encodeOrNull(wornAll, forKey: .wornAll)
        try c.encodeOrNull(pacerRule, forKey: .pacerRule)
        try c.encodeOrNull(pacer, forKey: .pacer)
        if let rates = breathPer45s {
            try c.encodeOptionalNumberArray(rates, forKey: .breathPer45s)
        } else {
            try c.encodeNil(forKey: .breathPer45s)
        }
        try c.encodeOrNull(rhythm, forKey: .rhythm)
        try c.encodeOrNull(verdict, forKey: .verdict)
        try c.encodeOrNull(relay, forKey: .relay)
        try c.encodeOrNull(note, forKey: .note)
    }
}

// Top-level names for the nested blocks, so `RelayBlock` (as `LinkStore.relayBlock(for:)` in CONTRACTS 7 writes
// it) and `SessionRecord.RelayBlock` are the same type.
public typealias SnrSummary = SessionRecord.SnrSummary
public typealias PacerRule = SessionRecord.PacerRule
public typealias PacerBlock = SessionRecord.PacerBlock
public typealias RhythmBlock = SessionRecord.RhythmBlock
public typealias RelayBlock = SessionRecord.RelayBlock

// MARK: - The file

/// The whole log file `session-log-v2.json`: `schema`, `exported_at_ms`, `app`, `sessions` (newest first).
public struct SessionLogFile: Equatable, Codable, Sendable {
    public static let schemaV2 = "evenkeel.session_log.v2"

    public struct AppInfo: Equatable, Codable, Sendable {
        public var name: String
        public var version: String
        public var sdk: String

        public init(name: String = "Even Keel", version: String = "", sdk: String = "") {
            self.name = name
            self.version = version
            self.sdk = sdk
        }

        enum CodingKeys: String, CodingKey {
            case name, version, sdk
        }
    }

    public var schema: String
    public var exportedAtMs: Int64
    public var app: AppInfo
    public var sessions: [SessionRecord]

    public init(schema: String = SessionLogFile.schemaV2,
                exportedAtMs: Int64,
                app: AppInfo = AppInfo(),
                sessions: [SessionRecord] = []) {
        self.schema = schema
        self.exportedAtMs = exportedAtMs
        self.app = app
        self.sessions = sessions
    }

    enum CodingKeys: String, CodingKey {
        case schema
        case exportedAtMs = "exported_at_ms"
        case app
        case sessions
    }

    /// Sorted keys, pretty printed, non-finite numbers as null (the records write them so).
    public static func encode(_ file: SessionLogFile) throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        return try encoder.encode(file)
    }

    public static func decode(_ data: Data) throws -> SessionLogFile {
        try JSONDecoder().decode(SessionLogFile.self, from: data)
    }

    /// The same file where only the newest `keepingRawFor` sessions (by `t_ms`) keep `beat_s`, `rr_ms` and
    /// `hr_samples`; older ones keep everything else with those three as empty arrays (CONTRACTS 3).
    public func trimmed(keepingRawFor count: Int = 50) -> SessionLogFile {
        var copy = self
        copy.sessions = sessions.trimmed(keepingRawFor: count)
        return copy
    }
}

extension Array where Element == SessionRecord {
    /// Only the newest `keepingRawFor` records (by `tMs`, ties to the earlier position) keep `beatS`, `rrMs`
    /// and `hrSamples`; the others get empty arrays. Order is unchanged.
    public func trimmed(keepingRawFor count: Int = 50) -> [SessionRecord] {
        let newestFirst = indices.sorted { a, b in
            self[a].tMs != self[b].tMs ? self[a].tMs > self[b].tMs : a < b
        }
        let keep = Set(newestFirst.prefix(Swift.max(0, count)))
        var out = self
        for i in out.indices where !keep.contains(i) {
            out[i].beatS = []
            out[i].rrMs = []
            out[i].hrSamples = []
        }
        return out
    }
}

// MARK: - Encoding helpers (file-private so they cannot clash with other files of the kit)

fileprivate extension KeyedEncodingContainer {
    /// The number, or null when it is nil or not finite.
    mutating func encodeNumber(_ value: Double?, forKey key: Key) throws {
        if let v = value, v.isFinite {
            try encode(v, forKey: key)
        } else {
            try encodeNil(forKey: key)
        }
    }

    /// An array of numbers; elements that are not finite are written as null.
    mutating func encodeNumberArray(_ values: [Double], forKey key: Key) throws {
        let cleaned: [Double?] = values.map { $0.isFinite ? $0 : nil }
        try encode(cleaned, forKey: key)
    }

    /// An array of optional numbers; nil and non-finite elements are written as null.
    mutating func encodeOptionalNumberArray(_ values: [Double?], forKey key: Key) throws {
        let cleaned: [Double?] = values.map { v in
            guard let v, v.isFinite else { return nil }
            return v
        }
        try encode(cleaned, forKey: key)
    }

    /// The value, or an explicit null (synthesized Codable would leave the key out).
    mutating func encodeOrNull<T: Encodable>(_ value: T?, forKey key: Key) throws {
        if let v = value {
            try encode(v, forKey: key)
        } else {
            try encodeNil(forKey: key)
        }
    }
}
