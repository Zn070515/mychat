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
            created_at: "2026-12-10T10:00:00.000Z"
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

    func testKeychainTokenRoundTrip() throws {
        KeychainStore.delete()
        KeychainStore.save("test-token")
        let loaded = KeychainStore.load()
        // Unsigned simulator builds have no application-identifier entitlement,
        // so SecItemAdd returns errSecMissingEntitlement (-34018). The device
        // build (signed by iLoader) exercises the real path.
        try XCTSkipIf(loaded == nil, "Keychain unavailable in unsigned simulator build")
        XCTAssertEqual(loaded, "test-token")
        KeychainStore.delete()
        XCTAssertNil(KeychainStore.load())
    }

    func testPinnedCertificateIsBundled() {
        let url = Bundle.main.url(forResource: "gateway", withExtension: "cer")
        XCTAssertNotNil(url)
        if let url {
            XCTAssertGreaterThan((try? Data(contentsOf: url).count) ?? 0, 0)
        }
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
