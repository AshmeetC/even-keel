#if canImport(EvenKeelKit)
import EvenKeelKit
#endif
import SwiftUI

/// The Breathe screen (SPEC 3 item 4, SPEC 6). Presented with `fullScreenCover`, no arguments, its own close
/// control. Ready -> Settle (FINDING YOUR PULSE) -> Running (pacer, six window slots) -> Verdict.
///
/// Every claim sentence comes from `Wording` (CONTRACTS 8). Before window 6 is scored the screen shows counts
/// ("2 of 3 scored windows passed so far"), never FOLLOWING or NOT FOLLOWING.
struct BreatheView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var session = BreatheSession.shared
    @State private var band = BandMonitor.shared
    @State private var hub = BeatHub.shared
    @State private var cue = LEDCue.shared
    @AppStorage(LEDCue.defaultsKey) private var ledOn: Bool = false

    var body: some View {
        PosterScreen("BREATHE") {
            VStack(alignment: .leading, spacing: 20) {
                closeRow
                switch session.phase {
                case .ready:
                    readyContent
                case .settle:
                    settleContent
                case .running:
                    runningContent
                case .verdict:
                    verdictContent
                }
                PosterRule()
                Text(Wording.footerWellness)
                    .font(Theme.mono(12))
                    .foregroundStyle(Theme.ink3)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .interactiveDismissDisabled(session.phase == .settle || session.phase == .running)
    }

    // MARK: Close

    private var closeRow: some View {
        HStack {
            Spacer()
            Button(session.phase == .running || session.phase == .settle ? "STOP AND CLOSE" : "CLOSE") {
                close()
            }
            .buttonStyle(PosterButtonStyle(quiet: true))
            .accessibilityLabel("Close Breathe")
        }
    }

    private func close() {
        switch session.phase {
        case .settle, .running:
            session.stop()
        case .verdict:
            session.done()
        case .ready:
            break
        }
        dismiss()
    }

    // MARK: Ready

    private var canBegin: Bool {
        hub.isSimulated || band.blockers.isEmpty
    }

    private var readyContent: some View {
        VStack(alignment: .leading, spacing: 20) {
            PosterBlock(tone: Theme.heatBlue, onTone: Theme.onInk) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("3 MINUTES")
                        .font(Theme.display(64))
                        .textCase(.uppercase)
                    Text("6 BREATHS A MINUTE")
                        .font(Theme.display(26))
                        .textCase(.uppercase)
                }
                .foregroundStyle(Theme.onInk)
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            VStack(alignment: .leading, spacing: 10) {
                Text("Follow the blue block: breathe in for 4 seconds while it rises, out for 6 while it falls.")
                Text("Sit still with your arm resting and the band snug. The session starts by itself once the band has found your pulse.")
                Text("Your heartbeat timing is checked in six half-minute windows. The verdict comes only after the sixth.")
            }
            .font(Theme.body)
            .foregroundStyle(Theme.ink)
            .fixedSize(horizontal: false, vertical: true)

            if !hub.isSimulated {
                IssueSections(issues: band.issues)
            }

            if let notice = session.notice {
                Text(notice)
                    .font(Theme.body)
                    .foregroundStyle(Theme.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if ledOn {
                Text("The band's light glows blue at each in-breath (Settings > Breathe).")
                    .font(Theme.mono(13))
                    .foregroundStyle(Theme.ink3)
                    .fixedSize(horizontal: false, vertical: true)
            }

            Button("BEGIN") { session.begin() }
                .buttonStyle(PosterButtonStyle())
                .disabled(!canBegin)
        }
    }

    // MARK: Settle

    private var settleContent: some View {
        VStack(alignment: .leading, spacing: 20) {
            PosterBlock(tone: Theme.paperHi) {
                VStack(alignment: .leading, spacing: 14) {
                    Text("FINDING YOUR PULSE")
                        .font(Theme.display(40))
                        .textCase(.uppercase)
                        .foregroundStyle(Theme.ink)
                    HStack(alignment: .firstTextBaseline, spacing: 28) {
                        readout(label: "BEATS IN LAST 8 S", value: "\(hub.beatsInLast8s)")
                        readout(label: "SNR", value: snrText)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            Text("Starts when \(BreatheSession.settleBeats) beats have arrived within 8 seconds. Rest your arm and keep the band snug.")
                .font(Theme.body)
                .foregroundStyle(Theme.ink)
                .fixedSize(horizontal: false, vertical: true)

            if !hub.isSimulated {
                LiveBanners(band: band)
            }

            Button("STOP") { session.stop() }
                .buttonStyle(PosterButtonStyle(quiet: true))
        }
    }

    private var snrText: String {
        guard let snr = band.freshSNR else { return "–" }
        return String(format: "%.1f dB", snr)
    }

    private func readout(label: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value)
                .font(Theme.display(44))
                .monospacedDigit()
                .foregroundStyle(Theme.ink)
            Text(label)
                .font(Theme.mono(12))
                .foregroundStyle(Theme.ink3)
        }
    }

    // MARK: Running

    private var runningContent: some View {
        VStack(alignment: .leading, spacing: 20) {
            if let clock = session.pacer {
                PacerBlockView(clock: clock)
            }

            HStack(alignment: .firstTextBaseline) {
                Text(BreatheView.mmss(session.secondsLeft))
                    .font(Theme.display(40))
                    .monospacedDigit()
                    .foregroundStyle(Theme.ink)
                Text(session.secondsLeft > 0 ? "LEFT" : "SCORING THE LAST WINDOW")
                    .font(Theme.mono(13))
                    .foregroundStyle(Theme.ink3)
            }

            windowSlots

            Text(countText)
                .font(Theme.mono(14))
                .foregroundStyle(Theme.ink2)
                .fixedSize(horizontal: false, vertical: true)

            if !hub.isSimulated {
                LiveBanners(band: band)
            }

            if let line = cue.statusText {
                Text(line)
                    .font(Theme.mono(13))
                    .foregroundStyle(Theme.ink2)
                    .fixedSize(horizontal: false, vertical: true)
            }

            Button("STOP") { session.stop() }
                .buttonStyle(PosterButtonStyle(quiet: true))
        }
    }

    /// Counts only. A verdict word never appears before window 6 is scored.
    private var countText: String {
        let scored = session.scoredCount
        if scored == 0 {
            return "Each window is scored about 2.5 seconds after it ends."
        }
        return "So far: \(session.passCount) of \(scored) scored windows passed. The verdict comes after window 6."
    }

    private var windowSlots: some View {
        let windows = session.engine?.windows ?? []
        let current = session.engine?.currentWindow(nowMs: session.nowMs)
        return LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 3), spacing: 10) {
            ForEach(windows, id: \.index) { window in
                slot(window, isCurrent: current == window.index)
            }
        }
    }

    private func slot(_ window: BreatheWindow, isCurrent: Bool) -> some View {
        VStack(spacing: 6) {
            Text("\(window.index + 1)")
                .font(Theme.mono(12))
                .foregroundStyle(Theme.ink3)
            if let passed = window.passed, let score = window.score {
                StampView(passed ? "PASS" : "–", color: passed ? Theme.stampHeld : Theme.stampWeak)
                Text(BreatheView.scoreText(score))
                    .font(Theme.mono(13))
                    .foregroundStyle(Theme.ink)
            } else if isCurrent {
                Text("NOW")
                    .font(Theme.display(22))
                    .foregroundStyle(Theme.ink)
                Text("\(window.nBeats) beats")
                    .font(Theme.mono(12))
                    .foregroundStyle(Theme.ink2)
            } else {
                Text(" ")
                    .font(Theme.display(22))
                Text(window.nBeats > 0 ? "\(window.nBeats) beats" : " ")
                    .font(Theme.mono(12))
                    .foregroundStyle(Theme.ink3)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 86)
        .background(isCurrent ? Theme.paperHi : Theme.paper)
        .overlay(Rectangle().stroke(Theme.ink, lineWidth: isCurrent ? 3 : 2))
        .accessibilityElement(children: .combine)
    }

    // MARK: Verdict

    @ViewBuilder
    private var verdictContent: some View {
        if let result = session.result {
            let thin = result.nBeats.filter { $0 < BreatheRule().thinBeats }.count
            VStack(alignment: .leading, spacing: 20) {
                StampView(BreatheView.title(result.verdict),
                          color: BreatheView.stampColor(result.verdict),
                          large: true)
                    .padding(.vertical, 8)

                PosterBlock(tone: Theme.ink, onTone: Theme.onInk) {
                    Text(BreatheView.sentence(result, thin: thin))
                        .font(Theme.body)
                        .foregroundStyle(Theme.onInk)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                ReceiptSheet(title: "SIX HALF-MINUTE WINDOWS") {
                    ForEach(Array(result.scores.enumerated()), id: \.offset) { item in
                        let k = item.offset
                        let passed = k < result.passed.count ? result.passed[k] : false
                        let beats = k < result.nBeats.count ? result.nBeats[k] : 0
                        ReceiptRow("WINDOW \(k + 1) · \(beats) BEATS",
                                   "\(BreatheView.scoreText(item.element)) \(passed ? "PASS" : "–")")
                    }
                    ReceiptRow("PASSED", "\(result.nPass) OF \(result.scores.count)")
                    ReceiptRow("NEEDED", "\(BreatheRule().minPass)")
                    ReceiptRow("A WINDOW PASSES ABOVE", String(format: "%.3f", BreatheRule().threshold))
                }

                Text(Wording.Breathe.receipt)
                    .font(Theme.mono(13))
                    .foregroundStyle(Theme.ink2)
                    .fixedSize(horizontal: false, vertical: true)

                relayContent

                Text("Saved to the log on this phone.")
                    .font(Theme.mono(13))
                    .foregroundStyle(Theme.ink3)

                Button("DONE") {
                    session.done()
                    dismiss()
                }
                .buttonStyle(PosterButtonStyle())
            }
        } else {
            // Not reachable in practice: the verdict phase is only entered with a result.
            Button("DONE") {
                session.done()
                dismiss()
            }
            .buttonStyle(PosterButtonStyle())
        }
    }

    @ViewBuilder
    private var relayContent: some View {
        if session.relayComplete {
            Text("The laptop has every beat of this session.")
                .font(Theme.body)
                .foregroundStyle(Theme.ink)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            VStack(alignment: .leading, spacing: 10) {
                Button(session.sending ? "SENDING…" : "SEND TO LAPTOP") {
                    Task { await session.sendToLaptop() }
                }
                .buttonStyle(PosterButtonStyle(quiet: true))
                .disabled(session.sending || session.record == nil)
                if let status = session.sendStatus {
                    Text(status)
                        .font(Theme.mono(13))
                        .foregroundStyle(Theme.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    // MARK: Text helpers

    static func title(_ verdict: BreatheVerdict) -> String {
        switch verdict {
        case .following: return Wording.Breathe.followingTitle
        case .notFollowing: return Wording.Breathe.notFollowingTitle
        case .notEnoughSignal: return Wording.Breathe.noSignalTitle
        }
    }

    static func sentence(_ result: BreatheResult, thin: Int) -> String {
        switch result.verdict {
        case .following: return Wording.Breathe.followingBody(nPass: result.nPass)
        case .notFollowing: return Wording.Breathe.notFollowingBody(nPass: result.nPass)
        case .notEnoughSignal: return Wording.Breathe.noSignalBody(nThin: thin)
        }
    }

    static func stampColor(_ verdict: BreatheVerdict) -> Color {
        switch verdict {
        case .following: return Theme.stampHeld
        case .notFollowing: return Theme.stampWeak
        case .notEnoughSignal: return Theme.stampStopped
        }
    }

    /// Scores in mono with two decimals; -1 (fewer than 6 usable intervals) prints as -1.00.
    static func scoreText(_ score: Double) -> String {
        score.isFinite ? String(format: "%.2f", score) : "–"
    }

    static func mmss(_ seconds: Double) -> String {
        let s = max(0, Int(seconds.rounded(.up)))
        return String(format: "%d:%02d", s / 60, s % 60)
    }
}
