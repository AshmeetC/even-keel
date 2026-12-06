#if canImport(EvenKeelKit)
import EvenKeelKit
#endif
import Foundation
import SwiftUI

/// The pacer (SPEC 6.2): a tall ink-ruled column on paper-lo with one solid blue block that rises from 18% to
/// 100% of the height during the in-breath and falls back during the out-breath, ease in-out. Beside it the
/// word IN or OUT and the seconds left in the phase.
///
/// Driven by `TimelineView(.animation)` reading `PacerClock`, the same clock the session's t0 comes from, so
/// the drawing cannot drift from the engine. No timer of its own, no vibration. With Reduce Motion on, the
/// block steps once a second (times are rounded down to whole seconds from t0).
struct PacerBlockView: View {
    let clock: PacerClock
    var columnHeight: CGFloat = 320

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    static let lowFraction: CGFloat = 0.18

    var body: some View {
        TimelineView(.animation(minimumInterval: reduceMotion ? 0.1 : nil, paused: false)) { context in
            let phase = clock.phase(atMs: shownMs(context.date))
            HStack(alignment: .center, spacing: 20) {
                column(fraction: PacerBlockView.fraction(phase))
                    .frame(width: 112, height: columnHeight)
                VStack(alignment: .leading, spacing: 4) {
                    Text(phase.breathIndex < 0 ? "READY" : (phase.isInhale ? "IN" : "OUT"))
                        .font(Theme.display(72))
                        .textCase(.uppercase)
                        .foregroundStyle(Theme.ink)
                    Text("\(Int(phase.secondsLeft.rounded(.up)))")
                        .font(Theme.display(56))
                        .monospacedDigit()
                        .foregroundStyle(Theme.ink2)
                    Text("SECONDS")
                        .font(Theme.mono(13))
                        .foregroundStyle(Theme.ink3)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(accessibilityText(phase))
        }
    }

    private func column(fraction: CGFloat) -> some View {
        GeometryReader { geo in
            ZStack(alignment: .bottom) {
                Rectangle().fill(Theme.paperLo)
                Rectangle()
                    .fill(Theme.heatBlue)
                    .frame(height: max(0, min(1, fraction)) * geo.size.height)
            }
            .overlay(Rectangle().stroke(Theme.ink, lineWidth: 3))
        }
    }

    /// Unix ms to show. Under Reduce Motion: whole seconds since t0, so the block moves once a second.
    private func shownMs(_ date: Date) -> Int64 {
        let ms = Int64((date.timeIntervalSince1970 * 1000).rounded())
        guard reduceMotion, ms > clock.t0Ms else { return ms }
        return clock.t0Ms + ((ms - clock.t0Ms) / 1000) * 1000
    }

    /// 0.18 at rest; rises to 1 over the in-breath, falls back over the out-breath. Ease in-out.
    static func fraction(_ phase: PacerClock.Phase) -> CGFloat {
        guard phase.breathIndex >= 0 else { return lowFraction }
        let p = max(0, min(1, phase.progress))
        let eased = 0.5 - 0.5 * cos(Double.pi * p)
        let span = 1 - lowFraction
        return phase.isInhale ? lowFraction + span * CGFloat(eased) : 1 - span * CGFloat(eased)
    }

    private func accessibilityText(_ phase: PacerClock.Phase) -> String {
        guard phase.breathIndex >= 0 else { return "Pacer about to start" }
        let left = Int(phase.secondsLeft.rounded(.up))
        return phase.isInhale ? "Breathe in, \(left) seconds left" : "Breathe out, \(left) seconds left"
    }
}
