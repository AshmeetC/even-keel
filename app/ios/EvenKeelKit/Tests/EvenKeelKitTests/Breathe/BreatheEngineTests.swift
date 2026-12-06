import Foundation
import XCTest
@testable import EvenKeelKit

/// TEST_PLAN 1.4 U-B1 to U-B4 and 1.2 U-M9. Run: `swift test --filter Breathe`.
final class BreatheEngineTests: XCTestCase {

    private let t0: Int64 = 1_796_580_000_000

    // MARK: Synthetic beats (no dataset, no band data)

    /// Beats from `fromMs` to `toMs` (exclusive): each interval is `meanMs + swingMs * sin(2 pi f t)`
    /// at breathing rate `bpm` per minute, t in seconds since `fromMs`. Stamped cumulatively.
    private func sineBeats(fromMs: Int64, toMs: Int64, meanMs: Double = 1000, swingMs: Double = 80,
                           bpm: Double = 6) -> [LiveBeat] {
        var out: [LiveBeat] = []
        var t = fromMs
        while true {
            let seconds = Double(t - fromMs) / 1000
            let rr = Int((meanMs + swingMs * sin(2 * Double.pi * bpm / 60 * seconds)).rounded())
            t += Int64(rr)
            if t >= toMs { break }
            out.append(LiveBeat(tMs: t, rrMs: rr, source: .cumulative))
        }
        return out
    }

    private func finishedEngine(_ beats: [LiveBeat]) -> BreatheEngine {
        var engine = BreatheEngine(t0Ms: t0)
        for b in beats { engine.add(b) }
        _ = engine.tick(nowMs: engine.endMs + 3000)
        return engine
    }

    // MARK: Rule constants

    func testRuleConstantsMatchFeatures() {
        let rule = BreatheRule()
        XCTAssertEqual(rule.pacerBpm, 6.0)
        XCTAssertEqual(rule.inhaleFraction, 0.4)
        XCTAssertEqual(rule.windowS, 30)
        XCTAssertEqual(rule.windows, 6)
        XCTAssertEqual(rule.minPass, 4)
        XCTAssertEqual(rule.threshold, 0.18677590798103294)
        XCTAssertEqual(rule.threshold, SB.pacerThreshold5PctDev[30])
        XCTAssertEqual(rule.rrMinMs, 300)
        XCTAssertEqual(rule.rrMaxMs, 2000)
        XCTAssertEqual(rule.graceMs, 2500)
        XCTAssertEqual(rule.thinBeats, 15)
        XCTAssertEqual(rule.thinWindowsForNoSignal, 3)
        XCTAssertEqual(BreatheEngine(t0Ms: t0).endMs, t0 + 180_000)
    }

    // MARK: U-B1 vectors

    func testBreatheSessionVectors() throws {
        let cases = try Vectors.cases("breathe_session")
        XCTAssertGreaterThanOrEqual(cases.count, 8, "breathe_session.json should hold 8 or more cases")
        var maxErr = 0.0
        for c in cases {
            let name = c["name"] as? String ?? "?"
            guard let args = c["args"] as? [String: Any],
                  let expected = c["expected"] as? [String: Any],
                  let t0Num = args["t0_ms"] as? NSNumber,
                  let rawBeats = args["beats"] as? [[NSNumber]] else {
                XCTFail("\(name): malformed case")
                continue
            }
            var rule = BreatheRule()
            if let bpm = args["pacer_bpm"] as? NSNumber { rule.pacerBpm = bpm.doubleValue }
            var engine = BreatheEngine(rule: rule, t0Ms: t0Num.int64Value)
            for pair in rawBeats where pair.count >= 2 {
                engine.add(LiveBeat(tMs: pair[0].int64Value, rrMs: pair[1].intValue, source: .cumulative))
            }
            let events = engine.tick(nowMs: engine.endMs + 3000)
            guard let result = engine.result else {
                XCTFail("\(name): no result after end + 3 s")
                continue
            }
            var finishedCount = 0
            for e in events { if case .finished = e { finishedCount += 1 } }
            XCTAssertEqual(finishedCount, 1, name)

            let nBeats = (expected["n_beats"] as? [NSNumber])?.map { $0.intValue } ?? []
            let passed = (expected["passed"] as? [NSNumber])?.map { $0.boolValue } ?? []
            let scores = Vectors.doubles(expected["scores"])
            XCTAssertEqual(result.nBeats, nBeats, "\(name): n_beats")
            XCTAssertEqual(result.passed, passed, "\(name): passed")
            XCTAssertEqual(result.nPass, (expected["n_pass"] as? NSNumber)?.intValue, "\(name): n_pass")
            XCTAssertEqual(result.following, (expected["following"] as? NSNumber)?.boolValue, "\(name): following")
            XCTAssertEqual(result.verdict.rawValue, expected["verdict"] as? String, "\(name): verdict")
            XCTAssertEqual(result.scores.count, scores.count, "\(name): score count")
            for (got, want) in zip(result.scores, scores) {
                let err = abs(got - want)
                maxErr = max(maxErr, err)
                XCTAssertLessThanOrEqual(err, 1e-6, "\(name): score \(got) vs \(want)")
            }
        }
        print("breathe_session: \(cases.count) cases, max abs error \(maxErr)")
    }

