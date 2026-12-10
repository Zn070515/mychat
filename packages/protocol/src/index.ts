export const PROTOCOL_VERSION = "v0" as const;
export const CONVERSATION_MAIN = "main" as const;

export const MAX_TEXT_LENGTH = 4000;
export const MAX_BODY_BYTES = 16 * 1024;
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

export type MessageDirection = "in" | "out";
export type MessageSender = "user" | "bot";
export type MessageType = "text";

export type TransportState = "pending" | "sent" | "failed";
export type RuntimeState = "unknown" | "accepted" | "replied" | "failed";

/** Two independent facts: written to OneBot, and accepted/replied by Aurabot. */
export interface MessageDelivery {
  transport: TransportState;
  runtime: RuntimeState;
}

export interface Message {
  id: string;
  seq: number;
  conversation_id: string;
  direction: MessageDirection;
  sender: MessageSender;
  type: MessageType;
  text: string;
  client_msg_id?: string;
  bot_message_id?: string;
  created_at: string;
  delivery?: MessageDelivery;
}

export interface SendMessageRequest {
  client_msg_id: string;
  conversation_id: string;
  type: MessageType;
  text: string;
}

export interface SendMessageResponse {
  message: Message;
}

export interface HistoryResponse {
  messages: Message[];
  next_cursor: number | null;
}

export type ErrorCode =
  | "UNAUTHORIZED"
  | "INVALID_REQUEST"
  | "CONFLICT_REPLAY"
  | "COMPANION_UNAVAILABLE"
  | "INTERNAL";

export interface ApiError {
  error: {
    code: ErrorCode;
    message: string;
  };
}

export interface MessageCreatedEvent {
  type: "message.created";
  message: Message;
}

export interface MessageDeliveryEvent {
  type: "message.delivery";
  seq: number;
  delivery: MessageDelivery;
}

export type ServerEvent = MessageCreatedEvent | MessageDeliveryEvent;
