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
    /// Raw JSON projections of the gateway segments/attachments. Decoded on
    /// demand so the SwiftData schema stays simple and forward-compatible.
    var segmentsJSON: String?
    var attachmentsJSON: String?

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
        runtimeState: String? = nil,
        segmentsJSON: String? = nil,
        attachmentsJSON: String? = nil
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
        self.segmentsJSON = segmentsJSON
        self.attachmentsJSON = attachmentsJSON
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
            runtimeState: gateway.delivery?.runtime,
            segmentsJSON: Self.jsonString(gateway.segments),
            attachmentsJSON: Self.jsonString(gateway.attachments)
        )
    }

    var isBot: Bool { sender == "bot" }

    var storedSegments: [GatewaySegment] {
        Self.decode(segmentsJSON)
    }

    var storedAttachments: [GatewayAttachment] {
        Self.decode(attachmentsJSON)
    }

    var voiceAttachment: GatewayAttachment? {
        guard let segment = storedSegments.first(where: { $0.kind == "voice" }),
              let attachmentID = segment.attachmentID else {
            return nil
        }
        return storedAttachments.first(where: { $0.id == attachmentID })
    }

    /// Duration lives on the voice segment, not on the attachment metadata.
    var voiceDurationMS: Int? {
        storedSegments.first(where: { $0.kind == "voice" })?.durationMS
    }

    var hasImageSegment: Bool {
        storedSegments.contains { $0.kind == "image" || $0.kind == "sticker" }
    }

    private static let mediaEncoder = JSONEncoder()
    private static let mediaDecoder = JSONDecoder()

    private static func jsonString<T: Encodable>(_ value: [T]?) -> String? {
        guard let value, !value.isEmpty,
              let data = try? mediaEncoder.encode(value) else {
            return nil
        }
        return String(data: data, encoding: .utf8)
    }

    private static func decode<T: Decodable>(_ json: String?) -> [T] {
        guard let json, let data = json.data(using: .utf8),
              let value = try? mediaDecoder.decode([T].self, from: data) else {
            return []
        }
        return value
    }
}
