import Foundation
import UIKit
import UserNotifications

/// Phase 0 fallback for P0-07: local notifications while the app can still
/// receive WebSocket messages. iOS suspends the socket when the app is killed,
/// so there is no offline delivery without APNs.
@MainActor
final class LocalNotifier: NSObject, UNUserNotificationCenterDelegate {
    static let shared = LocalNotifier()
    static let fixedBody = "大肥鱼给你发来了一条新消息。"

    private var configured = false
    /// While the conversation is on screen a banner would just repeat what the
    /// user is already reading.
    var isConversationVisible = false

    func configure() {
        guard !configured else { return }
        configured = true
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        Task {
            _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge])
        }
    }

    func notify() {
        let content = UNMutableNotificationContent()
        content.title = "MyChat"
        content.body = Self.fixedBody
        content.sound = .default
        content.threadIdentifier = "main"
        let request = UNNotificationRequest(
            identifier: UUID().uuidString,
            content: content,
            trigger: nil
        )
        UNUserNotificationCenter.current().add(request)
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        let visible = await MainActor.run { isConversationVisible }
        return visible ? [] : [.banner, .sound, .list]
    }
}
