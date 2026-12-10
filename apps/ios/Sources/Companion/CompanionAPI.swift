import Foundation

enum CompanionAPIError: LocalizedError {
    case invalidURL
    case http(Int)
    case decoding

    var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "网关地址无效"
        case .http(503):
            return "大肥鱼暂时不可达"
        case .http:
            return "记忆读取失败，请稍后重试"
        case .decoding:
            return "记忆格式不兼容"
        }
    }
}

/// Read-only gateway client. nginx injects the bearer token for the
/// certificate-verified client, so there is no token in the app.
struct CompanionAPI {
    static let shared = CompanionAPI()

    private let session: URLSession
    private let decoder = JSONDecoder()

    init() {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 15
        configuration.waitsForConnectivity = true
        self.session = URLSession(
            configuration: configuration,
            delegate: PinnedSessionDelegate.shared,
            delegateQueue: nil
        )
    }

    func memories(limit: Int = 20) async throws -> CompanionMemories {
        try await get("/v1/companion/memories?limit=\(bounded(limit))")
    }

    func insights(limit: Int = 20) async throws -> CompanionInsights {
        try await get("/v1/companion/insights?limit=\(bounded(limit))")
    }

    func timeline(limit: Int = 20) async throws -> CompanionTimeline {
        try await get("/v1/companion/timeline?limit=\(bounded(limit))")
    }

    func people() async throws -> CompanionPeople {
        try await get("/v1/companion/persona-overview")
    }

    func mood() async throws -> CompanionMood {
        try await get("/v1/companion/mood")
    }

    private func bounded(_ limit: Int) -> Int {
        min(50, max(1, limit))
    }

    private func get<T: Decodable>(_ path: String) async throws -> T {
        guard let url = URL(string: path, relativeTo: AppConfig.baseURL) else {
            throw CompanionAPIError.invalidURL
        }
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "accept")

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            throw CompanionAPIError.http(0)
        }
        guard (200..<300).contains(http.statusCode) else {
            throw CompanionAPIError.http(http.statusCode)
        }

        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw CompanionAPIError.decoding
        }
    }
}
