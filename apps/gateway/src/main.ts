import type { Attachment, MessageSegment } from "@mychat/protocol";
import { createCompanionClient } from "./companion.js";
import { loadConfig } from "./config.js";
import { buildServer } from "./server.js";
import { openStore } from "./store/db.js";
import { createOneBotWs } from "./onebot/ws.js";
import { ONE_BOT_SELF_ID } from "./onebot/events.js";
import { createClientWs } from "./clientWs.js";
import { createJobRunner } from "./jobs.js";
import { createOutboxFlusher } from "./outbox.js";
import { installUpgradeRouter } from "./wsRouter.js";

const config = loadConfig();
const store = openStore({ path: config.dbPath });
const companion = createCompanionClient({ baseUrl: config.companionBaseUrl });

let nextBotMessageId = 1;
const clientHub = createClientWs({
  path: "/v1/stream",
  token: config.gatewayToken,
  store
});

const app = buildServer({
  store,
  gatewayToken: config.gatewayToken,
  companion,
  onDeliveryChanged: (seq, delivery) => {
    clientHub.broadcastDelivery(seq, delivery);
  }
});

const onebot = createOneBotWs({
  path: "/onebot/v11/ws",
  token: config.onebotAccessToken,
  selfId: ONE_BOT_SELF_ID,
  onPrivateMessage: async ({ userId, text, segments, media }) => {
    const attachments: Attachment[] = [];
    const outgoingSegments: MessageSegment[] = [];
    let mediaIndex = 0;

    for (const segment of segments) {
      if (segment.type === "text") {
        const value = String(segment.data?.text ?? "");
        if (value) outgoingSegments.push({ kind: "text", text: value });
        continue;
      }
      if (segment.type !== "record" && segment.type !== "image") continue;

      const item = media[mediaIndex];
      mediaIndex += 1;
      if (!item) continue;

      const stored = store.saveMedia(item);
      attachments.push({
        id: stored.id,
        kind: stored.kind,
        mime: stored.mime,
        size: stored.size,
        url: `/v1/media/${stored.id}`,
        ...(item.durationMS !== undefined ? { duration_ms: item.durationMS } : {})
      });
      outgoingSegments.push({
        kind: stored.kind === "voice" ? "voice" : "image",
        attachment_id: stored.id,
        ...(item.durationMS !== undefined ? { duration_ms: item.durationMS } : {})
      });
    }

    const fallback = outgoingSegments
      .map((segment) => {
        if (segment.kind === "text") return segment.text ?? "";
        if (segment.kind === "voice") return "[语音]";
        if (segment.kind === "image") return "[图片]";
        return "";
      })
      .filter(Boolean)
      .join(" ") || text.trim() || "[消息]";

    const message = store.insertOutbound({
      botMessageId: `bot_${Date.now()}_${nextBotMessageId++}`,
      conversationId: "main",
      text: fallback,
      ...(outgoingSegments.length > 0 ? { segments: outgoingSegments } : {}),
      ...(attachments.length > 0 ? { attachments } : {})
    });
    clientHub.broadcast(message);
    console.log(
      `[onebot] outbound seq=${message.seq} to ${userId} (${fallback.length} chars, ${attachments.length} media)`
    );
    return { messageId: message.seq };
  }
});

const uninstallUpgradeRouter = installUpgradeRouter(app.server, [
  onebot.handleUpgrade,
  clientHub.handleUpgrade
]);

const flusher = createOutboxFlusher({
  store,
  sendToOneBot: (event) => onebot.broadcast(event),
  log: (line) => console.error(line)
});

// Wave B: the queue exists now; handlers arrive with the features that use it.
// Running it also reclaims leases left by a crashed worker.
const jobs = createJobRunner({
  store,
  handlers: {},
  log: (line) => console.error(line)
});

const shutdown = async (code: number): Promise<void> => {
  jobs.stop();
  flusher.stop();
  uninstallUpgradeRouter();
  await onebot.close();
  await clientHub.close();
  await app.close();
  store.close();
  process.exit(code);
};

try {
  await app.listen({ host: config.host, port: config.port });
  flusher.start();
  jobs.start();

  console.log(`gateway listening on http://${config.host}:${config.port}`);
  console.log(`onebot ws on ws://${config.host}:${config.port}/onebot/v11/ws`);
  console.log(`client ws on ws://${config.host}:${config.port}/v1/stream`);

  process.on("SIGINT", () => {
    void shutdown(0);
  });
  process.on("SIGTERM", () => {
    void shutdown(0);
  });
} catch (error) {
  console.error(error);
  await shutdown(1);
}
