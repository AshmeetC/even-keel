import XCTest
@testable import EvenKeelKit

/// TEST_PLAN 1.2, U-M8 (session log round trip, exact keys, NaN as null) and U-M11 (session id), plus the
/// trimming rule of CONTRACTS 3.
final class SessionRecordTests: XCTestCase {

    // The example of CONTRACTS section 3, copied as it is printed there.
    // (Its started_at does not match its t_ms: 1796580000000 is 18:00 UTC. The round trip keeps the text as given.)
    private let contractExample = """
    {
      "schema": "evenkeel.session_log.v2",
      "exported_at_ms": 1796580300000,
      "app": {"name": "Even Keel", "version": "1.0 (1)", "sdk": "7.0.0"},
      "sessions": [
        {
          "id": "ek-breathe-mf3k2p9a",
          "kind": "breathe",
          "t_ms": 1796580000000,
          "started_at": "2026-12-06T22:00:00Z",
          "dur_s": 180.0,
          "duration_s": 180,
          "paced_bpm": 6,
          "pace_bpm": 6,
          "beat_clock": "cumulative",
          "beat_s": [0.812, 1.652, 2.471],
          "rr_ms": [812, 840, 819],
          "hr_samples": [[0, 73], [1, 73], [2, 72]],
          "hr_before": 73.2,
          "hr_after": 69.8,
          "snr_summary": {"n": 171, "median": 11.2, "min": 6.5, "max": 14.0},
          "worn_all": true,
          "pacer_rule": {"window_s": 30, "windows": 6, "threshold": 0.18677590798103294, "min_pass": 4},
          "pacer": {"6": {"scores": [0.41, 0.52, 0.12, 0.47, 0.39, 0.44],
                          "passed": [true, true, false, true, true, true],
                          "n_beats": [36, 35, 36, 37, 36, 35],
                          "n_pass": 5, "following": true}},
          "breath_per_45s": [6.1, 6.0, 5.9, 6.0],
          "rhythm": null,
          "verdict": "following",
          "relay": {"session": "ek-breathe-mf3k2p9a", "pushes_acked": 183, "beats_acked": 215, "complete": true},
          "note": null
        }
      ]
    }
    """

    private let sessionKeys: Set<String> = [
        "id", "kind", "t_ms", "started_at", "dur_s", "duration_s", "paced_bpm", "pace_bpm", "beat_clock",
        "beat_s", "rr_ms", "hr_samples", "hr_before", "hr_after", "snr_summary", "worn_all", "pacer_rule",
        "pacer", "breath_per_45s", "rhythm", "verdict", "relay", "note",
    ]

    /// The same example built in Swift.
    private func exampleFile() -> SessionLogFile {
        let record = SessionRecord(
            id: "ek-breathe-mf3k2p9a",
            kind: "breathe",
            tMs: 1_796_580_000_000,
            startedAt: "2026-12-06T22:00:00Z",
            durS: 180.0,
            durationS: 180,
            pacedBpm: 6,
            paceBpm: 6,
            beatClock: "cumulative",
            beatS: [0.812, 1.652, 2.471],
            rrMs: [812, 840, 819],
            hrSamples: [[0, 73], [1, 73], [2, 72]],
            hrBefore: 73.2,
            hrAfter: 69.8,
            snrSummary: SnrSummary(n: 171, median: 11.2, min: 6.5, max: 14.0),
            wornAll: true,
            pacerRule: PacerRule(windowS: 30, windows: 6, threshold: 0.18677590798103294, minPass: 4),
            pacer: ["6": PacerBlock(scores: [0.41, 0.52, 0.12, 0.47, 0.39, 0.44],
                                    passed: [true, true, false, true, true, true],
                                    nBeats: [36, 35, 36, 37, 36, 35],
                                    nPass: 5,
                                    following: true)],
            breathPer45s: [6.1, 6.0, 5.9, 6.0],
            rhythm: nil,
            verdict: "following",
            relay: RelayBlock(session: "ek-breathe-mf3k2p9a", pushesAcked: 183, beatsAcked: 215, complete: true),
            note: nil)
        return SessionLogFile(exportedAtMs: 1_796_580_300_000,
                              app: SessionLogFile.AppInfo(name: "Even Keel", version: "1.0 (1)", sdk: "7.0.0"),
                              sessions: [record])
    }

