import type { Message } from "@mychat/protocol";
import type { OneBotPrivateMessageEvent } from "./types.js";

export const ONE_BOT_SELF_ID = 10000;
export const ONE_BOT_USER_ID = 10001;

export function privateMessageEvent(message: Message): OneBotPrivateMessageEvent {
  return {
    time: Math.floor(new Date(message.created_at).getTime() / 1000),
    self_id: ONE_BOT_SELF_ID,
    post_type: "message",
    message_type: "private",
    sub_type: "friend",
    message_id: message.seq,
    user_id: ONE_BOT_USER_ID,
    message: [{ type: "text", data: { text: message.text } }],
    raw_message: message.text,
    font: 0,
    sender: {
      user_id: ONE_BOT_USER_ID,
      nickname: "主人",
      card: "",
      role: ""
    }
  };
}
