import SwiftUI
import UIKit
import SensorBioSDK

/// SPEC section 3 item 7. Laptop, stream source, Breathe light cue, experimental
/// switches (only when compiled in), band (pair, unpair, test light, test buzz),
/// account (user, server, SDK version, forget key, sign out), Signal, and in debug
/// builds the simulated-beats picker.
struct SettingsView: View {
    /// nil only in the Simulator test door (`RootView.simulatorSkipsSignIn`, Debug builds).
    let session: SB_Session?

    @State private var band = BandMonitor.shared
    @State private var recorder = RecordingController.shared
    @State private var link = LinkStore.shared
    #if DEBUG
    @State private var sim = SimulatedBeats.shared
    #endif
    @AppStorage("envIsDev") private var envIsDev: Bool = false
    /// SPEC 6.3: band light as a breathing cue, off by default.
    @AppStorage("breathe.led") private var breatheLED: Bool = false
    #if EK_STRETCH
    @AppStorage("stretch.twoSensor") private var twoSensorOn: Bool = false
    @AppStorage("stretch.perfusion") private var perfusionOn: Bool = false
    #endif

    @State private var presentingPair = false
    @State private var isSigningOut = false
    @State private var signOutError: String? = nil
    @State private var bandMessage: String? = nil
    @State private var keyForgotten = false

    var body: some View {
        PosterScreen("Settings") {
            VStack(alignment: .leading, spacing: 26) {
                laptopSection
                streamSection
                breatheSection
                #if EK_STRETCH
                experimentalSection
                #endif
                bandSection
                signalSection
                accountSection
                #if DEBUG
                simulatedSection
                #endif
            }
        }
        .sheet(isPresented: $presentingPair) { PairDeviceView() }
    }

    // MARK: Sections

    private var laptopSection: some View {
        SettingsGroup("Laptop") {
            NavigationLink {
                LinkView()
            } label: {
                SettingsRow("Laptop address", link.addressText.isEmpty ? "not set" : link.addressText)
            }
            .buttonStyle(.plain)
        }
    }

