import SwiftUI
import UIKit

/// Two-layer tokens: primitives live inside `MCColor`/`MCSpace` and views only
/// reference semantic roles. Values follow the ArtFlow token scale (4/8/12/16/
/// 24/32 spacing, 12/14/16/20 type, 120/180ms motion) so MyChat has one rhythm
/// instead of per-view numbers.
enum MCTheme {
    enum Space {
        static let xxs: CGFloat = 2
        static let xs: CGFloat = 4
        static let s: CGFloat = 8
        static let m: CGFloat = 12
        static let l: CGFloat = 16
        static let xl: CGFloat = 24
        static let xxl: CGFloat = 32
    }

    enum Radius {
        static let s: CGFloat = 8
        static let m: CGFloat = 12
        static let l: CGFloat = 18
        /// Corners that tuck into a neighbouring bubble in the same run.
        static let tucked: CGFloat = 6
    }

    enum Motion {
        static let quick = Animation.smooth(duration: 0.18)
        static let standard = Animation.smooth(duration: 0.24)
    }
}

/// Semantic color roles. Light mode is warm parchment, dark mode is ink; the
/// outgoing bubble always pairs a dark teal fill with near-white text so the
/// body copy clears 4.5:1 (the old white-on-system-teal pair was ~1.9:1).
enum MCColor {
    static let page = dynamic(0xF4F1EA, 0x0C0E10)
    static let surface = dynamic(0xFFFFFF, 0x14171A)
    static let surfaceRaised = dynamic(0xFFFFFF, 0x1A1E22)
    static let line = dynamic(0xE4DFD5, 0x2A2F35)
    static let text = dynamic(0x17191B, 0xF3EFE7)
    static let textMuted = dynamic(0x5D6167, 0xA6A29A)
    static let accent = dynamic(0x0E6B73, 0x6FE0DA)
    static let accentContrast = dynamic(0xFFFFFF, 0x06201F)
    static let outgoingBubble = dynamic(0x0E6B73, 0x0F5E66)
    static let outgoingText = dynamic(0xFFFFFF, 0xF2FBFA)
    static let danger = dynamic(0xB3261E, 0xFFB4AB)
    static let warning = dynamic(0xB25000, 0xF4C96C)
    static let success = dynamic(0x1D7D34, 0x7DDBA2)

    private static func dynamic(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light)
        })
    }
}

private extension UIColor {
    convenience init(hex: UInt32) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: 1
        )
    }
}
