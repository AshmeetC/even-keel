import XCTest
import EvenKeelKit

/// U-F1 to U-F8 (SPEC/TEST_PLAN.md section 1.1): the Swift port against the Python reference vectors, within the
/// tolerances of CONTRACTS section 5. Each test prints `function: n cases, max abs error e`.
/// Never edit a vector, loosen a tolerance or special-case a case name to make these pass: fix the port.
final class FeatureParityTests: XCTestCase {

    // MARK: helpers

    private func caseName(_ c: [String: Any]) -> String {
        return (c["name"] as? String) ?? "?"
    }

    private func arg(_ c: [String: Any], _ index: Int) -> Any? {
        guard let args = c["args"] as? [Any], index < args.count else { return nil }
        return args[index]
    }

    private func doubleLists(_ input: Any?) -> [[Double]] {
        guard let array = input as? [Any] else { return [] }
        return array.map { Vectors.doubles($0) }
    }

    private func bools(_ input: Any?) -> [Bool]? {
        guard let array = input as? [Any] else { return nil }
        return array.map { ($0 as? Bool) ?? false }
    }

    private func int(_ input: Any?) -> Int? {
        if let n = input as? NSNumber { return n.intValue }
        return input as? Int
    }

    /// Absolute error; NaN against NaN is 0, a single NaN is infinite.
    private func err(_ got: Double, _ want: Double) -> Double {
        if got.isNaN && want.isNaN { return 0 }
        if got.isNaN || want.isNaN { return Double.infinity }
        if got == want { return 0 } // also equal infinities
        return abs(got - want)
    }

    private func report(_ function: String, _ n: Int, _ maxErr: Double) {
        print("\(function): \(n) cases, max abs error \(maxErr)")
    }

    // MARK: U-F1

    func testUF1PacerScore() throws {
        let cases = try Vectors.cases("pacer_score")
        XCTAssertGreaterThanOrEqual(cases.count, 60)
        let th30 = SB.pacerThreshold5PctDev[30] ?? 0
        var maxErr = 0.0
        for c in cases {
            let rr = Vectors.doubles(arg(c, 0))
            guard let bpm = Vectors.double(arg(c, 1)), let want = Vectors.double(c["expected"]) else {
                XCTFail("\(caseName(c)): malformed case")
                continue
            }
            let got = SB.pacerScore(rr, pacerBpm: bpm)
            let e = err(got, want)
            maxErr = max(maxErr, e)
            XCTAssertLessThanOrEqual(e, 1e-6, "\(caseName(c)): got \(got), expected \(want)")
            if abs(want - th30) > 1e-6 {
                XCTAssertEqual(SB.pacerWindowPasses(rr, pacerBpm: bpm, windowS: 30), want > th30, "\(caseName(c)): pacerWindowPasses")
            }
            XCTAssertFalse(SB.pacerWindowPasses(rr, pacerBpm: bpm, windowS: 25), "\(caseName(c)): unknown window length must be false")
        }
        report("pacer_score", cases.count, maxErr)
    }

    // MARK: U-F2

    func testUF2PacerSession() throws {
        let cases = try Vectors.cases("pacer_session")
        XCTAssertGreaterThanOrEqual(cases.count, 10)
        var maxErr = 0.0
        for c in cases {
            let windows = doubleLists(arg(c, 0))
            guard let bpm = Vectors.double(arg(c, 1)), let windowS = int(arg(c, 2)), let minPass = int(arg(c, 3)),
                  let want = c["expected"] as? [String: Any] else {
                XCTFail("\(caseName(c)): malformed case")
                continue
            }
            let got = SB.pacerSession(windows, pacerBpm: bpm, windowS: windowS, minPass: minPass)
            let wantScores = Vectors.doubles(want["scores"])
            XCTAssertEqual(got.scores.count, wantScores.count, "\(caseName(c)): number of scores")
            for (g, w) in zip(got.scores, wantScores) {
                let e = err(g, w)
                maxErr = max(maxErr, e)
                XCTAssertLessThanOrEqual(e, 1e-6, "\(caseName(c)): score got \(g), expected \(w)")
            }
            XCTAssertEqual(got.passed, bools(want["passed"]) ?? [], "\(caseName(c)): passed")
            XCTAssertEqual(got.nPass, int(want["n_pass"]), "\(caseName(c)): n_pass")
            XCTAssertEqual(got.following, want["following"] as? Bool, "\(caseName(c)): following")
        }
        report("pacer_session", cases.count, maxErr)
    }

