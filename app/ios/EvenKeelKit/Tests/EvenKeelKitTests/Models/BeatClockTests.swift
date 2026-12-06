import XCTest
@testable import EvenKeelKit

/// TEST_PLAN 1.2, U-M1 to U-M6. Every expected value is worked out by hand in the comments.
final class BeatClockTests: XCTestCase {
    /// An arrival time in Unix ms (2026-12-06T18:00:17.004Z).
    private let a: Int64 = 1_796_580_017_004

    private func times(_ beats: [LiveBeat]) -> [Int64] { beats.map { $0.tMs } }

    private func assertStrictlyAscending(_ beats: [LiveBeat], file: StaticString = #filePath, line: UInt = #line) {
        for i in beats.indices.dropFirst() {
            XCTAssertGreaterThan(beats[i].tMs, beats[i - 1].tMs, "not strictly ascending at \(i)", file: file, line: line)
        }
    }

    // U-M1: raws are Unix ms 900 and 100 ms before arrival, ascending -> band mode, tMs equal the raws.
    func testBandMode() {
        var clock = BeatClock()
        let out = clock.stamp(batch: [(raw: a - 900, rrMs: 800), (raw: a - 100, rrMs: 800)], arrivalMs: a)
        XCTAssertEqual(clock.source, .band)
        XCTAssertEqual(times(out), [a - 900, a - 100])
        XCTAssertEqual(out.map { $0.rrMs }, [800, 800])
        XCTAssertEqual(out.map { $0.source }, [.band, .band])
    }

    // U-M2: the same instant in ns, microseconds, ms and s gives the same tMs.
    // Instant 1_796_580_016_000 ms (a whole second, so the seconds form is exact):
    //   ns = 1_796_580_016_000 * 1_000_000 = 1_796_580_016_000_000_000   (>= 1e17)
    //   us = 1_796_580_016_000 * 1_000     = 1_796_580_016_000_000       (1e14..<1e17)
    //   ms =                                  1_796_580_016_000           (1e11..<1e14)
    //   s  = 1_796_580_016_000 / 1_000     = 1_796_580_016               (1e8..<1e11)
    func testUnitGuess() {
        let instant: Int64 = 1_796_580_016_000
        let raws: [Int64] = [1_796_580_016_000_000_000, 1_796_580_016_000_000, 1_796_580_016_000, 1_796_580_016]
        let units = ["ns", "us", "ms", "s"]
        for (raw, unit) in zip(raws, units) {
            XCTAssertEqual(BeatClock.unixMs(fromRaw: raw), instant, unit)
            XCTAssertEqual(BeatClock.unitName(forRaw: raw), unit)
            var clock = BeatClock()
            let out = clock.stamp(batch: [(raw: raw, rrMs: 800)], arrivalMs: instant + 300)
            XCTAssertEqual(times(out), [instant], unit)
            XCTAssertEqual(clock.source, .band, unit)
        }
        XCTAssertNil(BeatClock.unixMs(fromRaw: 99_999_999))
        XCTAssertNil(BeatClock.unixMs(fromRaw: -5))
        XCTAssertEqual(BeatClock.unitName(forRaw: 3), "not a date")
    }

    // U-M3: raws 1, 2, 3 are not dates -> cumulative. No previous beat, so resync on arrival A:
    //   newest = A; the one before = A - 790; the first = A - 790 - 810 = A - 1600.
    func testCumulativeFirstBatch() {
        var clock = BeatClock()
        let out = clock.stamp(batch: [(raw: 1, rrMs: 800), (raw: 2, rrMs: 810), (raw: 3, rrMs: 790)], arrivalMs: a)
        XCTAssertEqual(clock.source, .cumulative)
        XCTAssertEqual(times(out), [a - 1600, a - 790, a])
        XCTAssertEqual(out.map { $0.source }, [.cumulative, .cumulative, .cumulative])
    }

    // U-M4: last beat at A; next rr 805 arrives at A + 700. Chain = A + 805; |805 - 700| = 105 <= 1500 -> chain.
    func testChain() {
        var clock = BeatClock()
        _ = clock.stamp(batch: [(raw: 1, rrMs: 800), (raw: 2, rrMs: 810), (raw: 3, rrMs: 790)], arrivalMs: a)
        let out = clock.stamp(batch: [(raw: 4, rrMs: 805)], arrivalMs: a + 700)
        XCTAssertEqual(times(out), [a + 805])
        XCTAssertEqual(clock.source, .cumulative)
    }

