import SwiftUI
import SensorBioSDK

struct HomeView: View {
    let session: SB_Session

    @State private var band = BandMonitor.shared
    @State private var notices = AppNotices.shared
    @State private var presentingCalm = false
    @State private var presentingPair = false

    var body: some View {
        NavigationStack {
            List {
                statusSection

                if let notice = notices.deviceNotice {
                    Section {
                        Label(notice, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(.orange)
                        Button("Dismiss") { notices.deviceNotice = nil }
                    }
                }

                IssueSections(issues: band.issues)

                Section {
                    Button {
                        presentingCalm = true
                    } label: {
                        HStack(spacing: 14) {
                            Image(systemName: "wind")
                                .font(.system(size: 34))
                                .foregroundStyle(Color.teal)
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Calm").font(.title2.bold()).foregroundStyle(Color.primary)
                                Text("3 minutes of paced breathing with the band")
                                    .font(.subheadline).foregroundStyle(.secondary)
                            }
                        }
                        .padding(.vertical, 10)
                    }
                }

                Section {
                    NavigationLink {
                        PaceView()
                    } label: {
                        Label("Pace: heart-rate ceiling during activity", systemImage: "figure.run")
                    }
                    NavigationLink {
                        SessionLogView()
                    } label: {
                        Label("Session log", systemImage: "list.bullet.rectangle")
                    }
                    NavigationLink {
                        SettingsView(session: session)
                    } label: {
                        Label("Settings", systemImage: "gearshape")
                    }
                }

                Section {
                    EmptyView()
                } footer: {
                    Text("Sensr Calm is a wellness app for a hackathon. It is not a medical device and does not diagnose anything.")
                }
            }
            .navigationTitle("Sensr Calm")
        }
        .fullScreenCover(isPresented: $presentingCalm) {
            CalmView()
        }
        .sheet(isPresented: $presentingPair) {
            PairDeviceView()
        }
        // §3.4: the server refused to link the band (serial-enforced subscription).
        .onReceive(sensorBio.deviceLinkFailed.receive(on: DispatchQueue.main)) { failure in
            notices.deviceNotice = "Sensor Bio refused to link this band to the account (\(String(describing: failure))). Check that the band's subscription belongs to this organization."
        }
    }

    @ViewBuilder
    private var statusSection: some View {
        Section("Band") {
            if band.haveDevice, let device = band.pairedDevice {
                HStack {
                    Image(systemName: band.connected ? "dot.radiowaves.left.and.right" : "antenna.radiowaves.left.and.right.slash")
                        .foregroundStyle(band.connected ? Color.green : Color.secondary)
                    VStack(alignment: .leading) {
                        Text(device.name)
                        Text(statusLine).font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer()
                    if let hr = band.freshHR {
                        Text("\(hr) bpm").font(.headline.monospacedDigit())
                    }
                }
            } else {
                Button {
                    presentingPair = true
                } label: {
                    Label("Pair your band", systemImage: "antenna.radiowaves.left.and.right")
                }
            }
        }
    }

    private var statusLine: String {
        var parts: [String] = [band.connected ? "Connected" : "Not connected"]
        if let battery = band.battery { parts.append("\(battery)%") }
        switch band.worn {
        case .some(true): parts.append("on wrist")
        case .some(false): parts.append("not on wrist")
        case .none: break
        }
        if !band.bluetoothAvailable { parts.append("Bluetooth off") }
        return parts.joined(separator: " · ")
    }
}
