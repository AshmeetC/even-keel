import XCTest
@testable import EvenKeelKit

/// TEST_PLAN U-H1 and the RhythmEngine rules of CONTRACTS 6.4.
/// Vectors/rhythm_session.json and VectorSupport.swift (`Vectors`) belong to the features package (P5).
final class RhythmEngineTests: XCTestCase {

    // MARK: U-H1: rhythm_session.json

    func testRhythmSessionVectors() throws {
        let cases = try Vectors.cases("rhythm_session")
        XCTAssertGreaterThanOrEqual(cases.count, 8, "rhythm_session.json should hold 8 or more cases")
        var maxScoreErr = 0.0
        var maxBreathErr = 0.0
        for c in cases {
            let name = (c["name"] as? String) ?? "?"
            let args = try XCTUnwrap(c["args"] as? [String: Any], "\(name): args")
            let expected = try XCTUnwrap(c["expected"] as? [String: Any], "\(name): expected")
            let t0 = try XCTUnwrap((args["t0_ms"] as? NSNumber)?.int64Value, "\(name): t0_ms")
            let rawBeats = (args["beats"] as? [[Any]]) ?? []

            var engine = RhythmEngine(t0Ms: t0)
            for pair in rawBeats {
                guard pair.count >= 2,
                      let t = (pair[0] as? NSNumber)?.doubleValue,
                      let rr = (pair[1] as? NSNumber)?.doubleValue,
                      t.isFinite, rr.isFinite else { continue }
                engine.add(LiveBeat(tMs: Int64(t.rounded()), rrMs: Int(rr.rounded()), source: .cumulative))
            }
            let events = engine.tick(nowMs: engine.endMs + 3000)
            let finishedCount = events.filter(isFinished).count
            XCTAssertEqual(finishedCount, 1, "\(name): .finished once")
            let result = try XCTUnwrap(engine.result, "\(name): result")

            let expNBeats = ((expected["n_beats"] as? [Any]) ?? []).map { ($0 as? NSNumber)?.intValue ?? -1 }
            XCTAssertEqual(result.nBeats, expNBeats, "\(name): n_beats")

            let expScores = ((expected["scores"] as? [Any]) ?? []).map { Vectors.double($0) }
            XCTAssertEqual(result.scores.count, expScores.count, "\(name): scores length")
            for (i, exp) in expScores.enumerated() where i < result.scores.count {
                let got = result.scores[i]
                XCTAssertEqual(got == nil, exp == nil, "\(name): score \(i) null mismatch (got \(String(describing: got)), want \(String(describing: exp)))")
                if let got, let exp {
                    let err = abs(got - exp)
                    maxScoreErr = max(maxScoreErr, err)
                    XCTAssertLessThanOrEqual(err, 1e-9, "\(name): score \(i) got \(got) want \(exp)")
                }
            }

            let expBreath = ((expected["breath_per_45s"] as? [Any]) ?? []).map { Vectors.double($0) }
            XCTAssertEqual(result.breathPer45s.count, expBreath.count, "\(name): breath_per_45s length")
            for (i, exp) in expBreath.enumerated() where i < result.breathPer45s.count {
                let got = result.breathPer45s[i]
                XCTAssertEqual(got == nil, exp == nil, "\(name): breath \(i) null mismatch (got \(String(describing: got)), want \(String(describing: exp)))")
                if let got, let exp {
                    // The engine keeps the raw value (the log rounds it to 2 decimals); the vectors are raw too.
                    let err = abs(got - exp)
                    maxBreathErr = max(maxBreathErr, err)
                    XCTAssertLessThanOrEqual(err, 1e-6, "\(name): breath \(i) got \(got) want \(exp)")
                }
            }

            XCTAssertEqual(result.nOver, (expected["n_over"] as? NSNumber)?.intValue, "\(name): n_over")

            let expMedian = Vectors.double(expected["median"])
            XCTAssertEqual(result.median == nil, expMedian == nil, "\(name): median null mismatch")
            if let got = result.median, let exp = expMedian {
                XCTAssertLessThanOrEqual(abs(got - exp), 1e-9, "\(name): median got \(got) want \(exp)")
            }

            XCTAssertEqual(result.verdict.rawValue, expected["verdict"] as? String, "\(name): verdict")
        }
        print("rhythm_session: \(cases.count) cases, max abs error score \(maxScoreErr), breath \(maxBreathErr)")
    }

    // MARK: The line

    func testLineConstant() {
        XCTAssertEqual(RhythmRule().thresholdNoFit, 2.26353)
        XCTAssertEqual(RhythmRule().thresholdNoFit, SB.rhythmThreshold1In2000DevBand)
        XCTAssertEqual(RhythmRule().bursts, 4)
    }

