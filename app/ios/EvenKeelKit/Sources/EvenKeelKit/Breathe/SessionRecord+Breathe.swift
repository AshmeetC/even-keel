import Foundation

// Builds one session-log entry (CONTRACTS 3) from a finished Breathe session (CONTRACTS 7).
// The keys mirror one entry of `recordings[]` in webapp/data/state.json, made by `build()` in
// webapp/build_state.py, so the web app can read a phone session as a recording.

extension SessionRecord {

    /// - Parameters:
    ///   - id: the relay session id of the session (`ek-breathe-...` or `ek-sim-...`).
    ///   - engine: the engine after `.finished` (a record from an unfinished engine has `pacer` and `verdict` nil).
    ///   - hrSamples: `[[seconds from t0, bpm]]`, one per second, seconds without a value left out.
    ///   - snr: every SNR value (dB) sampled during the session.
    ///   - wornAll: false if `worn` was ever false, nil if never reported, else true.
    ///   - relay: what reached the laptop, if known yet.
    public static func breathe(id: String, engine: BreatheEngine, hrSamples: [[Double]], snr: [Double],
                               wornAll: Bool?, relay: RelayBlock?) -> SessionRecord {
        let rule = engine.rule
        let t0 = engine.t0Ms
        let durationS = rule.windowS * rule.windows                     // 180
        let durS = Double(durationS)
        let beats = engine.beats                                        // ascending, raw 100...5000

        // beat_s: seconds from t_ms, 3 decimals (stamps are whole ms, so /1000 is exact to 3 decimals).
        var beatS: [Double] = []
        var rrMs: [Int] = []
        for beat in beats {
            beatS.append(Double(beat.tMs - t0) / 1000.0)
            rrMs.append(beat.rrMs)
        }

        // beat_clock: "band" only if every beat carried the band's own clock.
        let allBand = !beats.isEmpty && beats.allSatisfy { $0.source == .band }
        let beatClock = allBand ? "band" : "cumulative"

        // hr_before / hr_after: mean of hr_samples in the first and last 30 s.
        let firstHR = hrSamples.compactMap { pair -> Double? in
            guard pair.count >= 2, pair[0] < 30 else { return nil }
            return pair[1]
        }
        let lastHR = hrSamples.compactMap { pair -> Double? in
            guard pair.count >= 2, pair[0] >= durS - 30 else { return nil }
            return pair[1]
        }

        // snr_summary: count, median, min, max of the sampled values.
        let finiteSNR = snr.filter { $0.isFinite }
        var snrSummary: SnrSummary? = nil
        if let lo = finiteSNR.min(), let hi = finiteSNR.max(), let mid = breatheMedian(finiteSNR) {
            snrSummary = SnrSummary(n: finiteSNR.count, median: round1(mid), min: round1(lo), max: round1(hi))
        }

        let pacerRule = PacerRule(windowS: rule.windowS, windows: rule.windows,
                                  threshold: rule.threshold, minPass: rule.minPass)

        // pacer: keyed by the rate printed like Python "%g" ("6"), as build_state.py f"{r:g}".
        var pacer: [String: PacerBlock]? = nil
        if let result = engine.result {
            let block = PacerBlock(scores: result.scores.map { $0.isFinite ? Optional($0) : nil },
                                   passed: result.passed,
                                   nBeats: result.nBeats,
                                   nPass: result.nPass,
                                   following: result.following)
            pacer = [String(format: "%g", rule.pacerBpm): block]
        }

        // breath_per_45s: build_state.py
        //   w45 = [window(t, v, onset + 45 * k, 45) for k in range(int(dur // 45))]
        //   [num(sb.breath_rate(w), 2) if len(w) >= MIN_N else None for w in w45], MIN_N = 20
        var breathPer45s: [Double?] = []
        let fullBursts = durationS / 45
        for k in 0..<fullBursts {
            let start = t0 + Int64(45_000 * k)
            let end = start + 45_000
            var rr: [Double] = []
            for beat in beats where beat.tMs >= start && beat.tMs < end
                && beat.rrMs >= rule.rrMinMs && beat.rrMs <= rule.rrMaxMs {
                rr.append(Double(beat.rrMs))
            }
            if rr.count >= 20, let rate = SB.breathRate(rr), rate.isFinite {
                breathPer45s.append((rate * 100).rounded() / 100)
            } else {
                breathPer45s.append(nil)
            }
        }

        let startedAt = breatheISOFormatter().string(from: Date(timeIntervalSince1970: Double(t0) / 1000.0))

        // CHECK against Models/SessionRecord.swift (another package; same pattern as SessionRecord+Rhythm.swift):
        // assumed `SessionRecord(id:kind:)` with defaults for every other field and every key a `public var`;
        // `.init(...)` lets `tMs`, `durS`, `durationS` compile whether they are Int, Int64 or Double;
        // `beatClock` is assumed to be a String.
        var record = SessionRecord(id: id, kind: "breathe")
        record.tMs = .init(t0)
        record.startedAt = startedAt
        record.durS = .init(durS)
        record.durationS = .init(durationS)
        record.pacedBpm = rule.pacerBpm
        record.paceBpm = rule.pacerBpm
        record.beatClock = beatClock
        record.beatS = beatS
        record.rrMs = rrMs
        record.hrSamples = hrSamples
        record.hrBefore = breatheMean(firstHR).map(round1)
        record.hrAfter = breatheMean(lastHR).map(round1)
        record.snrSummary = snrSummary
        record.wornAll = wornAll
        record.pacerRule = pacerRule
        record.pacer = pacer
        record.breathPer45s = breathPer45s
        record.rhythm = nil
        record.verdict = engine.result?.verdict.rawValue
        record.relay = relay
        record.note = nil
        return record
    }
}

// File-private helpers (names prefixed so they cannot clash with the features port's helpers).

private func breatheMean(_ values: [Double]) -> Double? {
    let finite = values.filter { $0.isFinite }
    guard !finite.isEmpty else { return nil }
    return finite.reduce(0, +) / Double(finite.count)
}

/// numpy-style median: middle value, or the mean of the two middle values.
private func breatheMedian(_ values: [Double]) -> Double? {
    guard !values.isEmpty else { return nil }
    let sorted = values.sorted()
    let mid = sorted.count / 2
    return sorted.count % 2 == 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

private func round1(_ x: Double) -> Double {
    (x * 10).rounded() / 10
}

private func breatheISOFormatter() -> ISO8601DateFormatter {
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime]
    f.timeZone = TimeZone(identifier: "UTC")
    return f
}
