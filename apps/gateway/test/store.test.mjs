import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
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

test("outbox tracks transport and runtime delivery as separate facts", withStore(async (store) => {
  const message = store.insertInbound({ clientMsgId: "c1", conversationId: "main", text: "你好" });

  const initial = store.outboxItem(message.seq);
  assert.equal(initial.transport_state, "pending");
  assert.equal(initial.runtime_state, "unknown");

  store.markOutboxSent(message.seq);
  const transported = store.outboxItem(message.seq);
  assert.equal(transported.transport_state, "sent");
  assert.equal(transported.runtime_state, "unknown");

  store.markOutboxRuntimeAccepted(message.seq, 1_700_000_000_000);
  const accepted = store.outboxItem(message.seq);
  assert.equal(accepted.runtime_state, "accepted");
  assert.equal(accepted.runtime_acked_at, 1_700_000_000_000);

  store.markOutboxRuntimeReplied(message.seq, 1_700_000_005_000);
  assert.equal(store.outboxItem(message.seq).runtime_state, "replied");
}));

test("the database uses WAL and schema version 4", withStore(async (store) => {
  const info = store.info();
  assert.equal(info.journalMode, "wal");
  assert.equal(info.userVersion, 4);
}));

test("messages expose inbound delivery state", withStore(async (store) => {
  const message = store.insertInbound({ clientMsgId: "c1", conversationId: "main", text: "你好" });
  assert.deepEqual(message.delivery, { transport: "pending", runtime: "unknown" });

  store.markOutboxSent(message.seq);
  const sent = store.listMessages({ after: 0, limit: 10 }).messages[0];
  assert.deepEqual(sent.delivery, { transport: "sent", runtime: "unknown" });

  store.markOutboxRuntimeAccepted(message.seq, 123);
  const accepted = store.getMessage(message.seq);
  assert.deepEqual(accepted.delivery, { transport: "sent", runtime: "accepted" });

  const outbound = store.insertOutbound({
    botMessageId: "b1",
    conversationId: "main",
    text: "回复"
  });
  assert.equal(outbound.delivery, undefined);
}));

test("a version 1 database is migrated without losing transport state", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mychat-migrate-"));
  const path = join(dir, "v1.db");

  const legacy = new Database(path);
  legacy.exec(`
    CREATE TABLE messages (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL);
    CREATE TABLE outbox (
      seq INTEGER PRIMARY KEY,
      state TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      next_at INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE inbox (key TEXT PRIMARY KEY, state TEXT NOT NULL, received_at TEXT NOT NULL);
    INSERT INTO messages (seq, id) VALUES (1, 'm1');
    INSERT INTO outbox (seq, state, attempts, last_error, next_at, created_at)
      VALUES (1, 'sent', 2, NULL, 0, '2026-01-01T00:00:00.000Z');
    PRAGMA user_version = 1;
  `);
  legacy.close();

  const store = openStore({ path });
  try {
    assert.equal(store.info().userVersion, 4);
    const item = store.outboxItem(1);
    assert.equal(item.transport_state, "sent");
    assert.equal(item.runtime_state, "unknown");
    assert.equal(item.attempts, 2);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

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

test("media files dedupe by content hash and can be read back", withStore(async (store) => {
  const bytes = Buffer.from("fake-mp3-bytes");
  const first = store.saveMedia({ bytes, mime: "audio/mpeg", kind: "voice" });
  const second = store.saveMedia({ bytes, mime: "audio/mpeg", kind: "voice" });

  assert.equal(first.id, second.id);
  assert.equal(first.size, bytes.length);
  assert.equal(store.getMedia(first.id).mime, "audio/mpeg");
  assert.equal(readFileSync(first.path).toString(), "fake-mp3-bytes");
}));

test("outbound messages round-trip segments and attachments", withStore(async (store) => {
  const segments = [{ kind: "voice", attachment_id: "att_1", duration_ms: 3200 }];
  const attachments = [{
    id: "att_1",
    kind: "voice",
    mime: "audio/mpeg",
    size: 3,
    url: "/v1/media/att_1"
  }];

  const message = store.insertOutbound({
    botMessageId: "b-voice",
    conversationId: "main",
    text: "[语音]",
    segments,
    attachments
  });

  const stored = store.getMessage(message.seq);
  assert.deepEqual(stored.segments, segments);
  assert.deepEqual(stored.attachments, attachments);
}));
