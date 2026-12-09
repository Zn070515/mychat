import type { OneBotMessageSegment, OneBotPrivateMessageInput } from "./types.js";

export class OneBotActionError extends Error {
  constructor(
    public readonly retcode: number,
    message: string
  ) {
    super(message);
    this.name = "OneBotActionError";
  }
}

export interface OneBotActionContext {
  selfId: number;
  onPrivateMessage: (
    input: OneBotPrivateMessageInput
  ) => Promise<{ messageId: number }> | { messageId: number };
}

function textOf(message: unknown): { text: string; segments: OneBotMessageSegment[] } {
  if (typeof message === "string") {
    return { text: message, segments: [{ type: "text", data: { text: message } }] };
  }
  if (!Array.isArray(message)) return { text: "", segments: [] };

  const segments = message.filter((segment): segment is OneBotMessageSegment => {
    return Boolean(segment) && typeof segment === "object" && typeof (segment as OneBotMessageSegment).type === "string";
  });

  const text = segments
    .filter((segment) => segment.type === "text")
    .map((segment) => String(segment.data?.text ?? ""))
    .join("");

  return { text, segments };
}

export async function handleOneBotAction(
  action: string,
  params: Record<string, unknown>,
  ctx: OneBotActionContext
): Promise<unknown> {
  switch (action) {
    case "get_login_info":
      return { user_id: ctx.selfId, nickname: "大肥鱼" };

    case "send_private_msg": {
      const userId = Number(params.user_id);
      if (!Number.isInteger(userId) || userId <= 0) {
        throw new OneBotActionError(1400, "user_id is required");
      }

      const { text, segments } = textOf(params.message);
      if (!text.trim()) {
        throw new OneBotActionError(1400, "Phase 0 only supports non-empty text messages");
      }

      const result = await ctx.onPrivateMessage({ userId, text, segments });
      return { message_id: result.messageId };
    }

    case "get_friend_list":
      return [];

    case "get_friend_msg_history":
    case "get_group_msg_history":
      return [];

    case "get_msg":
    case "get_stranger_info":
    case "send_poke":
    case "get_forward_msg":
    case "set_input_status":
      throw new OneBotActionError(1404, "action not implemented in Phase 0");

    default:
      throw new OneBotActionError(1404, "action not implemented");
  }
}
