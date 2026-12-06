import Foundation

// The live relay's wire types (CONTRACTS 1.1 and 6.5). The field names are the JSON keys, so they keep the
// contract's snake_case spelling. The contract is fixed: do not add, rename or drop a field.

/// One beat in a push: `t_ms` = Unix ms of the beat that ends the interval, `rr_ms` = that interval (100...5000).
public struct RelayBeat: Equatable, Codable, Sendable {
    public let t_ms: Int64
    public let rr_ms: Int

    public init(t_ms: Int64, rr_ms: Int) {
        self.t_ms = t_ms
        self.rr_ms = rr_ms
    }
}

/// The optional optical block: one second of raw `ppg` samples, sent only when the measured rate is 48...52 Hz.
public struct RelayPPG: Equatable, Codable, Sendable {
    public let t0_ms: Int64
    public let hz: Int
    public let green: [Double]

    public init(t0_ms: Int64, hz: Int, green: [Double]) {
        self.t0_ms = t0_ms
        self.hz = hz
        self.green = green
    }
}

/// One payload of `POST /api/live/push`.
///
/// `hr`, `snr`, `worn`, `pacer_bpm` and `event` are always written, as JSON `null` when unknown. `ppg` is left
/// out entirely when nil. Synthesized `Encodable` drops nil optionals, so `encode(to:)` is written by hand
/// (TEST_PLAN U-R1).
public struct RelayPush: Equatable, Codable, Sendable {
    public var session: String
    public var seq: Int
    public var t_ms: Int64
    public var beats: [RelayBeat]
    public var hr: Double?
    public var snr: Double?
    public var worn: Bool?
    public var pacer_bpm: Double?
    public var event: String?
    public var ppg: RelayPPG?

    public init(session: String, seq: Int, t_ms: Int64, beats: [RelayBeat], hr: Double? = nil, snr: Double? = nil,
                worn: Bool? = nil, pacer_bpm: Double? = nil, event: String? = nil, ppg: RelayPPG? = nil) {
        self.session = session
        self.seq = seq
        self.t_ms = t_ms
        self.beats = beats
        self.hr = hr
        self.snr = snr
        self.worn = worn
        self.pacer_bpm = pacer_bpm
        self.event = event
        self.ppg = ppg
    }

    enum CodingKeys: String, CodingKey {
        case session, seq, t_ms, beats, hr, snr, worn, pacer_bpm, event, ppg
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(session, forKey: .session)
        try c.encode(seq, forKey: .seq)
        try c.encode(t_ms, forKey: .t_ms)
        try c.encode(beats, forKey: .beats)
        try RelayPush.putNumber(hr, forKey: .hr, in: &c)
        try RelayPush.putNumber(snr, forKey: .snr, in: &c)
        if let worn {
            try c.encode(worn, forKey: .worn)
        } else {
            try c.encodeNil(forKey: .worn)
        }
        try RelayPush.putNumber(pacer_bpm, forKey: .pacer_bpm, in: &c)
        if let event {
            try c.encode(event, forKey: .event)
        } else {
            try c.encodeNil(forKey: .event)
        }
        if let ppg {
            try c.encode(ppg, forKey: .ppg)
        }
    }

    /// A number, or an explicit null when it is nil or not finite (the server refuses NaN and Infinity).
    private static func putNumber(_ value: Double?, forKey key: CodingKeys,
                                  in c: inout KeyedEncodingContainer<CodingKeys>) throws {
        if let value, value.isFinite {
            try c.encode(value, forKey: key)
        } else {
            try c.encodeNil(forKey: key)
        }
    }

    /// The request body: compact JSON with sorted keys, so the same payload always gives the same bytes
    /// (an exact retry, CONTRACTS 1.3 rule 3).
    public func jsonData() throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return try encoder.encode(self)
    }
}

/// The server's answer: `{"ok":true,"server_ms":n}` or `{"ok":false,"error":"plain sentence"}`.
public struct RelayReply: Equatable, Sendable {
    public let ok: Bool
    public let serverMs: Int64?
    public let error: String?

    public init(ok: Bool, serverMs: Int64?, error: String?) {
        self.ok = ok
        self.serverMs = serverMs
        self.error = error
    }

    /// nil when the body is not a JSON object or has no boolean "ok". Any HTTP status is parsed the same way.
    public static func parse(_ data: Data) -> RelayReply? {
        guard let object = try? JSONSerialization.jsonObject(with: data, options: []),
              let dict = object as? [String: Any],
              let ok = dict["ok"] as? Bool else { return nil }
        var serverMs: Int64? = nil
        if let number = dict["server_ms"] as? NSNumber {
            serverMs = number.int64Value
        }
        let error = dict["error"] as? String
        return RelayReply(ok: ok, serverMs: serverMs, error: error)
    }
}

/// Counters for the Link screen's readout.
public struct RelayStats: Equatable, Sendable {
    public var pushesAcked = 0
    public var beatsAcked = 0
    public var queued = 0
    public var dropped = 0
    public var consecutiveFailures = 0
    public var lastAckMs: Int64?
    public var lastRttMs: Int?
    /// `serverMs - (sentAtMs + rtt / 2)`. Shown on the Link screen, used for nothing else.
    public var clockOffsetMs: Int64?

    public init() {}
}
