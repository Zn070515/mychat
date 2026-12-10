import Foundation

struct GatewayDelivery: Codable, Sendable {
    let transport: String
    let runtime: String
}

struct GatewaySegment: Codable, Sendable {
    let kind: String
    let text: String?
    let attachmentID: String?
    let durationMS: Int?

    enum CodingKeys: String, CodingKey {
        case kind, text
        case attachmentID = "attachment_id"
        case durationMS = "duration_ms"
    }
}

struct GatewayAttachment: Codable, Sendable {
    let id: String
    let kind: String
    let mime: String
    let size: Int
    let url: String
    let durationMS: Int?

    enum CodingKeys: String, CodingKey {
        case id, kind, mime, size, url
        case durationMS = "duration_ms"
    }
}

struct GatewayMessage: Codable, Sendable {
    let id: String
    let seq: Int
    let conversation_id: String
    let direction: String
    let sender: String
    let type: String
    let text: String
    let client_msg_id: String?
    let bot_message_id: String?
    let created_at: String
    let delivery: GatewayDelivery?
    let segments: [GatewaySegment]?
    let attachments: [GatewayAttachment]?
}

struct ServerEvent: Decodable, Sendable {
    let type: String
    let message: GatewayMessage?
    let seq: Int?
    let delivery: GatewayDelivery?
}

struct SendMessageRequest: Encodable, Sendable {
    let client_msg_id: String
    let conversation_id: String
    let type: String
    let text: String
}

struct SendMessageResponse: Decodable, Sendable {
    let message: GatewayMessage
}

struct HistoryResponse: Decodable, Sendable {
    let messages: [GatewayMessage]
    let next_cursor: Int?
}
