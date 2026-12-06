import SwiftUI
#if canImport(EvenKeelKit)
import EvenKeelKit
#endif

/// The word and colours for a Link state (SPEC section 3 item 3): LIVE yellow, RETRYING orange, REFUSED and
/// BLOCKED black, OFF and READY paper. CONNECTING is lifted paper.
struct LinkLook {
    let word: String
    let tone: Color
    let onTone: Color

    init(_ state: LinkState) {
        switch state {
        case .off:
            word = "OFF"; tone = Theme.paper; onTone = Theme.ink
        case .idle:
            word = "READY"; tone = Theme.paper; onTone = Theme.ink
        case .connecting:
            word = "CONNECTING"; tone = Theme.paperHi; onTone = Theme.ink
        case .live:
            word = "LIVE"; tone = Theme.heatYellow; onTone = Theme.ink
        case .retrying:
            word = "RETRYING"; tone = Theme.heatOrange; onTone = Theme.ink
        case .refused:
            word = "REFUSED"; tone = Theme.ink; onTone = Theme.onInk
        case .blocked:
            word = "BLOCKED"; tone = Theme.ink; onTone = Theme.onInk
        }
    }
}

/// The Link state word in its colour, for Home.
struct LinkBadge: View {
    var body: some View {
        let look = LinkLook(LinkStore.shared.state)
        Text(look.word)
            .font(Theme.display(22))
            .textCase(.uppercase)
            .lineLimit(1)
            .foregroundStyle(look.onTone)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(look.tone)
            .overlay(Rectangle().strokeBorder(Theme.ink, lineWidth: 2))
            .accessibilityLabel("Laptop link: \(look.word)")
    }
}

/// Link screen (SPEC section 3 item 3 and section 5).
struct LinkView: View {
    @State private var tokenText: String = LinkTokenStore.read()
    @State private var checkText: String? = nil
    @State private var checking = false
    @State private var findText: String? = nil
    @State private var finding = false
    @AppStorage(LinkStore.opticalKey) private var sendOptical = false

    private var link: LinkStore { LinkStore.shared }
    private var recorder: RecordingController { RecordingController.shared }

