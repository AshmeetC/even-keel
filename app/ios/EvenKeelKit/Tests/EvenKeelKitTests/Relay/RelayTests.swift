import XCTest
@testable import EvenKeelKit

/// TEST_PLAN 1.3, U-R1 to U-R11: the relay wire format and the sending rules of CONTRACTS 1.3.
final class RelayTests: XCTestCase {

    private func beat(_ tMs: Int64, _ rrMs: Int) -> LiveBeat {
        LiveBeat(tMs: tMs, rrMs: rrMs, source: .cumulative)
    }

    private func text(_ push: RelayPush) throws -> String {
        String(decoding: try push.jsonData(), as: UTF8.self)
    }

    private func object(_ push: RelayPush) throws -> [String: Any] {
        let any = try JSONSerialization.jsonObject(with: try push.jsonData(), options: [])
        return try XCTUnwrap(any as? [String: Any])
    }

    /// Acknowledges the head and returns it.
    @discardableResult
    private func ackHead(_ b: inout RelayBatcher, nowMs: Int64 = 2_000) throws -> RelayPush {
        let head = try XCTUnwrap(b.head())
        b.acked(seq: head.seq, session: head.session, sentAtMs: nowMs - 20, nowMs: nowMs, serverMs: nowMs - 5)
        return head
    }

    // U-R1
    func testExplicitNullsAndNoPPGKey() throws {
        let push = RelayPush(session: "ek-link-00000001", seq: 1, t_ms: 1_796_580_017_004, beats: [])
        let json = try text(push)
        for key in ["hr", "snr", "worn", "pacer_bpm", "event"] {
            XCTAssertTrue(json.contains("\"\(key)\":null"), "\(key) must be an explicit null in \(json)")
        }
        XCTAssertFalse(json.contains("\"ppg\""), "ppg must be absent when nil: \(json)")
        let dict = try object(push)
        for key in ["hr", "snr", "worn", "pacer_bpm", "event"] {
            XCTAssertTrue(dict[key] is NSNull, "\(key) should decode as NSNull")
        }
        XCTAssertNil(dict["ppg"])
        XCTAssertFalse(json.contains("\n"), "no pretty printing")
    }

    func testValuesAndPPGWhenPresent() throws {
        let ppg = RelayPPG(t0_ms: 1_796_580_016_000, hz: 50, green: [1.5, 2.0])
        let push = RelayPush(session: "s", seq: 3, t_ms: 1_796_580_017_004, beats: [],
                             hr: 72, snr: 11.4, worn: true, pacer_bpm: 6, event: "start", ppg: ppg)
        let dict = try object(push)
        XCTAssertEqual((dict["hr"] as? NSNumber)?.doubleValue, 72)
        XCTAssertEqual((dict["snr"] as? NSNumber)?.doubleValue, 11.4)
        XCTAssertEqual(dict["worn"] as? Bool, true)
        XCTAssertEqual((dict["pacer_bpm"] as? NSNumber)?.doubleValue, 6)
        XCTAssertEqual(dict["event"] as? String, "start")
        let p = try XCTUnwrap(dict["ppg"] as? [String: Any])
        XCTAssertEqual((p["hz"] as? NSNumber)?.intValue, 50)
        XCTAssertEqual((p["green"] as? [NSNumber])?.count, 2)
    }

    func testNonFiniteVitalsBecomeNull() throws {
        let push = RelayPush(session: "s", seq: 1, t_ms: 5, beats: [], hr: .nan, snr: .infinity)
        let json = try text(push)
        XCTAssertTrue(json.contains("\"hr\":null"))
        XCTAssertTrue(json.contains("\"snr\":null"))
    }