    /// A score exactly equal to the line is not over it; one ulp below the score is.
    func testScoreEqualToLineIsNotOver() throws {
        let t0: Int64 = 1_796_580_000_000
        let pattern = [700, 820, 910, 760, 1010, 680, 870, 940, 720, 800]
        var probe = RhythmEngine(t0Ms: t0)
        feedAllBursts(&probe, t0: t0, pattern: pattern)
        _ = probe.tick(nowMs: probe.endMs + 3000)
        let first = try XCTUnwrap(probe.result?.scores.first ?? nil, "the probe reading must be scored")
        XCTAssertGreaterThan(first, 0)

        // Threshold equal to every reading's score: nothing is over.
        var atLine = RhythmEngine(rule: RhythmRule(thresholdNoFit: first), t0Ms: t0)
        feedAllBursts(&atLine, t0: t0, pattern: pattern)
        _ = atLine.tick(nowMs: atLine.endMs + 3000)
        let equal = try XCTUnwrap(atLine.result)
        XCTAssertEqual(equal.scores.compactMap { $0 }, [first, first, first, first])
        XCTAssertEqual(equal.nOver, 0)
        XCTAssertEqual(equal.verdict, .noCandidate)

        // Threshold just below: all four are over.
        var below = RhythmEngine(rule: RhythmRule(thresholdNoFit: first.nextDown), t0Ms: t0)
        feedAllBursts(&below, t0: t0, pattern: pattern)
        _ = below.tick(nowMs: below.endMs + 3000)
        let over = try XCTUnwrap(below.result)
        XCTAssertEqual(over.nOver, 4)
        XCTAssertEqual(over.verdict, .candidate)
    }

    // MARK: Verdict rules

    func testOneReadingOverIsSingleReadingNotCandidate() throws {
        let t0: Int64 = 1_796_580_000_000
        var engine = RhythmEngine(t0Ms: t0)
        // Readings 0, 1, 3 steady (score 0); reading 2 varied.
        for k in 0..<4 {
            let pattern = k == 2 ? [700, 820, 910, 760, 1010, 680, 870, 940, 720, 800] : [800]
            for beat in beats(t0: t0, burst: k, pattern: pattern) { engine.add(beat) }
        }
        _ = engine.tick(nowMs: engine.endMs + 3000)
        let scored = try XCTUnwrap(engine.result)
        let varied = try XCTUnwrap(scored.scores[2])
        XCTAssertEqual(scored.scores[0], 0)

        var line = RhythmEngine(rule: RhythmRule(thresholdNoFit: varied.nextDown), t0Ms: t0)
        for beat in engine.beats { line.add(beat) }
        _ = line.tick(nowMs: line.endMs + 3000)
        let result = try XCTUnwrap(line.result)
        XCTAssertEqual(result.nOver, 1)
        XCTAssertEqual(result.verdict, .singleReading)
    }

    func testNineteenIntervalsIsUnscoredAndTwoThinReadingsIsNotEnoughSignal() throws {
        let t0: Int64 = 1_796_580_000_000
        var engine = RhythmEngine(t0Ms: t0)
        for k in 0..<4 {
            let all = beats(t0: t0, burst: k, pattern: [800])
            let kept = (k == 1 || k == 3) ? Array(all.prefix(19)) : all
            for beat in kept { engine.add(beat) }
        }
        _ = engine.tick(nowMs: engine.endMs + 3000)
        let result = try XCTUnwrap(engine.result)
        XCTAssertEqual(result.nBeats[1], 19)
        XCTAssertNil(result.scores[1])
        XCTAssertNil(result.breathPer45s[1])
        XCTAssertNil(result.scores[3])
        XCTAssertEqual(result.nScored, 2)
        XCTAssertEqual(result.verdict, .notEnoughSignal)
    }

    func testSteadyIsNoCandidateWithMedianZero() throws {
        let t0: Int64 = 1_796_580_000_000
        var engine = RhythmEngine(t0Ms: t0)
        feedAllBursts(&engine, t0: t0, pattern: [800])
        _ = engine.tick(nowMs: engine.endMs + 3000)
        let result = try XCTUnwrap(engine.result)
        XCTAssertEqual(result.scores, [0, 0, 0, 0])
        XCTAssertEqual(result.nOver, 0)
        XCTAssertEqual(result.median, 0)
        XCTAssertEqual(result.verdict, .noCandidate)
    }

    // MARK: Beats and timing

    func testBeatsOutsideSessionIgnoredDuplicatesKeptOnceOutliersKeptRaw() {
        let t0: Int64 = 1_796_580_000_000
        var engine = RhythmEngine(t0Ms: t0)
        engine.add(LiveBeat(tMs: t0 - 1, rrMs: 800, source: .band))
        engine.add(LiveBeat(tMs: engine.endMs, rrMs: 800, source: .band))
        engine.add(LiveBeat(tMs: t0, rrMs: 800, source: .band))
        engine.add(LiveBeat(tMs: t0, rrMs: 810, source: .band))
        engine.add(LiveBeat(tMs: t0 + 45_000, rrMs: 250, source: .band))   // on a boundary: belongs to reading 1
        engine.add(LiveBeat(tMs: t0 + 20_000, rrMs: 2100, source: .band))  // out of order and out of 300...2000
        XCTAssertEqual(engine.beats.map { $0.tMs }, [t0, t0 + 20_000, t0 + 45_000])
        XCTAssertEqual(engine.beats.first?.rrMs, 800)
        XCTAssertEqual(engine.intervals(of: 0), [800])
        XCTAssertEqual(engine.intervals(of: 1), [])
    }

