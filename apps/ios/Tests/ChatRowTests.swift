import XCTest
@testable import MyChat

final class ChatRowTests: XCTestCase {
    private let base = Date(timeIntervalSince1970: 1_800_000_000)

    private func message(
        _ seq: Int,
        sender: String = "bot",
        clientMsgId: String? = nil,
        at date: Date
    ) -> Message {
        Message(
            seq: seq,
            id: "m-\(seq)",
            conversationId: "main",
            direction: sender == "bot" ? "in" : "out",
            sender: sender,
            type: "text",
            text: "text-\(seq)",
            clientMsgId: clientMsgId,
            botMessageId: nil,
            createdAt: date
        )
    }

    private func messageShapes(in rows: [ChatRow]) -> [ChatRow.RunShape] {
        rows.compactMap { row in
            if case .message(_, let shape) = row.content { return shape }
            return nil
        }
    }

    private func pendingShapes(in rows: [ChatRow]) -> [ChatRow.RunShape] {
        rows.compactMap { row in
            if case .pending(_, let shape) = row.content { return shape }
            return nil
        }
    }

    private func separatorLabels(in rows: [ChatRow]) -> [String] {
        rows.compactMap { row in
            if case .day(let label) = row.content { return label }
            return nil
        }
    }

    func testConsecutiveBotMessagesShareOneRun() {
        let rows = ChatRowBuilder.rows(
            messages: [
                message(1, at: base),
                message(2, at: base.addingTimeInterval(60)),
                message(3, at: base.addingTimeInterval(120))
            ],
            pending: [],
            now: base.addingTimeInterval(180)
        )

        XCTAssertEqual(rows.count, 4) // one separator + three bubbles
        XCTAssertEqual(messageShapes(in: rows), [
            ChatRow.RunShape(isFirst: true, isLast: false),
            ChatRow.RunShape(isFirst: false, isLast: false),
            ChatRow.RunShape(isFirst: false, isLast: true)
        ])
        XCTAssertEqual(separatorLabels(in: rows).count, 1)
    }

    func testGapLongerThanFiveMinutesStartsANewRunWithItsOwnTimestamp() {
        let rows = ChatRowBuilder.rows(
            messages: [
                message(1, at: base),
                message(2, at: base.addingTimeInterval(ChatRowBuilder.runGap + 100))
            ],
            pending: [],
            now: base.addingTimeInterval(1000)
        )

        XCTAssertEqual(messageShapes(in: rows), [.single, .single])
        XCTAssertEqual(separatorLabels(in: rows).count, 2)
    }

    func testSenderChangeBreaksTheRun() {
        let rows = ChatRowBuilder.rows(
            messages: [
                message(1, sender: "bot", at: base),
                message(2, sender: "user", at: base.addingTimeInterval(30))
            ],
            pending: [],
            now: base.addingTimeInterval(60)
        )

        XCTAssertEqual(messageShapes(in: rows), [.single, .single])
    }

    func testNewDayStartsANewRunAndLabelsYesterdayAndToday() throws {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current

        let now = try XCTUnwrap(
            calendar.date(from: DateComponents(year: 2026, month: 12, day: 10, hour: 15))
        )
        let yesterdayEvening = try XCTUnwrap(
            calendar.date(from: DateComponents(year: 2026, month: 12, day: 9, hour: 23, minute: 58))
        )
        let todayMorning = try XCTUnwrap(
            calendar.date(from: DateComponents(year: 2026, month: 12, day: 10, hour: 0, minute: 3))
        )

        let rows = ChatRowBuilder.rows(
            messages: [
                message(1, at: yesterdayEvening),
                message(2, at: todayMorning)
            ],
            pending: [],
            calendar: calendar,
            now: now
        )

        let labels = separatorLabels(in: rows)
        XCTAssertEqual(labels.count, 2)
        XCTAssertTrue(labels[0].hasPrefix("昨天"))
        XCTAssertTrue(labels[1].hasPrefix("今天"))
        XCTAssertEqual(messageShapes(in: rows), [.single, .single])
    }

    func testPendingMessagesUseTheirOwnRunShapeAndAppearAfterConfirmedMessages() {
        let rows = ChatRowBuilder.rows(
            messages: [message(1, sender: "user", at: base)],
            pending: [
                PendingMessage(clientMsgId: "p1", text: "a", createdAt: base.addingTimeInterval(10)),
                PendingMessage(clientMsgId: "p2", text: "b", createdAt: base.addingTimeInterval(20)),
                PendingMessage(clientMsgId: "p3", text: "c", createdAt: base.addingTimeInterval(600))
            ],
            now: base.addingTimeInterval(700)
        )

        XCTAssertEqual(rows.count, 5) // separator + confirmed + three pending bubbles
        XCTAssertEqual(pendingShapes(in: rows), [
            ChatRow.RunShape(isFirst: true, isLast: false),
            ChatRow.RunShape(isFirst: false, isLast: true),
            .single
        ])
    }

    func testPendingRowDisappearsOnceItsMessageIsConfirmed() {
        let rows = ChatRowBuilder.rows(
            messages: [
                message(1, sender: "user", clientMsgId: "c1", at: base)
            ],
            pending: [
                PendingMessage(clientMsgId: "c1", text: "text-1", createdAt: base.addingTimeInterval(5))
            ],
            now: base.addingTimeInterval(10)
        )

        XCTAssertEqual(messageShapes(in: rows).count, 1)
        XCTAssertTrue(pendingShapes(in: rows).isEmpty)
    }

    func testEmptyTranscriptProducesNoRows() {
        let rows = ChatRowBuilder.rows(messages: [], pending: [], now: base)
        XCTAssertTrue(rows.isEmpty)
    }
}