    // MARK: U-F3

    func testUF3BreathRate() throws {
        let cases = try Vectors.cases("breath_rate")
        XCTAssertGreaterThanOrEqual(cases.count, 40)
        var maxErr = 0.0
        for c in cases {
            let rr = Vectors.doubles(arg(c, 0))
            let want = Vectors.double(c["expected"])
            let got = SB.breathRate(rr)
            switch (got, want) {
            case (nil, nil):
                break
            case let (g?, w?):
                let e = err(g, w)
                maxErr = max(maxErr, e)
                XCTAssertLessThanOrEqual(e, 1e-6, "\(caseName(c)): got \(g), expected \(w)")
            default:
                maxErr = Double.infinity
                XCTFail("\(caseName(c)): got \(String(describing: got)), expected \(String(describing: want)) (null must match)")
            }
        }
        report("breath_rate", cases.count, maxErr)
    }

    // MARK: U-F4

    func testUF4RhythmScore() throws {
        let cases = try Vectors.cases("rhythm_score")
        XCTAssertGreaterThanOrEqual(cases.count, 40)
        var maxErr = 0.0
        for c in cases {
            let rr = Vectors.doubles(arg(c, 0))
            guard let want = Vectors.double(c["expected"]) else {
                XCTFail("\(caseName(c)): malformed case")
                continue
            }
            let got = SB.rhythmScore(rr)
            let e = err(got, want)
            maxErr = max(maxErr, e)
            XCTAssertLessThanOrEqual(e, 1e-9, "\(caseName(c)): got \(got), expected \(want)")
        }
        report("rhythm_score", cases.count, maxErr)
    }

    // MARK: U-F5

    func testUF5ArousalStepScores() throws {
        let cases = try Vectors.cases("arousal_step_scores")
        XCTAssertGreaterThanOrEqual(cases.count, 12)
        var maxErr = 0.0
        for c in cases {
            let times = Vectors.doubles(arg(c, 0))
            let bursts = doubleLists(arg(c, 1))
            let moving = bools(arg(c, 2)) // JSON null -> nil (all still)
            guard let variantName = arg(c, 3) as? String, let variant = SB.ArousalVariant(rawValue: variantName) else {
                XCTFail("\(caseName(c)): malformed case")
                continue
            }
            let want = Vectors.doubles(c["expected"])
            let got = SB.arousalStepScores(timesS: times, burstsRrMs: bursts, moving: moving, variant: variant)
            XCTAssertEqual(got.count, want.count, "\(caseName(c)): number of scores")
            for (g, w) in zip(got, want) {
                let e = err(g, w)
                maxErr = max(maxErr, e)
                XCTAssertLessThanOrEqual(e, 1e-9, "\(caseName(c)): got \(g), expected \(w)")
            }
            let th = SB.arousalThreshold5PctRestDev[variant] ?? Double.infinity
            let flags = SB.arousalFlags(timesS: times, burstsRrMs: bursts, moving: moving, variant: variant)
            for (f, w) in zip(flags, want) where abs(w - th) > 1e-9 {
                XCTAssertEqual(f, w > th, "\(caseName(c)): arousalFlags")
            }
        }
        report("arousal_step_scores", cases.count, maxErr)
    }

    // MARK: U-F6