    func testScoringWaitsForGraceAndFinishesOnce() {
        let t0: Int64 = 1_796_580_000_000
        var engine = RhythmEngine(t0Ms: t0)
        feedAllBursts(&engine, t0: t0, pattern: [800])
        let early = engine.tick(nowMs: t0 + 45_000 + 2_499)
        XCTAssertEqual(early, [])
        let first = engine.tick(nowMs: t0 + 45_000 + 2_500)
        XCTAssertEqual(first, [.burstScored(0)])
        let again = engine.tick(nowMs: t0 + 45_000 + 2_500)
        XCTAssertEqual(again, [])
        XCTAssertNil(engine.result)
        let events = engine.tick(nowMs: engine.endMs + 2_500)
        XCTAssertEqual(events.count, 4)                 // readings 1, 2, 3 and .finished
        XCTAssertTrue(events.last.map(isFinished) ?? false)
        XCTAssertNotNil(engine.result)
        let after = engine.tick(nowMs: engine.endMs + 10_000)
        XCTAssertEqual(after, [])
    }

    func testCurrentBurst() {
        let t0: Int64 = 1_796_580_000_000
        let engine = RhythmEngine(t0Ms: t0)
        XCTAssertNil(engine.currentBurst(nowMs: t0 - 1))
        XCTAssertEqual(engine.currentBurst(nowMs: t0), 0)
        XCTAssertEqual(engine.currentBurst(nowMs: t0 + 44_999), 0)
        XCTAssertEqual(engine.currentBurst(nowMs: t0 + 45_000), 1)
        XCTAssertEqual(engine.currentBurst(nowMs: t0 + 179_999), 3)
        XCTAssertNil(engine.currentBurst(nowMs: t0 + 180_000))
    }

    // MARK: Log entry builder

    func testSessionRecordRhythmBuilder() throws {
        let t0: Int64 = 1_796_580_000_000
        var engine = RhythmEngine(t0Ms: t0)
        feedAllBursts(&engine, t0: t0, pattern: [800])
        engine.add(LiveBeat(tMs: t0 + 100_000 + 1, rrMs: 2400, source: .cumulative))   // raw outlier kept in the log
        _ = engine.tick(nowMs: engine.endMs + 3000)
        let hr: [[Double]] = (0..<180).map { [Double($0), $0 < 30 ? 80 : 70] }
        let record = SessionRecord.rhythm(id: "ek-rhythm-abcd1234", engine: engine, hrSamples: hr,
                                          snr: [10, 12, 11, .nan], wornAll: true, relay: nil)
        XCTAssertEqual(record.kind, "rhythm")
        XCTAssertEqual(record.beatS.count, record.rrMs.count)
        XCTAssertTrue(record.rrMs.contains(2400))
        XCTAssertTrue(record.beatS.allSatisfy { $0 >= 0 && $0 < 180 })
        XCTAssertEqual(record.beatS, record.beatS.sorted())
        XCTAssertEqual(record.beatClock, "cumulative")
        XCTAssertEqual(record.verdict, "no_candidate")
        XCTAssertNil(record.pacedBpm)
        XCTAssertNil(record.pacer)
        XCTAssertEqual(record.hrBefore, 80)
        XCTAssertEqual(record.hrAfter, 70)
        XCTAssertEqual(record.snrSummary?.n, 3)
        XCTAssertEqual(record.snrSummary?.median, 11)
        let block = try XCTUnwrap(record.rhythm)
        XCTAssertEqual(block.windowS, 45)
        XCTAssertEqual(block.minBeats, 20)
        XCTAssertEqual(block.thresholdNoFit, 2.26353)
        XCTAssertEqual(block.scores.count, 4)
        XCTAssertEqual(block.nBeats.count, 4)
        XCTAssertEqual(record.breathPer45s?.count, 4)
        XCTAssertEqual(record.startedAt, "2026-12-06T18:00:00Z")
    }

    // MARK: Helpers

    private func isFinished(_ event: RhythmEvent) -> Bool {
        if case .finished = event { return true }
        return false
    }

    /// Beats filling reading `burst` from 500 ms after its start, intervals cycling through `pattern`.
    private func beats(t0: Int64, burst: Int, pattern: [Int]) -> [LiveBeat] {
        let start = t0 + Int64(burst) * 45_000
        let end = start + 45_000
        var out: [LiveBeat] = []
        var t = start + 500
        var i = 0
        while t < end {
            let rr = pattern[i % pattern.count]
            out.append(LiveBeat(tMs: t, rrMs: rr, source: .cumulative))
            i += 1
            t += Int64(pattern[i % pattern.count])
        }
        return out
    }

    private func feedAllBursts(_ engine: inout RhythmEngine, t0: Int64, pattern: [Int]) {
        for k in 0..<4 {
            for beat in beats(t0: t0, burst: k, pattern: pattern) { engine.add(beat) }
        }
    }
}
