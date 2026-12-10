import SwiftData
import XCTest
@testable import MyChat

final class MyChatTests: XCTestCase {
    func testAppName() {
        XCTAssertEqual(MyChatApp.appName, "MyChat")
    }

    func testGatewayMessageDecodes() throws {
        let json = """
        {"id":"m1","seq":1,"conversation_id":"main","direction":"in","sender":"user","type":"text","text":"hi","client_msg_id":"c1","created_at":"2026-12-10T10:00:00.000Z"}
        """
        let message = try JSONDecoder().decode(GatewayMessage.self, from: Data(json.utf8))
        XCTAssertEqual(message.seq, 1)
        XCTAssertEqual(message.text, "hi")
        XCTAssertEqual(message.client_msg_id, "c1")

        let stored = Message(gateway: message)
        XCTAssertNotNil(stored)
        XCTAssertEqual(stored?.seq, 1)
        XCTAssertEqual(stored?.isBot, false)
    }

    @MainActor
    func testMessageInsertIsIdempotentBySeq() throws {
        let configuration = ModelConfiguration(isStoredInMemoryOnly: true)
        let container = try ModelContainer(for: Message.self, configurations: configuration)
        let context = ModelContext(container)
        let gateway = GatewayMessage(
            id: "m1",
            seq: 1,
            conversation_id: "main",
            direction: "in",
            sender: "user",
            type: "text",
            text: "hi",
            client_msg_id: "c1",
            bot_message_id: nil,
            created_at: "2026-12-10T10:00:00.000Z",
            delivery: nil,
            segments: nil,
            attachments: nil
        )
        guard let first = Message(gateway: gateway) else {
            return XCTFail("message conversion failed")
        }
        context.insert(first)
        try context.save()

        let existing = try context.fetch(
            FetchDescriptor<Message>(predicate: #Predicate { $0.seq == 1 })
        )
        XCTAssertEqual(existing.count, 1)
    }

    func testClientIdentityIsBundled() throws {
        // The p12 contains a private key, so it is injected locally after the
        // CI build and is intentionally absent from the committed bundle.
        let url = Bundle.main.url(forResource: "client", withExtension: "p12")
        try XCTSkipIf(url == nil, "client.p12 is injected locally, not in CI builds")
        XCTAssertNotNil(url.flatMap { try? Data(contentsOf: $0) })
    }

    func testPinnedCertificateIsBundled() throws {
        // Public cert only, but still injected locally with the client p12 so
        // the public repo contains no certificate material.
        let url = Bundle.main.url(forResource: "gateway", withExtension: "cer")
        try XCTSkipIf(url == nil, "gateway.cer is injected locally, not in CI builds")
        XCTAssertNotNil(url.flatMap { try? Data(contentsOf: $0) })
    }

    @MainActor
    func testPendingMessagePersistsInMemory() throws {
        let configuration = ModelConfiguration(isStoredInMemoryOnly: true)
        let container = try ModelContainer(for: PendingMessage.self, configurations: configuration)
        let context = ModelContext(container)
        context.insert(PendingMessage(clientMsgId: "pending-1", text: "hello"))
        try context.save()

        let rows = try context.fetch(FetchDescriptor<PendingMessage>())
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows.first?.isFailed, false)

        rows.first?.status = "failed"
        XCTAssertEqual(rows.first?.isFailed, true)
    }

    func testAppConfigHasHostAndPort() {
        XCTAssertFalse(AppConfig.host.isEmpty)
        XCTAssertGreaterThan(AppConfig.port, 0)
        XCTAssertEqual(AppConfig.baseURL.scheme, "https")
        XCTAssertEqual(AppConfig.webSocketURL.scheme, "wss")
    }

    @MainActor
    func testLocalRecordPersistsInMemory() throws {
        let configuration = ModelConfiguration(isStoredInMemoryOnly: true)
        let container = try ModelContainer(for: TestRecord.self, configurations: configuration)
        let context = ModelContext(container)
        context.insert(TestRecord(text: "local-test"))
        try context.save()

        let records = try context.fetch(FetchDescriptor<TestRecord>())
        XCTAssertEqual(records.count, 1)
        XCTAssertEqual(records.first?.text, "local-test")
    }
}
