import Foundation

/// The ported feature functions (CONTRACTS section 5). Source of truth: features/js/*.js, which match the Python
/// reference in features/python/sbfeatures to 6e-14. Wellness features: each one flags a candidate, none diagnoses.
///
/// Functions live in extensions, one file per source module: Pacer.swift (pacer.js), Breath.swift (breath.js),
/// Rhythm.swift (rhythm.js), Arousal.swift (arousal.js), Baseline.swift (baseline.js), Bursts.swift (bursts.js).
/// Helpers are internal: Num.swift (_num.js) and Sig.swift (_sig.js).
public enum SB {
    /// pacer.js THRESHOLD_5PCT_DEV: per window length in seconds, the score above which 5% of the dev negatives fall.
    public static let pacerThreshold5PctDev: [Int: Double] =
        [15: 0.32715010578445225, 20: 0.2678233254987359, 30: 0.18677590798103294, 45: 0.11108151527914456]
    /// rhythm.js THRESHOLD_1IN2000_DEV_BAND (brittle; flag only score > threshold, never on one reading alone).
    public static let rhythmThreshold1In2000DevBand: Double = 2.26353
    /// arousal.js THRESHOLD_5PCT_REST_DEV, bpm.
    public static let arousalThreshold5PctRestDev: [ArousalVariant: Double] = [.temporal: 15.212474, .freeform: 15.300573]
    /// bursts.js GAP_S.
    public static let burstGapS: Double = 30.0
    /// baseline.js SLEEP_SCORE_PER_HOUR = PARAMS.sleep_score.slope.
    public static let sleepScorePerHour: Double = 15.304816918952325
    /// baseline.js HOURS_CAP = PARAMS.cap.
    public static let hoursCap: Double = 7.0

    public enum ArousalVariant: String, Sendable {
        case temporal, freeform
    }

    /// pacer.js pacer_session result: {scores, passed, n_pass, following}.
    public struct PacerSession: Equatable, Sendable {
        public let scores: [Double]
        public let passed: [Bool]
        public let nPass: Int
        public let following: Bool

        public init(scores: [Double], passed: [Bool], nPass: Int, following: Bool) {
            self.scores = scores
            self.passed = passed
            self.nPass = nPass
            self.following = following
        }
    }

    /// One earlier night for personalBaseline (baseline.js: {resting_hr, resting_hrv, sleep_score, hours_asleep}).
    public struct Night: Equatable, Sendable {
        public var restingHr: Double?
        public var restingHrv: Double?
        public var sleepScore: Double?
        public var hoursAsleep: Double?

        public init(restingHr: Double? = nil, restingHrv: Double? = nil, sleepScore: Double? = nil, hoursAsleep: Double? = nil) {
            self.restingHr = restingHr
            self.restingHrv = restingHrv
            self.sleepScore = sleepScore
            self.hoursAsleep = hoursAsleep
        }
    }

    /// A value with its 80% range (baseline.js {value, lo80, hi80}).
    public struct Range80: Equatable, Sendable {
        public let value: Double
        public let lo80: Double
        public let hi80: Double

        public init(value: Double, lo80: Double, hi80: Double) {
            self.value = value
            self.lo80 = lo80
            self.hi80 = hi80
        }
    }

    /// baseline.js personal_baseline result: {resting_hr, resting_hrv, sleep_score}.
    public struct Baseline: Equatable, Sendable {
        public let restingHr: Range80
        public let restingHrv: Range80
        public let sleepScore: Range80

        public init(restingHr: Range80, restingHrv: Range80, sleepScore: Range80) {
            self.restingHr = restingHr
            self.restingHrv = restingHrv
            self.sleepScore = sleepScore
        }
    }

    /// bursts.js cut_bursts item: {t_start, t_end, rr_ms}. Times in the unit of the input times (seconds).
    public struct Burst: Equatable, Sendable {
        public let tStart: Double
        public let tEnd: Double
        public let rrMs: [Double]

        public init(tStart: Double, tEnd: Double, rrMs: [Double]) {
            self.tStart = tStart
            self.tEnd = tEnd
            self.rrMs = rrMs
        }
    }
}
