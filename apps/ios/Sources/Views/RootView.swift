import SwiftUI

enum AppSpace: Hashable {
    case chat
    case memory
}

/// Two spaces for now: the chat and the read-only memory projection.
/// Home and Settings join once their content has an authoritative source.
struct RootView: View {
    @State private var selection: AppSpace = .chat

    var body: some View {
        TabView(selection: $selection) {
            ContentView()
                .tabItem {
                    Label("聊天", systemImage: "bubble.left.and.bubble.right.fill")
                }
                .tag(AppSpace.chat)

            MemoryView(onOpenChat: { selection = .chat })
                .tabItem {
                    Label("记忆", systemImage: "book.closed.fill")
                }
                .tag(AppSpace.memory)
        }
        .tint(MCColor.accent)
    }
}
