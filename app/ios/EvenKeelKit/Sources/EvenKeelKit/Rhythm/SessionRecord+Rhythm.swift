import Foundation

// Builder for one rhythm-check entry of the session log v2 (CONTRACTS 3 and 7).
//
// SessionRecord and its blocks live in Models/SessionRecord.swift (shared models package); this file only fills
// them. It writes no user id, organization id, key, token, laptop address or contact detail: the only
// identifier is the relay session id, made of a kind and a clock suffix (CONTRACTS 2).

extension SessionRecord {
    /// kind "rhythm"; raw rr_ms 100...5000 (not filtered to 300...2000) with their beat_s; the rhythm block;
    /// breath_per_45s to 2 decimals; verdict raw value (null if the engine has not finished); paced_bpm null.
    public static func rhythm(id: String, engine: RhythmEngine, hrSamples: [[Double]], snr: [Double],
                              wornAll: Bool?, relay: RelayBlock?) -> SessionRecord {
        let rule = engine.rule
        let durS = Double(rule.durationS)

        // Raw beats in [0, dur_s). beat_s and rr_ms stay the same length.
        var beatS: [Double] = []
        var rrMs: [Int] = []
        var allBand = true
        for beat in engine.beats where beat.rrMs >= 100 && beat.rrMs <= 5000 {
            let offsetMs = beat.tMs - engine.t0Ms
            guard offsetMs >= 0, Double(offsetMs) / 1000 < durS else { continue }
            beatS.append(Double(offsetMs) / 1000)          // whole ms, so already 3 decimals
            rrMs.append(beat.rrMs)
            if beat.source != .band { allBand = false }
        }
        let beatClock = (allBand && !rrMs.isEmpty) ? BeatClock.Source.band.rawValue : BeatClock.Source.cumulative.rawValue

        // One [second, bpm] per second inside the session, finite only.
        let hr = hrSamples.filter { $0.count >= 2 && $0[0].isFinite && $0[1].isFinite && $0[0] >= 0 && $0[0] < durS }
        let hrBefore = rhythmMean(hr.filter { $0[0] < 30 }.map { $0[1] })
        let hrAfter = rhythmMean(hr.filter { $0[0] >= durS - 30 }.map { $0[1] })

        // The engine's result when it finished; otherwise what the readings hold so far, with no verdict.
        let scores: [Double?]
        let nBeats: [Int]
        let breath: [Double?]
        let nOver: Int
        let median: Double?
        let verdict: String?
        if let result = engine.result {
            scores = result.scores
            nBeats = result.nBeats
            breath = result.breathPer45s
            nOver = result.nOver
            median = result.median
            verdict = result.verdict.rawValue
        } else {
            scores = engine.bursts.map { $0.score }
            nBeats = engine.bursts.map { $0.nBeats ?? 0 }
            breath = engine.bursts.map { $0.breathPerMin }
            let scored = scores.compactMap { $0 }
            nOver = scored.filter { $0 > rule.thresholdNoFit }.count
            median = RhythmEngine.medianOf(scored)
            verdict = nil
        }

        let block = RhythmBlock(windowS: rule.burstS,
                                minBeats: rule.minBeats,
                                thresholdNoFit: rule.thresholdNoFit,
                                scores: scores,
                                nBeats: nBeats,
                                nOver: nOver,
                                median: median)

        let breathRounded: [Double?] = breath.map { value in
            guard let value, value.isFinite else { return nil }
            return (value * 100).rounded() / 100           // 2 decimals (CONTRACTS 3)
        }

        return SessionRecord(id: id,
                             kind: "rhythm",
                             tMs: engine.t0Ms,
                             startedAt: SessionRecord.isoUTC(ms: engine.t0Ms),
                             durS: durS,
                             durationS: rule.durationS,
                             pacedBpm: nil,
                             paceBpm: nil,
                             beatClock: beatClock,
                             beatS: beatS,
                             rrMs: rrMs,
                             hrSamples: hr,
                             hrBefore: hrBefore,
                             hrAfter: hrAfter,
                             snrSummary: SnrSummary.summarize(snr),
                             wornAll: wornAll,
                             pacerRule: nil,
                             pacer: nil,
                             breathPer45s: breathRounded,
                             rhythm: block,
                             verdict: verdict,
                             relay: relay,
                             note: nil)
    }

    private static func rhythmMean(_ values: [Double]) -> Double? {
        guard !values.isEmpty else { return nil }
        return values.reduce(0, +) / Double(values.count)
    }
}
