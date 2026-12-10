import SwiftData
import SwiftUI

@main
struct MyChatApp: App {
    static let appName = "MyChat"

    var body: some Scene {
        WindowGroup {
            ContentView()
        }
        .modelContainer(for: TestRecord.self)
    }
}
