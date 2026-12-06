import XCTest
@testable import EvenKeelKit

/// TEST_PLAN 1.2, U-M7. At 6 breaths a minute one breath is 60000 / 6 = 10000 ms; with inhale fraction 0.4
/// the in-breath is 4000 ms and the out-breath 6000 ms.
final class PacerClockTests: XCTestCase {
    private let t0: Int64 = 1_796_580_000_000
    private let eps = 1e-9

    func testCycle() {
        let clock = PacerClock(t0Ms: t0, bpm: 6, inhaleFraction: 0.4)
        XCTAssertEqual(clock.cycleMs, 10_000, accuracy: eps)
    }

    func testPhases() {
        let clock = PacerClock(t0Ms: t0, bpm: 6, inhaleFraction: 0.4)

        // t0 + 0: in-breath starts. progress 0, 4 s left, breath 0.
        let p0 = clock.phase(atMs: t0)
        XCTAssertTrue(p0.isInhale)
        XCTAssertEqual(p0.progress, 0, accuracy: eps)
        XCTAssertEqual(p0.secondsLeft, 4, accuracy: eps)
        XCTAssertEqual(p0.breathIndex, 0)

        // t0 + 2000: 2000 / 4000 = 0.5 of the in-breath, 2 s left.
        let p2 = clock.phase(atMs: t0 + 2000)
        XCTAssertTrue(p2.isInhale)
        XCTAssertEqual(p2.progress, 0.5, accuracy: eps)
        XCTAssertEqual(p2.secondsLeft, 2, accuracy: eps)

        // t0 + 4000: out-breath starts. progress 0, 6 s left.
        let p4 = clock.phase(atMs: t0 + 4000)
        XCTAssertFalse(p4.isInhale)
        XCTAssertEqual(p4.progress, 0, accuracy: eps)
        XCTAssertEqual(p4.secondsLeft, 6, accuracy: eps)
        XCTAssertEqual(p4.breathIndex, 0)

        // t0 + 7000: (7000 - 4000) / 6000 = 0.5 of the out-breath, 10000 - 7000 = 3000 ms = 3 s left.
        let p7 = clock.phase(atMs: t0 + 7000)
        XCTAssertFalse(p7.isInhale)
        XCTAssertEqual(p7.progress, 0.5, accuracy: eps)
        XCTAssertEqual(p7.secondsLeft, 3, accuracy: eps)

        // t0 + 10000: second breath, in-breath again.
        let p10 = clock.phase(atMs: t0 + 10_000)
        XCTAssertTrue(p10.isInhale)
        XCTAssertEqual(p10.progress, 0, accuracy: eps)
        XCTAssertEqual(p10.breathIndex, 1)

        // t0 + 179999: breath 17 (170000...179999), 9999 ms in -> out-breath, (9999 - 4000) / 6000.
        let pLast = clock.phase(atMs: t0 + 179_999)
        XCTAssertFalse(pLast.isInhale)
        XCTAssertEqual(pLast.breathIndex, 17)
        XCTAssertEqual(pLast.progress, 5999.0 / 6000.0, accuracy: eps)
    }

    func testBeforeT0() {
        let clock = PacerClock(t0Ms: t0, bpm: 6, inhaleFraction: 0.4)
        let p = clock.phase(atMs: t0 - 1500)
        XCTAssertFalse(p.isInhale)
        XCTAssertEqual(p.progress, 0, accuracy: eps)
        XCTAssertEqual(p.breathIndex, -1)
        XCTAssertEqual(p.secondsLeft, 1.5, accuracy: eps)   // seconds until t0
    }

    func testDefaultsAreSixAndPointFour() {
        let clock = PacerClock(t0Ms: t0)
        XCTAssertEqual(clock.bpm, 6, accuracy: eps)
        XCTAssertEqual(clock.inhaleFraction, 0.4, accuracy: eps)
    }

    func testZeroRateDoesNotTrap() {
        let clock = PacerClock(t0Ms: t0, bpm: 0, inhaleFraction: 0.4)
        XCTAssertEqual(clock.phase(atMs: t0 + 5000).breathIndex, -1)
    }
}
