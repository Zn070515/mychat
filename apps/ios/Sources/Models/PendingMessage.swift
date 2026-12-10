import Foundation
import SwiftData

/// A message the user has composed but the gateway has not accepted yet.
/// Persisted so a killed app can resume the queue instead of losing it.
@Model
final class PendingMessage {
    @Attribute(.unique) var clientMsgId: String
    var text: String
    var createdAt: Date
    var status: String

    init(clientMsgId: String, text: String, createdAt: Date = .now, status: String = "sending") {
        self.clientMsgId = clientMsgId
        self.text = text
        self.createdAt = createdAt
        self.status = status
    }

    var isFailed: Bool { status == "failed" }
}
