import SwiftUI

extension UnevenRoundedRectangle {
    /// Shared bubble geometry: the corners that face the run get tucked.
    static func chat(isBot: Bool, shape: ChatRow.RunShape) -> UnevenRoundedRectangle {
        let loose = MCTheme.Radius.l
        let tight = MCTheme.Radius.tucked

        if isBot {
            return UnevenRoundedRectangle(
                topLeadingRadius: shape.isFirst ? loose : tight,
                bottomLeadingRadius: shape.isLast ? loose : tight,
                bottomTrailingRadius: loose,
                topTrailingRadius: loose,
                style: .continuous
            )
        }

        return UnevenRoundedRectangle(
            topLeadingRadius: loose,
            bottomLeadingRadius: loose,
            bottomTrailingRadius: shape.isLast ? loose : tight,
            topTrailingRadius: shape.isFirst ? loose : tight,
            style: .continuous
        )
    }
}
