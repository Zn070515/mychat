import SwiftUI

/// ArtFlow's active state (`scale: .97`) translated to SwiftUI. Keeps press
/// feedback visual instead of relying on a haptic alone.
struct PressableButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(MCTheme.Motion.quick, value: configuration.isPressed)
    }
}
