import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  OneBotMediaInput,
  OneBotMessageSegment,
  OneBotPrivateMessageInput
} from "./types.js";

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

const MAX_MEDIA_BYTES = 2 * 1024 * 1024;

function detectMime(bytes: Buffer, kind: "image" | "voice"): string {
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF") {
    const form = bytes.toString("ascii", 8, 12);
    if (form === "WAVE") return "audio/wav";
    if (form === "WEBP") return "image/webp";
  }
  if (bytes.length >= 4 && bytes.toString("ascii", 0, 4) === "OggS") return "audio/ogg";
  if (bytes.length >= 3 && bytes.toString("ascii", 0, 3) === "ID3") return "audio/mpeg";
  if (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0) {
    return "audio/mpeg";
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes.length >= 4 && bytes.toString("ascii", 0, 4) === "GIF8") return "image/gif";
  return kind === "voice" ? "audio/mpeg" : "application/octet-stream";
}

async function materializeMedia(segment: OneBotMessageSegment): Promise<OneBotMediaInput> {
  const kind = segment.type === "record" ? "voice" : "image";
  const file = typeof segment.data?.file === "string" ? segment.data.file : "";
  if (!file) {
    throw new OneBotActionError(1400, "media segment has no file");
  }

  let bytes: Buffer;
  if (file.startsWith("base64://")) {
    bytes = Buffer.from(file.slice("base64://".length), "base64");
  } else if (file.startsWith("file://")) {
    bytes = readFileSync(fileURLToPath(file));
  } else if (isAbsolute(file) || /^[A-Za-z]:[\\/]/.test(file)) {
    bytes = readFileSync(file);
  } else if (/^https?:\/\//i.test(file)) {
    const response = await fetch(file, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) {
      throw new OneBotActionError(1500, `media download failed: ${response.status}`);
    }
    bytes = Buffer.from(await response.arrayBuffer());
  } else {
    throw new OneBotActionError(1400, "unsupported media source");
  }

  if (bytes.length === 0) {
    throw new OneBotActionError(1400, "media is empty");
  }
  if (bytes.length > MAX_MEDIA_BYTES) {
    throw new OneBotActionError(1400, "media too large");
  }

  return { kind, bytes, mime: detectMime(bytes, kind) };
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
      const media: OneBotMediaInput[] = [];
      for (const segment of segments) {
        if (segment.type === "record" || segment.type === "image") {
          media.push(await materializeMedia(segment));
        }
      }

      if (!text.trim() && media.length === 0) {
        throw new OneBotActionError(1400, "message has no text or supported media");
      }

      const result = await ctx.onPrivateMessage({ userId, text, segments, media });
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
