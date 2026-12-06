import SwiftUI
import SensorBioSDK

// Moved here from CalmView.swift (now excluded from the build) and restyled with
// the Theme components (SPEC section 9). Same names and initialisers as before, so
// Home, Breathe and Rhythm can all use them: IssueSections(issues:), LiveBanners(band:).

/// Pre-flight problems from BandMonitor.issues, blockers in red and warnings in
/// orange, with the actions the SDK allows. Not a List section any more: a stack
/// of colour blocks that sits in any PosterScreen.
struct IssueSections: View {
    let issues: [BandMonitor.Issue]
    @State private var presentingPair = false

    var body: some View {
        // The sheet hangs on the Group, not inside the `if`: pairing empties `issues` while the sheet is still up,
        // and a sheet attached inside the `if` would be torn down before its Done runs endPairing().
        Group {
            if !issues.isEmpty {
                VStack(alignment: .leading, spacing: 14) {
                    ForEach(issues) { issue in
                        PosterBlock(tone: issue.blocksStart ? Theme.heatRed : Theme.heatOrange) {
                            VStack(alignment: .leading, spacing: 10) {
                                Text(issue.blocksStart ? "Before you start" : "Check")
                                    .font(Theme.display(20))
                                    .textCase(.uppercase)
                                Text(issue.message)
                                    .font(Theme.body)
                                    .fixedSize(horizontal: false, vertical: true)
                                actions(for: issue)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }
                }
            }
        }
        .sheet(isPresented: $presentingPair) { PairDeviceView() }
    }

    @ViewBuilder
    private func actions(for issue: BandMonitor.Issue) -> some View {
        switch issue {
        case .noBand:
            Button("PAIR BAND") { presentingPair = true }
                .buttonStyle(PosterButtonStyle())
        case .recordingRunning:
            HStack(spacing: 12) {
                // Adopts the running recording as the stream (SPEC section 4).
                Button("CONTINUE") { RecordingController.shared.start() }
                    .buttonStyle(PosterButtonStyle())
                // cancelCurrentRecording(): instant, nothing submitted (SDK L1505, L1512).
                Button("STOP") { RecordingController.shared.stop(upload: false) }
                    .buttonStyle(PosterButtonStyle(quiet: true))
            }
        default:
            EmptyView()
        }
    }
}

/// Band problems that can appear mid-session (not worn, disconnected). A failed Settings > Test buzz is not shown
/// here: no session uses the motor (SPEC 6.3), and a stale buzz error must not sit on the Breathe screen.
struct LiveBanners: View {
    let band: BandMonitor

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if band.worn == false {
                banner("The band says it's off your wrist. Beats pause until it's back on.")
            }
            if !band.connected {
                banner("The band is disconnected. Live beats stop until it reconnects; keep the phone close.")
            }
        }
    }

    private func banner(_ text: String) -> some View {
        PosterBlock(tone: Theme.heatOrange) {
            Text(text)
                .font(Theme.body)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
