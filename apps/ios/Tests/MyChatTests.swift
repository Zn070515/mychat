import XCTest
@testable import MyChat

final class MyChatTests: XCTestCase {
    func testAppName() {
        XCTAssertEqual(MyChatApp.appName, "MyChat")
    }
}
