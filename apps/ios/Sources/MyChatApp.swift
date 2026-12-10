import SwiftData
import SwiftUI

@main
struct MyChatApp: App {
    static let appName = "MyChat"

    init() {
        Task { @MainActor in
            LocalNotifier.shared.configure()
        }
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
        .modelContainer(for: [Message.self, TestRecord.self, PendingMessage.self])
    }
}