    private var streamSection: some View {
        SettingsGroup("Stream source") {
            Picker("Stream source", selection: Binding(
                get: { recorder.source },
                set: { recorder.source = $0 }
            )) {
                ForEach(StreamSource.allCases, id: \.self) { source in
                    Text(source.title).tag(source)
                }
            }
            .pickerStyle(.segmented)
            .disabled(recorder.isOn || recorder.state == .stopping)
            Text(recorder.source.detail)
                .font(Theme.body)
                .fixedSize(horizontal: false, vertical: true)
            Text(recorder.isOn ? "The stream is on. A new source takes effect after STOP and START." : "Takes effect at the next START.")
                .font(Theme.mono(12))
                .foregroundStyle(Theme.ink3)
            if recorder.source == .coherence && !band.coherenceAvailable {
                Text("Coherence is not switched on for this organization. The recording still runs; only the coherence upload is skipped.")
                    .font(Theme.mono(12))
                    .foregroundStyle(Theme.ink3)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var breatheSection: some View {
        SettingsGroup("Breathe") {
            Toggle(isOn: $breatheLED) {
                Text("Band light as a cue").font(Theme.body)
            }
            .tint(Theme.heatBlue)
            Text("Off by default. The band's blue light comes on at each in-breath. Never a vibration during a session.")
                .font(Theme.mono(12))
                .foregroundStyle(Theme.ink3)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    #if EK_STRETCH
    private var experimentalSection: some View {
        SettingsGroup("Experimental") {
            Toggle(isOn: $twoSensorOn) { Text("Two-sensor check").font(Theme.body) }
                .tint(Theme.heatBlue)
            Toggle(isOn: $perfusionOn) { Text("Perfusion view").font(Theme.body) }
                .tint(Theme.heatBlue)
        }
    }
    #endif

    private var bandSection: some View {
        SettingsGroup("Band") {
            if let device = band.pairedDevice, band.haveDevice {
                SettingsRow("Band", device.name)
                SettingsRow("Type", device.type.name)
                SettingsRow("Connected", band.connected ? "Yes" : "No")
                SettingsRow("Battery", band.battery.map { "\($0)%" } ?? "-")
                SettingsRow("Charging", band.charging.map { $0 ? "Yes" : "No" } ?? "Unknown")
                SettingsRow("On wrist", band.worn.map { $0 ? "Yes" : "No" } ?? "Unknown")
                HStack(spacing: 12) {
                    Button("TEST LIGHT") {
                        Task { @MainActor in
                            let ok = await band.led(red: false, green: false, blue: true, blink: false, seconds: 2)
                            bandMessage = ok
                                ? "Sent. Did the band light up blue?"
                                : (band.lastLEDError ?? "Not sent: the previous light command has not returned yet.")
                        }
                    }
                    .buttonStyle(PosterButtonStyle(quiet: true))
                    Button("TEST BUZZ") {
                        Task { @MainActor in
                            let ok = await band.buzz(pulse: false, intensity: 60, seconds: 1)
                            bandMessage = ok
                                ? "Sent. Did the band buzz?"
                                : (band.lastHapticError ?? "Not sent: the previous buzz has not returned yet.")
                        }
                    }
                    .buttonStyle(PosterButtonStyle(quiet: true))
                }
                if let bandMessage {
                    Text(bandMessage)
                        .font(Theme.mono(12))
                        .foregroundStyle(Theme.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Button("UNPAIR BAND") {
                    sensorBio.removeDeviceFromPairedDevices(device.macAddress)
                }
                .buttonStyle(PosterButtonStyle(quiet: true))
            } else {
                Button("PAIR BAND") { presentingPair = true }
                    .buttonStyle(PosterButtonStyle())
            }
        }
    }

    private var signalSection: some View {
        SettingsGroup("Signal") {
            NavigationLink {
                SignalView()
            } label: {
                SettingsRow("Live streams readout", "OPEN")
            }
            .buttonStyle(.plain)
        }
    }

    private var accountSection: some View {
        SettingsGroup("Account") {
            SettingsRow("Signed in as", session?.username ?? "Not signed in (Simulator test)")
            SettingsRow("Server", envIsDev ? "Staging" : "Production")
            SettingsRow("SDK", SB_SDK.version)
            SettingsRow("Coherence for org", band.coherenceAvailable ? "Yes" : "No")
            if KeychainStore.hasSDKKey && !keyForgotten {
                Button("FORGET THE SAVED SDK KEY") {
                    KeychainStore.deleteSDKKey()
                    keyForgotten = true
                }
                .buttonStyle(PosterButtonStyle(quiet: true))
            }
            Button {
                Task { await signOut() }
            } label: {
                if isSigningOut {
                    ProgressView()
                } else {
                    Text("SIGN OUT (ALSO UNPAIRS THE BAND)")
                }
            }
            .buttonStyle(PosterButtonStyle())
            .disabled(isSigningOut)
            if let signOutError {
                Text(signOutError)
                    .font(Theme.mono(12))
                    .foregroundStyle(Theme.ink)
            }
        }
    }

    #if DEBUG
    private var simulatedSection: some View {
        SettingsGroup("Simulated beats (testing)") {
            Picker("Simulated beats (testing)", selection: Binding(
                get: { sim.mode },
                set: { sim.mode = $0 }
            )) {
                ForEach(SimMode.allCases, id: \.self) { mode in
                    Text(mode.title).tag(mode)
                }
            }
            .pickerStyle(.menu)
            .tint(Theme.ink)
            Text("Debug builds only. Off at every launch. Every screen shows SIMULATED while it is on. Beats sent: \(sim.beatsSent)")
                .font(Theme.mono(12))
                .foregroundStyle(Theme.ink3)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
    #endif

    // MARK: Actions

    /// signOut() only. The example app's ProfileView unpairs first, but SDK L940 and L1285 (v7.0.0) say
    /// signOut() itself unlinks the band server-side and then clears the paired store; a local unpair first
    /// would leave it nothing to unlink. The stream is stopped first without upload; signOut() would discard
    /// it anyway (SDK L940).
    @MainActor
    private func signOut() async {
        isSigningOut = true
        signOutError = nil
        defer { isSigningOut = false }
        recorder.stop(upload: false)
        do {
            try await sensorBio.signOut()
        } catch {
            signOutError = error.localizedDescription
        }
    }
}

// MARK: - Small layout pieces for this screen

/// A titled group: condensed caps heading over a 3 pt ink rule.
private struct SettingsGroup<Content: View>: View {
    let title: String
    let content: Content

    init(_ title: String, @ViewBuilder content: () -> Content) {
        self.title = title
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(title)
                .font(Theme.display(22))
                .textCase(.uppercase)
                .foregroundStyle(Theme.ink)
            PosterRule()
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Label on the left, value in mono on the right.
private struct SettingsRow: View {
    let label: String
    let value: String

    init(_ label: String, _ value: String) {
        self.label = label
        self.value = value
    }

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(label)
                .font(Theme.body)
                .foregroundStyle(Theme.ink)
            Spacer(minLength: 12)
            Text(value)
                .font(Theme.mono(14))
                .foregroundStyle(Theme.ink2)
                .multilineTextAlignment(.trailing)
        }
        .contentShape(Rectangle())
    }
}