    // U-R2
    func testIntegersHaveNoDecimalPoint() throws {
        let push = RelayPush(session: "ek-breathe-mf3k2p9a", seq: 17, t_ms: 1_796_580_017_004,
                             beats: [RelayBeat(t_ms: 1_796_580_016_120, rr_ms: 842)])
        let json = try text(push)
        XCTAssertTrue(json.contains("\"rr_ms\":842"), json)
        XCTAssertTrue(json.contains("\"seq\":17"), json)
        XCTAssertTrue(json.contains("\"t_ms\":1796580017004"), json)
        XCTAssertTrue(json.contains("\"t_ms\":1796580016120"), json)
        XCTAssertFalse(json.contains("842.0"), json)
        XCTAssertFalse(json.contains("17.0"), json)
        XCTAssertFalse(json.contains("1796580017004.0"), json)
        XCTAssertFalse(json.contains("e+"), json)
        XCTAssertFalse(json.contains("E+"), json)
    }

    // U-R3
    func testSealAndSeq() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: nil)
        b.add(beat(1_000, 800)); b.add(beat(1_800, 800)); b.add(beat(2_600, 800))
        b.seal(nowMs: 3_000)
        b.add(beat(3_400, 800)); b.add(beat(4_200, 800))
        b.seal(nowMs: 4_500)
        XCTAssertEqual(b.stats.queued, 2)

        let first = try ackHead(&b)
        XCTAssertEqual(first.seq, 1)
        XCTAssertEqual(first.event, "start")
        XCTAssertEqual(first.beats.count, 3)
        XCTAssertEqual(first.t_ms, 3_000)

        let second = try ackHead(&b)
        XCTAssertEqual(second.seq, 2)
        XCTAssertNil(second.event)
        XCTAssertEqual(second.beats.count, 2)
        XCTAssertEqual(second.beats.map { $0.t_ms }, [3_400, 4_200])
        XCTAssertNil(b.head())
    }

    // U-R4
    func testHeartbeatOnlyWhenQueueEmpty() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: nil)
        b.seal(nowMs: 1_000)
        XCTAssertEqual(b.stats.queued, 1)
        let hb = try XCTUnwrap(b.head())
        XCTAssertTrue(hb.beats.isEmpty)
        XCTAssertEqual(hb.event, "start")

        b.seal(nowMs: 2_000)                    // queue not empty, nothing pending: no second heartbeat
        XCTAssertEqual(b.stats.queued, 1)

        try ackHead(&b)
        b.seal(nowMs: 3_000)                    // queue empty again: one heartbeat
        XCTAssertEqual(b.stats.queued, 1)
        XCTAssertEqual(b.head()?.seq, 2)
        XCTAssertNil(b.head()?.event)
    }

    func testNoSessionSealsNothing() {
        var b = RelayBatcher()
        b.add(beat(1_000, 800))
        b.seal(nowMs: 2_000)
        XCTAssertNil(b.head())
        XCTAssertEqual(b.stats.queued, 0)
    }

    // U-R5
    func testExactRetry() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: 6)
        b.setVitals(hr: 70, snr: 10.5, worn: true)
        b.add(beat(1_000, 900))
        b.seal(nowMs: 1_500)
        let one = try XCTUnwrap(b.head())
        b.failed(seq: one.seq, session: one.session, refused: false)
        b.add(beat(1_900, 900))
        b.seal(nowMs: 2_500)                    // new beats seal behind the failed head
        let two = try XCTUnwrap(b.head())
        XCTAssertEqual(one, two)
        XCTAssertEqual(try one.jsonData(), try two.jsonData())
        XCTAssertEqual(b.stats.queued, 2)
        XCTAssertEqual(b.stats.consecutiveFailures, 1)
    }

    // U-R6
    func testAck() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: nil)
        b.add(beat(1_000, 800)); b.add(beat(1_800, 800))
        b.seal(nowMs: 2_000)
        b.add(beat(2_600, 800))
        b.seal(nowMs: 3_000)

        b.acked(seq: 2, session: "A", sentAtMs: 3_000, nowMs: 3_050, serverMs: 3_030)   // not the head
        b.acked(seq: 1, session: "B", sentAtMs: 3_000, nowMs: 3_050, serverMs: 3_030)   // wrong session
        XCTAssertEqual(b.stats.queued, 2)
        XCTAssertEqual(b.stats.pushesAcked, 0)
        XCTAssertNil(b.stats.lastAckMs)

        b.acked(seq: 1, session: "A", sentAtMs: 3_000, nowMs: 3_040, serverMs: 3_100)
        XCTAssertEqual(b.stats.queued, 1)
        XCTAssertEqual(b.stats.pushesAcked, 1)
        XCTAssertEqual(b.stats.beatsAcked, 2)
        XCTAssertEqual(b.stats.lastAckMs, 3_040)
        XCTAssertEqual(b.stats.lastRttMs, 40)
        XCTAssertEqual(b.stats.clockOffsetMs, 3_100 - (3_000 + 20))
        XCTAssertEqual(b.head()?.seq, 2)

        b.acked(seq: 1, session: "A", sentAtMs: 3_000, nowMs: 3_060, serverMs: nil)     // stale
        XCTAssertEqual(b.stats.pushesAcked, 1)
        XCTAssertEqual(b.head()?.seq, 2)
    }

    // U-R7
    func testFiveRefusalsDrop() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: nil)
        b.seal(nowMs: 1_000)
        let head = try XCTUnwrap(b.head())
        for _ in 0..<4 {
            b.failed(seq: head.seq, session: head.session, refused: true)
        }
        XCTAssertEqual(b.head(), head)
        XCTAssertEqual(b.stats.dropped, 0)
        b.failed(seq: head.seq, session: head.session, refused: true)
        XCTAssertNil(b.head())
        XCTAssertEqual(b.stats.dropped, 1)
        XCTAssertEqual(b.stats.queued, 0)
    }

    func testNetworkFailuresNeverDrop() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: nil)
        b.seal(nowMs: 1_000)
        let head = try XCTUnwrap(b.head())
        for _ in 0..<20 {
            b.failed(seq: head.seq, session: head.session, refused: false)
        }
        XCTAssertEqual(b.head(), head)
        XCTAssertEqual(b.stats.dropped, 0)
        XCTAssertEqual(b.stats.consecutiveFailures, 20)
    }

    // U-R8
    func testSessionSwitchKeepsOrder() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: nil)
        b.add(beat(1_000, 800))
        b.startSession("B", pacerBpm: 6)
        b.add(beat(2_000, 800))
        b.seal(nowMs: 2_500)

        let a1 = try ackHead(&b)
        XCTAssertEqual(a1.session, "A"); XCTAssertEqual(a1.seq, 1); XCTAssertEqual(a1.event, "start")
        XCTAssertEqual(a1.beats.count, 1)
        let a2 = try ackHead(&b)
        XCTAssertEqual(a2.session, "A"); XCTAssertEqual(a2.seq, 2); XCTAssertEqual(a2.event, "stop")
        XCTAssertTrue(a2.beats.isEmpty)
        let b1 = try ackHead(&b)
        XCTAssertEqual(b1.session, "B"); XCTAssertEqual(b1.seq, 1); XCTAssertEqual(b1.event, "start")
        XCTAssertEqual(b1.pacer_bpm, 6)
        XCTAssertEqual(b1.beats.map { $0.t_ms }, [2_000])
        XCTAssertNil(b.head())
    }

    func testEndSessionCarriesPendingBeatsWithStop() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: nil)
        b.seal(nowMs: 1_000)                   // seq 1, start, empty
        b.add(beat(1_500, 800))
        b.endSession(nowMs: 1_700)
        XCTAssertNil(b.session)
        try ackHead(&b)
        let last = try ackHead(&b)
        XCTAssertEqual(last.seq, 2)
        XCTAssertEqual(last.event, "stop")
        XCTAssertEqual(last.beats.count, 1)
        XCTAssertEqual(last.t_ms, 1_700)
        b.add(beat(2_000, 800))                 // no session: ignored
        b.seal(nowMs: 3_000)
        XCTAssertNil(b.head())
    }

    // U-R9
    func testBeatCapPerPush() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: nil)
        for i in 0..<130 {
            b.add(beat(Int64(1_000 + i * 800), 800))
        }
        b.seal(nowMs: 200_000)
        XCTAssertEqual(b.stats.queued, 2)
        let one = try ackHead(&b)
        let two = try ackHead(&b)
        XCTAssertEqual(one.beats.count, 120)
        XCTAssertEqual(two.beats.count, 10)
        XCTAssertEqual(one.event, "start")
        XCTAssertNil(two.event)
        XCTAssertEqual(two.seq, 2)
        XCTAssertLessThan(try XCTUnwrap(one.beats.last).t_ms, try XCTUnwrap(two.beats.first).t_ms)
    }

    func testQueueCapEvictsOldest() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: nil)
        for i in 0..<901 {
            b.add(beat(Int64(1_000 + i * 1_000), 800))
            b.seal(nowMs: Int64(1_500 + i * 1_000))
        }
        XCTAssertEqual(b.stats.queued, 900)
        XCTAssertEqual(b.stats.dropped, 1)
        XCTAssertEqual(b.head()?.seq, 2)
    }

    func testBeatFilter() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: nil)
        b.add(beat(1_000, 99))       // too short
        b.add(beat(1_100, 5_001))    // too long
        b.add(beat(2_000, 100))
        b.add(beat(2_000, 800))      // same time: not later
        b.add(beat(1_900, 800))      // earlier
        b.add(beat(7_000, 5_000))
        b.seal(nowMs: 8_000)
        XCTAssertEqual(b.head()?.beats, [RelayBeat(t_ms: 2_000, rr_ms: 100), RelayBeat(t_ms: 7_000, rr_ms: 5_000)])
    }

    func testPPGOnNextPayloadOnly() throws {
        var b = RelayBatcher()
        b.startSession("A", pacerBpm: nil)
        b.setPPG(RelayPPG(t0_ms: 900, hz: 50, green: [1, 2, 3]))
        b.add(beat(1_000, 800))
        b.seal(nowMs: 1_500)
        b.add(beat(1_800, 800))
        b.seal(nowMs: 2_500)
        XCTAssertNotNil(try ackHead(&b).ppg)
        XCTAssertNil(try ackHead(&b).ppg)
        b.setPPG(RelayPPG(t0_ms: 900, hz: 50, green: [1, .nan]))
        b.add(beat(2_600, 800))
        b.seal(nowMs: 3_500)
        XCTAssertNil(try ackHead(&b).ppg)
    }

    // U-R10
    func testAddressNormalize() {
        XCTAssertEqual(RelayAddress.normalize("172.20.10.2")?.absoluteString, "http://172.20.10.2:8770")
        XCTAssertEqual(RelayAddress.normalize(" http://172.20.10.2:8770/ ")?.absoluteString, "http://172.20.10.2:8770")
        XCTAssertEqual(RelayAddress.normalize("laptop.local:9000/x")?.absoluteString, "http://laptop.local:9000")
        XCTAssertEqual(RelayAddress.normalize("https://laptop.local")?.absoluteString, "https://laptop.local:8770")
        XCTAssertEqual(RelayAddress.normalize("HTTP://192.168.137.1:8770/api/live/push?x=1")?.absoluteString,
                       "http://192.168.137.1:8770")
        XCTAssertNil(RelayAddress.normalize(""))
        XCTAssertNil(RelayAddress.normalize("   "))
        XCTAssertNil(RelayAddress.normalize("ftp://172.20.10.2"))
    }

    // U-R11
    func testReplyParse() {
        XCTAssertEqual(RelayReply.parse(Data(#"{"ok":true,"server_ms":5}"#.utf8)),
                       RelayReply(ok: true, serverMs: 5, error: nil))
        XCTAssertEqual(RelayReply.parse(Data(#"{"ok":false,"error":"x"}"#.utf8)),
                       RelayReply(ok: false, serverMs: nil, error: "x"))
        XCTAssertNil(RelayReply.parse(Data("<html>".utf8)))
        XCTAssertNil(RelayReply.parse(Data(#"{"server_ms":5}"#.utf8)))
        XCTAssertNil(RelayReply.parse(Data("[1,2]".utf8)))
        XCTAssertNil(RelayReply.parse(Data()))
    }
}
