import Foundation
import SwiftData

@Model
final class Message {
    @Attribute(.unique) var seq: Int
    var id: String
    var conversationId: String
    var direction: String
    var sender: String
    var type: String
    var text: String
    var clientMsgId: String?
    var botMessageId: String?
    var createdAt: Date
    /// Two independent delivery facts projected by the gateway; nil for bot
    /// messages and for rows written before the projection existed.
    var transportState: String?
    var runtimeState: String?

    init(
        seq: Int,
        id: String,
        conversationId: String,
        direction: String,
        sender: String,
        type: String,
        text: String,
        clientMsgId: String?,
        botMessageId: String?,
        createdAt: Date,
        transportState: String? = nil,
        runtimeState: String? = nil
    ) {
        self.seq = seq
        self.id = id
        self.conversationId = conversationId
        self.direction = direction
        self.sender = sender
        self.type = type
        self.text = text
        self.clientMsgId = clientMsgId
        self.botMessageId = botMessageId
        self.createdAt = createdAt
        self.transportState = transportState
        self.runtimeState = runtimeState
    }

    convenience init?(gateway: GatewayMessage) {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let date = formatter.date(from: gateway.created_at) ?? ISO8601DateFormatter().date(from: gateway.created_at)
        guard let date else { return nil }
        self.init(
            seq: gateway.seq,
            id: gateway.id,
            conversationId: gateway.conversation_id,
            direction: gateway.direction,
            sender: gateway.sender,
            type: gateway.type,
            text: gateway.text,
            clientMsgId: gateway.client_msg_id,
            botMessageId: gateway.bot_message_id,
            createdAt: date,
            transportState: gateway.delivery?.transport,
            runtimeState: gateway.delivery?.runtime
        )
    }

    var isBot: Bool { sender == "bot" }
}
