#if canImport(EvenKeelKit)
import EvenKeelKit
#endif
import SwiftUI

// The Heat Poster building blocks (SPEC section 9, CONTRACTS 7 "Theme"). Every screen is a PosterScreen: paper,
// a condensed black title, a 3 pt ink rule, and one colour block. Nothing here is rounded, nothing is blurred.

// MARK: - Screen

/// A paper page that scrolls, with the screen's title in the display face under the SIMULATED chip (shown while
/// simulated beats are on, debug builds only).
struct PosterScreen<Content: View>: View {
    private let title: String
    private let content: Content

    init(_ title: String, @ViewBuilder content: () -> Content) {
        self.title = title
        self.content = content()
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                if showsSimulatedChip {
                    Chip(Wording.simChip, simulated: true)
                }
                Text(title)
                    .font(Theme.display(52))
                    .textCase(.uppercase)
                    .foregroundStyle(Theme.ink)
                    .lineLimit(2)
                    .minimumScaleFactor(0.5)
                    .accessibilityAddTraits(.isHeader)
                PosterRule()
                content
            }
            .padding(.horizontal, Theme.gutter)
            .padding(.top, 8)
            .padding(.bottom, 32)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(Theme.paper.ignoresSafeArea())
        .foregroundStyle(Theme.ink)
        .tint(Theme.ink)
        .toolbarBackground(Theme.paper, for: .navigationBar)
        .navigationBarTitleDisplayMode(.inline)
    }

    /// `BeatHub.isSimulated` is a debug-only switch (CONTRACTS 7); release builds never show the chip.
    private var showsSimulatedChip: Bool {
        #if DEBUG
        return BeatHub.shared.isSimulated   // Stream/BeatHub.swift declares it in every build; only DEBUG sets it
        #else
        return false
        #endif
    }
}

// MARK: - Colour block

/// One solid block of heat colour with a 3 pt ink border and a hard ink shadow 5 pt right and down.
/// Text inside is `onTone`: `Theme.onInk` on blue or black, `Theme.ink` (the default) on pink, red, orange, yellow.
struct PosterBlock<Content: View>: View {
    private let tone: Color
    private let onTone: Color
    private let content: Content

    init(tone: Color, onTone: Color = Theme.ink, @ViewBuilder content: () -> Content) {
        self.tone = tone
        self.onTone = onTone
        self.content = content()
    }

    var body: some View {
        content
            .foregroundStyle(onTone)
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(tone)
            .overlay(Rectangle().strokeBorder(Theme.ink, lineWidth: Theme.ruleWidth))
            .background(
                Rectangle()
                    .fill(Theme.ink)
                    .offset(x: Theme.printOffset, y: Theme.printOffset)
            )
            // Room for the printed shadow so the next element does not sit on it.
            .padding(.trailing, Theme.printOffset)
            .padding(.bottom, Theme.printOffset)
    }
}

// MARK: - Buttons

/// Black block with on-ink condensed caps; the quiet variant is lifted paper with a 2 pt ink border.
/// The black button is full width (two side by side in an HStack share it); the quiet one hugs its label
/// (at least 44 pt square), so `HStack { Spacer(); Button("CLOSE") {...} }` puts it on the right.
/// Moves 2 pt right and down while pressed.
struct PosterButtonStyle: ButtonStyle {
    private let quiet: Bool

    init(quiet: Bool = false) {
        self.quiet = quiet
    }

    func makeBody(configuration: Configuration) -> some View {
        PosterButtonBody(configuration: configuration, quiet: quiet)
    }
}

