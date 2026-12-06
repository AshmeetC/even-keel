#if canImport(EvenKeelKit)
import EvenKeelKit
#endif
import SwiftUI

/// RHYTHM CHECK (SPEC 3 item 5, SPEC 7). Presented with fullScreenCover; takes no arguments; has its own close
/// control. A wellness screen: every claim sentence comes from the kit's `Wording` (CONTRACTS 8) unchanged.
/// The phone shows only the no-fit score; the learned model and its threshold stay on the laptop.
struct RhythmCheckView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var session = RhythmSession.shared

    var body: some View {
        PosterScreen("RHYTHM CHECK") {
            VStack(alignment: .leading, spacing: 18) {
                HStack {
                    Spacer()
                    Button {
                        session.close()
                        dismiss()
                    } label: {
                        Text("CLOSE")
                    }
                    .buttonStyle(PosterButtonStyle(quiet: true))
                    .accessibilityLabel("Close the rhythm check")
                }

                switch session.phase {
                case .ready:
                    readyContent
                case .settle:
                    settleContent
                case .running:
                    runningContent
                case .result:
                    resultContent
                }

                Text(Wording.footerWellness)
                    .font(Theme.mono(12))
                    .foregroundStyle(Theme.ink3)
                    .padding(.top, 8)
            }
        }
    }

    // MARK: Ready

    private var readyContent: some View {
        VStack(alignment: .leading, spacing: 18) {
            PosterBlock(tone: Theme.heatPink) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("3 minutes")
                        .font(Theme.display(64))
                        .textCase(.uppercase)
                    Text("Sit still. Keep your arm resting. Do not talk.")
                        .font(Theme.body)
                    Text("Four readings of 45 seconds each, from the beat timing your band sends.")
                        .font(Theme.body)
                }
                .foregroundStyle(Theme.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            if !BandMonitor.shared.connected && !BeatHub.shared.isSimulated {
                Text("The band is not connected right now. Keep it close; the check waits for beats before it starts.")
                    .font(Theme.body)
                    .foregroundStyle(Theme.ink2)
            }

            Button {
                session.begin()
            } label: {
                Text("BEGIN")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(PosterButtonStyle())
        }
    }

    // MARK: Settle

    private var settleContent: some View {
        VStack(alignment: .leading, spacing: 18) {
            PosterBlock(tone: Theme.heatPink) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Finding your pulse")
                        .font(Theme.display(44))
                        .textCase(.uppercase)
                    Text("\(BeatHub.shared.beatsInLast8s) beats in the last 8 s. \(RhythmSession.settleBeats) are needed to start.")
                        .font(Theme.mono(15))
                    Text("SNR \(snrText)")
                        .font(Theme.mono(15))
                    Text("Keep your arm resting. Do not talk.")
                        .font(Theme.body)
                }
                .foregroundStyle(Theme.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            if let problem = session.streamProblem {
                Text(problem)
                    .font(Theme.body)
                    .foregroundStyle(Theme.stampStopped)
            }

            Button {
                session.stop()
            } label: {
                Text("STOP")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(PosterButtonStyle(quiet: true))
        }
    }

    // MARK: Running

    private var runningContent: some View {
        VStack(alignment: .leading, spacing: 18) {
            PosterBlock(tone: Theme.heatPink) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(rhythmClockText(session.secondsLeft))
                            .font(Theme.display(96))
                            .monospacedDigit()
                        Text("left")
                            .font(Theme.display(28))
                            .textCase(.uppercase)
                    }
                    RhythmIntervalTrace(values: session.trace)
                        .frame(height: 120)
                        .accessibilityLabel("Beat-to-beat intervals, last \(session.trace.count) beats")
                    Text("Keep your arm resting. Do not talk.")
                        .font(Theme.body)
                }
                .foregroundStyle(Theme.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
            }

            HStack(spacing: 8) {
                ForEach(0..<4, id: \.self) { k in
                    slot(k)
                }
            }

            Button {
                session.stop()
            } label: {
                Text("STOP")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(PosterButtonStyle(quiet: true))
            Text("STOP ends the check without a result. The stream stays on.")
                .font(Theme.mono(12))
                .foregroundStyle(Theme.ink3)
        }
    }

    /// One 45 s reading: waiting, NOW, its score once scored, or a dash when it had too few beats.
    /// No flag is shown per reading; the verdict only comes after all four.
    private func slot(_ k: Int) -> some View {
        let burst: RhythmBurst? = session.engine.flatMap { $0.bursts.indices.contains(k) ? $0.bursts[k] : nil }
        let isNow = session.currentBurst == k
        return VStack(alignment: .leading, spacing: 4) {
            Text("\(k + 1)")
                .font(Theme.display(24))
            if let burst, burst.isScored {
                if let score = burst.score {
                    Text(String(format: "%.3f", score))
                        .font(Theme.mono(14))
                } else {
                    Text("-")
                        .font(Theme.mono(14))
                }
                Text("\(burst.nBeats ?? 0) beats")
                    .font(Theme.mono(11))
            } else if isNow {
                Text("NOW")
                    .font(Theme.mono(14))
            } else {
                Text(" ")
                    .font(Theme.mono(14))
            }
        }
        .foregroundStyle(isNow ? Theme.onInk : Theme.ink)
        .frame(maxWidth: .infinity, minHeight: 76, alignment: .topLeading)
        .padding(8)
        .background(isNow ? Theme.ink : Theme.paperHi)
        .overlay(Rectangle().stroke(Theme.ink, lineWidth: 3))
    }

    // MARK: Result

    @ViewBuilder
    private var resultContent: some View {
        if let result = session.result {
            VStack(alignment: .leading, spacing: 18) {
                PosterBlock(tone: Theme.ink, onTone: Theme.onInk) {
                    VStack(alignment: .leading, spacing: 12) {
                        // Ink, not onInk: the stamp sits on its own receipt-paper patch, where onInk is invisible.
                        StampView(verdictTitle(result), color: Theme.ink, large: true)
                        Text(verdictBody(result))
                            .font(Theme.body)
                            .foregroundStyle(Theme.onInk)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }

                ReceiptSheet(title: "Readings") {
                    ForEach(0..<result.scores.count, id: \.self) { k in
                        ReceiptRow(readingLabel(k), readingValue(result, k))
                    }
                    ReceiptRow("Line (no-fit score)", "2.26")
                    ReceiptRow("Over the line", "\(result.nOver) of \(result.nScored) scored")
                }

                Text(Wording.Rhythm.method)
                    .font(Theme.body)
                    .foregroundStyle(Theme.ink2)

                relayContent

                Text("Stillness was asked for, not measured: the band sends no live movement signal.")
                    .font(Theme.body)
                    .foregroundStyle(Theme.ink2)

                Button {
                    session.begin()
                } label: {
                    Text("CHECK AGAIN")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(PosterButtonStyle(quiet: true))

                Button {
                    session.close()
                    dismiss()
                } label: {
                    Text("DONE")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(PosterButtonStyle())
            }
        } else {
            Text("No result.")
                .font(Theme.body)
                .foregroundStyle(Theme.ink2)
        }
    }

    @ViewBuilder
    private var relayContent: some View {
        if session.record?.relay?.complete == true {
            // Claim only receipt. (The web Rhythm screen does score live `ek-rhythm-...` sessions, but it skips
            // `ek-replay-...` and `ek-sim-...`, so a SEND TO LAPTOP replay never shows there.)
            Text("The laptop has these beats.")
                .font(Theme.body)
                .foregroundStyle(Theme.ink)
        } else if !session.relayChecked {
            Text("Checking what reached the laptop...")
                .font(Theme.mono(13))
                .foregroundStyle(Theme.ink3)
        } else {
            VStack(alignment: .leading, spacing: 8) {
                if !session.replaySent {
                    Button {
                        Task { await session.replay() }
                    } label: {
                        Text("SEND TO LAPTOP")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PosterButtonStyle())
                    .disabled(session.replaying)
                }
                if let status = session.replayStatus {
                    Text(status)
                        .font(Theme.mono(13))
                        .foregroundStyle(Theme.ink2)
                }
            }
        }
    }

    // MARK: Text

    private func verdictTitle(_ result: RhythmResult) -> String {
        switch result.verdict {
        case .noCandidate: return Wording.Rhythm.noCandidateTitle
        case .singleReading: return Wording.Rhythm.singleTitle
        case .candidate: return Wording.Rhythm.candidateTitle
        case .notEnoughSignal: return Wording.Rhythm.noSignalTitle
        }
    }

    private func verdictBody(_ result: RhythmResult) -> String {
        switch result.verdict {
        case .noCandidate: return Wording.Rhythm.noCandidateBody(nScored: result.nScored)
        case .singleReading: return Wording.Rhythm.singleBody(nScored: result.nScored)
        case .candidate: return Wording.Rhythm.candidateBody(nOver: result.nOver, nScored: result.nScored)
        case .notEnoughSignal: return Wording.Rhythm.noSignalBody
        }
    }

    /// "1  0:00-0:45"
    private func readingLabel(_ k: Int) -> String {
        let burstS = session.engine?.rule.burstS ?? 45
        return "\(k + 1)  \(rhythmClockText(k * burstS))-\(rhythmClockText((k + 1) * burstS))"
    }

    /// "38 beats  1.842 vs 2.26", "OVER" appended when strictly above the line; "19 beats  too few" when unscored.
    private func readingValue(_ result: RhythmResult, _ k: Int) -> String {
        let beats = k < result.nBeats.count ? result.nBeats[k] : 0
        guard k < result.scores.count, let score = result.scores[k] else {
            return "\(beats) beats  too few"
        }
        let line = session.engine?.rule.thresholdNoFit ?? 2.26353
        let over = score > line ? "  OVER" : ""
        return "\(beats) beats  \(String(format: "%.3f", score)) vs 2.26\(over)"
    }

    private var snrText: String {
        guard let snr = BandMonitor.shared.freshSNR else { return "-" }
        return String(format: "%.1f dB", Double(snr))
    }
}

/// The live interval trace: the last 60 intervals as one ink line, scaled to their own range.
private struct RhythmIntervalTrace: View {
    let values: [Int]

    var body: some View {
        GeometryReader { geo in
            Path { path in
                guard values.count >= 2,
                      let lowest = values.min(),
                      let highest = values.max() else { return }
                let lo = Double(lowest) - 40
                let hi = Double(highest) + 40
                let span = max(hi - lo, 1)
                let slots = CGFloat(max(RhythmSession.traceLength - 1, values.count - 1))
                let step = geo.size.width / slots
                for (i, value) in values.enumerated() {
                    let x = CGFloat(i) * step
                    let y = geo.size.height * CGFloat(1 - (Double(value) - lo) / span)
                    if i == 0 {
                        path.move(to: CGPoint(x: x, y: y))
                    } else {
                        path.addLine(to: CGPoint(x: x, y: y))
                    }
                }
            }
            .stroke(Theme.ink, style: StrokeStyle(lineWidth: 3, lineCap: .square, lineJoin: .miter))
        }
        .background(Theme.paperLo)
        .overlay(Rectangle().stroke(Theme.ink, lineWidth: 3))
    }
}

/// m:ss
private func rhythmClockText(_ seconds: Int) -> String {
    let s = max(0, seconds)
    return String(format: "%d:%02d", s / 60, s % 60)
}
