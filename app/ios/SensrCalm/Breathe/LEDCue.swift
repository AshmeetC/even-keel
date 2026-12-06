#if canImport(EvenKeelKit)
import EvenKeelKit
#endif
import Foundation
import Observation

/// Optional band light cue for the Breathe pacer (SPEC 6.3, stretch S3). Off by default; switched on in
/// Settings > Breathe > "Band light as a cue" (UserDefaults "breathe.led").
///
/// At the start of each in-breath: blue light for 4 s. Nothing on the out-breath. A cue is skipped while the
/// previous call has not returned. The first failure turns the cue off for the rest of the session and leaves
/// one line of text for the screen.
///
/// No vibration here or anywhere in Breathe: the motor sits next to the optical sensor and a cue at the pacer
/// rate is exactly the frequency the check tests (SPEC 6.3). Never call hapticMotor from this file.
@Observable
final class LEDCue {
    static let shared = LEDCue()
    static let defaultsKey = "breathe.led"

    /// One line for the Breathe screen after the cue failed; nil while all is well.
    private(set) var statusText: String? = nil

    @ObservationIgnored private var inFlight = false
    @ObservationIgnored private var offForSession = false
    @ObservationIgnored private var lastCuedBreath = -1
    /// A light call that returns after its session ended must not touch the next session.
    @ObservationIgnored private var sessionGen = 0

    private init() {}

    /// The user's setting. Read fresh each time so a change in Settings applies to the next session.
    var isEnabled: Bool { UserDefaults.standard.bool(forKey: LEDCue.defaultsKey) }

    /// Call at t0 of each Breathe session.
    func beginSession() {
        sessionGen += 1
        inFlight = false
        offForSession = false
        statusText = nil
        lastCuedBreath = -1
    }

    /// Call when the session ends or is stopped.
    func endSession() {
        sessionGen += 1
        inFlight = false
        lastCuedBreath = -1
    }

    /// Called by the session's 250 ms tick with the pacer's phase. Fires once per in-breath, only near its start
    /// (within the first quarter of the in-breath, 1 s at 6 a minute) so a late tick never lights up mid-breath.
    @MainActor
    func update(phase: PacerClock.Phase) {
        guard phase.isInhale, phase.breathIndex >= 0, phase.breathIndex > lastCuedBreath else { return }
        lastCuedBreath = phase.breathIndex
        guard phase.progress < 0.25 else { return }
        fire()
    }

    @MainActor
    private func fire() {
        guard isEnabled, !offForSession, !inFlight else { return }
        inFlight = true
        let gen = sessionGen
        // A stale error from Settings > Test light must not read as this call's failure.
        BandMonitor.shared.lastLEDError = nil
        Task { @MainActor in
            // BandMonitor.led wraps `try await sensorBio.userLED(red:green:blue:blink:for:)` (signature as in
            // SDK_INTERFACE.md L1298-1299). VERIFY: SDK_INTERFACE.md L1298-1299 and RISKS R8: whether the band
            // accepts the command while a recording streams is not documented; test 5 calls before using it.
            let ok = await BandMonitor.shared.led(red: false, green: false, blue: true, blink: false, seconds: 4)
            guard gen == self.sessionGen else { return }
            self.inFlight = false
            // BandMonitor.led also answers false, without setting lastLEDError, when another light call
            // (Settings > Test light) is still in flight: that is a skip, not a failure.
            let failed = !ok && BandMonitor.shared.lastLEDError != nil
            if failed && !self.offForSession {
                self.offForSession = true
                self.statusText = "The band did not take the light command, so the light cue is off for this session."
            }
        }
    }
}
