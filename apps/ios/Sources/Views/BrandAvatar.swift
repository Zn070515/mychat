import SwiftUI

/// Minimal presence mark for 大肥鱼. Fixed size so bubble runs keep one gutter.
struct BrandAvatar: View {
    var size: CGFloat = 28

    var body: some View {
        ZStack {
            Circle()
                .fill(MCColor.accent.opacity(0.14))
            Image(systemName: "fish.fill")
                .font(.system(size: size * 0.46, weight: .medium))
                .foregroundStyle(MCColor.accent)
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}
