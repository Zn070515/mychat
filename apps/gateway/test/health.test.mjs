import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "../dist/server.js";

test("GET /healthz returns ok", async () => {
  const app = buildServer({
    store: {
      insertInbound() {
        throw new Error("not used by /healthz");
      },
      listMessages() {
        throw new Error("not used by /healthz");
      }
    },
    gatewayToken: "test-token"
  });
  const response = await app.inject({ method: "GET", url: "/healthz" });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "ok", protocol: "v0" });

  await app.close();
});
