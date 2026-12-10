import XCTest
@testable import MyChat

final class VoiceBubbleMetricsTests: XCTestCase {
    func testSecondsRoundUpWithFloorOne() {
        XCTAssertEqual(VoiceBubbleMetrics.seconds(nil), 1)
        XCTAssertEqual(VoiceBubbleMetrics.seconds(0), 1)
        XCTAssertEqual(VoiceBubbleMetrics.seconds(1), 1)
        XCTAssertEqual(VoiceBubbleMetrics.seconds(3200), 4)
        XCTAssertEqual(VoiceBubbleMetrics.seconds(60_000), 60)
    }

    func testWidthGrowsWithDurationAndCapsAtAMinute() {
        XCTAssertEqual(
            VoiceBubbleMetrics.width(1),
            CGFloat(128 + 92.0 / 60.0),
            accuracy: 0.001
        )
        XCTAssertEqual(VoiceBubbleMetrics.width(60), 220, accuracy: 0.001)
        XCTAssertEqual(VoiceBubbleMetrics.width(600), VoiceBubbleMetrics.width(60))
        XCTAssertEqual(VoiceBubbleMetrics.width(0), VoiceBubbleMetrics.width(1))
    }
}
