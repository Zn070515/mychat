export interface OneBotActionRequest {
  action: string;
  params?: Record<string, unknown>;
  echo?: string | number;
}

export interface OneBotActionResponse<T = unknown> {
  status: "ok" | "failed";
  retcode: number;
  data?: T;
  message?: string;
  echo?: string | number | undefined;
}

export interface OneBotMessageSegment {
  type: string;
  data?: Record<string, unknown>;
}

export interface OneBotPrivateMessageEvent {
  time: number;
  self_id: number;
  post_type: "message";
  message_type: "private";
  sub_type: "friend";
  message_id: number;
  user_id: number;
  message: OneBotMessageSegment[];
  raw_message: string;
  font: number;
  sender: {
    user_id: number;
    nickname: string;
    card?: string;
    role?: string;
  };
}

export interface OneBotMediaInput {
  kind: "image" | "voice";
  bytes: Buffer;
  mime: string;
  durationMS?: number;
}

export interface OneBotPrivateMessageInput {
  userId: number;
  text: string;
  segments: OneBotMessageSegment[];
  media: OneBotMediaInput[];
}
