import Foundation

struct GatewayDelivery: Codable, Sendable {
    let transport: String
    let runtime: String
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