    // U-M5: after the chain above (last = A + 805), rr 800 arrives at A + 9000. Chain = A + 1605;
    // |1605 - 9000| = 7395 > 1500 -> resync: newest = arrival = A + 9000.
    // Then two beats rr 800, 810 at A + 20000: chain A + 10610 is 9390 off -> resync:
    //   newest = A + 20000, older = A + 20000 - 810 = A + 19190.
    func testResync() {
        var clock = BeatClock()
        _ = clock.stamp(batch: [(raw: 1, rrMs: 800), (raw: 2, rrMs: 810), (raw: 3, rrMs: 790)], arrivalMs: a)
        _ = clock.stamp(batch: [(raw: 4, rrMs: 805)], arrivalMs: a + 700)
        let out = clock.stamp(batch: [(raw: 5, rrMs: 800)], arrivalMs: a + 9000)
        XCTAssertEqual(times(out), [a + 9000])
        let two = clock.stamp(batch: [(raw: 6, rrMs: 800), (raw: 7, rrMs: 810)], arrivalMs: a + 20000)
        XCTAssertEqual(times(two), [a + 19190, a + 20000])
        assertStrictlyAscending(two)
    }

    // Resync that would go back past the last beat: last = A; rr 900, 900, 900 arrive at A + 1000.
    // Chain = A + 2700, 1700 off -> resync: A + 1000 - 1800 = A - 800, A + 100, A + 1000.
    // A - 800 is not greater than A -> A + 1. Result A + 1, A + 100, A + 1000.
    func testResyncNeverGoesBack() {
        var clock = BeatClock()
        _ = clock.stamp(batch: [(raw: 1, rrMs: 800)], arrivalMs: a)
        let out = clock.stamp(batch: [(raw: 2, rrMs: 900), (raw: 3, rrMs: 900), (raw: 4, rrMs: 900)], arrivalMs: a + 1000)
        XCTAssertEqual(times(out), [a + 1, a + 100, a + 1000])
        assertStrictlyAscending(out)
    }

    // U-M6: rr 50 and 6000 are dropped before stamping. Kept rr 800, 810 -> resync on A: A - 810, A.
    func testFilter() {
        var clock = BeatClock()
        let out = clock.stamp(batch: [(raw: 1, rrMs: 50), (raw: 2, rrMs: 800), (raw: 3, rrMs: 6000), (raw: 4, rrMs: 810)],
                              arrivalMs: a)
        XCTAssertEqual(out.map { $0.rrMs }, [800, 810])
        XCTAssertEqual(times(out), [a - 810, a])
        assertStrictlyAscending(out)

        // A batch with nothing in 100...5000 gives nothing and decides nothing.
        var fresh = BeatClock()
        let none = fresh.stamp(batch: [(raw: a, rrMs: 99), (raw: a, rrMs: 5001)], arrivalMs: a)
        XCTAssertEqual(none, [])
        XCTAssertNil(fresh.source)
        // The edges 100 and 5000 are kept.
        let edges = fresh.stamp(batch: [(raw: 1, rrMs: 100), (raw: 2, rrMs: 5000)], arrivalMs: a)
        XCTAssertEqual(edges.map { $0.rrMs }, [100, 5000])
    }

    // Rule 4: in band mode a value that is not greater than the last one switches to cumulative for good.
    // Band beats end at A - 100. Next raw A - 100 (not greater), rr 800, at A + 700:
    // chain = A - 100 + 800 = A + 700, 0 off -> A + 700, cumulative.
    func testBandSwitchesToCumulative() {
        var clock = BeatClock()
        _ = clock.stamp(batch: [(raw: a - 900, rrMs: 800), (raw: a - 100, rrMs: 800)], arrivalMs: a)
        let out = clock.stamp(batch: [(raw: a - 100, rrMs: 800)], arrivalMs: a + 700)
        XCTAssertEqual(clock.source, .cumulative)
        XCTAssertEqual(times(out), [a + 700])
        XCTAssertEqual(out.first?.source, .cumulative)
        // Good band times again do not switch back.
        let later = clock.stamp(batch: [(raw: a + 1500, rrMs: 800)], arrivalMs: a + 1500)
        XCTAssertEqual(clock.source, .cumulative)
        XCTAssertEqual(times(later), [a + 1500])   // chain A + 700 + 800 = A + 1500
        // reset() forgets the decision.
        clock.reset()
        XCTAssertNil(clock.source)
        XCTAssertNil(clock.lastMs)
    }

    // Band raws more than 5 s from the arrival -> cumulative on the first batch.
    // Raw A - 6000 is 6000 off (> 5000). Resync: A.
    func testFarBandTimesAreNotTrusted() {
        var clock = BeatClock()
        let out = clock.stamp(batch: [(raw: a - 6000, rrMs: 800)], arrivalMs: a)
        XCTAssertEqual(clock.source, .cumulative)
        XCTAssertEqual(times(out), [a])
    }
}
