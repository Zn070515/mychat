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

    private let modelContext: ModelContext
    private let session: URLSession
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()
    private var ws: URLSessionWebSocketTask?
    private var receiveTask: Task<Void, Never>?
    private var heartbeatTask: Task<Void, Never>?
    private var reconnectTask: Task<Void, Never>?
    private var connectTask: Task<Void, Never>?
    private var reconnectAttempt = 0
    private var pendingSends: [PendingSend] = []
    private var isFlushing = false

    private struct PendingSend {
        let clientMsgId: String
        let text: String
        let createdAt: Date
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
        PinnedSessionDelegate.shared.onWebSocketOpen = { [weak self] in
            Task { @MainActor [weak self] in
                guard let self else { return }
                self.reconnectAttempt = 0
                if self.state != .connected {
                    self.state = .connected
                }
                await self.flushPending()
            }
        }
        loadPendingFromStore()
    }

    func start() {
        guard ClientIdentity.shared != nil else {
            state = .failed("缺少客户端证书（此安装包未注入 client.p12）")
            return
        }
        if state == .connected || state == .connecting {
            return
        }
        reconnectAttempt = 0
        connect()
    }

    func stop() {
        reconnectTask?.cancel()
        reconnectTask = nil
        connectTask?.cancel()
        connectTask = nil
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
        let pending = PendingSend(
            clientMsgId: UUID().uuidString.lowercased(),
            text: trimmed,
            createdAt: .now
        )
        modelContext.insert(
            PendingMessage(clientMsgId: pending.clientMsgId, text: trimmed, createdAt: pending.createdAt)
        )
        saveContext()
        pendingSends.append(pending)
        await flushPending()
    }

    /// Called from the failure UI; flushes again and clears the failed marker.
    func retryPending() {
        if pendingSends.isEmpty {
            loadPendingFromStore()
        }
        let descriptor = FetchDescriptor<PendingMessage>(
            predicate: #Predicate { $0.status == "failed" }
        )
        if let rows = try? modelContext.fetch(descriptor) {
            for row in rows { row.status = "sending" }
            saveContext()
        }
        Task { await flushPending() }
    }

    private func loadPendingFromStore() {
        let descriptor = FetchDescriptor<PendingMessage>(sortBy: [SortDescriptor(\.createdAt)])
        guard let stored = try? modelContext.fetch(descriptor) else { return }
        pendingSends = stored.map {
            PendingSend(clientMsgId: $0.clientMsgId, text: $0.text, createdAt: $0.createdAt)
        }
    }

    private func connect() {
        reconnectTask?.cancel()
        reconnectTask = nil
        connectTask?.cancel()
        connectTask = nil
        receiveTask?.cancel()
        receiveTask = nil
        heartbeatTask?.cancel()
        heartbeatTask = nil
        ws?.cancel(with: .goingAway, reason: nil)
        ws = nil
        state = .connecting

        connectTask = Task { [weak self] in
            await self?.backfillHistory()
            guard !Task.isCancelled, let self else { return }
            self.openWebSocket()
        }
    }

    private func openWebSocket() {
        var components = URLComponents(url: AppConfig.webSocketURL, resolvingAgainstBaseURL: false)
        components?.queryItems = [
            URLQueryItem(name: "after", value: String(cursor()))
        ]
        guard let url = components?.url else {
            state = .failed("无效的 WebSocket 地址")
            return
        }

        let task = session.webSocketTask(with: url)
        ws = task
        task.resume()
        receiveTask = Task { [weak self] in await self?.receiveLoop(task) }
        heartbeatTask = Task { [weak self] in await self?.heartbeatLoop(task) }
    }

    /// The gateway's WS replay is bounded; fetch any older pages over HTTP
    /// before opening the socket so a long offline period leaves no gap.
    private func backfillHistory() async {
        var after = cursor()
        for _ in 0..<50 {
            guard !Task.isCancelled else { return }
            guard let page = await fetchHistory(after: after) else { return }
            guard !page.messages.isEmpty else { return }
            for message in page.messages {
                insert(message)
            }
            guard let next = page.next_cursor, next > after else { return }
            after = next
        }
    }

    private func fetchHistory(after: Int) async -> HistoryResponse? {
        var components = URLComponents(
            url: AppConfig.baseURL.appending(path: "/v1/messages"),
            resolvingAgainstBaseURL: false
        )
        components?.queryItems = [
            URLQueryItem(name: "after", value: String(after)),
            URLQueryItem(name: "limit", value: "200")
        ]
        guard let url = components?.url else { return nil }
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        do {
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse,
                  (200..<300).contains(http.statusCode) else {
                return nil
            }
            return try decoder.decode(HistoryResponse.self, from: data)
        } catch {
            return nil
        }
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
                if event.message.sender == "bot", isRecent(event.message.created_at) {
                    LocalNotifier.shared.notify()
                }
                reconnectAttempt = 0
                if state != .connected { state = .connected }
                if !pendingSends.isEmpty { await flushPending() }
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
        guard !isFlushing else { return }
        isFlushing = true
        defer { isFlushing = false }

        while let pending = pendingSends.first {
            var request = URLRequest(url: AppConfig.baseURL.appending(path: "/v1/messages"))
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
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
                removePending(clientMsgId: pending.clientMsgId)
                pendingSends.removeFirst()
                lastError = nil
            } catch {
                markPendingFailed(clientMsgId: pending.clientMsgId)
                lastError = "发送失败：\(error.localizedDescription)"
                return
            }
        }
    }

    private func cursor() -> Int {
        var descriptor = FetchDescriptor<Message>(sortBy: [SortDescriptor(\.seq, order: .reverse)])
        descriptor.fetchLimit = 1
        return (try? modelContext.fetch(descriptor).first)?.seq ?? 0
    }

    /// Avoid notifying for history replayed when the client reconnects.
    private func isRecent(_ timestamp: String) -> Bool {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let date = formatter.date(from: timestamp) ?? ISO8601DateFormatter().date(from: timestamp) else {
            return false
        }
        return Date().timeIntervalSince(date) < 120
    }

    private func insert(_ gateway: GatewayMessage) {
        let seq = gateway.seq
        var descriptor = FetchDescriptor<Message>(predicate: #Predicate { $0.seq == seq })
        descriptor.fetchLimit = 1
        let existing = (try? modelContext.fetch(descriptor)) ?? []
        guard existing.isEmpty else { return }
        guard let message = Message(gateway: gateway) else { return }
        modelContext.insert(message)
        saveContext()
    }

    private func saveContext() {
        do {
            try modelContext.save()
        } catch {
            lastError = "本地保存失败：\(error.localizedDescription)"
        }
    }

    private func removePending(clientMsgId: String) {
        let descriptor = FetchDescriptor<PendingMessage>(
            predicate: #Predicate { $0.clientMsgId == clientMsgId }
        )
        guard let rows = try? modelContext.fetch(descriptor) else { return }
        for row in rows { modelContext.delete(row) }
        saveContext()
    }

    private func markPendingFailed(clientMsgId: String) {
        let descriptor = FetchDescriptor<PendingMessage>(
            predicate: #Predicate { $0.clientMsgId == clientMsgId }
        )
        guard let rows = try? modelContext.fetch(descriptor) else { return }
        for row in rows { row.status = "failed" }
        saveContext()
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
