import Foundation
import Observation
import SwiftData

@MainActor
@Observable
final class GatewayClient {
    enum ConnectionState: Equatable {
        case idle
        case connecting
        case connected
        case failed(String)
    }

    private(set) var state: ConnectionState = .idle
    private(set) var lastError: String?
    var token: String?

    private let modelContext: ModelContext
    private let session: URLSession
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()
    private var ws: URLSessionWebSocketTask?
    private var receiveTask: Task<Void, Never>?
    private var heartbeatTask: Task<Void, Never>?
    private var reconnectTask: Task<Void, Never>?
    private var reconnectAttempt = 0
    private var pendingSend: PendingSend?

    private struct PendingSend {
        let clientMsgId: String
        let text: String
    }

    init(modelContext: ModelContext) {
        self.modelContext = modelContext
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 20
        configuration.waitsForConnectivity = true
        self.session = URLSession(
            configuration: configuration,
            delegate: PinnedSessionDelegate.shared,
            delegateQueue: nil
        )
        self.token = KeychainStore.load()
    }

    func saveToken(_ value: String) {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        KeychainStore.save(trimmed)
        token = trimmed
    }

    func start() {
        guard token?.isEmpty == false else {
            state = .failed("请先设置 Gateway token")
            return
        }
        reconnectAttempt = 0
        connect()
    }

    func stop() {
        reconnectTask?.cancel()
        reconnectTask = nil
        receiveTask?.cancel()
        receiveTask = nil
        heartbeatTask?.cancel()
        heartbeatTask = nil
        ws?.cancel(with: .goingAway, reason: nil)
        ws = nil
        state = .idle
    }

    func send(_ text: String) async {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        pendingSend = PendingSend(clientMsgId: UUID().uuidString.lowercased(), text: trimmed)
        await flushPending()
    }

    private func connect() {
        receiveTask?.cancel()
        receiveTask = nil
        heartbeatTask?.cancel()
        heartbeatTask = nil
        ws?.cancel(with: .goingAway, reason: nil)
        ws = nil

        guard let token, !token.isEmpty else {
            state = .failed("请先设置 Gateway token")
            return
        }
        var components = URLComponents(url: AppConfig.webSocketURL, resolvingAgainstBaseURL: false)
        components?.queryItems = [
            URLQueryItem(name: "access_token", value: token),
            URLQueryItem(name: "after", value: String(cursor()))
        ]
        guard let url = components?.url else {
            state = .failed("无效的 WebSocket 地址")
            return
        }

        let task = session.webSocketTask(with: url)
        ws = task
        state = .connecting
        task.resume()
        receiveTask = Task { [weak self] in await self?.receiveLoop(task) }
        heartbeatTask = Task { [weak self] in await self?.heartbeatLoop(task) }
    }

    private func receiveLoop(_ task: URLSessionWebSocketTask) async {
        while !Task.isCancelled {
            do {
                let message = try await task.receive()
                let data: Data
                switch message {
                case .string(let text):
                    data = Data(text.utf8)
                case .data(let value):
                    data = value
                @unknown default:
                    continue
                }
                let event = try decoder.decode(MessageCreatedEvent.self, from: data)
                guard event.type == "message.created" else { continue }
                insert(event.message)
                reconnectAttempt = 0
                if state != .connected { state = .connected }
                if pendingSend != nil { await flushPending() }
            } catch {
                if Task.isCancelled { return }
                lastError = error.localizedDescription
                scheduleReconnect()
                return
            }
        }
    }

    private func heartbeatLoop(_ task: URLSessionWebSocketTask) async {
        while !Task.isCancelled {
            do {
                try await Task.sleep(for: .seconds(15))
                try await task.send(.string("{\"type\":\"pong\"}"))
            } catch {
                return
            }
        }
    }

    private func scheduleReconnect() {
        ws?.cancel(with: .goingAway, reason: nil)
        ws = nil
        state = .failed(lastError ?? "连接中断")
        reconnectTask?.cancel()
        let attempt = reconnectAttempt
        reconnectAttempt += 1
        let delay = min(30.0, pow(2.0, Double(attempt)))
        reconnectTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled else { return }
            await self?.connect()
        }
    }

    private func flushPending() async {
        guard let pending = pendingSend else { return }
        guard let token, !token.isEmpty else {
            lastError = "请先设置 Gateway token"
            return
        }
        var request = URLRequest(url: AppConfig.baseURL.appending(path: "/v1/messages"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.httpBody = try? encoder.encode(
            SendMessageRequest(
                client_msg_id: pending.clientMsgId,
                conversation_id: "main",
                type: "text",
                text: pending.text
            )
        )
        do {
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                throw GatewayError.invalidResponse
            }
            guard (200..<300).contains(http.statusCode) else {
                throw GatewayError.http(http.statusCode)
            }
            let body = try decoder.decode(SendMessageResponse.self, from: data)
            insert(body.message)
            pendingSend = nil
            lastError = nil
        } catch {
            lastError = "发送失败：\(error.localizedDescription)"
        }
    }

    private func cursor() -> Int {
        var descriptor = FetchDescriptor<Message>(sortBy: [SortDescriptor(\.seq, order: .reverse)])
        descriptor.fetchLimit = 1
        return (try? modelContext.fetch(descriptor).first)?.seq ?? 0
    }

    private func insert(_ gateway: GatewayMessage) {
        let seq = gateway.seq
        var descriptor = FetchDescriptor<Message>(predicate: #Predicate { $0.seq == seq })
        descriptor.fetchLimit = 1
        let existing = (try? modelContext.fetch(descriptor)) ?? []
        guard existing.isEmpty else { return }
        guard let message = Message(gateway: gateway) else { return }
        modelContext.insert(message)
        try? modelContext.save()
    }
}

enum GatewayError: LocalizedError {
    case invalidResponse
    case http(Int)

    var errorDescription: String? {
        switch self {
        case .invalidResponse:
            return "无效的网关响应"
        case .http(let code):
            return "HTTP \(code)"
        }
    }
}
