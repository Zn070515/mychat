import SwiftData
import XCTest
@testable import MyChat

final class MyChatTests: XCTestCase {
    func testAppName() {
        XCTAssertEqual(MyChatApp.appName, "MyChat")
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