    private func jsonObject(_ data: Data) throws -> [String: Any] {
        let any = try JSONSerialization.jsonObject(with: data)
        return try XCTUnwrap(any as? [String: Any])
    }

    private func firstSession(_ data: Data) throws -> [String: Any] {
        let top = try jsonObject(data)
        let sessions = try XCTUnwrap(top["sessions"] as? [[String: Any]])
        return try XCTUnwrap(sessions.first)
    }

    // MARK: U-M8

    func testRoundTrip() throws {
        let file = exampleFile()
        let data = try SessionLogFile.encode(file)
        let back = try SessionLogFile.decode(data)
        XCTAssertEqual(back, file)
    }

    func testContractExampleDecodesToTheSameRecord() throws {
        let decoded = try SessionLogFile.decode(Data(contractExample.utf8))
        XCTAssertEqual(decoded, exampleFile())
    }

    func testEncodingMatchesTheContractExample() throws {
        // Same keys and same values as the printed example, compared as parsed JSON.
        let ours = try jsonObject(try SessionLogFile.encode(exampleFile()))
        let theirs = try jsonObject(Data(contractExample.utf8))
        XCTAssertEqual(NSDictionary(dictionary: ours), NSDictionary(dictionary: theirs))
    }

    func testKeysAreExactlyThoseOfTheContract() throws {
        let data = try SessionLogFile.encode(exampleFile())
        let top = try jsonObject(data)
        XCTAssertEqual(Set(top.keys), ["schema", "exported_at_ms", "app", "sessions"])
        XCTAssertEqual(top["schema"] as? String, "evenkeel.session_log.v2")
        let app = try XCTUnwrap(top["app"] as? [String: Any])
        XCTAssertEqual(Set(app.keys), ["name", "version", "sdk"])

        let s = try firstSession(data)
        XCTAssertEqual(Set(s.keys), sessionKeys)
        XCTAssertEqual(Set(try XCTUnwrap(s["snr_summary"] as? [String: Any]).keys), ["n", "median", "min", "max"])
        XCTAssertEqual(Set(try XCTUnwrap(s["pacer_rule"] as? [String: Any]).keys), ["window_s", "windows", "threshold", "min_pass"])
        let pacer = try XCTUnwrap(s["pacer"] as? [String: Any])
        XCTAssertEqual(Set(pacer.keys), ["6"])
        XCTAssertEqual(Set(try XCTUnwrap(pacer["6"] as? [String: Any]).keys), ["scores", "passed", "n_beats", "n_pass", "following"])
        XCTAssertEqual(Set(try XCTUnwrap(s["relay"] as? [String: Any]).keys), ["session", "pushes_acked", "beats_acked", "complete"])
        XCTAssertTrue(s["rhythm"] is NSNull)
        XCTAssertTrue(s["note"] is NSNull)

        // Sorted keys: "app" comes before "exported_at_ms", "schema" and "sessions" in the text.
        let text = String(decoding: data, as: UTF8.self)
        let order = ["\"app\"", "\"exported_at_ms\"", "\"schema\"", "\"sessions\""].compactMap { text.range(of: $0)?.lowerBound }
        XCTAssertEqual(order.count, 4)
        XCTAssertEqual(order, order.sorted())
    }

    func testRhythmBlockKeys() throws {
        let record = SessionRecord(
            id: "ek-rhythm-mxc5cg00", kind: "rhythm", tMs: 1_796_580_000_000, durS: 180, durationS: 180,
            rhythm: RhythmBlock(windowS: 45, minBeats: 20, thresholdNoFit: 2.26353,
                                scores: [1.84, nil, 1.9, 1.7], nBeats: [52, 12, 50, 51], nOver: 0, median: 1.84),
            verdict: "no_candidate")
        let data = try SessionLogFile.encode(SessionLogFile(exportedAtMs: 0, sessions: [record]))
        let s = try firstSession(data)
        let rhythm = try XCTUnwrap(s["rhythm"] as? [String: Any])
        XCTAssertEqual(Set(rhythm.keys), ["window_s", "min_beats", "threshold_no_fit", "scores", "n_beats", "n_over", "median"])
        let scores = try XCTUnwrap(rhythm["scores"] as? [Any])
        XCTAssertEqual(scores.count, 4)
        XCTAssertTrue(scores[1] is NSNull)
        XCTAssertEqual(try SessionLogFile.decode(data).sessions, [record])
    }