    // MARK: U-B2 scoring time

    func testWindowScoredOnlyAfterGrace() {
        var engine = BreatheEngine(t0Ms: t0)
        for b in sineBeats(fromMs: t0, toMs: t0 + 60_000) { engine.add(b) }
        let end0 = engine.windows[0].endMs
        XCTAssertEqual(end0, t0 + 30_000)

        XCTAssertEqual(engine.tick(nowMs: end0 + 2499), [])
        XCTAssertNil(engine.windows[0].score)
        XCTAssertNil(engine.windows[0].passed)

        XCTAssertEqual(engine.tick(nowMs: end0 + 2500), [.windowScored(0)])
        XCTAssertNotNil(engine.windows[0].score)
        XCTAssertNotNil(engine.windows[0].passed)
        XCTAssertNil(engine.windows[1].score)

        // Once only.
        XCTAssertEqual(engine.tick(nowMs: end0 + 2500), [])
        XCTAssertEqual(engine.tick(nowMs: end0 + 9000), [])
    }

    // MARK: U-B3 no early verdict

    func testNoVerdictBeforeLastWindow() {
        var engine = BreatheEngine(t0Ms: t0)
        for b in sineBeats(fromMs: t0, toMs: engine.endMs) { engine.add(b) }
        var finishedCount = 0
        for k in 0..<6 {
            let events = engine.tick(nowMs: engine.windows[k].endMs + engine.rule.graceMs)
            XCTAssertTrue(events.contains(.windowScored(k)), "window \(k) scored")
            for e in events { if case .finished = e { finishedCount += 1 } }
            if k < 5 {
                XCTAssertNil(engine.result, "no result after window \(k)")
                XCTAssertEqual(finishedCount, 0)
            }
        }
        XCTAssertNotNil(engine.result)
        XCTAssertEqual(finishedCount, 1)
        // Later ticks never emit .finished again.
        XCTAssertEqual(engine.tick(nowMs: engine.endMs + 60_000), [])

        // A clean 6-a-minute swing of 80 ms passes every window.
        XCTAssertEqual(engine.result?.verdict, .following)
        XCTAssertEqual(engine.result?.nPass, 6)
        XCTAssertEqual(engine.result?.following, true)
    }

    // MARK: U-B4 duplicates and bounds

    func testDuplicateStampKeptOnce() {
        var engine = BreatheEngine(t0Ms: t0)
        engine.add(LiveBeat(tMs: t0 + 1000, rrMs: 1000, source: .band))
        engine.add(LiveBeat(tMs: t0 + 1000, rrMs: 1000, source: .band))
        engine.add(LiveBeat(tMs: t0 + 1000, rrMs: 900, source: .cumulative))
        XCTAssertEqual(engine.beats.count, 1)
        XCTAssertEqual(engine.windows[0].nBeats, 1)
    }

