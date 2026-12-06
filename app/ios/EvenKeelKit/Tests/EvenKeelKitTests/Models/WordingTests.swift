import XCTest
@testable import EvenKeelKit

/// TEST_PLAN 1.2, U-M10, and the "Never" list of CONTRACTS 8.
final class WordingTests: XCTestCase {

    /// The one sentence of CONTRACTS 8 (rhythm.candidate.body) that names what the check is not. It is the
    /// contract's text word for word, so the "diagnos" check below allows exactly this sentence and nothing else.
    private let allowedNegation = "It is not a diagnosis."

    func testNoForbiddenWords() {
        let forbidden = ["detect", "diagnos", "arrhythm", "normal", "healthy", "stress", "calm score", "all clear"]
        for text in Wording.all {
            let checked = text.replacingOccurrences(of: allowedNegation, with: "").lowercased()
            for word in forbidden {
                XCTAssertNil(checked.range(of: word), "\"\(word)\" in: \(text)")
            }
            // "AF" as a word, in any case.
            XCTAssertNil(text.range(of: "\\bAF\\b", options: [.regularExpression, .caseInsensitive]), "AF in: \(text)")
        }
    }

    func testTheNegationAppearsOnlyInTheCandidateBody() {
        let withIt = Wording.all.filter { $0.contains(allowedNegation) }
        XCTAssertEqual(withIt, [Wording.Rhythm.candidateBody(nOver: 2, nScored: 4)])
    }

    func testCountsAreFilledIn() {
        XCTAssertEqual(Wording.Breathe.followingBody(nPass: 5),
                       "In 5 of 6 half-minute windows your heartbeat timing rose and fell at the pacer's rate. 4 are needed.")
        XCTAssertEqual(Wording.Breathe.noSignalBody(nThin: 3),
                       "The band lost beats in 3 of 6 windows. Rest your arm, keep the band snug and try again.")
        XCTAssertEqual(Wording.Rhythm.candidateBody(nOver: 2, nScored: 4),
                       "2 of 4 readings crossed the line. This flags a candidate irregular-rhythm episode worth a second look. It is not a diagnosis.")
        XCTAssertEqual(Wording.Rhythm.singleBody(nScored: 3),
                       "1 of 3 readings crossed the line. One reading alone is never treated as a flag. Sit still and run the check again.")
        XCTAssertFalse(Wording.all.contains { $0.contains("%d") })
    }

    func testTitlesForLoggedVerdicts() {
        XCTAssertEqual(Wording.title(forVerdict: "following"), "FOLLOWING")
        XCTAssertEqual(Wording.title(forVerdict: "not_following"), "NOT FOLLOWING")
        XCTAssertEqual(Wording.title(forVerdict: "not_enough_signal"), "NOT ENOUGH SIGNAL")
        XCTAssertEqual(Wording.title(forVerdict: "no_candidate"), "NOTHING FLAGGED")
        XCTAssertEqual(Wording.title(forVerdict: "single_reading"), "ONE READING OVER THE LINE")
        XCTAssertEqual(Wording.title(forVerdict: "candidate"), "CANDIDATE EPISODE")
        XCTAssertNil(Wording.title(forVerdict: "something else"))
    }

    func testFixedLines() {
        XCTAssertEqual(Wording.footerWellness, "Wellness feature. Not a medical device. Nothing here is medical advice.")
        XCTAssertEqual(Wording.simChip, "SIMULATED")
    }
}
