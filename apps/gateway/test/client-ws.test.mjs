import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { openStore } from "../dist/store/db.js";
import { createClientWs } from "../dist/clientWs.js";
import { installUpgradeRouter } from "../dist/wsRouter.js";

async function startHub() {
  const dir = mkdtempSync(join(tmpdir(), "mychat-client-ws-"));
  const store = openStore({ path: join(dir, "test.db") });
  const server = createServer();
  const hub = createClientWs({
    path: "/v1/stream",
    token: "test-token",
    store,
    heartbeatMs: 100_000
  });
  const uninstall = installUpgradeRouter(server, [hub.handleUpgrade]);
  const port = await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });

  return {
    store,
    hub,
    port,
    async close() {
      uninstall();
      await hub.close();
      await new Promise((resolve) => server.close(resolve));
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

function connect(port, query = "?access_token=test-token") {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/v1/stream${query}`);
  const messages = [];
  ws.on("message", (raw) => messages.push(JSON.parse(raw.toString())));
  return new Promise((resolve, reject) => {
    ws.on("open", () => resolve({ ws, messages }));
    ws.on("error", reject);
  });
}

async function waitFor(predicate, timeoutMs = 2000) {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error("timeout");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

test("a connected client receives message.created", async () => {
  const gw = await startHub();
  try {
    const { ws, messages } = await connect(gw.port);
    const message = gw.store.insertInbound({
      clientMsgId: "c1",
      conversationId: "main",
      text: "你好"
    });

    gw.hub.broadcast(message);
    await waitFor(() => messages.length === 1);

    assert.equal(messages[0].type, "message.created");
    assert.equal(messages[0].message.seq, message.seq);
    assert.equal(messages[0].message.text, "你好");
    ws.close();
  } finally {
    await gw.close();
  }
});

test("a client with after=0 replays history", async () => {
  const gw = await startHub();
  try {
    gw.store.insertInbound({ clientMsgId: "c1", conversationId: "main", text: "一" });
    gw.store.insertInbound({ clientMsgId: "c2", conversationId: "main", text: "二" });

    const { ws, messages } = await connect(gw.port, "?access_token=test-token&after=0");
    await waitFor(() => messages.length === 2);

    assert.deepEqual(
      messages.map((item) => item.message.text),
      ["一", "二"]
    );
    ws.close();
  } finally {
    await gw.close();
  }
});

test("a client with after=0 replays more than one page", async () => {
  const gw = await startHub();
  try {
    for (let index = 0; index < 250; index += 1) {
      gw.store.insertInbound({ clientMsgId: `batch-${index}`, conversationId: "main", text: `m${index}` });
    }

    const { ws, messages } = await connect(gw.port, "?access_token=test-token&after=0");
    await waitFor(() => messages.length === 250, 5000);

    assert.equal(messages.length, 250);
    ws.close();
  } finally {
    await gw.close();
  }
});

test("a bad access token is rejected", async () => {
  const gw = await startHub();
  try {
    await assert.rejects(
      new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${gw.port}/v1/stream?access_token=bad`);
        ws.on("open", () => {
          ws.close();
          resolve();
        });
        ws.on("error", reject);
      })
    );
  } finally {
    await gw.close();
  }
});

test("delivery events only reach clients that opt in", async () => {
  const gw = await startHub();
  try {
    const plain = await connect(gw.port);
    const opted = await connect(gw.port, "?access_token=test-token&events=delivery");

    gw.hub.broadcastDelivery(7, { transport: "sent", runtime: "accepted" });
    await waitFor(() => opted.messages.length === 1);
    await new Promise((resolve) => setTimeout(resolve, 50));

    assert.equal(plain.messages.length, 0);
    assert.equal(opted.messages[0].type, "message.delivery");
    assert.equal(opted.messages[0].seq, 7);

    plain.ws.close();
    opted.ws.close();
  } finally {
    await gw.close();
  }
});
