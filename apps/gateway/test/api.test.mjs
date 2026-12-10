import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildServer } from "../dist/server.js";
import { openStore } from "../dist/store/db.js";

const auth = { authorization: "Bearer test-token" };

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "mychat-api-"));
  const store = openStore({ path: join(dir, "test.db") });
  const app = buildServer({ store, gatewayToken: "test-token" });
  return {
    app,
    store,
    async close() {
      await app.close();
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

test("POST /v1/messages requires auth", async () => {
  const s = setup();
  try {
    const res = await s.app.inject({
      method: "POST",
      url: "/v1/messages",
      payload: { client_msg_id: "c1", conversation_id: "main", type: "text", text: "你好" }
    });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error.code, "UNAUTHORIZED");
  } finally {
    await s.close();
  }
});

test("POST /v1/messages is idempotent and enqueues once", async () => {
  const s = setup();
  try {
    const payload = { client_msg_id: "c1", conversation_id: "main", type: "text", text: "你好" };
    const first = await s.app.inject({ method: "POST", url: "/v1/messages", headers: auth, payload });
    const second = await s.app.inject({ method: "POST", url: "/v1/messages", headers: auth, payload });

    assert.equal(first.statusCode, 200);
    assert.equal(second.statusCode, 200);
    assert.equal(first.json().message.seq, second.json().message.seq);
    assert.equal(s.store.pendingOutbox().length, 1);
  } finally {
    await s.close();
  }
});

test("reusing client_msg_id with different text returns 409", async () => {
  const s = setup();
  try {
    await s.app.inject({
      method: "POST",
      url: "/v1/messages",
      headers: auth,
      payload: { client_msg_id: "c1", conversation_id: "main", type: "text", text: "你好" }
    });
    const res = await s.app.inject({
      method: "POST",
      url: "/v1/messages",
      headers: auth,
      payload: { client_msg_id: "c1", conversation_id: "main", type: "text", text: "不同" }
    });

    assert.equal(res.statusCode, 409);
    assert.equal(res.json().error.code, "CONFLICT_REPLAY");
  } finally {
    await s.close();
  }
});

test("GET /v1/messages paginates and requires auth", async () => {
  const s = setup();
  try {
    await s.app.inject({
      method: "POST",
      url: "/v1/messages",
      headers: auth,
      payload: { client_msg_id: "c1", conversation_id: "main", type: "text", text: "一" }
    });
    await s.app.inject({
      method: "POST",
      url: "/v1/messages",
      headers: auth,
      payload: { client_msg_id: "c2", conversation_id: "main", type: "text", text: "二" }
    });

    const res = await s.app.inject({
      method: "GET",
      url: "/v1/messages?after=0&limit=1",
      headers: auth
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.messages.length, 1);
    assert.equal(body.next_cursor, 1);

    const noAuth = await s.app.inject({ method: "GET", url: "/v1/messages" });
    assert.equal(noAuth.statusCode, 401);
  } finally {
    await s.close();
  }
});

test("long text is rejected with INVALID_REQUEST", async () => {
  const s = setup();
  try {
    const res = await s.app.inject({
      method: "POST",
      url: "/v1/messages",
      headers: auth,
      payload: {
        client_msg_id: "c1",
        conversation_id: "main",
        type: "text",
        text: "x".repeat(4001)
      }
    });
    assert.equal(res.statusCode, 400);
    assert.equal(res.json().error.code, "INVALID_REQUEST");
  } finally {
    await s.close();
  }
});

test("POST /v1/delivery/ack records runtime acceptance and reply", async () => {
  const s = setup();
  try {
    const sent = await s.app.inject({
      method: "POST",
      url: "/v1/messages",
      headers: auth,
      payload: { client_msg_id: "c-ack", conversation_id: "main", type: "text", text: "你好" }
    });
    const seq = sent.json().message.seq;

    const accepted = await s.app.inject({
      method: "POST",
      url: "/v1/delivery/ack",
      headers: auth,
      payload: { seq, state: "accepted" }
    });
    assert.equal(accepted.statusCode, 200);
    assert.equal(s.store.outboxItem(seq).runtime_state, "accepted");

    const replied = await s.app.inject({
      method: "POST",
      url: "/v1/delivery/ack",
      headers: auth,
      payload: { seq, state: "replied" }
    });
    assert.equal(replied.statusCode, 200);
    assert.equal(s.store.outboxItem(seq).runtime_state, "replied");
  } finally {
    await s.close();
  }
});

test("POST /v1/delivery/ack rejects unknown seq and invalid state", async () => {
  const s = setup();
  try {
    const unknown = await s.app.inject({
      method: "POST",
      url: "/v1/delivery/ack",
      headers: auth,
      payload: { seq: 999, state: "accepted" }
    });
    assert.equal(unknown.statusCode, 404);

    const invalid = await s.app.inject({
      method: "POST",
      url: "/v1/delivery/ack",
      headers: auth,
      payload: { seq: 1, state: "delivered" }
    });
    assert.equal(invalid.statusCode, 400);
  } finally {
    await s.close();
  }
});

test("delivery acks notify the client hub", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mychat-ack-notify-"));
  const store = openStore({ path: join(dir, "test.db") });
  const calls = [];
  const app = buildServer({
    store,
    gatewayToken: "test-token",
    onDeliveryChanged: (seq, delivery) => calls.push({ seq, delivery })
  });

  try {
    const sent = await app.inject({
      method: "POST",
      url: "/v1/messages",
      headers: auth,
      payload: { client_msg_id: "c-notify", conversation_id: "main", type: "text", text: "你好" }
    });
    const seq = sent.json().message.seq;

    await app.inject({
      method: "POST",
      url: "/v1/delivery/ack",
      headers: auth,
      payload: { seq, state: "accepted" }
    });
    await app.inject({
      method: "POST",
      url: "/v1/delivery/ack",
      headers: auth,
      payload: { seq, state: "replied" }
    });

    assert.deepEqual(calls, [
      { seq, delivery: { transport: "pending", runtime: "accepted" } },
      { seq, delivery: { transport: "pending", runtime: "replied" } }
    ]);
  } finally {
    await app.close();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("GET /v1/media/:id serves stored bytes with auth", async () => {
  const s = setup();
  try {
    const bytes = Buffer.from([0xff, 0xfb, 0x00]);
    const media = s.store.saveMedia({ bytes, mime: "audio/mpeg", kind: "voice" });

    const response = await s.app.inject({
      method: "GET",
      url: `/v1/media/${media.id}`,
      headers: auth
    });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["content-type"], "audio/mpeg");
    assert.deepEqual(response.rawPayload, bytes);

    const unauthorized = await s.app.inject({
      method: "GET",
      url: `/v1/media/${media.id}`
    });
    assert.equal(unauthorized.statusCode, 401);

    const missing = await s.app.inject({
      method: "GET",
      url: "/v1/media/att_missing",
      headers: auth
    });
    assert.equal(missing.statusCode, 404);
  } finally {
    await s.close();
  }
});
