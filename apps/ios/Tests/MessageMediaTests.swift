import XCTest
@testable import MyChat

final class MessageMediaTests: XCTestCase {
    func testGatewayMessageDecodesVoiceSegments() throws {
        let json = """
        {"id":"m1","seq":5,"conversation_id":"main","direction":"out",
        "sender":"bot","type":"text","text":"[语音]",
        "created_at":"2026-12-10T10:00:00.000Z",
        "segments":[{"kind":"voice","attachment_id":"att_1","duration_ms":3200}],
        "attachments":[{"id":"att_1","kind":"voice","mime":"audio/mpeg","size":3,
        "url":"/v1/media/att_1"}]}
        """
        let gateway = try JSONDecoder().decode(GatewayMessage.self, from: Data(json.utf8))
        let message = try XCTUnwrap(Message(gateway: gateway))

        XCTAssertEqual(message.storedSegments.first?.kind, "voice")
        XCTAssertEqual(message.voiceAttachment?.id, "att_1")
        XCTAssertEqual(message.voiceAttachment?.durationMS, 3200)
        XCTAssertFalse(message.hasImageSegment)
    }

    func testTextMessageHasNoVoiceAttachment() throws {
        let json = """
        {"id":"m2","seq":6,"conversation_id":"main","direction":"out",
        "sender":"bot","type":"text","text":"你好",
        "created_at":"2026-12-10T10:00:01.000Z"}
        """
        let gateway = try JSONDecoder().decode(GatewayMessage.self, from: Data(json.utf8))
        let message = try XCTUnwrap(Message(gateway: gateway))

        XCTAssertNil(message.voiceAttachment)
        XCTAssertTrue(message.storedSegments.isEmpty)
    }
}
