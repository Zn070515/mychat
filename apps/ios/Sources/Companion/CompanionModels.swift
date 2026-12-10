import Foundation

// Read-only projections served by the gateway. The client never merges or
// edits these locally: Aurabot owns the data, the gateway caches the
// projection for 60s, and this layer only decodes it.

struct CompanionMemories: Decodable {
    let ok: Bool
    let items: [MemoryFact]
    let total: Int?
}

struct MemoryFact: Decodable, Identifiable {
    let id: String?
    let text: String?
    let aboutName: String?
    let importance: Int?
    let tags: [String]
    let source: String?
    let at: Double?
    let tier: Int?

    var stableID: String {
        id ?? "\(Int(at ?? 0))-\(text?.prefix(16) ?? "")"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        id = c.string("id") ?? c.string("memory_id")
        text = c.string("text") ?? c.string("content") ?? c.string("fact") ?? c.string("summary")
        aboutName = c.string("aboutName") ?? c.string("about") ?? c.string("name")
        importance = c.int("importance")
        tags = c.stringArray("tags")
        source = c.string("source")
        at = c.epoch("at") ?? c.epoch("createdAt") ?? c.epoch("time")
        tier = c.int("tier")
    }
}

struct CompanionInsights: Decodable {
    let ok: Bool
    let items: [InsightPerson]
    let styles: [String: [String]]?
}

struct InsightPerson: Decodable, Identifiable {
    let key: String
    let name: String?
    let list: [InsightItem]

    var id: String { key }
    var stableID: String { key }
}

struct InsightItem: Decodable, Identifiable {
    let id: String?
    let text: String
    let at: Double?

    var stableID: String { id ?? text }
}

struct CompanionTimeline: Decodable {
    let ok: Bool
    let list: [TimelineEntry]
    let total: Int?
}

struct TimelineEntry: Decodable, Identifiable {
    let id: String?
    let text: String?
    let kind: String?
    let at: Double?

    var stableID: String { id ?? "\(Int(at ?? 0))-\(text?.prefix(16) ?? "")" }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: AnyKey.self)
        id = c.string("id")
        text = c.string("text") ?? c.string("title") ?? c.string("summary") ?? c.string("content")
        kind = c.string("kind") ?? c.string("type")
        at = c.epoch("at") ?? c.epoch("time") ?? c.epoch("createdAt")
    }
}

struct CompanionPeople: Decodable {
    let ok: Bool
    let list: [PersonOverview]
}

struct PersonOverview: Decodable, Identifiable {
    let qq: String?
    let name: String?
    let interactions: Int?
    let closeness: Double?
    let isOwner: Bool?
    let tags: [String]?

    var id: String { stableID }
    var stableID: String { qq ?? name ?? "unknown" }
}

struct CompanionMood: Decodable {
    let ok: Bool
    let items: [MoodItem]
}

struct MoodItem: Decodable, Identifiable {
    let key: String
    let label: String
    let icon: String?
    let valence: Double?
    let arousal: Double?
    let value: Double?

    var id: String { stableID }
    var stableID: String { key }
}

// MARK: - Tolerant key access

private struct AnyKey: CodingKey {
    let stringValue: String
    var intValue: Int? { nil }

    init(_ key: String) {
        self.stringValue = key
    }

    init?(stringValue: String) {
        self.stringValue = stringValue
    }

    init?(intValue: Int) {
        nil
    }
}

private extension KeyedDecodingContainer where K == AnyKey {
    func string(_ key: String) -> String? {
        if let value = try? decodeIfPresent(String.self, forKey: AnyKey(key)) {
            return value
        }
        if let value = try? decodeIfPresent(Int.self, forKey: AnyKey(key)) {
            return String(value)
        }
        return nil
    }

    func int(_ key: String) -> Int? {
        if let value = try? decodeIfPresent(Int.self, forKey: AnyKey(key)) {
            return value
        }
        if let value = try? decodeIfPresent(String.self, forKey: AnyKey(key)) {
            return Int(value)
        }
        if let value = try? decodeIfPresent(Double.self, forKey: AnyKey(key)) {
            return Int(value)
        }
        return nil
    }

    func stringArray(_ key: String) -> [String] {
        if let value = try? decodeIfPresent([String].self, forKey: AnyKey(key)) {
            return value
        }
        if let value = try? decodeIfPresent(String.self, forKey: AnyKey(key)) {
            return value.isEmpty ? [] : [value]
        }
        return []
    }

    func epoch(_ key: String) -> Double? {
        if let value = try? decodeIfPresent(Double.self, forKey: AnyKey(key)) {
            return value
        }
        if let value = try? decodeIfPresent(Int.self, forKey: AnyKey(key)) {
            return Double(value)
        }
        guard let text = try? decodeIfPresent(String.self, forKey: AnyKey(key)) else {
            return nil
        }
        if let numeric = Double(text) {
            return numeric
        }
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: text) {
            return date.timeIntervalSince1970 * 1000
        }
        return ISO8601DateFormatter().date(from: text).map { $0.timeIntervalSince1970 * 1000 }
    }
}
