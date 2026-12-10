import SwiftUI

/// Two spaces for now: the chat and the read-only memory projection.
/// Home and Settings join once their content has an authoritative source.
struct RootView: View {
    var body: some View {
        TabView {
            ContentView()
                .tabItem {
                    Label("聊天", systemImage: "bubble.left.and.bubble.right.fill")
                }

            MemoryView()
                .tabItem {
                    Label("记忆", systemImage: "book.closed.fill")
                }
        }
        .tint(MCColor.accent)
    }
}
