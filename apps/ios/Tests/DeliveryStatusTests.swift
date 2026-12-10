import XCTest
@testable import MyChat

final class DeliveryStatusTests: XCTestCase {
    func testRuntimeFactsWinOverTransport() {
        XCTAssertEqual(DeliveryStatus.label(transport: "sent", runtime: "replied"), "已回复")
        XCTAssertEqual(DeliveryStatus.label(transport: "sent", runtime: "accepted"), "已送达")
    }

    func testTransportFactsAreUsedWithoutRuntimeConfirmation() {
        XCTAssertEqual(DeliveryStatus.label(transport: "sent", runtime: "unknown"), "已发送")
        XCTAssertEqual(DeliveryStatus.label(transport: "pending", runtime: "unknown"), "待发送")
    }

    func testFailuresAreExplicit() {
        XCTAssertEqual(DeliveryStatus.label(transport: "failed", runtime: "unknown"), "未发送")
        XCTAssertEqual(DeliveryStatus.label(transport: "sent", runtime: "failed"), "未送达")
    }

    func testNoProjectionMeansNoCaption() {
        XCTAssertNil(DeliveryStatus.label(transport: nil, runtime: nil))
        XCTAssertNil(DeliveryStatus.label(transport: "unexpected", runtime: "unknown"))
    }
}
