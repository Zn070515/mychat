import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../dist/store/db.js";

function withStore(fn) {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), "mychat-store-"));
    const store = openStore({ path: join(dir, "test.db") });
    try {
      await fn(store);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

test("inbound messages are idempotent by client_msg_id", withStore(async (store) => {
  const first = store.insertInbound({ clientMsgId: "c1", conversationId: "main", text: "你好" });
  const second = store.insertInbound({ clientMsgId: "c1", conversationId: "main", text: "你好" });

  assert.equal(first.seq, second.seq);
  assert.equal(store.listMessages({ after: 0, limit: 10 }).messages.length, 1);
  assert.equal(store.pendingOutbox().length, 1);
}));

test("a reused client_msg_id with different text conflicts", withStore(async (store) => {
  store.insertInbound({ clientMsgId: "c1", conversationId: "main", text: "你好" });
  assert.throws(
    () => store.insertInbound({ clientMsgId: "c1", conversationId: "main", text: "不同" }),
    /client_msg_id/
  );
}));

test("outbound messages are idempotent by bot_message_id", withStore(async (store) => {
  const first = store.insertOutbound({ botMessageId: "b1", conversationId: "main", text: "回复" });
  const second = store.insertOutbound({ botMessageId: "b1", conversationId: "main", text: "回复" });

  assert.equal(first.seq, second.seq);
  assert.equal(first.direction, "out");
  assert.equal(first.sender, "bot");
}));

test("history paginates by seq", withStore(async (store) => {
  store.insertInbound({ clientMsgId: "c1", conversationId: "main", text: "一" });
  store.insertInbound({ clientMsgId: "c2", conversationId: "main", text: "二" });
  store.insertInbound({ clientMsgId: "c3", conversationId: "main", text: "三" });

  const page = store.listMessages({ after: 0, limit: 2 });
  assert.equal(page.messages.length, 2);
  assert.equal(page.next_cursor, 2);

  const next = store.listMessages({ after: page.next_cursor, limit: 2 });
  assert.equal(next.messages.length, 1);
  assert.equal(next.next_cursor, null);
}));

test("outbox moves from pending to sent", withStore(async (store) => {
  const message = store.insertInbound({ clientMsgId: "c1", conversationId: "main", text: "你好" });
  const pending = store.pendingOutbox();
  assert.equal(pending.length, 1);

  store.markOutboxSent(message.seq);
  assert.equal(store.pendingOutbox().length, 0);
}));

test("the database uses WAL and schema version 1", withStore(async (store) => {
  const info = store.info();
  assert.equal(info.journalMode, "wal");
  assert.equal(info.userVersion, 1);
}));

test("a second store on the same path is rejected, and the lock is released", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mychat-lock-"));
  const path = join(dir, "test.db");
  const first = openStore({ path });

  assert.throws(() => openStore({ path }), /another gateway/i);

  first.close();
  const second = openStore({ path });
  second.close();
  rmSync(dir, { recursive: true, force: true });
});