    func testNilsAreWrittenAsNullNotLeftOut() throws {
        let record = SessionRecord(id: "ek-link-mxc5cg00", kind: "link", tMs: 1_796_580_000_000)
        let s = try firstSession(try SessionLogFile.encode(SessionLogFile(exportedAtMs: 0, sessions: [record])))
        XCTAssertEqual(Set(s.keys), sessionKeys)
        for key in ["paced_bpm", "pace_bpm", "beat_clock", "hr_before", "hr_after", "snr_summary", "worn_all",
                    "pacer_rule", "pacer", "breath_per_45s", "rhythm", "verdict", "relay", "note"] {
            XCTAssertTrue(s[key] is NSNull, key)
        }
        XCTAssertEqual((s["beat_s"] as? [Any])?.count, 0)
        // started_at defaults to the ISO-8601 UTC of t_ms.
        XCTAssertEqual(s["started_at"] as? String, "2026-12-06T18:00:00Z")
    }

    func testNonFiniteNumbersAreNull() throws {
        let record = SessionRecord(
            id: "ek-breathe-mxc5cg00", kind: "breathe", tMs: 1_796_580_000_000,
            durS: .infinity, durationS: 180,
            beatS: [0.5, .nan],
            rrMs: [800, 810],
            hrSamples: [[0, .nan]],
            hrBefore: Double.nan,
            snrSummary: SnrSummary(n: 0, median: .nan, min: .nan, max: .nan),
            pacer: ["6": PacerBlock(scores: [Double.nan, 0.5, nil], passed: [false, true, false], nBeats: [3, 36, 0],
                                    nPass: 1, following: false)],
            breathPer45s: [nil, Double.nan, 6.0],
            rhythm: RhythmBlock(windowS: 45, minBeats: 20, thresholdNoFit: 2.26353, scores: [Double.nan],
                                nBeats: [30], nOver: 0, median: Double.nan))
        let data = try SessionLogFile.encode(SessionLogFile(exportedAtMs: 0, sessions: [record]))
        XCTAssertNil(String(decoding: data, as: UTF8.self).range(of: "nan", options: .caseInsensitive))
        XCTAssertNil(String(decoding: data, as: UTF8.self).range(of: "inf", options: .caseInsensitive))

        let s = try firstSession(data)
        XCTAssertTrue(s["dur_s"] is NSNull)
        XCTAssertTrue(s["hr_before"] is NSNull)
        let beatS = try XCTUnwrap(s["beat_s"] as? [Any])
        XCTAssertEqual(beatS.first as? Double, 0.5)
        XCTAssertTrue(beatS[1] is NSNull)
        let hr = try XCTUnwrap(s["hr_samples"] as? [[Any]])
        XCTAssertTrue(hr[0][1] is NSNull)
        let snr = try XCTUnwrap(s["snr_summary"] as? [String: Any])
        XCTAssertTrue(snr["median"] is NSNull)
        let block = try XCTUnwrap((s["pacer"] as? [String: Any])?["6"] as? [String: Any])
        let scores = try XCTUnwrap(block["scores"] as? [Any])
        XCTAssertTrue(scores[0] is NSNull)            // the NaN score
        XCTAssertEqual(scores[1] as? Double, 0.5)
        XCTAssertTrue(scores[2] is NSNull)
        let rates = try XCTUnwrap(s["breath_per_45s"] as? [Any])
        XCTAssertTrue(rates[0] is NSNull)
        XCTAssertTrue(rates[1] is NSNull)
        XCTAssertEqual(rates[2] as? Double, 6.0)
        let rhythm = try XCTUnwrap(s["rhythm"] as? [String: Any])
        XCTAssertTrue(rhythm["median"] is NSNull)
        XCTAssertTrue((rhythm["scores"] as? [Any])?.first is NSNull)

        // And it still reads back (nulls in plain number fields come back as NaN, in optional ones as nil).
        let back = try XCTUnwrap(try SessionLogFile.decode(data).sessions.first)
        XCTAssertTrue(back.durS.isNaN)
        XCTAssertNil(back.hrBefore)
        let backScores = try XCTUnwrap(back.pacer?["6"]?.scores)
        XCTAssertEqual(backScores.count, 3)
        XCTAssertNil(backScores[0])
    }

