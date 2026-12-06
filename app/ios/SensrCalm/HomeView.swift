import SwiftUI
import Combine
import SensorBioSDK
#if canImport(EvenKeelKit)
import EvenKeelKit
#endif

/// SPEC section 3 item 2. Title EVEN KEEL; band block (yellow, the live heart rate
/// as the hero numeral); Link block; problems with their actions; BREATHE,
/// RHYTHM CHECK, LOG; gear to Settings; the wellness line.
struct HomeView: View {
    /// nil only in the Simulator test door (`RootView.simulatorSkipsSignIn`, Debug builds).
    let session: SB_Session?

    @State private var band = BandMonitor.shared
    @State private var hub = BeatHub.shared
    @State private var recorder = RecordingController.shared
    @State private var link = LinkStore.shared
    @State private var notices = AppNotices.shared
    @State private var presentingBreathe = false
    @State private var presentingRhythm = false
    @State private var presentingPair = false

    /// Same sentence as `footer.wellness` in CONTRACTS 8 (kit Wording.swift).
    static let wellnessLine = "Wellness feature. Not a medical device. Nothing here is medical advice."

    var body: some View {
        NavigationStack {
            PosterScreen("Even Keel") {
                VStack(alignment: .leading, spacing: 22) {
                    bandBlock

                    if recorder.adoptedAtLaunch {
                        launchRecordingBlock
                    }

                    if let notice = notices.deviceNotice {
                        PosterBlock(tone: Theme.heatOrange) {
                            VStack(alignment: .leading, spacing: 10) {
                                Text(notice)
                                    .font(Theme.body)
                                    .fixedSize(horizontal: false, vertical: true)
                                Button("DISMISS") { notices.deviceNotice = nil }
                                    .buttonStyle(PosterButtonStyle(quiet: true))
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    }

                    linkBlock

                    // Simulated beats need no band (Simulator, P2 to P4): no pairing nags then.
                    if !hub.isSimulated {
                        IssueSections(issues: band.issues)
                    }

                    buttons

                    Text(HomeView.wellnessLine)
                        .font(Theme.mono(12))
                        .foregroundStyle(Theme.ink3)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink {
                        SettingsView(session: session)
                    } label: {
                        Image(systemName: "gearshape.fill")
                            .foregroundStyle(Theme.ink)
                            .accessibilityLabel("Settings")
                    }
                }
            }
        }
        .fullScreenCover(isPresented: $presentingBreathe) {
            BreatheView()
        }
        .fullScreenCover(isPresented: $presentingRhythm) {
            RhythmCheckView()
        }
        .sheet(isPresented: $presentingPair) {
            PairDeviceView()
        }
        // SDK L360: the server refused to link the band (serial-enforced subscription).
        .onReceive(sensorBio.deviceLinkFailed.receive(on: DispatchQueue.main)) { failure in
            notices.deviceNotice = "Sensor Bio refused to link this band to the account (\(String(describing: failure))). Check that the band's subscription belongs to this organization."
        }
    }

    // MARK: Band

    @ViewBuilder
    private var bandBlock: some View {
        if band.haveDevice, let device = band.pairedDevice {
            PosterBlock(tone: Theme.heatYellow) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(device.name)
                        .font(Theme.display(24))
                        .textCase(.uppercase)
                    Text(statusLine)
                        .font(Theme.body)
                    TimelineView(.periodic(from: .now, by: 1)) { _ in
                        heartRateHero
                    }
                    Text("Stream: \(recorder.state.word)")
                        .font(Theme.mono(13))
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            PosterBlock(tone: Theme.paperHi) {
                VStack(alignment: .leading, spacing: 12) {
                    Text("No band")
                        .font(Theme.display(40))
                        .textCase(.uppercase)
                    Text("Pair the Sensor Bio band to start.")
                        .font(Theme.body)
                    Button("PAIR BAND") { presentingPair = true }
                        .buttonStyle(PosterButtonStyle())
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    /// The live heart rate as the hero numeral when it is fresh (10 s).
    @ViewBuilder
    private var heartRateHero: some View {
        if let hr = band.freshHR {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("\(hr)")
                    .font(Theme.display(96))
                    .monospacedDigit()
                Text("BPM")
                    .font(Theme.display(24))
            }
        } else {
            VStack(alignment: .leading, spacing: 2) {
                Text("--")
                    .font(Theme.display(96))
                Text("The live heart rate shows while the stream runs.")
                    .font(Theme.mono(12))
            }
        }
    }

    private var statusLine: String {
        var parts: [String] = [band.connected ? "Connected" : "Not connected"]
        if let battery = band.battery { parts.append("\(battery)%") }
        if band.charging == true { parts.append("charging") }
        switch band.worn {
        case .some(true): parts.append("on wrist")
        case .some(false): parts.append("not on wrist")
        case .none: break
        }
        if !band.bluetoothAvailable { parts.append("Bluetooth off") }
        return parts.joined(separator: " · ")
    }

    // MARK: Recording found at launch

    /// SDK L1489-1494: a recording survives an app kill. RecordingController has
    /// adopted it as the stream; the wearer chooses to keep it or stop it.
    private var launchRecordingBlock: some View {
        PosterBlock(tone: Theme.heatOrange) {
            VStack(alignment: .leading, spacing: 10) {
                Text("Stream still running")
                    .font(Theme.display(22))
                    .textCase(.uppercase)
                Text("The band kept recording since the app last ran (\(band.runningRecordingLabel ?? "a recording")). Continue uses it for the stream; Stop discards it without saving.")
                    .font(Theme.body)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 12) {
                    Button("CONTINUE") { recorder.keepAdopted() }
                        .buttonStyle(PosterButtonStyle())
                    Button("STOP") { recorder.stop(upload: false) }
                        .buttonStyle(PosterButtonStyle(quiet: true))
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    // MARK: Link

    private var linkBlock: some View {
        NavigationLink {
            LinkView()
        } label: {
            PosterBlock(tone: Theme.paperHi) {
                HStack(alignment: .center, spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Laptop link")
                            .font(Theme.display(20))
                            .textCase(.uppercase)
                        Text(link.addressText.isEmpty ? "No laptop address yet" : link.addressText)
                            .font(Theme.mono(13))
                            .lineLimit(1)
                    }
                    Spacer(minLength: 8)
                    LinkBadge()
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .buttonStyle(.plain)
    }

    // MARK: Buttons

    private var buttons: some View {
        // Same rule as BreatheView.canBegin: simulated beats need no band.
        let blocked = !hub.isSimulated && !band.blockers.isEmpty
        return VStack(spacing: 14) {
            Button {
                presentingBreathe = true
            } label: {
                Text("BREATHE").frame(maxWidth: .infinity)
            }
            .buttonStyle(PosterButtonStyle())
            .disabled(blocked)

            Button {
                presentingRhythm = true
            } label: {
                Text("RHYTHM CHECK").frame(maxWidth: .infinity)
            }
            .buttonStyle(PosterButtonStyle())
            .disabled(blocked)

            NavigationLink {
                SessionLogView()
            } label: {
                Text("LOG").frame(maxWidth: .infinity)
            }
            .buttonStyle(PosterButtonStyle(quiet: true))
        }
    }
}
