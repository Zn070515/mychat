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

    const offline = createOutboxFlusher({ store, sendToOneBot: () => 0 });
    assert.equal(offline.flushOnce(), 0);
    assert.equal(store.pendingOutbox().length, 1);

    const events = [];
    const online = createOutboxFlusher({
      store,
      sendToOneBot: (event) => {
        events.push(event);
        return 1;
      }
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
