import SwiftUI

/// Local "awaiting a reply" hint until the protocol grows a typing event.
/// The clock pauses under Reduce Motion, leaving three static dots.
struct TypingIndicator: View {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(alignment: .bottom, spacing: 6) {
            BrandAvatar()

            TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: reduceMotion)) { context in
                dots(phase: context.date.timeIntervalSinceReferenceDate)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 11)
            .background(
                RoundedRectangle(cornerRadius: MCTheme.Radius.l, style: .continuous)
                    .fill(MCColor.surfaceRaised)
            )
            .overlay(
                RoundedRectangle(cornerRadius: MCTheme.Radius.l, style: .continuous)
                    .stroke(MCColor.line, lineWidth: 0.5)
            )

            Spacer(minLength: 44)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("大肥鱼正在输入")
    }

    private func dots(phase: TimeInterval) -> some View {
        HStack(spacing: 4) {
            ForEach(0..<3, id: \.self) { index in
                Circle()
                    .fill(MCColor.textMuted)
                    .frame(width: 6, height: 6)
                    .opacity(reduceMotion ? 0.45 : opacity(phase: phase, index: index))
                    .offset(y: reduceMotion ? 0 : offset(phase: phase, index: index))
            }
        }
    }

    private func opacity(phase: TimeInterval, index: Int) -> Double {
        let t = phase * 2.4 - Double(index) * 0.35
        return 0.35 + 0.65 * (0.5 + 0.5 * sin(t))
    }

    private func offset(phase: TimeInterval, index: Int) -> CGFloat {
        let t = phase * 2.4 - Double(index) * 0.35
        return CGFloat(-1.5 * (0.5 + 0.5 * sin(t)))
    }
}
