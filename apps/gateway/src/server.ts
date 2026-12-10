import { readFile } from "node:fs/promises";
import Fastify, { type FastifyInstance, type FastifyReply } from "fastify";
import {
  MAX_BODY_BYTES,
  MAX_TEXT_LENGTH,
  PROTOCOL_VERSION,
  type MessageDelivery,
  type SendMessageRequest
} from "@mychat/protocol";
import { CompanionError, type CompanionClient } from "./companion.js";
import { StoreConflictError, type Store } from "./store/db.js";

export interface ServerDeps {
  store: Store;
  gatewayToken: string;
  companion?: CompanionClient;
  onDeliveryChanged?: (seq: number, delivery: MessageDelivery) => void;
}

function isValidationError(error: unknown): error is { validation: unknown[]; message: string } {
  return typeof error === "object" && error !== null && "validation" in error;
}

const deliveryAckSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["seq", "state"],
    properties: {
      seq: { type: "integer", minimum: 1 },
      state: { type: "string", enum: ["accepted", "replied"] }
    }
  }
};

const sendMessageSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["client_msg_id", "conversation_id", "type", "text"],
    properties: {
      client_msg_id: { type: "string", minLength: 1, maxLength: 128 },
      conversation_id: { type: "string", minLength: 1, maxLength: 64 },
      type: { const: "text" },
      text: { type: "string", minLength: 1, maxLength: MAX_TEXT_LENGTH }
    }
  }
};

export function buildServer(deps: ServerDeps): FastifyInstance {
  const app = Fastify({
    logger: false,
    bodyLimit: MAX_BODY_BYTES
  });

  app.get("/healthz", async () => ({
    status: "ok",
    protocol: PROTOCOL_VERSION
  }));

  app.addHook("preHandler", async (request, reply) => {
    if (!request.url.startsWith("/v1/")) return;
    if (request.headers.authorization !== `Bearer ${deps.gatewayToken}`) {
      reply.code(401).send({
        error: { code: "UNAUTHORIZED", message: "missing or invalid token" }
      });
    }
  });

  app.post("/v1/messages", { schema: sendMessageSchema }, async (request, reply) => {
    const body = request.body as SendMessageRequest;
    try {
      const message = deps.store.insertInbound({
        clientMsgId: body.client_msg_id,
        conversationId: body.conversation_id,
        text: body.text
      });
      return { message };
    } catch (error) {
      if (error instanceof StoreConflictError) {
        return reply.code(409).send({
          error: { code: "CONFLICT_REPLAY", message: error.message }
        });
      }
      throw error;
    }
  });

  const companionUnavailable = (reply: FastifyReply) =>
    reply.code(503).send({
      error: { code: "COMPANION_UNAVAILABLE", message: "companion unavailable" }
    });

  const companionReads: Array<{
    url: string;
    read: (client: CompanionClient, limit?: number) => Promise<unknown>;
  }> = [
    { url: "/v1/companion/mood", read: (client) => client.mood() },
    { url: "/v1/companion/memories", read: (client, limit) => client.memories(limit) },
    { url: "/v1/companion/insights", read: (client, limit) => client.insights(limit) },
    { url: "/v1/companion/timeline", read: (client, limit) => client.timeline(limit) },
    { url: "/v1/companion/persona-overview", read: (client) => client.personaOverview() },
    { url: "/v1/companion/persona-graph", read: (client) => client.personaGraph() },
    { url: "/v1/companion/purpose", read: (client) => client.purpose() }
  ];

  for (const route of companionReads) {
    app.get(route.url, async (request, reply) => {
      if (!deps.companion) return companionUnavailable(reply);

      const query = request.query as { limit?: string };
      const parsed = Number(query.limit);
      const limit = Number.isFinite(parsed) ? parsed : undefined;

      try {
        return await route.read(deps.companion, limit);
      } catch (error) {
        if (error instanceof CompanionError) return companionUnavailable(reply);
        throw error;
      }
    });
  }

  app.post("/v1/delivery/ack", { schema: deliveryAckSchema }, async (request, reply) => {
    const body = request.body as { seq: number; state: "accepted" | "replied" };
    if (!deps.store.outboxItem(body.seq)) {
      return reply.code(404).send({
        error: { code: "INVALID_REQUEST", message: "unknown seq" }
      });
    }

    if (body.state === "accepted") {
      deps.store.markOutboxRuntimeAccepted(body.seq);
    } else {
      deps.store.markOutboxRuntimeReplied(body.seq);
    }

    const updated = deps.store.outboxItem(body.seq);
    if (updated) {
      deps.onDeliveryChanged?.(body.seq, {
        transport: updated.transport_state,
        runtime: updated.runtime_state
      });
    }
    return { ok: true };
  });

  app.get("/v1/media/:id", async (request, reply) => {
    const { id } = request.params as { id?: string };
    const media = id ? deps.store.getMedia(id) : null;
    if (!media) {
      return reply.code(404).send({
        error: { code: "INVALID_REQUEST", message: "unknown media" }
      });
    }

    try {
      const bytes = await readFile(media.path);
      reply.header("content-type", media.mime);
      reply.header("cache-control", "private, max-age=86400");
      return reply.send(bytes);
    } catch {
      return reply.code(404).send({
        error: { code: "INVALID_REQUEST", message: "media file missing" }
      });
    }
  });

  app.get("/v1/capabilities", async () => {
    let companion = "unsupported";
    if (deps.companion) {
      try {
        await deps.companion.purpose();
        companion = "available";
      } catch {
        companion = "degraded";
      }
    }

    return {
      version: 1,
      generated_at: new Date().toISOString(),
      capabilities: {
        "chat.text": "available",
        // Images are stored and transported; rendering is still a placeholder.
        "chat.image": "transport_only",
        "chat.voice": "available",
        "ai.vision": "unconfigured",
        "ai.tts": "available",
        "ai.asr": "unconfigured",
        "ai.image_generation": "unconfigured",
        "companion.memory": companion,
        "companion.mood": companion,
        "companion.autonomy": companion,
        "notification.local": "available",
        "notification.remote": "unsupported"
      }
    };
  });

  app.get("/v1/messages", async (request, reply) => {
    const query = request.query as { after?: string; limit?: string };
    const after = Number(query.after ?? "0");
    if (!Number.isInteger(after) || after < 0) {
      return reply.code(400).send({
        error: { code: "INVALID_REQUEST", message: "after must be a non-negative integer" }
      });
    }

    const limit = Number(query.limit ?? "50");
    return deps.store.listMessages({
      after,
      limit: Number.isInteger(limit) ? limit : 50
    });
  });

  app.setErrorHandler((error: unknown, request, reply) => {
    if (isValidationError(error)) {
      return reply.code(400).send({
        error: { code: "INVALID_REQUEST", message: error.message }
      });
    }
    request.log.error({ err: error }, "unhandled error");
    return reply.code(500).send({
      error: { code: "INTERNAL", message: "internal error" }
    });
  });

  return app;
}
