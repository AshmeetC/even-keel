import SwiftUI

/// The Heat Poster look on the phone (SPEC section 9), the same tokens as `webapp/css/tokens.css`:
/// bone paper, black ink, one saturated block of heat colour per screen, till receipts.
///
/// Rules: no grey, radius 0, no blurred shadows. Rules are 3 pt ink. A colour block has a 3 pt ink border and a
/// hard ink shadow 5 pt right and down. Text on blue or black is `onInk`; on pink, red, orange, yellow it is `ink`.
/// If the team's "8272 theme" remark meant another design (RISKS R20), only the values in this file change.
enum Theme {
    // MARK: Paper and ink

    /// #F2E8D3: the page.
    static let paper = Theme.hex(0xF2E8D3)
    /// #FBF5E6: a lifted control (quiet button, chip).
    static let paperHi = Theme.hex(0xFBF5E6)
    /// #E6D9BE: a recess (the pacer column, "no readings").
    static let paperLo = Theme.hex(0xE6D9BE)
    /// #FFFCF2: receipts only.
    static let receipt = Theme.hex(0xFFFCF2)
    /// #0C0A08: text and rules.
    static let ink = Theme.hex(0x0C0A08)
    /// #3B3328: secondary text.
    static let ink2 = Theme.hex(0x3B3328)
    /// #5F5444: the lightest text allowed.
    static let ink3 = Theme.hex(0x5F5444)
    /// #FBF5E6: text on black or blue.
    static let onInk = Theme.hex(0xFBF5E6)

    // MARK: Heat (one block per screen)

    /// #1F3FE0: Breathe (the pacer).
    static let heatBlue = Theme.hex(0x1F3FE0)
    /// #E0218A: Rhythm.
    static let heatPink = Theme.hex(0xE0218A)
    /// #FF3D2E
    static let heatRed = Theme.hex(0xFF3D2E)
    /// #FF8A1F: Link RETRYING.
    static let heatOrange = Theme.hex(0xFF8A1F)
    /// #FFD21F: Home (heart rate), Link LIVE, the SIMULATED chip.
    static let heatYellow = Theme.hex(0xFFD21F)

    // MARK: Stamps only

    /// #0B6B41: a held / passed grade.
    static let stampHeld = Theme.hex(0x0B6B41)
    /// #8F5200: a weak grade.
    static let stampWeak = Theme.hex(0x8F5200)
    /// #C8170F: a stopped / failed grade.
    static let stampStopped = Theme.hex(0xC8170F)

    // MARK: Type

    /// Display face: system, black weight, condensed width. For titles, numerals and buttons; use with
    /// `.textCase(.uppercase)`.
    static func display(_ size: CGFloat) -> Font {
        .system(size: size, weight: .black).width(.condensed)
    }

    /// Receipts and readouts.
    static func mono(_ size: CGFloat) -> Font {
        .system(size: size, weight: .medium, design: .monospaced)
    }

    /// Body text: system regular 17.
    static let body: Font = .system(size: 17, weight: .regular)

    // MARK: Shape

    /// Width of an ink rule and of a colour block's border.
    static let ruleWidth: CGFloat = 3
    /// The hard print shadow under a colour block, right and down.
    static let printOffset: CGFloat = 5
    /// How far a pressed button moves, right and down.
    static let pressOffset: CGFloat = 2
    /// Page margin.
    static let gutter: CGFloat = 20

    // MARK: Private

    /// An opaque sRGB colour from 0xRRGGBB.
    private static func hex(_ value: UInt32) -> Color {
        Color(.sRGB,
              red: Double((value >> 16) & 0xFF) / 255,
              green: Double((value >> 8) & 0xFF) / 255,
              blue: Double(value & 0xFF) / 255,
              opacity: 1)
    }
}

extension View {
    /// For `List` and `Form`: hide the system background and put paper behind (SPEC section 9).
    func posterListBackground() -> some View {
        self.scrollContentBackground(.hidden)
            .background(Theme.paper)
    }
}
