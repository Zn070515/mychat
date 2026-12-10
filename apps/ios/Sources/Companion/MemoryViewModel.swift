import Foundation
import Observation

/// Read-only projection state. Nothing here is persisted: the gateway and
/// Aurabot remain authoritative, and a short in-memory TTL only avoids
/// refetching when switching tabs.
@MainActor
@Observable
final class MemoryViewModel {
    private(set) var insights: [InsightPerson] = []
    private(set) var memories: [MemoryFact] = []
    private(set) var timeline: [TimelineEntry] = []
    private(set) var people: [PersonOverview] = []

    private(set) var isLoading = false
    private(set) var lastUpdated: Date?
    private(set) var errorMessage: String?
    private(set) var partialFailure = false

    private let api: CompanionAPI
    private let cacheLifetime: TimeInterval = 30

    init(api: CompanionAPI = .shared) {
        self.api = api
    }

    var isEmpty: Bool {
        insights.isEmpty && memories.isEmpty && timeline.isEmpty && people.isEmpty
    }

    func load(force: Bool = false) async {
        if isLoading { return }
        if !force, let lastUpdated, Date().timeIntervalSince(lastUpdated) < cacheLifetime {
            return
        }

        isLoading = true
        errorMessage = nil
        partialFailure = false

        async let insightsTask = fetchInsights()
        async let memoriesTask = fetchMemories()
        async let timelineTask = fetchTimeline()
        async let peopleTask = fetchPeople()

        let results = await (insightsTask, memoriesTask, timelineTask, peopleTask)

        var failures = 0
        switch results.0 {
        case .success(let value): insights = value
        case .failure(let error): failures += 1; note(error)
        }
        switch results.1 {
        case .success(let value): memories = value
        case .failure(let error): failures += 1; note(error)
        }
        switch results.2 {
        case .success(let value): timeline = value
        case .failure(let error): failures += 1; note(error)
        }
        switch results.3 {
        case .success(let value): people = value
        case .failure(let error): failures += 1; note(error)
        }

        if failures < 4 {
            lastUpdated = Date()
        }
        partialFailure = failures > 0 && failures < 4
        if failures == 4, errorMessage == nil {
            errorMessage = "暂时读不到记忆"
        }

        isLoading = false
    }

    private func note(_ error: Error) {
        if errorMessage == nil {
            errorMessage = (error as? LocalizedError)?.errorDescription ?? "读取失败"
        }
    }

    private func fetchInsights() async -> Result<[InsightPerson], Error> {
        do {
            return .success(try await api.insights(limit: 50).items)
        } catch {
            return .failure(error)
        }
    }

    private func fetchMemories() async -> Result<[MemoryFact], Error> {
        do {
            return .success(try await api.memories(limit: 50).items)
        } catch {
            return .failure(error)
        }
    }

    private func fetchTimeline() async -> Result<[TimelineEntry], Error> {
        do {
            return .success(try await api.timeline(limit: 50).list)
        } catch {
            return .failure(error)
        }
    }

    private func fetchPeople() async -> Result<[PersonOverview], Error> {
        do {
            return .success(try await api.people().list)
        } catch {
            return .failure(error)
        }
    }
}
