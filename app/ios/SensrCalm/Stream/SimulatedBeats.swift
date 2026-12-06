#if DEBUG
import Foundation
import Observation

/// CONTRACTS 7: simulated beats for the Simulator and for testing without a band.
/// Debug builds only; in memory only; `off` at every launch (RISKS R19).
enum SimMode: String, CaseIterable {
    case off, paced6, free, dropouts, steady, irregular

    var title: String {
        switch self {
        case .off: return "Off"
        case .paced6: return "Paced 6 a minute"
        case .free: return "Free breathing"
        case .dropouts: return "Paced with dropouts"
        case .steady: return "Steady"
        case .irregular: return "Irregular"
        }
    }
}

/// Feeds one beat at a time into BeatHub (through the same 60 ms batching and
/// BeatClock as band beats, with the beat's phone time as its raw stamp) and sets
/// `BeatHub.shared.isSimulated` while on, which shows the SIMULATED chip and makes
/// the relay use session kind `sim`.
///
/// - paced6: 60 bpm with a 60 ms swing at 0.1 Hz
/// - free: 72 bpm with a 25 ms swing at 0.25 Hz
/// - dropouts: paced6 with no beats in seconds 30...120 of every 180
/// - steady: 65 bpm with 15 ms noise
/// - irregular: intervals uniform in 450...1100 ms
@Observable
final class SimulatedBeats {
    static let shared = SimulatedBeats()

    private var storedMode: SimMode = .off
    var mode: SimMode {
        get { storedMode }
        set {
            guard newValue != storedMode else { return }
            storedMode = newValue
            restart()
        }
    }
    var beatsSent: Int = 0

    @ObservationIgnored private var loop: Task<Void, Never>? = nil
    @ObservationIgnored private var generation = 0

    private init() {}

    private func restart() {
        loop?.cancel()
        loop = nil
        generation += 1
        guard storedMode != .off else {
            BeatHub.shared.setSimulated(false)
            return
        }
        BeatHub.shared.setSimulated(true)
        let chosen = storedMode
        let gen = generation
        loop = Task { @MainActor [weak self] in
            await self?.run(mode: chosen, generation: gen)
        }
    }

    @MainActor
    private func run(mode: SimMode, generation gen: Int) async {
        let startMs = BeatHub.unixMs()
        var beatMs = startMs
        while !Task.isCancelled && gen == generation {
            let elapsedS = Double(beatMs - startMs) / 1000.0
            let rr = SimulatedBeats.interval(mode: mode, atSeconds: elapsedS)
            beatMs += Int64(rr)
            let waitMs = beatMs - BeatHub.unixMs()
            if waitMs > 0 {
                try? await Task.sleep(nanoseconds: UInt64(waitMs) * 1_000_000)
            }
            if Task.isCancelled || gen != generation { return }
            if mode == .dropouts {
                let phase = (Double(beatMs - startMs) / 1000.0).truncatingRemainder(dividingBy: 180)
                if phase >= 30 && phase < 120 { continue }
            }
            BeatHub.shared.ingestSimulated(raw: beatMs, rrMs: rr)
            beatsSent += 1
        }
    }

    /// The interval (ms) of the beat at `t` seconds after the simulation started.
    static func interval(mode: SimMode, atSeconds t: Double) -> Int {
        let value: Double
        switch mode {
        case .off:
            value = 1000
        case .paced6, .dropouts:
            value = 1000 + 60 * sin(2 * Double.pi * 0.1 * t)
        case .free:
            value = 60000.0 / 72.0 + 25 * sin(2 * Double.pi * 0.25 * t)
        case .steady:
            value = 60000.0 / 65.0 + 15 * gaussian()
        case .irregular:
            value = Double(Int.random(in: 450...1100))
        }
        return min(5000, max(100, Int(value.rounded())))
    }

    /// Gaussian sample, mean 0, standard deviation 1 (Box-Muller).
    private static func gaussian() -> Double {
        let u1 = Double.random(in: Double.ulpOfOne..<1)
        let u2 = Double.random(in: 0..<1)
        return (-2 * log(u1)).squareRoot() * cos(2 * Double.pi * u2)
    }
}

/// Debug builds only. Lets an agent drive Link from the command line, with no taps:
///     xcrun simctl launch booted io.hackathon.team18.sensrcalm \
///         -EKSkipSignIn YES -EKToken demo -EKAddress 127.0.0.1 -EKSimBeats paced6
/// Every flag takes a value (UserDefaults reads launch arguments as `-key value` pairs). Applied once per launch,
/// token first, then address, then beats, so the first push already carries the token. A flag left out changes
/// nothing. The token still goes to the Keychain (LinkTokenStore), as when typed.
enum SimulatorLaunchArguments {
    private static var applied = false

    static func applyOnce() {
        guard !applied else { return }
        applied = true
        let defaults = UserDefaults.standard
        if let token = defaults.string(forKey: "EKToken") {
            LinkTokenStore.save(token)
        }
        if let address = defaults.string(forKey: "EKAddress") {
            LinkStore.shared.addressText = address
        }
        if let name = defaults.string(forKey: "EKSimBeats"), let mode = SimMode(rawValue: name) {
            SimulatedBeats.shared.mode = mode
        }
    }
}
#endif
