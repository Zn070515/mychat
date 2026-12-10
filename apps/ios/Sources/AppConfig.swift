import Foundation

enum AppConfig {
    static var scheme: String {
        if let value = Bundle.main.object(forInfoDictionaryKey: "API_SCHEME") as? String {
            let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty { return trimmed }
        }
        return "https"
    }

    static var host: String {
        Bundle.main.object(forInfoDictionaryKey: "API_HOST") as? String ?? "8.136.232.112"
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

    static var baseURL: URL {
        URL(string: "\(scheme)://\(host):\(port)")!
    }

    static var webSocketURL: URL {
        let webSocketScheme = scheme == "https" ? "wss" : "ws"
        return URL(string: "\(webSocketScheme)://\(host):\(port)/v1/stream")!
    }
}
