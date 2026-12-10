import XCTest
@testable import MyChat

final class CompanionDecodingTests: XCTestCase {
    private let decoder = JSONDecoder()

    func testMemoriesDecodePrimaryShape() throws {
        let json = """
        {"ok":true,"items":[{"id":"f1","text":"喜欢猫","aboutName":"你",
        "importance":3,"tags":["偏好","生活"],"at":1796900000000}]}
        """
        let response = try decoder.decode(CompanionMemories.self, from: Data(json.utf8))

        XCTAssertTrue(response.ok)
        XCTAssertEqual(response.items.count, 1)
        XCTAssertEqual(response.items[0].text, "喜欢猫")
        XCTAssertEqual(response.items[0].aboutName, "你")
        XCTAssertEqual(response.items[0].tags, ["偏好", "生活"])
        XCTAssertEqual(response.items[0].at, 1_796_900_000_000)
    }

    func testMemoriesTolerateAlternateKeys() throws {
        let json = """
        {"ok":true,"items":[{"content":"直接说需求","createdAt":"2026-12-10T10:00:00.000Z"}]}
        """
        let response = try decoder.decode(CompanionMemories.self, from: Data(json.utf8))

        XCTAssertEqual(response.items.count, 1)
        XCTAssertEqual(response.items[0].text, "直接说需求")
        XCTAssertNotNil(response.items[0].at)
        XCTAssertGreaterThan(response.items[0].at ?? 0, 0)
    }

    func testInsightsDecode() throws {
        let json = """
        {"ok":true,"items":[{"key":"qq:1","name":"主人","list":[
        {"id":"i1","text":"说话简短直接","at":1796900000000}]}],
        "styles":{"qq:1":["常用祈使句"]}}
        """
        let response = try decoder.decode(CompanionInsights.self, from: Data(json.utf8))

        XCTAssertEqual(response.items.count, 1)
        XCTAssertEqual(response.items[0].name, "主人")
        XCTAssertEqual(response.items[0].list.first?.text, "说话简短直接")
        XCTAssertEqual(response.styles?["qq:1"], ["常用祈使句"])
    }

    func testPeopleDecode() throws {
        let json = """
        {"ok":true,"list":[{"qq":"10001","name":"主人","interactions":34,
        "closeness":22.5,"isOwner":true}]}
        """
        let response = try decoder.decode(CompanionPeople.self, from: Data(json.utf8))

        XCTAssertEqual(response.list.first?.name, "主人")
        XCTAssertEqual(response.list.first?.interactions, 34)
        XCTAssertEqual(response.list.first?.isOwner, true)
    }

    func testTimelineDecodes() throws {
        let json = """
        {"ok":true,"list":[{"id":"t1","text":"搬进了新的小窝","at":1796900000000}],"total":1}
        """
        let response = try decoder.decode(CompanionTimeline.self, from: Data(json.utf8))

        XCTAssertEqual(response.list.first?.text, "搬进了新的小窝")
        XCTAssertNotNil(response.list.first?.at)
    }

    func testMoodDecodes() throws {
        let json = """
        {"ok":true,"items":[{"key":"curious","label":"好奇","icon":"🤔",
        "valence":0.3,"arousal":0.6,"value":0.2}]}
        """
        let response = try decoder.decode(CompanionMood.self, from: Data(json.utf8))

        XCTAssertEqual(response.items.first?.label, "好奇")
        XCTAssertEqual(response.items.first?.value, 0.2)
    }
}
