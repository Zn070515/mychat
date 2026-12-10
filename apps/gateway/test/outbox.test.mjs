import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../dist/store/db.js";
import { createOutboxFlusher } from "../dist/outbox.js";

test("outbox waits for a OneBot client, then sends once", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mychat-outbox-"));
  const store = openStore({ path: join(dir, "test.db") });

  try {
    const message = store.insertInbound({
      clientMsgId: "c1",
      conversationId: "main",
      text: "你好"
    });

    let now = Date.now();
    const offline = createOutboxFlusher({ store, sendToOneBot: () => 0, now: () => now });
    assert.equal(offline.flushOnce(), 0);
    assert.equal(store.outboxItem(message.seq).state, "pending");

    now = store.outboxItem(message.seq).next_at;

    const events = [];
    const online = createOutboxFlusher({
      store,
      sendToOneBot: (event) => {
        events.push(event);
        return 1;
      },
      now: () => now
    });
    assert.equal(online.flushOnce(), 1);
    assert.equal(store.pendingOutbox().length, 0);
    assert.equal(events.length, 1);
    assert.equal(events[0].post_type, "message");
    assert.equal(events[0].message_id, message.seq);
    assert.equal(events[0].message[0].data.text, "你好");
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("outbox backs off after a failed delivery", () => {
  const dir = mkdtempSync(join(tmpdir(), "mychat-outbox-retry-"));
  const store = openStore({ path: join(dir, "test.db") });

  try {
    const message = store.insertInbound({
      clientMsgId: "c-retry",
      conversationId: "main",
      text: "你好"
    });

    let now = Date.now();
    const flusher = createOutboxFlusher({
      store,
      sendToOneBot: () => 0,
      now: () => now
    });

    assert.equal(flusher.flushOnce(), 0);

    const item = store.outboxItem(message.seq);
    assert.equal(item.attempts, 1);
    assert.equal(item.state, "pending");
    assert.ok(item.next_at > now, "next attempt must be scheduled in the future");
    assert.match(item.last_error, /OneBot/i);

    assert.equal(store.pendingOutbox({ now }).length, 0);
    now = item.next_at;
    assert.equal(store.pendingOutbox({ now }).length, 1);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
