import SwiftUI
import Combine
import OSLog
import Observation
import SensorBioSDK

private let sdkLog = Logger(subsystem: "app.sensrcalm", category: "SDK")

// Entry point. Same shape as the SensorBioSDK v7.0.0 ExampleApp (SDKExampleApp.swift):
// set SB_SDK.environment in init, route SB_SDK.log to os.Logger, and let the root
// view switch between sign-in and the signed-in app on `sensorBio.$session`.
@main
struct SensrCalmApp: App {
    @State private var logSubscription: AnyCancellable? = SensrCalmApp.wireSDKLogging()

    init() {
        // Production by default: an SDK Key belongs to one environment, and the
        // team's band and dashboard are on production. The sign-in screen has a
        // Staging/Prod switch; a change takes full effect on the next launch
        // (same caveat as the example app).
        UserDefaults.standard.register(defaults: ["envIsDev": false])
        let isDev = UserDefaults.standard.bool(forKey: "envIsDev")
        SB_SDK.environment = isDev ? .staging : .production
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .preferredColorScheme(.light)   // SPEC section 9: the paper theme is light only
        }
    }

    /// Copied from the example app: SB_SDK.log is a Combine stream
    /// `(LogLevel, message, file, function, line)`; route it to os.Logger so
    /// Xcode's console shows the SDK's lifecycle.
    private static func wireSDKLogging() -> AnyCancellable {
        SB_SDK.log.sink { (level, message, file, function, line) in
            let basename = (file as NSString).lastPathComponent
            let composed = "[\(basename):\(line) \(function)] \(message)"
            switch level {
            case .verbose, .debug:
                sdkLog.debug("\(composed, privacy: .public)")
            case .info:
                sdkLog.info("\(composed, privacy: .public)")
            case .warning:
                sdkLog.warning("\(composed, privacy: .public)")
            case .error:
                sdkLog.error("\(composed, privacy: .public)")
            @unknown default:
                sdkLog.debug("\(composed, privacy: .public)")
            }
        }
    }
}

/// Messages that must survive a route change (for example "your session ended",
/// shown on the sign-in screen after the SDK has already cleared the session).
@Observable
final class AppNotices {
    static let shared = AppNotices()
    private init() {}

    /// Shown on the sign-in screen.
    var sessionNotice: String? = nil
    /// Shown on the home screen.
    var deviceNotice: String? = nil
}

struct RootView: View {
    @State private var session: SB_Session? = sensorBio.session
    @State private var authFlow = AuthFlow.shared
    @State private var notices = AppNotices.shared
    @AppStorage("envIsDev") private var envIsDev: Bool = false
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            // Same guard as the example: while a register attempt is resolving,
            // stay on the sign-in screen even if the SDK briefly publishes a session.
            if let session, !authFlow.isRegistering {
                HomeView(session: session)
            } else if RootView.simulatorSkipsSignIn {
                // Simulator test door (MAC_DAY "FIRST HOUR, BLIND"): no SDK key, no band; simulated beats only.
                HomeView(session: nil)
            } else {
                NavigationStack { SignInView() }
            }
        }
        .task { applySimulatorLaunchArguments() }
        .onReceive(sensorBio.$session.receive(on: DispatchQueue.main)) { session = $0 }
        // Launch and every foreground: the one session call a host makes (v7.0.0).
        .onChange(of: scenePhase, initial: true) { _, phase in
            guard phase == .active else { return }
            Task { @MainActor in
                let result = await sensorBio.hydrateSession()
                // A fresh install also answers .needsRegistration; only explain it
                // to someone who had signed in before on this phone.
                // Pattern match, not ==: SB_HydrateSessionResult's declaration (and so its Equatable) is not printed.
                if case .needsRegistration = result, RegisterFormState.hasSignedInBefore {
                    notices.sessionNotice = "Your Sensor Bio session has ended. Tap Sign in to continue. Your band stays paired and nothing recorded is lost."
                }
            }
        }
        // Mid-use session loss (§3.4.2). The SDK has already cleared `session`,
        // so the route flips to sign-in by itself; we only explain why.
        .onReceive(sensorBio.reauthenticationRequired.receive(on: DispatchQueue.main)) { _ in
            notices.sessionNotice = "Your Sensor Bio session has ended. Tap Sign in to continue. Your band stays paired and nothing recorded is lost."
        }
        // No active subscription (§3.4.1). The SDK's guidance: alert and sign out,
        // without gating the sign-out behind a dialog. Note signOut() also unpairs
        // the band, so it must be paired again after the subscription is fixed.
        .onReceive(sensorBio.subscriptionLost.receive(on: DispatchQueue.main)) { _ in
            notices.sessionNotice = "Sensor Bio reports that this account has no active subscription, so the app signed you out. The band is idle until the subscription is active again; then sign in and pair the band again."
            Task { @MainActor in
                try? await sensorBio.signOut()
            }
        }
        .onChange(of: envIsDev) { _, newValue in
            SB_SDK.environment = newValue ? .staging : .production
        }
    }

    /// True only in a Debug build running in the iOS Simulator that was launched with `-EKSkipSignIn YES`
    /// (`xcrun simctl launch booted <bundle id> -EKSkipSignIn YES`). Never true on a phone or in Release.
    static let simulatorSkipsSignIn: Bool = {
        #if DEBUG && targetEnvironment(simulator)
        return ProcessInfo.processInfo.arguments.contains("-EKSkipSignIn")
        #else
        return false
        #endif
    }()

    /// Debug builds only: `-EKToken <t> -EKAddress <a> -EKSimBeats <mode>` set the Link token, then the address,
    /// then simulated beats, in that order (token first, so no push goes out without it). Nothing in Release.
    private func applySimulatorLaunchArguments() {
        #if DEBUG
        SimulatorLaunchArguments.applyOnce()
        #endif
    }
}
