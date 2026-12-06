import SwiftUI
import SensorBioSDK
#if canImport(EvenKeelKit)
import EvenKeelKit
#endif

/// SPEC section 3 item 8: the debug readout that is shipped. For each SDK stream
/// (hr, hrv, rr, snr, bbi, ppg): events in the last 5 s, events per second, the last
/// three raw tuples; for bbi the unit BeatClock's rule guesses and the clock source;
/// BeatHub's stamped beats; and the phone clock in Unix ms to compare stamps with
/// (RISKS R1, R2, R4; WORK_PACKAGES P1).
struct SignalView: View {
    @State private var band = BandMonitor.shared
    @State private var hub = BeatHub.shared
    @State private var recorder = RecordingController.shared

    var body: some View {
        PosterScreen("Signal") {
            TimelineView(.periodic(from: .now, by: 0.5)) { context in
                readout(now: context.date)
            }
        }
    }

    @ViewBuilder
    private func readout(now: Date) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            ReceiptSheet(title: "Phone") {
                ReceiptRow("Phone clock, Unix ms", "\(BeatHub.unixMs(now))")
                ReceiptRow("Stream", recorder.state.word)
                ReceiptRow("Stream source", recorder.source.title)
                ReceiptRow("Stream on for", recorder.startedAt == nil ? "-" : clockText(recorder.elapsed))
                ReceiptRow("Recording on band", band.runningRecordingLabel ?? "none")
                ReceiptRow("Band connected", band.connected ? "yes" : "no")
                ReceiptRow("On wrist", band.worn.map { $0 ? "yes" : "no" } ?? "unknown")
                ReceiptRow("Heart rate (hr, fresh)", band.freshHR.map { "\($0) bpm" } ?? "-")
                ReceiptRow("SNR (fresh)", band.freshSNR.map { String(format: "%.1f dB", $0) } ?? "-")
            }

            if case .failed(let text) = recorder.state {
                Text(text).font(Theme.body).foregroundStyle(Theme.ink)
            }
            if let hint = recorder.startingHint {
                Text(hint).font(Theme.body).foregroundStyle(Theme.ink)
            }

            ReceiptSheet(title: "Beat hub") {
                ReceiptRow("Beats in last 8 s", "\(hub.beatsInLast8s)")
                ReceiptRow("Beats total", "\(hub.totalBeats)")
                ReceiptRow("bbi time unit (guess)", hub.lastRawUnit)
                ReceiptRow("Clock source", hub.clockSource?.rawValue ?? "not decided")
                ReceiptRow("Last batch size", "\(hub.lastBatchSize)")
                ReceiptRow("60000 / median rr, 30 s", medianHRText(now: now))
                ReceiptRow("Optical rate", hub.opticalHz.map { String(format: "%.1f Hz", $0) } ?? "none")
                ReceiptRow("Simulated", hub.isSimulated ? "YES" : "no")
            }

            ReceiptSheet(title: "Last stamped beats") {
                if hub.recentStamped.isEmpty {
                    ReceiptRow("none yet", "-")
                } else {
                    ForEach(Array(hub.recentStamped.enumerated()), id: \.offset) { index, beat in
                        ReceiptRow("\(beat.tMs)", stampText(index: index, beat: beat))
                    }
                }
            }

            ForEach(band.meters.all, id: \.name) { meter in
                ReceiptSheet(title: meter.name) {
                    ReceiptRow("Events, last 5 s", "\(meter.eventsInLast5s(now: now))")
                    ReceiptRow("Events a second", String(format: "%.1f", meter.perSecond(now: now)))
                    ReceiptRow("Events total", "\(meter.total)")
                    if meter.lastTuples.isEmpty {
                        ReceiptRow("Last tuples", "none")
                    } else {
                        ForEach(Array(meter.lastTuples.enumerated()), id: \.offset) { _, tuple in
                            ReceiptRow("raw", tuple)
                        }
                    }
                }
            }

            Text("Raw tuples are (first, second) exactly as the SDK sent them. For bbi, stamped beats should differ by their rr.")
                .font(Theme.mono(12))
                .foregroundStyle(Theme.ink3)
        }
    }

    /// "rr 842  dt 842": the interval and the difference to the previous stamp.
    private func stampText(index: Int, beat: LiveBeat) -> String {
        let beats = hub.recentStamped
        if index > 0 {
            let dt = beat.tMs - beats[index - 1].tMs
            return "rr \(beat.rrMs)  dt \(dt)  \(beat.source.rawValue)"
        }
        return "rr \(beat.rrMs)  \(beat.source.rawValue)"
    }

    /// For WORK_PACKAGES P1 acceptance: compare with the heart rate on Home.
    private func medianHRText(now: Date) -> String {
        let since = BeatHub.unixMs(now) - 30_000
        let rr = hub.recent(sinceMs: since).map { Double($0.rrMs) }.sorted()
        guard !rr.isEmpty else { return "-" }
        let mid = rr.count / 2
        let median = rr.count % 2 == 1 ? rr[mid] : (rr[mid - 1] + rr[mid]) / 2
        guard median > 0 else { return "-" }
        return String(format: "%.0f bpm (%ld beats)", 60000 / median, rr.count)
    }
}
