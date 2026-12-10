import Foundation

/// A row in the transcript. Separators are rows too, so the view layer only
/// renders what the builder decided — grouping rules stay testable.
struct ChatRow: Identifiable {
    struct RunShape: Equatable {
        let isFirst: Bool
        let isLast: Bool

        static let single = RunShape(isFirst: true, isLast: true)
    }

    enum Content {
        case day(String)
        case message(Message, RunShape)
        case pending(PendingMessage, RunShape)
    }

    let id: String
    let content: Content
}

enum ChatRowBuilder {
    /// Consecutive messages from the same sender within this gap form one run.
    static let runGap: TimeInterval = 300

    static func rows(
        messages: [Message],
        pending: [PendingMessage],
        calendar: Calendar = .current,
        now: Date = .now
    ) -> [ChatRow] {
        var rows: [ChatRow] = []

        let shapes = shapes(for: messages, calendar: calendar)
        for index in messages.indices {
            let message = messages[index]
            let previous = index > 0 ? messages[index - 1] : nil
            let dayChanged = previous.map {
                !calendar.isDate($0.createdAt, inSameDayAs: message.createdAt)
            } ?? true

            if dayChanged {
                rows.append(
                    ChatRow(
                        id: "day-\(message.seq)",
                        content: .day("\(dayLabel(message.createdAt, calendar: calendar, now: now)) \(timeText(message.createdAt))")
                    )
                )
            } else if shapes[index].isFirst {
                rows.append(ChatRow(id: "time-\(message.seq)", content: .day(timeText(message.createdAt))))
            }

            rows.append(ChatRow(id: "m-\(message.seq)", content: .message(message, shapes[index])))
        }

        // A confirmed message carries the client_msg_id it was sent with. If
        // the pending row outlives its confirmation (failed save, race with
        // the WS echo), the transcript would show the same text twice.
        let confirmedClientIds = Set(messages.compactMap(\.clientMsgId))
        let visiblePending = pending.filter { !confirmedClientIds.contains($0.clientMsgId) }
        let pendingShapeList = pendingShapes(for: visiblePending)
        for index in visiblePending.indices {
            let message = visiblePending[index]
            rows.append(
                ChatRow(id: "p-\(message.clientMsgId)", content: .pending(message, pendingShapeList[index]))
            )
        }

        return rows
    }

    // MARK: - Grouping

    private static func shapes(for messages: [Message], calendar: Calendar) -> [ChatRow.RunShape] {
        var shapes = [ChatRow.RunShape](
            repeating: ChatRow.RunShape(isFirst: false, isLast: false),
            count: messages.count
        )
        guard !messages.isEmpty else { return shapes }

        for index in messages.indices {
            let isFirst = index == 0
                || !isSameRun(messages[index - 1], messages[index], calendar: calendar)
            let isLast = index == messages.count - 1
                || !isSameRun(messages[index], messages[index + 1], calendar: calendar)
            shapes[index] = ChatRow.RunShape(isFirst: isFirst, isLast: isLast)
        }
        return shapes
    }

    private static func pendingShapes(for pending: [PendingMessage]) -> [ChatRow.RunShape] {
        var shapes = [ChatRow.RunShape](
            repeating: ChatRow.RunShape(isFirst: false, isLast: false),
            count: pending.count
        )
        guard !pending.isEmpty else { return shapes }

        for index in pending.indices {
            let isFirst = index == 0
                || pending[index].createdAt.timeIntervalSince(pending[index - 1].createdAt) > runGap
            let isLast = index == pending.count - 1
                || pending[index + 1].createdAt.timeIntervalSince(pending[index].createdAt) > runGap
            shapes[index] = ChatRow.RunShape(isFirst: isFirst, isLast: isLast)
        }
        return shapes
    }

    private static func isSameRun(_ lhs: Message, _ rhs: Message, calendar: Calendar) -> Bool {
        lhs.isBot == rhs.isBot
            && calendar.isDate(lhs.createdAt, inSameDayAs: rhs.createdAt)
            && rhs.createdAt.timeIntervalSince(lhs.createdAt) <= runGap
    }

    // MARK: - Labels

    static func dayLabel(_ date: Date, calendar: Calendar = .current, now: Date = .now) -> String {
        if calendar.isDate(date, inSameDayAs: now) { return "今天" }
        if let yesterday = calendar.date(byAdding: .day, value: -1, to: now),
           calendar.isDate(date, inSameDayAs: yesterday) {
            return "昨天"
        }
        if calendar.component(.year, from: date) == calendar.component(.year, from: now) {
            return monthDayFormatter.string(from: date)
        }
        return yearMonthDayFormatter.string(from: date)
    }

    static func timeText(_ date: Date) -> String {
        timeFormatter.string(from: date)
    }

    private static let timeFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_Hans_CN")
        formatter.dateFormat = "HH:mm"
        return formatter
    }()

    private static let monthDayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_Hans_CN")
        formatter.dateFormat = "M月d日"
        return formatter
    }()

    private static let yearMonthDayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_Hans_CN")
        formatter.dateFormat = "yyyy年M月d日"
        return formatter
    }()
}