    // MARK: Trimming (CONTRACTS 3: only the newest 50 keep beat_s, rr_ms, hr_samples)

    func testTrimmedKeepsRawForTheNewest50() {
        // 52 sessions, newest first: t_ms 51000, 50000, ..., 0. The two oldest (1000 and 0) lose their raw data.
        let records: [SessionRecord] = (0..<52).reversed().map { i in
            SessionRecord(id: "ek-breathe-\(i)", kind: "breathe", tMs: Int64(i) * 1000,
                          beatS: [0.8], rrMs: [800], hrSamples: [[0, 70]], verdict: "following")
        }
        let file = SessionLogFile(exportedAtMs: 0, sessions: records).trimmed(keepingRawFor: 50)
        XCTAssertEqual(file.sessions.count, 52)
        XCTAssertEqual(file.sessions.map { $0.id }, records.map { $0.id })    // order unchanged
        for s in file.sessions {
            if s.tMs >= 2000 {
                XCTAssertEqual(s.rrMs, [800], s.id)
                XCTAssertEqual(s.beatS, [0.8], s.id)
                XCTAssertEqual(s.hrSamples, [[0, 70]], s.id)
            } else {
                XCTAssertEqual(s.rrMs, [], s.id)
                XCTAssertEqual(s.beatS, [], s.id)
                XCTAssertEqual(s.hrSamples, [], s.id)
                XCTAssertEqual(s.verdict, "following", s.id)  // the rest is kept
            }
        }
        XCTAssertEqual(records.trimmed(keepingRawFor: 0).filter { !$0.rrMs.isEmpty }.count, 0)
        XCTAssertEqual(records.trimmed(keepingRawFor: 100), records)
    }

    // MARK: Helpers

    func testHelpers() {
        // 1796580000000 ms = 1796580000 s = 2026-12-06T18:00:00Z (checked with Python datetime).
        XCTAssertEqual(SessionRecord.isoUTC(ms: 1_796_580_000_000), "2026-12-06T18:00:00Z")
        XCTAssertEqual(SessionRecord.isoUTC(ms: 1_796_580_000_999), "2026-12-06T18:00:00Z")
        XCTAssertEqual(SessionRecord.rateKey(6), "6")
        XCTAssertEqual(SessionRecord.rateKey(5.5), "5.5")

        // Finite values 6.5, 11.2, 12, 14: n 4, median (11.2 + 12) / 2 = 11.6, min 6.5, max 14.
        let summary = SnrSummary.summarize([14, 6.5, .nan, 11.2, 12])
        XCTAssertEqual(summary?.n, 4)
        XCTAssertEqual(summary?.median ?? 0, 11.6, accuracy: 1e-12)
        XCTAssertEqual(summary?.min, 6.5)
        XCTAssertEqual(summary?.max, 14)
        XCTAssertNil(SnrSummary.summarize([]))
        XCTAssertEqual(SnrSummary.summarize([9, 3, 5])?.median, 5)
    }

    // MARK: U-M11

    func testSessionID() {
        // 1796580000000 in base 36 is "mxc5cg00" (8 characters; checked with Python).
        let id = SessionID.make(kind: "breathe", nowMs: 1_796_580_000_000)
        XCTAssertEqual(id, "ek-breathe-mxc5cg00")
        XCTAssertNotNil(id.range(of: "^ek-breathe-[0-9a-z]{8}$", options: .regularExpression))

        // 1796580017004 -> "mxc5ct4c".
        XCTAssertEqual(SessionID.make(kind: "link", nowMs: 1_796_580_017_004), "ek-link-mxc5ct4c")
        // Tiny values are padded to 8: 35 -> "z".
        XCTAssertEqual(SessionID.make(kind: "sim", nowMs: 35), "ek-sim-0000000z")
        XCTAssertEqual(SessionID.replay(of: "ek-breathe-mxc5cg00", n: 1), "ek-replay-mxc5cg00-r1")
        XCTAssertEqual(SessionID.replay(of: "ek-sim-mxc5cg00", n: 2), "ek-replay-sim-mxc5cg00-r2")
        XCTAssertEqual(SessionID.savedSuffix("ek-rhythm-mxc5cg00"), "mxc5cg00")
    }
}