    func testBoundsOrderAndOutliers() {
        var engine = BreatheEngine(t0Ms: t0)
        engine.add(LiveBeat(tMs: t0 - 1, rrMs: 1000, source: .band))            // before t0: ignored
        engine.add(LiveBeat(tMs: engine.endMs, rrMs: 1000, source: .band))      // at the end: ignored
        engine.add(LiveBeat(tMs: t0 + 30_000, rrMs: 1000, source: .band))       // boundary: window 1
        engine.add(LiveBeat(tMs: t0, rrMs: 1000, source: .band))                // exactly t0: window 0
        engine.add(LiveBeat(tMs: t0 + 5000, rrMs: 250, source: .band))          // outlier: kept, not usable
        engine.add(LiveBeat(tMs: t0 + 6000, rrMs: 2100, source: .band))         // outlier: kept, not usable
        XCTAssertEqual(engine.beats.map { $0.tMs }, [t0, t0 + 5000, t0 + 6000, t0 + 30_000])
        XCTAssertEqual(engine.windows[0].nBeats, 1)
        XCTAssertEqual(engine.windows[1].nBeats, 1)
        XCTAssertNil(engine.currentWindow(nowMs: t0 - 1))
        XCTAssertEqual(engine.currentWindow(nowMs: t0), 0)
        XCTAssertEqual(engine.currentWindow(nowMs: t0 + 30_000), 1)
        XCTAssertEqual(engine.currentWindow(nowMs: engine.endMs - 1), 5)
        XCTAssertNil(engine.currentWindow(nowMs: engine.endMs))
    }

    func testThreeEmptyWindowsIsNotEnoughSignal() {
        // Beats only in the first 90 s: windows 3, 4, 5 are empty, score -1 and fail.
        let engine = finishedEngine(sineBeats(fromMs: t0, toMs: t0 + 90_000))
        guard let result = engine.result else { return XCTFail("no result") }
        XCTAssertEqual(result.verdict, .notEnoughSignal)
        XCTAssertEqual(Array(result.nBeats[3...5]), [0, 0, 0])
        XCTAssertEqual(Array(result.scores[3...5]), [-1, -1, -1])
        XCTAssertEqual(Array(result.passed[3...5]), [false, false, false])
        XCTAssertEqual(result.nPass, 3)
        XCTAssertFalse(result.following)
    }

    // MARK: U-M9 SessionRecord.breathe

    func testSessionRecordFromFinishedEngine() {
        var beats = sineBeats(fromMs: t0, toMs: t0 + 180_000)
        beats.append(LiveBeat(tMs: t0 + 179_999, rrMs: 4000, source: .cumulative)) // raw outlier stays in rr_ms
        let engine = finishedEngine(beats)
        guard let result = engine.result else { return XCTFail("no result") }
        let hr: [[Double]] = (0..<180).map { [Double($0), $0 < 30 ? 70 : 64] }
        let record = SessionRecord.breathe(id: "ek-breathe-abcd1234", engine: engine, hrSamples: hr,
                                           snr: [10, 12, 11], wornAll: true, relay: nil)

        XCTAssertEqual(record.beatS.count, record.rrMs.count)
        XCTAssertEqual(record.rrMs.count, engine.beats.count)
        XCTAssertTrue(record.beatS.allSatisfy { $0 >= 0 && $0 < 180 })
        XCTAssertEqual(record.beatS, record.beatS.sorted())
        XCTAssertTrue(record.rrMs.contains(4000))
        XCTAssertEqual(record.pacer?["6"]?.nPass, result.nPass)
        XCTAssertEqual(record.pacer?["6"]?.passed, result.passed)
        XCTAssertEqual(record.pacer?["6"]?.nBeats, result.nBeats)
        XCTAssertEqual(record.pacer?["6"]?.following, result.following)
        XCTAssertEqual(record.pacer?["6"]?.scores.count, 6)
        XCTAssertEqual(record.verdict, result.verdict.rawValue)
        XCTAssertEqual(record.kind, "breathe")
        XCTAssertEqual(record.id, "ek-breathe-abcd1234")
        XCTAssertEqual(Int64(record.tMs), t0)
        XCTAssertEqual(record.durationS, 180)
        XCTAssertEqual(record.durS, 180)
        XCTAssertEqual(record.pacedBpm, 6)
        XCTAssertEqual(record.paceBpm, 6)
        XCTAssertEqual(record.pacerRule?.threshold, 0.18677590798103294)
        XCTAssertEqual(record.pacerRule?.minPass, 4)
        XCTAssertEqual(record.breathPer45s?.count, 4)
        XCTAssertEqual(record.hrBefore, 70)
        XCTAssertEqual(record.hrAfter, 64)
        XCTAssertEqual(record.snrSummary?.n, 3)
        XCTAssertEqual(record.snrSummary?.median, 11)
        XCTAssertEqual(record.wornAll, true)
        XCTAssertNil(record.rhythm)
        XCTAssertEqual(record.startedAt, "2026-12-06T18:00:00Z")   // 1796580000000 ms
    }
}
