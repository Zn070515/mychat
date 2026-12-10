import SwiftData
import SwiftUI

struct ContentView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.scenePhase) private var scenePhase
    @Query(sort: \Message.seq, order: .forward) private var messages: [Message]

    @State private var client: GatewayClient?
    @State private var draft = ""

    var body: some View {
        chat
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

    private var chat: some View {
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 8) {
                        ForEach(messages) { message in
                            messageRow(message)
                                .id(message.seq)
                        }
                    }
                    .padding()
                }
                .onChange(of: messages.count) { _, _ in
                    guard let last = messages.last else { return }
                    withAnimation {
                        proxy.scrollTo(last.seq, anchor: .bottom)
                    }
                }
            }
            Divider()
            HStack(spacing: 8) {
                TextField("说点什么…", text: $draft, axis: .vertical)
                    .lineLimit(1...4)
                    .textFieldStyle(.roundedBorder)
                Button {
                    let text = draft
                    draft = ""
                    Task { await client?.send(text) }
                } label: {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.title2)
                }
                .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            .padding()
            if let state = client?.state {
                statusView(state)
                    .padding(.horizontal)
                    .padding(.bottom, 6)
            }
        }
    }

    private func messageRow(_ message: Message) -> some View {
        HStack {
            if message.isBot {
                Text(message.text)
                    .padding(10)
                    .background(.teal.opacity(0.15), in: RoundedRectangle(cornerRadius: 12))
                Spacer(minLength: 24)
            } else {
                Spacer(minLength: 24)
                Text(message.text)
                    .padding(10)
                    .foregroundStyle(.white)
                    .background(.blue, in: RoundedRectangle(cornerRadius: 12))
            }
        }
    }

    private func statusView(_ state: GatewayClient.ConnectionState) -> some View {
        Group {
            switch state {
            case .idle:
                Text("未连接")
                    .foregroundStyle(.secondary)
            case .connecting:
                HStack(spacing: 6) {
                    ProgressView()
                        .controlSize(.small)
                    Text("连接中…")
                }
            case .connected:
                Label("已连接", systemImage: "checkmark.circle.fill")
                    .foregroundStyle(.green)
            case .failed(let reason):
                Text(reason)
                    .foregroundStyle(.red)
            }
        }
        .font(.caption)
    }
}

#Preview {
    ContentView()
        .modelContainer(for: [Message.self, TestRecord.self], inMemory: true)
}
