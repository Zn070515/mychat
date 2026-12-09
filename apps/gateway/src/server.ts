import Fastify, { type FastifyInstance } from "fastify";
import {
  MAX_BODY_BYTES,
  MAX_TEXT_LENGTH,
  PROTOCOL_VERSION,
  type SendMessageRequest
} from "@mychat/protocol";
import { StoreConflictError, type Store } from "./store/db.js";

export interface ServerDeps {
  store: Store;
  gatewayToken: string;
}

function isValidationError(error: unknown): error is { validation: unknown[]; message: string } {
  return typeof error === "object" && error !== null && "validation" in error;
}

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
