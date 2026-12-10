import Foundation

enum AppConfig {
    /// Placeholder shipped in the public template (`gateway.example.invalid`).
    /// `.invalid` is reserved by RFC 2606 and can never resolve.
    private static let placeholderSuffix = ".invalid"

    static var scheme: String {
        if let value = Bundle.main.object(forInfoDictionaryKey: "API_SCHEME") as? String {
            let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty { return trimmed }
        }
        return "https"
    }

    static var host: String {
        guard let value = Bundle.main.object(forInfoDictionaryKey: "API_HOST") as? String else {
            return ""
        }
        return value.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    static var port: Int {
        if let value = Bundle.main.object(forInfoDictionaryKey: "API_PORT") as? String {
            return Int(value) ?? 8443
        }
        if let value = Bundle.main.object(forInfoDictionaryKey: "API_PORT") as? Int {
            return value
        }
        return 8443
    }

    /// A real endpoint must be injected at build time via Config.xcconfig.local.
    static var isConfigured: Bool {
        !host.isEmpty && !host.hasSuffix(placeholderSuffix)
    }

    static var baseURL: URL {
        endpoint()
    }

    static var webSocketURL: URL {
        endpoint(path: "/v1/stream", scheme: scheme == "https" ? "wss" : "ws")
    }

    private static func endpoint(path: String = "", scheme: String? = nil) -> URL {
        var components = URLComponents()
        components.scheme = scheme ?? Self.scheme
        components.host = host.isEmpty ? "invalid" : host
        components.port = port
        components.path = path
        return components.url ?? URL(string: "https://invalid")!
    }
}
