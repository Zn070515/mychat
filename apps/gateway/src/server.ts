import Fastify, { type FastifyInstance } from "fastify";
import { MAX_BODY_BYTES, PROTOCOL_VERSION } from "@mychat/protocol";

export function buildServer(): FastifyInstance {
  const app = Fastify({
    logger: false,
    bodyLimit: MAX_BODY_BYTES
  });

  app.get("/healthz", async () => ({
    status: "ok",
    protocol: PROTOCOL_VERSION
  }));

  return app;
}