private struct PosterButtonBody: View {
    let configuration: ButtonStyleConfiguration
    let quiet: Bool

    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let pressed = configuration.isPressed && isEnabled
        configuration.label
            .font(Theme.display(quiet ? 18 : 22))
            .textCase(.uppercase)
            .tracking(0.8)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .foregroundStyle(quiet ? Theme.ink : Theme.onInk)
            .padding(.horizontal, 18)
            .frame(minWidth: 44, maxWidth: quiet ? nil : .infinity, minHeight: quiet ? 44 : 56)
            .background(quiet ? Theme.paperHi : Theme.ink)
            .overlay {
                if quiet {
                    Rectangle().strokeBorder(Theme.ink, lineWidth: 2)
                }
            }
            .contentShape(Rectangle())
            .offset(x: pressed ? Theme.pressOffset : 0, y: pressed ? Theme.pressOffset : 0)
            .opacity(isEnabled ? 1 : 0.55)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.12), value: pressed)
    }
}

// MARK: - Stamp

/// Bordered caps rotated -4 degrees, on receipt paper so it reads on any background. Lands with a short
/// overshoot (scale 1.8 to 1) when it appears; with Reduce Motion on it is simply there.
/// The animation runs once per view identity: give a slot `.id(text)` if its stamp should land again when the
/// text changes.
struct StampView: View {
    private let text: String
    private let color: Color
    private let large: Bool

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var landed = false

    init(_ text: String, color: Color = Theme.stampHeld, large: Bool = false) {
        self.text = text
        self.color = color
        self.large = large
    }

    var body: some View {
        let shown = landed || reduceMotion
        Text(text)
            .font(Theme.display(large ? 44 : 20))
            .textCase(.uppercase)
            .tracking(large ? 2 : 1.2)
            .lineLimit(1)
            .minimumScaleFactor(0.5)
            .foregroundStyle(color)
            .padding(.horizontal, large ? 16 : 10)
            .padding(.vertical, large ? 8 : 4)
            .background(Theme.receipt)
            .overlay(Rectangle().strokeBorder(color, lineWidth: large ? 4 : 3))
            .rotationEffect(.degrees(-4))
            .scaleEffect(shown ? 1 : 1.8)
            .opacity(shown ? 1 : 0)
            .onAppear {
                guard !landed else { return }
                if reduceMotion {
                    landed = true
                } else {
                    withAnimation(.spring(response: 0.28, dampingFraction: 0.55)) {
                        landed = true
                    }
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(text)
    }
}

// MARK: - Chip

/// A small mono label. `simulated: true` gives the striped yellow chip that anything simulated or replayed wears.
struct Chip: View {
    private let text: String
    private let simulated: Bool

    init(_ text: String, simulated: Bool = false) {
        self.text = text
        self.simulated = simulated
    }

    var body: some View {
        Text(text)
            .font(Theme.mono(13).weight(.bold))
            .textCase(.uppercase)
            .tracking(0.8)
            .lineLimit(1)
            .foregroundStyle(Theme.ink)
            .padding(.horizontal, 9)
            .frame(minHeight: 26)
            .background {
                if simulated {
                    SimulatedStripes()
                } else {
                    Theme.paperHi
                }
            }
            .overlay(Rectangle().strokeBorder(Theme.ink, lineWidth: 1.5))
            .fixedSize()
    }
}

private struct SimulatedStripes: View {
    var body: some View {
        ZStack {
            Theme.heatYellow
            DiagonalStripes(spacing: 6.5)
                .stroke(Theme.ink.opacity(0.16), lineWidth: 1.5)
        }
        .clipped()
    }
}

private struct DiagonalStripes: Shape {
    var spacing: CGFloat

    func path(in rect: CGRect) -> Path {
        var path = Path()
        guard spacing > 0, rect.height > 0 else { return path }
        var x = rect.minX - rect.height
        while x < rect.maxX {
            path.move(to: CGPoint(x: x, y: rect.maxY))
            path.addLine(to: CGPoint(x: x + rect.height, y: rect.minY))
            x += spacing
        }
        return path
    }
}

// MARK: - Receipt

/// A till receipt lying on the paper: torn top and bottom edges, receipt paper, mono type, dashed cut lines,
/// a hard ink offset under it. Put `ReceiptRow`s and `Text`s inside.
struct ReceiptSheet<Content: View>: View {
    private let title: String
    private let content: Content

    init(title: String, @ViewBuilder content: () -> Content) {
        self.title = title
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text(title)
                .font(Theme.display(26))
                .textCase(.uppercase)
                .foregroundStyle(Theme.ink)
                .accessibilityAddTraits(.isHeader)
            CutLine()
                .padding(.vertical, 12)
            VStack(alignment: .leading, spacing: 0) {
                content
            }
            CutLine()
                .padding(.top, 12)
        }
        .font(Theme.mono(15))
        .foregroundStyle(Theme.ink)
        .padding(.horizontal, 18)
        .padding(.vertical, 18 + TornPaper.tooth)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(TornPaper().fill(Theme.receipt))
        .background(
            TornPaper()
                .fill(Theme.ink)
                .offset(x: 4, y: 4)
        )
        .padding(.trailing, 4)
        .padding(.bottom, 4)
    }
}

/// One receipt line: label on the left, value on the right in bold, a dotted leader between.
struct ReceiptRow: View {
    private let label: String
    private let value: String

