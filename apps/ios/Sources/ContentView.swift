import SwiftData
import SwiftUI

struct ContentView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.scenePhase) private var scenePhase
    @Query(sort: \Message.seq, order: .forward) private var messages: [Message]
    @Query(sort: \PendingMessage.createdAt, order: .forward) private var pending: [PendingMessage]

    @State private var client: GatewayClient?
    @State private var draft = ""
    @FocusState private var inputFocused: Bool

    var body: some View {
        NavigationStack {
            chat
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .principal) {
                        VStack(spacing: 1) {
                            Text("大肥鱼")
                                .font(.headline)
                            if let state = client?.state {
                                statusLine(state)
                            }
                        }
                    }
                }
        }
        .onAppear {
            if client == nil {
                client = GatewayClient(modelContext: modelContext)
            }
            client?.start()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                client?.start()
            } else {
                client?.stop()
            }
        }
    }

    // MARK: - Chat

    private var chat: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(spacing: 6) {
                    if messages.isEmpty && pending.isEmpty {
                        emptyState
                    }
                    ForEach(Array(messages.enumerated()), id: \.element.seq) { index, message in
                        if showsTime(at: index) {
                            timeSeparator(message.createdAt)
                        }
                        messageRow(message)
                            .id(message.seq)
                    }
                    ForEach(pending) { message in
                        pendingRow(message)
                            .id("pending-\(message.clientMsgId)")
                    }
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
            }
            .scrollDismissesKeyboard(.interactively)
            .defaultScrollAnchor(.bottom)
            .background(Color(.systemGroupedBackground))
            .contentShape(Rectangle())
            .onTapGesture { inputFocused = false }
            .onAppear { scrollToBottom(proxy, animated: false) }
            .onChange(of: messages.count) { _, _ in scrollToBottom(proxy) }
            .onChange(of: pending.count) { _, _ in scrollToBottom(proxy) }
            .onChange(of: inputFocused) { _, focused in
                if focused { scrollToBottom(proxy) }
            }
        }
        .safeAreaInset(edge: .bottom, spacing: 0) { composer }
    }

    private var emptyState: some View {
        VStack(spacing: 8) {
            Image(systemName: "bubble.left.and.bubble.right")
                .font(.largeTitle)
                .foregroundStyle(.tertiary)
            Text("还没有消息，打个招呼吧")
                .font(.footnote)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 120)
    }

    private var composer: some View {
        VStack(spacing: 0) {
            Divider()
            HStack(alignment: .bottom, spacing: 8) {
                TextField("说点什么…", text: $draft, axis: .vertical)
                    .lineLimit(1...4)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(
                        Color(.secondarySystemBackground),
                        in: RoundedRectangle(cornerRadius: 18)
                    )
                    .focused($inputFocused)
                    .submitLabel(.send)

                Button(action: send) {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.system(size: 30))
                        .foregroundStyle(canSend ? Color.teal : Color(.tertiaryLabel))
                }
                .disabled(!canSend)
                .accessibilityLabel("发送")
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            if let error = client?.lastError {
                Text(error)
                    .font(.caption2)
                    .foregroundStyle(.red)
                    .lineLimit(2)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 14)
                    .padding(.bottom, 6)
            }
        }
        .background(Color(.systemBackground))
    }

    private var canSend: Bool {
        !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private func send() {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        draft = ""
        Task { await client?.send(text) }
    }

    private func scrollToBottom(_ proxy: ScrollViewProxy, animated: Bool = true) {
        let target: AnyHashable?
        if let last = pending.last {
            target = AnyHashable("pending-\(last.clientMsgId)")
        } else if let last = messages.last {
            target = AnyHashable(last.seq)
        } else {
            target = nil
        }
        guard let target else { return }
        if animated {
            withAnimation(.easeOut(duration: 0.2)) {
                proxy.scrollTo(target, anchor: .bottom)
            }
        } else {
            proxy.scrollTo(target, anchor: .bottom)
        }
    }

    // MARK: - Rows

    private func messageRow(_ message: Message) -> some View {
        HStack(alignment: .bottom, spacing: 0) {
            if message.isBot {
                bubble(message.text, isBot: true)
                Spacer(minLength: 56)
            } else {
                Spacer(minLength: 56)
                bubble(message.text, isBot: false)
            }
        }
        .frame(maxWidth: .infinity)
    }

    private func bubble(_ text: String, isBot: Bool) -> some View {
        Text(text)
            .font(.body)
            .foregroundStyle(isBot ? Color.primary : Color.white)
            .padding(.horizontal, 12)
            .padding(.vertical, 9)
            .background(
                isBot ? Color(.systemBackground) : Color.teal,
                in: RoundedRectangle(cornerRadius: 16)
            )
            .textSelection(.enabled)
    }

    private func pendingRow(_ message: PendingMessage) -> some View {
        HStack(alignment: .bottom, spacing: 6) {
            Spacer(minLength: 56)
            if message.isFailed {
                Button {
                    client?.retryPending()
                } label: {
                    Image(systemName: "exclamationmark.circle.fill")
                        .font(.title3)
                        .foregroundStyle(.red)
                }
                .accessibilityLabel("重试发送")
            } else {
                ProgressView()
                    .controlSize(.mini)
            }
            Text(message.text)
                .font(.body)
                .foregroundStyle(.white)
                .padding(.horizontal, 12)
                .padding(.vertical, 9)
                .background(
                    Color.teal.opacity(message.isFailed ? 0.5 : 0.7),
                    in: RoundedRectangle(cornerRadius: 16)
                )
        }
        .frame(maxWidth: .infinity)
    }

    private func showsTime(at index: Int) -> Bool {
        guard index > 0 else { return true }
        return messages[index].createdAt.timeIntervalSince(messages[index - 1].createdAt) > 300
    }

    private func timeSeparator(_ date: Date) -> some View {
        Text(timeText(date))
            .font(.caption2)
            .foregroundStyle(.secondary)
            .padding(.vertical, 6)
            .frame(maxWidth: .infinity)
    }

    private func timeText(_ date: Date) -> String {
        let calendar = Calendar.current
        let time = date.formatted(.dateTime.hour().minute())
        if calendar.isDateInToday(date) { return time }
        if calendar.isDateInYesterday(date) { return "昨天 \(time)" }
        return date.formatted(.dateTime.month().day()) + " " + time
    }

    // MARK: - Status

    private func statusLine(_ state: GatewayClient.ConnectionState) -> some View {
        HStack(spacing: 4) {
            Circle()
                .fill(statusColor(state))
                .frame(width: 6, height: 6)
            Text(statusText(state))
                .font(.caption2)
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
    }

    private func statusText(_ state: GatewayClient.ConnectionState) -> String {
        switch state {
        case .idle: return "未连接"
        case .connecting: return "连接中…"
        case .connected: return "已连接"
        case .failed: return "连接失败"
        }
    }

    private func statusColor(_ state: GatewayClient.ConnectionState) -> Color {
        switch state {
        case .idle: return .gray
        case .connecting: return .orange
        case .connected: return .green
        case .failed: return .red
        }
    }
}

#Preview {
    ContentView()
        .modelContainer(for: [Message.self, TestRecord.self, PendingMessage.self], inMemory: true)
}
