// Copied from the SensorBioSDK v7.0.0 ExampleApp: PairDeviceState.swift followed by
// PairDeviceView.swift (second file's duplicate imports removed; one addition: `.onDisappear` closes the
// transaction). Pairing is one SDK-owned
// transaction: beginPairing() / selectDevice(_:) / endPairing(), rendered from $pairingState.

import Foundation
import SwiftUI
import Combine
import Observation
import SensorBioSDK

/// Host side of a pairing transaction.
///
/// Pairing is one transaction owned by the SDK, so this type is almost
/// entirely a pass-through: it republishes `sensorBio.$pairingState` for
/// SwiftUI to render, and makes the three calls that drive it —
/// `beginPairing()`, `selectDevice(_:)`, `endPairing()`.
///
/// Note what is *absent*. No scan start/stop, no connect, no LED or haptic
/// choreography, no button-tap subscription, no persistence call, no server
/// registration, and no timeout watchdogs — the SDK owns all of it, including
/// every timeout that produces a `.failed` state. A host that finds itself
/// sequencing those steps is working against the API rather than with it.
@Observable
final class PairDeviceState {

    /// Mirrors `sensorBio.pairingState`. `nil` means no transaction is open.
    var pairingState: SB_PairingState?

    private var subscriptions: Set<AnyCancellable> = []

    init() {
        sensorBio.$pairingState
            .receive(on: DispatchQueue.main)
            .sink { [weak self] state in
                self?.pairingState = state
            }
            .store(in: &subscriptions)
    }

    /// Open the transaction and start scanning. Also the Retry path — calling
    /// it again restarts a transaction that is already open.
    @MainActor
    func start() {
        sensorBio.beginPairing()
    }

    /// Pair with one of the bands from the current `.scanning` payload.
    @MainActor
    func select(_ device: SB_DiscoveredDevice) {
        sensorBio.selectDevice(device.id)
    }

    /// Close the transaction — cancels one still in flight, or dismisses one
    /// that already reached `.paired` / `.failed`. Idempotent and safe from
    /// any state, so Cancel and Done are the same call.
    @MainActor
    func close() {
        sensorBio.endPairing()
    }
}

extension SB_PairingFailure {
    /// Failure copy is the host's call — the SDK reports the reason, the app
    /// decides how to say it.
    var message: String {
        switch self {
        case .bluetoothOff:
            return "Bluetooth is off. Turn it on in Control Center or Settings, then tap Retry."
        case .scanTimeout:
            return "No device found. Tap Retry to scan again."
        case .connectTimeout:
            return "Couldn't connect to the device. Move closer and retry."
        case .connectionLost:
            return "The device disconnected before pairing finished."
        case .notConfirmed:
            return "No button press received. Tap Retry and press the button on the device."
        case .deviceUnavailable:
            return "That device is no longer nearby. Tap Retry to scan again."
        }
    }
}


/// Renders `sensorBio.pairingState` and makes the three pairing calls. The
/// switch below is the whole flow — one case per state the SDK publishes.
struct PairDeviceView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var state = PairDeviceState()

    var body: some View {
        NavigationStack {
            List {
                statusSection
                if case .scanning(let devices) = state.pairingState {
                    deviceListSection(devices)
                }
                if case .paired(let device) = state.pairingState {
                    Section("Paired") {
                        LabeledContent("Device", value: device.name)
                        LabeledContent("Type", value: device.type.name)
                    }
                }
            }
            .navigationTitle("Pair Device")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Cancel") {
                        state.close()
                        dismiss()
                    }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    trailingButton
                }
            }
            .task { state.start() }
            // endPairing() is idempotent from any state (SDK L1226). A swipe-down, or the presenting view going
            // away, would otherwise leave the transaction open, and the SDK suppresses BLE auto-reconnect for the
            // life of the transaction (SDK L1272).
            .onDisappear { state.close() }
        }
    }

    @ViewBuilder
    private var statusSection: some View {
        Section {
            switch state.pairingState {
            case .scanning:
                HStack {
                    ProgressView()
                    Text("Scanning\u{2026}")
                        .foregroundStyle(.secondary)
                }
            case .connecting(let device):
                HStack {
                    ProgressView()
                    Text("Connecting to \(device.name)\u{2026}")
                        .foregroundStyle(.secondary)
                }
            case .awaitingConfirmation:
                VStack(alignment: .leading, spacing: 4) {
                    Label("Press the button on your device to confirm.",
                          systemImage: "hand.tap.fill")
                        .foregroundStyle(.blue)
                    Text("The light should blink blue.")
                        .font(.caption)
                        .foregroundStyle(.tertiary)
                }
            case .paired:
                Label("All set! Tap Done to finish.", systemImage: "checkmark.circle.fill")
                    .foregroundStyle(.green)
            case .failed(let reason):
                Label(reason.message, systemImage: "exclamationmark.triangle.fill")
                    .foregroundStyle(.red)
            case nil:
                Text("Idle")
            }
        }
    }

    @ViewBuilder
    private func deviceListSection(_ devices: [SB_DiscoveredDevice]) -> some View {
        Section("Devices Found (\(devices.count))") {
            if devices.isEmpty {
                Text("Looking for nearby devices\u{2026}")
                    .foregroundStyle(.secondary)
            } else {
                ForEach(devices, id: \.id) { device in
                    Button {
                        state.select(device)
                    } label: {
                        HStack {
                            VStack(alignment: .leading) {
                                Text(device.name).foregroundStyle(.primary)
                                Text(device.deviceType.name)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                                .foregroundStyle(.tertiary)
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var trailingButton: some View {
        switch state.pairingState {
        case .paired:
            // `endPairing()` — same call as Cancel. The pair is already
            // persisted and registered by the time `.paired` is published;
            // Done just closes the transaction.
            Button("Done") {
                state.close()
                dismiss()
            }
            .bold()
        case .failed:
            Button("Retry") {
                state.start()
            }
        default:
            EmptyView()
        }
    }
}

#Preview {
    PairDeviceView()
}