    init(_ label: String, _ value: String) {
        self.label = label
        self.value = value
    }

    var body: some View {
        HStack(alignment: .lastTextBaseline, spacing: 6) {
            Text(label)
                .foregroundStyle(Theme.ink2)
                .fixedSize(horizontal: false, vertical: true)
            HorizontalLine()
                .stroke(Theme.ink3, style: StrokeStyle(lineWidth: 2, dash: [2, 3]))
                .frame(minWidth: 12, maxWidth: .infinity)
                .frame(height: 2)
                // Sit the leader 3 pt above the text baseline.
                .alignmentGuide(.lastTextBaseline) { d in d[.bottom] + 3 }
            Text(value)
                .fontWeight(.heavy)
                .foregroundStyle(Theme.ink)
                .multilineTextAlignment(.trailing)
                .layoutPriority(1)
        }
        .font(Theme.mono(15))
        .padding(.vertical, 5)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(label): \(value)")
    }
}

/// A 3 pt ink line across the width.
struct PosterRule: View {
    init() {}

    var body: some View {
        Rectangle()
            .fill(Theme.ink)
            .frame(maxWidth: .infinity)
            .frame(height: Theme.ruleWidth)
            .accessibilityHidden(true)
    }
}

// MARK: - Private shapes

private struct CutLine: View {
    var body: some View {
        HorizontalLine()
            .stroke(Theme.ink3, style: StrokeStyle(lineWidth: 2, dash: [6, 4]))
            .frame(height: 2)
            .frame(maxWidth: .infinity)
            .accessibilityHidden(true)
    }
}

private struct HorizontalLine: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.midY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
        return path
    }
}

/// A rectangle with zig-zag top and bottom edges, like paper torn off a till roll.
private struct TornPaper: Shape {
    static let tooth: CGFloat = 6

    func path(in rect: CGRect) -> Path {
        let tooth = TornPaper.tooth
        var path = Path()
        guard rect.width > 0, rect.height > tooth * 2 else {
            path.addRect(rect)
            return path
        }
        let count = max(1, Int((rect.width / (tooth * 2)).rounded()))
        let step = rect.width / CGFloat(count)

        path.move(to: CGPoint(x: rect.minX, y: rect.minY + tooth))
        for i in 0..<count {
            let x0 = rect.minX + CGFloat(i) * step
            path.addLine(to: CGPoint(x: x0 + step / 2, y: rect.minY))
            path.addLine(to: CGPoint(x: x0 + step, y: rect.minY + tooth))
        }
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - tooth))
        for i in 0..<count {
            let x0 = rect.maxX - CGFloat(i) * step
            path.addLine(to: CGPoint(x: x0 - step / 2, y: rect.maxY))
            path.addLine(to: CGPoint(x: x0 - step, y: rect.maxY - tooth))
        }
        path.closeSubpath()
        return path
    }
}