    func testUF6PersonalBaseline() throws {
        let cases = try Vectors.cases("personal_baseline")
        XCTAssertGreaterThanOrEqual(cases.count, 12)
        var maxErr = 0.0
        for c in cases {
            let nights: [SB.Night] = ((arg(c, 0) as? [Any]) ?? []).map { item in
                let d = (item as? [String: Any]) ?? [:]
                return SB.Night(restingHr: Vectors.double(d["resting_hr"]),
                                restingHrv: Vectors.double(d["resting_hrv"]),
                                sleepScore: Vectors.double(d["sleep_score"]),
                                hoursAsleep: Vectors.double(d["hours_asleep"]))
            }
            let tonight = Vectors.double(arg(c, 1))
            guard let want = c["expected"] as? [String: Any] else {
                XCTFail("\(caseName(c)): malformed case")
                continue
            }
            let got = SB.personalBaseline(nights, hoursAsleepTonight: tonight)
            let pairs: [(String, SB.Range80)] = [("resting_hr", got.restingHr), ("resting_hrv", got.restingHrv),
                                                 ("sleep_score", got.sleepScore)]
            for (key, range) in pairs {
                guard let w = want[key] as? [String: Any],
                      let value = Vectors.double(w["value"]), let lo = Vectors.double(w["lo80"]),
                      let hi = Vectors.double(w["hi80"]) else {
                    XCTFail("\(caseName(c)): expected.\(key) malformed")
                    continue
                }
                for (label, g, x) in [("value", range.value, value), ("lo80", range.lo80, lo), ("hi80", range.hi80, hi)] {
                    let e = err(g, x)
                    maxErr = max(maxErr, e)
                    XCTAssertLessThanOrEqual(e, 1e-9, "\(caseName(c)): \(key).\(label) got \(g), expected \(x)")
                }
            }
        }
        report("personal_baseline", cases.count, maxErr)
    }

    // MARK: U-F7

    func testUF7CutBursts() throws {
        let cases = try Vectors.cases("cut_bursts")
        XCTAssertGreaterThanOrEqual(cases.count, 3)
        var maxErr = 0.0
        for c in cases {
            let times = Vectors.doubles(arg(c, 0))
            let rr = Vectors.doubles(arg(c, 1))
            guard let gap = Vectors.double(arg(c, 2)), let want = c["expected"] as? [[String: Any]] else {
                XCTFail("\(caseName(c)): malformed case")
                continue
            }
            let got = SB.cutBursts(timesS: times, rrMs: rr, gapS: gap)
            XCTAssertEqual(got.count, want.count, "\(caseName(c)): number of bursts")
            for (g, w) in zip(got, want) {
                guard let ts = Vectors.double(w["t_start"]), let te = Vectors.double(w["t_end"]) else {
                    XCTFail("\(caseName(c)): expected burst malformed")
                    continue
                }
                let e = max(err(g.tStart, ts), err(g.tEnd, te))
                maxErr = max(maxErr, e)
                XCTAssertLessThanOrEqual(e, 1e-9, "\(caseName(c)): times got \(g.tStart)...\(g.tEnd), expected \(ts)...\(te)")
                XCTAssertEqual(g.rrMs, Vectors.doubles(w["rr_ms"]), "\(caseName(c)): intervals must match exactly")
            }
        }
        report("cut_bursts", cases.count, maxErr)
    }

    // MARK: U-F8

    func testUF8Constants() {
        XCTAssertEqual(SB.pacerThreshold5PctDev.count, 4)
        XCTAssertEqual(SB.pacerThreshold5PctDev[15], 0.32715010578445225)
        XCTAssertEqual(SB.pacerThreshold5PctDev[20], 0.2678233254987359)
        XCTAssertEqual(SB.pacerThreshold5PctDev[30], 0.18677590798103294)
        XCTAssertEqual(SB.pacerThreshold5PctDev[45], 0.11108151527914456)
        XCTAssertEqual(SB.rhythmThreshold1In2000DevBand, 2.26353)
        XCTAssertEqual(SB.arousalThreshold5PctRestDev[.temporal], 15.212474)
        XCTAssertEqual(SB.arousalThreshold5PctRestDev[.freeform], 15.300573)
        XCTAssertEqual(SB.burstGapS, 30.0)
        XCTAssertEqual(SB.sleepScorePerHour, 15.304816918952325)
        XCTAssertEqual(SB.hoursCap, 7.0)
        report("constants", 11, 0)
    }
}