    var body: some View {
        PosterScreen("Link") {
            VStack(alignment: .leading, spacing: 18) {
                TimelineView(.periodic(from: .now, by: 1)) { context in
                    stateBlock(nowMs: Int64(context.date.timeIntervalSince1970 * 1000))
                }

                streamControls

                PosterRule()

                addressFields

                laptopButtons

                PosterRule()

                TimelineView(.periodic(from: .now, by: 1)) { context in
                    readout(nowMs: Int64(context.date.timeIntervalSince1970 * 1000))
                }

                opticalSwitch

                Text("The screen stays awake while the stream is on. Keep Even Keel in front: iOS stops sending when the phone locks or the app goes to the background.")
                    .font(Theme.body)
                    .foregroundStyle(Theme.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    // MARK: State

    private func stateBlock(nowMs: Int64) -> some View {
        let look = LinkLook(link.state)
        return PosterBlock(tone: look.tone, onTone: look.onTone) {
            VStack(alignment: .leading, spacing: 8) {
                Text(look.word)
                    .font(Theme.display(72))
                    .textCase(.uppercase)
                    .lineLimit(1)
                    .minimumScaleFactor(0.4)
                if let line = stateLine(nowMs: nowMs) {
                    Text(line)
                        .font(Theme.body)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func stateLine(nowMs: Int64) -> String? {
        switch link.state {
        case .off:
            return "Type the address the laptop printed."
        case .idle:
            return "Start the stream to send beats to the laptop."
        case .connecting:
            return "Waiting for the laptop's first answer."
        case .live:
            guard let ack = link.stats.lastAckMs else { return nil }
            return "Last answer \(ageText(nowMs - ack)) ago."
        case .retrying(let sinceMs):
            let waiting = link.stats.queued
            return "No answer for \(ageText(nowMs - sinceMs)). \(waiting) \(waiting == 1 ? "payload" : "payloads") waiting. Beats are kept."
        case .refused(let sentence):
            return sentence
        case .blocked(let sentence):
            return sentence
        }
    }

    // MARK: Stream

    private var streamControls: some View {
        let simulated = BeatHub.shared.isSimulated
        return VStack(alignment: .leading, spacing: 10) {
            Text(simulated ? "Stream: SIMULATED" : "Stream: \(recorder.state.word)")
                .font(Theme.mono(15))
                .foregroundStyle(Theme.ink2)
            if simulated {
                // LinkStore counts simulated beats as the stream (no band, no recording needed).
                Text("Simulated beats are driving the link (Settings > Simulated beats). No band recording is needed.")
                    .font(Theme.body)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                if case .failed(let text) = recorder.state {
                    Text(text)
                        .font(Theme.body)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if recorder.isOn {
                    Button("STOP") { recorder.stop(upload: false) }
                        .buttonStyle(PosterButtonStyle())
                } else {
                    Button("START STREAM") { recorder.start() }
                        .buttonStyle(PosterButtonStyle())
                        .disabled(recorder.state == .stopping)
                }
            }
        }
    }

    // MARK: Address and token

    private var addressFields: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("LAPTOP ADDRESS")
                .font(Theme.display(18))
            TextField("172.20.10.2", text: Binding(get: { link.addressText },
                                                   set: { link.addressText = $0 }))
                .font(Theme.mono(20))
                .keyboardType(.numbersAndPunctuation)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled(true)
                .submitLabel(.done)
                .padding(12)
                .background(Theme.paperHi)
                .overlay(Rectangle().strokeBorder(Theme.ink, lineWidth: 2))
            Text(RelayAddress.normalize(link.addressText).map { "Sends to \($0.absoluteString)/api/live/push" }
                 ?? "Not an address yet.")
                .font(Theme.mono(13))
                .foregroundStyle(Theme.ink3)

            Text("TOKEN")
                .font(Theme.display(18))
                .padding(.top, 6)
            SecureField("Empty if the laptop asks for none", text: $tokenText)
                .font(Theme.mono(20))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled(true)
                .submitLabel(.done)
                .padding(12)
                .background(Theme.paperHi)
                .overlay(Rectangle().strokeBorder(Theme.ink, lineWidth: 2))
                .onChange(of: tokenText) { _, newValue in
                    LinkTokenStore.save(newValue)
                }
            Text("Kept in this phone's Keychain. Sent only to the address above.")
                .font(Theme.mono(13))
                .foregroundStyle(Theme.ink3)
        }
    }

    // MARK: Check and find

    private var laptopButtons: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button(checking ? "CHECKING" : "CHECK LAPTOP") {
                checking = true
                checkText = nil
                Task {
                    checkText = await link.checkLaptop()
                    checking = false
                }
            }
            .buttonStyle(PosterButtonStyle())
            .disabled(checking)
            if let checkText {
                Text(checkText)
                    .font(Theme.body)
                    .fixedSize(horizontal: false, vertical: true)
            }

            Button(finding ? "LOOKING" : "FIND LAPTOP ON MY HOTSPOT") {
                finding = true
                findText = nil
                Task {
                    let found = await link.findOnHotspot()
                    findText = found
                        ? "Found the laptop at \(link.addressText)."
                        : "No laptop answered on the hotspot addresses. Is the laptop joined to this phone's hotspot, the server started with --host 0.0.0.0, and that network marked Private on the laptop (its firewall blocks Python on Public networks)?"
                    finding = false
                }
            }
            .buttonStyle(PosterButtonStyle(quiet: true))
            .disabled(finding)
            if let findText {
                Text(findText)
                    .font(Theme.body)
                    .fixedSize(horizontal: false, vertical: true)
            }
            Text("The first check makes iOS ask to find devices on your local network. Tap Allow, then check again.")
                .font(Theme.mono(13))
                .foregroundStyle(Theme.ink3)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    // MARK: Readout

    private func readout(nowMs: Int64) -> some View {
        let stats = link.stats
        let hub = BeatHub.shared
        return VStack(alignment: .leading, spacing: 0) {
            ReceiptRow("SESSION", link.sessionID ?? "none")
            ReceiptRow("PAYLOADS ACKNOWLEDGED", "\(stats.pushesAcked)")
            ReceiptRow("BEATS SENT", "\(stats.beatsAcked)")
            ReceiptRow("QUEUE", "\(stats.queued)")
            ReceiptRow("DROPPED", "\(stats.dropped)")
            ReceiptRow("LAST ANSWER", stats.lastAckMs.map { ageText(nowMs - $0) + " ago" } ?? "never")
            ReceiptRow("ROUND TRIP", stats.lastRttMs.map { "\($0) ms" } ?? "none")
            ReceiptRow("CLOCK OFFSET", stats.clockOffsetMs.map { "\($0) ms" } ?? "none")
            ReceiptRow("BEATS IN LAST 8 S", "\(hub.beatsInLast8s)")
            ReceiptRow("SNR", BandMonitor.shared.freshSNR.map { String(format: "%.1f dB", $0) } ?? "none")
        }
    }

    // MARK: Optical

    private var opticalSwitch: some View {
        VStack(alignment: .leading, spacing: 6) {
            Toggle(isOn: $sendOptical) {
                Text("Send optical signal")
                    .font(Theme.body)
            }
            .tint(Theme.ink)
            Text(opticalNote)
                .font(Theme.mono(13))
                .foregroundStyle(Theme.ink3)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var opticalNote: String {
        guard let hz = BeatHub.shared.opticalHz else {
            return "Experimental. No optical samples arriving."
        }
        let rate = String(format: "%.1f", hz)
        if hz >= 48 && hz <= 52 {
            return "Experimental. Optical rate \(rate) a second: sent with each push when on."
        }
        return "Experimental. Optical rate \(rate) a second: sent only at 48 to 52 a second."
    }

    // MARK: Helpers

    private func ageText(_ ms: Int64) -> String {
        let seconds = max(0, ms) / 1000
        if seconds < 60 { return "\(seconds) s" }
        return "\(seconds / 60) min \(seconds % 60) s"
    }
}
