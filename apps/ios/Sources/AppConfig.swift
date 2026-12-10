import Foundation

enum AppConfig {
    static var host: String {
        Bundle.main.object(forInfoDictionaryKey: "API_HOST") as? String ?? "10.66.66.1"
    }

    static var port: Int {
        if let value = Bundle.main.object(forInfoDictionaryKey: "API_PORT") as? String {
            return Int(value) ?? 18080
        }
        if let value = Bundle.main.object(forInfoDictionaryKey: "API_PORT") as? Int {
            return value
        }
        return 18080
    }

    static var baseURL: URL {
        URL(string: "http://\(host):\(port)")!
    }

    static var webSocketURL: URL {
        URL(string: "ws://\(host):\(port)/v1/stream")!
    }
}
