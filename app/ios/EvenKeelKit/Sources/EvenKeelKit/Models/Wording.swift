import Foundation

/// Every user-facing claim sentence of the app, word for word from CONTRACTS section 8. This file is the only
/// place they are written; screens and the log read them from here and never edit them.
///
/// The band is a wellness device. Words that must never appear anywhere in the app's text are listed in
/// CONTRACTS 8 and checked by `WordingTests` (TEST_PLAN U-M10).
public enum Wording {

    // MARK: Breathe (CONTRACTS 8, breathe.*)

    public enum Breathe {
        /// breathe.following.title
        public static let followingTitle = "FOLLOWING"

        /// breathe.following.body; `nPass` = windows that passed (of 6).
        public static func followingBody(nPass: Int) -> String {
            "In \(nPass) of 6 half-minute windows your heartbeat timing rose and fell at the pacer's rate. 4 are needed."
        }

        /// breathe.notFollowing.title
        public static let notFollowingTitle = "NOT FOLLOWING"

        /// breathe.notFollowing.body; `nPass` = windows that passed (of 6).
        public static func notFollowingBody(nPass: Int) -> String {
            "In \(nPass) of 6 half-minute windows your heartbeat timing rose and fell at the pacer's rate. 4 are needed. This checks the rhythm, not how you feel."
        }

        /// breathe.noSignal.title
        public static let noSignalTitle = "NOT ENOUGH SIGNAL"

        /// breathe.noSignal.body; `nThin` = windows with too few beats (of 6).
        public static func noSignalBody(nThin: Int) -> String {
            "The band lost beats in \(nThin) of 6 windows. Rest your arm, keep the band snug and try again."
        }

        /// breathe.receipt
        public static let receipt = "Checked on one public ECG study: a 30-second window recognised breathing at the pacer rate in about 9 of 10 cases while flagging about 5% of people breathing freely or 1 a minute off. Never yet checked on this band. About 1 in 4 people whose heart rhythm naturally swings near 6 a minute pass without pacing."
    }

    // MARK: Rhythm check (CONTRACTS 8, rhythm.*)

    public enum Rhythm {
        /// rhythm.noCandidate.title
        public static let noCandidateTitle = "NOTHING FLAGGED"

        /// rhythm.noCandidate.body; `nScored` = readings that were scored.
        public static func noCandidateBody(nScored: Int) -> String {
            "None of \(nScored) readings crossed the line. A low score is not reassurance: this check has never been shown on a real case on this band."
        }

        /// rhythm.single.title
        public static let singleTitle = "ONE READING OVER THE LINE"

        /// rhythm.single.body; `nScored` = readings that were scored.
        public static func singleBody(nScored: Int) -> String {
            "1 of \(nScored) readings crossed the line. One reading alone is never treated as a flag. Sit still and run the check again."
        }

        /// rhythm.candidate.title
        public static let candidateTitle = "CANDIDATE EPISODE"

        /// rhythm.candidate.body; `nOver` readings over the line of `nScored` scored.
        public static func candidateBody(nOver: Int, nScored: Int) -> String {
            "\(nOver) of \(nScored) readings crossed the line. This flags a candidate irregular-rhythm episode worth a second look. It is not a diagnosis."
        }

        /// rhythm.noSignal.title
        public static let noSignalTitle = "NOT ENOUGH SIGNAL"

        /// rhythm.noSignal.body
        public static let noSignalBody = "Fewer than 3 of 4 readings had enough clean beats. Rest your arm and try again."

        /// rhythm.method
        public static let method = "No-fit score: how unpredictable each beat-to-beat change is (entropy, 0 to 2.48). The line at 2.26 is where 1 in 2000 readings from band wearers fell during development. It is brittle. The learned model runs on the laptop, on the band's synced readings."
    }

    // MARK: Everywhere

    /// footer.wellness
    public static let footerWellness = "Wellness feature. Not a medical device. Nothing here is medical advice."

    /// sim.chip
    public static let simChip = "SIMULATED"

    // MARK: Lookups

    /// The title for a verdict string as written in the session log (`SessionRecord.verdict`), or nil for an
    /// unknown one. Breathe: following, not_following, not_enough_signal. Rhythm: no_candidate, single_reading,
    /// candidate, not_enough_signal (both kinds use the same NOT ENOUGH SIGNAL title).
    public static func title(forVerdict verdict: String) -> String? {
        switch verdict {
        case "following": return Breathe.followingTitle
        case "not_following": return Breathe.notFollowingTitle
        case "not_enough_signal": return Breathe.noSignalTitle
        case "no_candidate": return Rhythm.noCandidateTitle
        case "single_reading": return Rhythm.singleTitle
        case "candidate": return Rhythm.candidateTitle
        default: return nil
        }
    }

    /// Every string in this file, with sample counts filled in. Used by the word check in the tests.
    public static var all: [String] {
        [
            Breathe.followingTitle,
            Breathe.followingBody(nPass: 5),
            Breathe.notFollowingTitle,
            Breathe.notFollowingBody(nPass: 2),
            Breathe.noSignalTitle,
            Breathe.noSignalBody(nThin: 3),
            Breathe.receipt,
            Rhythm.noCandidateTitle,
            Rhythm.noCandidateBody(nScored: 4),
            Rhythm.singleTitle,
            Rhythm.singleBody(nScored: 4),
            Rhythm.candidateTitle,
            Rhythm.candidateBody(nOver: 2, nScored: 4),
            Rhythm.noSignalTitle,
            Rhythm.noSignalBody,
            Rhythm.method,
            footerWellness,
            simChip,
        ]
    }
}
