import SwiftData
import SwiftUI
import UIKit

struct ContentView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @Query(sort: \Message.seq, order: .forward) private var messages: [Message]
    @Query(sort: \PendingMessage.createdAt, order: .forward) private var pending: [PendingMessage]

    @State private var client: GatewayClient?
    @State private var isAtBottom = true
    @State private var hasUnread = false
    @State private var sendTick = 0
    @SceneStorage("composer.draft") private var draft = ""
    @FocusState private var inputFocused: Bool

    private var rows: [ChatRow] {
        ChatRowBuilder.rows(messages: messages, pending: pending)
    }

    private var failedCount: Int {
        pending.filter(\.isFailed).count
    }

    private var canSend: Bool {
        !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var body: some View {
        NavigationStack {
            chat
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .principal) {
                        VStack(spacing: 1) {
                            Text("大肥鱼")
                                .font(.headline)
                            statusView
                        }
                    }
                }
        }
        .toolbar(inputFocused ? .hidden : .visible, for: .tabBar)
        .onAppear {
            if client == nil {
                client = GatewayClient(modelContext: modelContext)
            }
            client?.start()
            LocalNotifier.shared.isConversationVisible = scenePhase == .active
        }
        .onDisappear {
            LocalNotifier.shared.isConversationVisible = false
            inputFocused = false
        }
        .onChange(of: scenePhase) { _, phase in
            LocalNotifier.shared.isConversationVisible = phase == .active
            if phase == .active {
                client?.start()
            } else {
                client?.stop()
            }
        }
    }

    // MARK: - Transcript

    private var chat: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    ForEach(rows) { row in
                        rowView(row)
                            .id(row.id)
                    }

                    if client?.isAwaitingReply == true {
                        TypingIndicator()
                            .padding(.top, MCTheme.Space.s)
                    }

                    bottomAnchor
                }
                .padding(.horizontal, MCTheme.Space.l)
                .padding(.top, MCTheme.Space.s)
                .padding(.bottom, MCTheme.Space.m)
            }
            .scrollDismissesKeyboard(.interactively)
            .defaultScrollAnchor(.bottom)
            .background(MCColor.page)
            .overlay {
                if rows.isEmpty && client?.isAwaitingReply != true {
                    emptyState
                }
            }
            .onAppear { scrollToBottom(proxy, animated: false) }
            .onChange(of: messages.count) { _, _ in handleNewMessages(proxy) }
            .onChange(of: pending.count) { _, _ in
                if isAtBottom { scrollToBottom(proxy) }
            }
            .onChange(of: inputFocused) { _, focused in
                if focused && isAtBottom { scrollToBottom(proxy) }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) { composer(proxy) }
        }
    }

    private var bottomAnchor: some View {
        Color.clear
            .frame(height: 1)
            .id("bottom")
            .onAppear {
                isAtBottom = true
                hasUnread = false
            }
            .onDisappear { isAtBottom = false }
    }

    @ViewBuilder
    private func rowView(_ row: ChatRow) -> some View {
        switch row.content {
        case .day(let label):
            Text(label)
                .font(.caption)
                .foregroundStyle(MCColor.textMuted)
                .frame(maxWidth: .infinity)
                .padding(.vertical, MCTheme.Space.l + MCTheme.Space.xs)
                .accessibilityAddTraits(.isStaticText)
        case .message(let message, let shape):
            messageRow(message, shape: shape)
        case .pending(let message, let shape):
            pendingRow(message, shape: shape)
        }
    }

    private func messageRow(_ message: Message, shape: ChatRow.RunShape) -> some View {
        HStack(alignment: .bottom, spacing: MCTheme.Space.xs + MCTheme.Space.xxs) {
            if message.isBot {
                if shape.isLast {
                    BrandAvatar()
                } else {
                    Color.clear.frame(width: 28, height: 1)
                }
                messageContent(message, shape: shape)
                Spacer(minLength: 44)
            } else {
                Spacer(minLength: 56)
                VStack(alignment: .trailing, spacing: MCTheme.Space.xxs) {
                    messageContent(message, shape: shape)
                    if shape.isLast,
                       let status = DeliveryStatus.label(
                           transport: message.transportState,
                           runtime: message.runtimeState
                       ) {
                        Text(status)
                            .font(.caption2)
                            .foregroundStyle(MCColor.textMuted)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, shape.isFirst ? MCTheme.Space.xs : MCTheme.Space.xxs)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(accessibilityLabel(for: message))
    }

    private func accessibilityLabel(for message: Message) -> String {
        let sender = message.isBot ? "大肥鱼" : "我"
        if message.voiceAttachment != nil {
            let seconds = max(1, (message.voiceDurationMS ?? 0) / 1000)
            return "\(sender)，语音消息，\(seconds) 秒"
        }
        if message.hasImageSegment {
            return "\(sender)，图片消息"
        }

        var parts = [sender, ChatRowBuilder.timeText(message.createdAt), message.text]
        if let status = DeliveryStatus.label(
            transport: message.transportState,
            runtime: message.runtimeState
        ) {
            parts.append(status)
        }
        return parts.joined(separator: "，")
    }

    @MainActor
    @ViewBuilder
    private func messageContent(_ message: Message, shape: ChatRow.RunShape) -> some View {
        if let voice = message.voiceAttachment {
            voiceBubble(
                voice,
                durationMS: message.voiceDurationMS,
                isBot: message.isBot,
                shape: shape
            )
        } else if message.hasImageSegment {
            mediaPlaceholder("图片消息", isBot: message.isBot, shape: shape)
        } else {
            bubble(message.text, isBot: message.isBot, shape: shape)
        }
    }

    @MainActor
    private func voiceBubble(
        _ attachment: GatewayAttachment,
        durationMS: Int?,
        isBot: Bool,
        shape: ChatRow.RunShape
    ) -> some View {
        let playing = AudioPlaybackController.shared.playingAttachmentID == attachment.id
        let seconds = max(1, (durationMS ?? 0) / 1000)
        let title = durationMS == nil ? "语音消息" : "语音 \(seconds)s"

        return Button {
            Task { await AudioPlaybackController.shared.toggle(attachment) }
        } label: {
            HStack(spacing: MCTheme.Space.s) {
                Image(systemName: playing ? "stop.fill" : "play.fill")
                    .font(.system(size: 12, weight: .semibold))
                    .frame(width: 22, height: 22)
                    .background(
                        Circle().fill((isBot ? MCColor.text : MCColor.outgoingText).opacity(0.12))
                    )

                Text(playing ? "播放中…" : title)
                    .font(.callout)
            }
            .foregroundStyle(isBot ? MCColor.text : MCColor.outgoingText)
            .padding(.horizontal, MCTheme.Space.m)
            .padding(.vertical, MCTheme.Space.s)
            .background(
                bubbleShape(isBot: isBot, shape: shape)
                    .fill(isBot ? MCColor.surfaceRaised : MCColor.outgoingBubble)
            )
            .overlay {
                if isBot {
                    bubbleShape(isBot: isBot, shape: shape)
                        .stroke(MCColor.line, lineWidth: 0.5)
                }
            }
        }
        .buttonStyle(PressableButtonStyle())
        .accessibilityLabel("语音消息，\(seconds) 秒，\(playing ? "正在播放" : "轻点播放")")
    }

    private func mediaPlaceholder(
        _ title: String,
        isBot: Bool,
        shape: ChatRow.RunShape
    ) -> some View {
        HStack(spacing: MCTheme.Space.s) {
            Image(systemName: "photo")
                .font(.system(size: 13, weight: .semibold))
            Text(title)
                .font(.callout)
        }
        .foregroundStyle(isBot ? MCColor.text : MCColor.outgoingText)
        .padding(.horizontal, MCTheme.Space.m)
        .padding(.vertical, MCTheme.Space.s)
        .background(
            bubbleShape(isBot: isBot, shape: shape)
                .fill(isBot ? MCColor.surfaceRaised : MCColor.outgoingBubble)
        )
        .overlay {
            if isBot {
                bubbleShape(isBot: isBot, shape: shape)
                    .stroke(MCColor.line, lineWidth: 0.5)
            }
        }
    }

    private func bubble(_ text: String, isBot: Bool, shape: ChatRow.RunShape) -> some View {
        Text(text)
            .font(.body)
            .lineSpacing(2)
            .foregroundStyle(isBot ? MCColor.text : MCColor.outgoingText)
            .padding(.horizontal, 14)
            .padding(.vertical, 9)
            .background(
                bubbleShape(isBot: isBot, shape: shape)
                    .fill(isBot ? MCColor.surfaceRaised : MCColor.outgoingBubble)
            )
            .overlay {
                if isBot {
                    bubbleShape(isBot: isBot, shape: shape)
                        .stroke(MCColor.line, lineWidth: 0.5)
                }
            }
            .textSelection(.enabled)
            .contextMenu {
                Button {
                    UIPasteboard.general.string = text
                } label: {
                    Label("复制", systemImage: "doc.on.doc")
                }
            }
    }

    private func bubbleShape(isBot: Bool, shape: ChatRow.RunShape) -> UnevenRoundedRectangle {
        let loose = MCTheme.Radius.l
        let tight = MCTheme.Radius.tucked

        if isBot {
            return UnevenRoundedRectangle(
                topLeadingRadius: shape.isFirst ? loose : tight,
                bottomLeadingRadius: shape.isLast ? loose : tight,
                bottomTrailingRadius: loose,
                topTrailingRadius: loose,
                style: .continuous
            )
        }

        return UnevenRoundedRectangle(
            topLeadingRadius: loose,
            bottomLeadingRadius: loose,
            bottomTrailingRadius: shape.isLast ? loose : tight,
            topTrailingRadius: shape.isFirst ? loose : tight,
            style: .continuous
        )
    }

    private func pendingRow(_ message: PendingMessage, shape: ChatRow.RunShape) -> some View {
        HStack(alignment: .bottom, spacing: MCTheme.Space.xs) {
            Spacer(minLength: 56)

            if message.isFailed {
                Button {
                    client?.retryPending()
                } label: {
                    Image(systemName: "exclamationmark.circle.fill")
                        .font(.system(size: 18))
                        .foregroundStyle(MCColor.danger)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("发送失败，重试")
            } else {
                ProgressView()
                    .controlSize(.mini)
                    .frame(width: 20, height: 44)
                    .accessibilityHidden(true)
            }

            Text(message.text)
                .font(.body)
                .lineSpacing(2)
                .foregroundStyle(MCColor.outgoingText)
                .padding(.horizontal, 14)
                .padding(.vertical, 9)
                .background(
                    bubbleShape(isBot: false, shape: shape)
                        .fill(MCColor.outgoingBubble)
                )
                .contextMenu {
                    if message.isFailed {
                        Button {
                            client?.retryPending()
                        } label: {
                            Label("重新发送", systemImage: "arrow.clockwise")
                        }
                    }
                    Button(role: .destructive) {
                        client?.discardPending(clientMsgId: message.clientMsgId)
                    } label: {
                        Label("删除", systemImage: "trash")
                    }
                }
        }
        .frame(maxWidth: .infinity)
        .padding(.top, shape.isFirst ? MCTheme.Space.xs : MCTheme.Space.xxs)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(message.isFailed ? "未发送" : "发送中")，\(message.text)")
    }

    private var emptyState: some View {
        VStack(spacing: MCTheme.Space.m) {
            ZStack {
                Circle()
                    .fill(MCColor.accent.opacity(0.12))
                    .frame(width: 72, height: 72)
                Image(systemName: "fish.fill")
                    .font(.system(size: 30, weight: .medium))
                    .foregroundStyle(MCColor.accent)
            }

            Text("大肥鱼")
                .font(.system(.title2, design: .serif))
                .foregroundStyle(MCColor.text)

            Text("消息只保存在这台设备上，随时开始聊吧")
                .font(.callout)
                .foregroundStyle(MCColor.textMuted)
                .multilineTextAlignment(.center)
        }
        .padding(.horizontal, MCTheme.Space.xxl)
        .padding(.bottom, 56)
        .allowsHitTesting(false)
        .accessibilityElement(children: .combine)
    }

    // MARK: - Composer

    private func composer(_ proxy: ScrollViewProxy) -> some View {
        VStack(spacing: 0) {
            if !isAtBottom {
                HStack {
                    Spacer()
                    jumpButton(proxy)
                }
                .padding(.horizontal, MCTheme.Space.l)
                .padding(.top, MCTheme.Space.s)
            }

            if let error = client?.lastError, !error.isEmpty {
                errorBanner(error)
            }

            HStack(alignment: .bottom, spacing: MCTheme.Space.s) {
                inputField
                sendButton
            }
            .padding(.horizontal, MCTheme.Space.l)
            .padding(.vertical, MCTheme.Space.m)
        }
        .background(MCColor.surface)
        .overlay(alignment: .top) {
            Rectangle()
                .fill(MCColor.line)
                .frame(height: 0.5)
        }
        .sensoryFeedback(.impact(weight: .light), trigger: sendTick)
        .sensoryFeedback(.error, trigger: failedCount) { old, new in
            new > old
        }
    }

    private var inputField: some View {
        TextField("说点什么…", text: $draft, axis: .vertical)
            .lineLimit(1...5)
            .font(.body)
            .padding(.horizontal, MCTheme.Space.m)
            .padding(.vertical, MCTheme.Space.s + MCTheme.Space.xxs)
            .background(
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .fill(MCColor.surfaceRaised)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 20, style: .continuous)
                    .stroke(inputFocused ? MCColor.accent : MCColor.line, lineWidth: inputFocused ? 1.5 : 1)
            )
            .focused($inputFocused)
            .submitLabel(.send)
            .onSubmit(send)
    }

    private var sendButton: some View {
        Button(action: send) {
            Image(systemName: "arrow.up")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(canSend ? MCColor.accentContrast : MCColor.textMuted)
                .frame(width: 44, height: 44)
                .background(
                    Circle()
                        .fill(canSend ? MCColor.accent : MCColor.surfaceRaised)
                )
                .overlay(
                    Circle()
                        .stroke(canSend ? Color.clear : MCColor.line, lineWidth: 1)
                )
        }
        .buttonStyle(PressableButtonStyle())
        .disabled(!canSend)
        .accessibilityLabel("发送")
    }

    private func jumpButton(_ proxy: ScrollViewProxy) -> some View {
        Button {
            hasUnread = false
            scrollToBottom(proxy)
        } label: {
            HStack(spacing: MCTheme.Space.xs + MCTheme.Space.xxs) {
                Image(systemName: "arrow.down")
                Text(hasUnread ? "新消息" : "回到底部")
            }
            .font(.caption.weight(.medium))
            .foregroundStyle(MCColor.text)
            .padding(.horizontal, MCTheme.Space.m)
            .padding(.vertical, 7)
            .background(Capsule().fill(MCColor.surfaceRaised))
            .overlay(Capsule().stroke(MCColor.line, lineWidth: 1))
        }
        .buttonStyle(PressableButtonStyle())
        .accessibilityLabel(hasUnread ? "有新消息，回到底部" : "回到底部")
    }

    private func errorBanner(_ message: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: MCTheme.Space.s) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.caption)
            Text(message)
                .font(.caption)
                .lineLimit(2)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if failedCount > 0 {
                Button("重试") {
                    client?.retryPending()
                }
                .font(.caption.weight(.semibold))
                .buttonStyle(.plain)
            }
        }
        .foregroundStyle(MCColor.danger)
        .padding(.horizontal, MCTheme.Space.l)
        .padding(.vertical, MCTheme.Space.s)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(MCColor.danger.opacity(0.10))
        .accessibilityElement(children: .combine)
    }

    // MARK: - Status

    @ViewBuilder
    private var statusView: some View {
        if let state = client?.state {
            switch state {
            case .connected:
                Circle()
                    .fill(MCColor.success)
                    .frame(width: 5, height: 5)
                    .accessibilityLabel("已连接")
            case .connecting:
                Text("连接中")
                    .font(.caption2)
                    .foregroundStyle(MCColor.textMuted)
            case .failed:
                Text("离线")
                    .font(.caption2)
                    .foregroundStyle(MCColor.danger)
            case .idle:
                EmptyView()
            }
        }
    }

    // MARK: - Actions

    private func send() {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        clearDraft()
        sendTick += 1
        Task { await client?.send(text) }
    }

    /// A focused TextField does not refresh its display while an IME
    /// composition is active, so clearing the binding can leave the composed
    /// text visible. Resign focus first, clear, then bring the keyboard back.
    private func clearDraft() {
        inputFocused = false
        draft = ""
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(60))
            guard scenePhase == .active else { return }
            inputFocused = true
        }
    }

    private func scrollToBottom(_ proxy: ScrollViewProxy, animated: Bool = true) {
        guard animated && !reduceMotion else {
            proxy.scrollTo("bottom", anchor: .bottom)
            return
        }
        withAnimation(MCTheme.Motion.standard) {
            proxy.scrollTo("bottom", anchor: .bottom)
        }
    }

    private func handleNewMessages(_ proxy: ScrollViewProxy) {
        if isAtBottom {
            scrollToBottom(proxy)
        } else {
            hasUnread = true
        }
        announceLatestIfNeeded()
    }

    private func announceLatestIfNeeded() {
        guard scenePhase == .active, UIAccessibility.isVoiceOverRunning else { return }
        guard let last = messages.last, last.isBot else { return }
        AccessibilityNotification.Announcement("大肥鱼：\(last.text)").post()
    }
}

#Preview {
    ContentView()
        .modelContainer(for: [Message.self, TestRecord.self, PendingMessage.self], inMemory: true)
}
