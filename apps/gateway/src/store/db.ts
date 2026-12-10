import Database from "better-sqlite3";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeSync
} from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import type { Message } from "@mychat/protocol";

const SCHEMA_VERSION = 2;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  conversation_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  sender TEXT NOT NULL CHECK (sender IN ('user', 'bot')),
  type TEXT NOT NULL CHECK (type = 'text'),
  text TEXT NOT NULL,
  client_msg_id TEXT UNIQUE,
  bot_message_id TEXT UNIQUE,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_seq ON messages(seq);

CREATE TABLE IF NOT EXISTS outbox (
  seq INTEGER PRIMARY KEY REFERENCES messages(seq),
  -- Legacy aggregate kept for older readers; transport_state is authoritative.
  state TEXT NOT NULL CHECK (state IN ('pending', 'sent', 'failed')),
  transport_state TEXT NOT NULL DEFAULT 'pending'
    CHECK (transport_state IN ('pending', 'sent', 'failed')),
  -- Runtime acceptance is a separate fact from "written to the socket".
  runtime_state TEXT NOT NULL DEFAULT 'unknown'
    CHECK (runtime_state IN ('unknown', 'accepted', 'replied', 'failed')),
  runtime_acked_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  next_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inbox (
  key TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  received_at TEXT NOT NULL
);
`;

export interface StoreOptions {
  path: string;
  lock?: boolean;
}

export interface MessageInput {
  clientMsgId: string;
  conversationId: string;
  text: string;
}

export interface OutboundInput {
  botMessageId: string;
  conversationId: string;
  text: string;
}

export interface MessagePage {
  messages: Message[];
  next_cursor: number | null;
}

export type OutboxState = "pending" | "sent" | "failed";
export type TransportState = "pending" | "sent" | "failed";
export type RuntimeState = "unknown" | "accepted" | "replied" | "failed";

export interface OutboxItem {
  seq: number;
  state: OutboxState;
  transport_state: TransportState;
  runtime_state: RuntimeState;
  runtime_acked_at: number | null;
  attempts: number;
  last_error: string | null;
  next_at: number;
}

export interface StoreInfo {
  journalMode: string;
  userVersion: number;
}

export interface Store {
  insertInbound(input: MessageInput): Message;
  insertOutbound(input: OutboundInput): Message;
  getMessage(seq: number): Message | null;
  getByClientMsgId(clientMsgId: string): Message | null;
  listMessages(options: { after?: number; limit?: number }): MessagePage;
  pendingOutbox(options?: { limit?: number; now?: number }): OutboxItem[];
  outboxItem(seq: number): OutboxItem | null;
  markOutboxSent(seq: number): void;
  markOutboxRetry(seq: number, error: string, nextAt: number): void;
  markOutboxFailed(seq: number, error: string): void;
  markOutboxRuntimeAccepted(seq: number, at?: number): void;
  markOutboxRuntimeReplied(seq: number, at?: number): void;
  markInbox(key: string, state?: string): void;
  hasInbox(key: string): boolean;
  info(): StoreInfo;
  close(): void;
}

interface MessageRow {
  seq: number;
  id: string;
  conversation_id: string;
  direction: string;
  sender: string;
  type: string;
  text: string;
  client_msg_id: string | null;
  bot_message_id: string | null;
  created_at: string;
}

export class StoreConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreConflictError";
  }
}

function toMessage(row: MessageRow): Message {
  return {
    id: row.id,
    seq: row.seq,
    conversation_id: row.conversation_id,
    direction: row.direction as Message["direction"],
    sender: row.sender as Message["sender"],
    type: row.type as Message["type"],
    text: row.text,
    ...(row.client_msg_id !== null ? { client_msg_id: row.client_msg_id } : {}),
    ...(row.bot_message_id !== null ? { bot_message_id: row.bot_message_id } : {}),
    created_at: row.created_at
  };
}

function migrate(db: Database.Database): void {
  const version = db.pragma("user_version", { simple: true }) as number;
  if (version > SCHEMA_VERSION) {
    throw new Error(`unsupported database schema version ${version}`);
  }
  if (version === 0) {
    db.transaction(() => {
      db.exec(SCHEMA);
      db.pragma(`user_version = ${SCHEMA_VERSION}`);
    })();
    return;
  }

  if (version === 1) {
    db.transaction(() => {
      db.exec(`
        ALTER TABLE outbox ADD COLUMN transport_state TEXT NOT NULL DEFAULT 'pending';
        ALTER TABLE outbox ADD COLUMN runtime_state TEXT NOT NULL DEFAULT 'unknown';
        ALTER TABLE outbox ADD COLUMN runtime_acked_at INTEGER;
        UPDATE outbox SET transport_state =
          CASE state WHEN 'sent' THEN 'sent' WHEN 'failed' THEN 'failed' ELSE 'pending' END;
      `);
      db.pragma(`user_version = ${SCHEMA_VERSION}`);
    })();
  }
}

function readLockOwner(lockPath: string): number | null {
  try {
    const pid = Number(readFileSync(lockPath, "utf8").trim());
    return Number.isInteger(pid) && pid > 0 ? pid : null;
  } catch {
    return null;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function acquireLock(path: string): () => void {
  const lockPath = `${path}.lock`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const fd = openSync(lockPath, "wx");
      writeSync(fd, String(process.pid));
      closeSync(fd);
      return () => {
        try {
          unlinkSync(lockPath);
        } catch {
          // Lock removal is best-effort; a stale lock is reclaimed by PID check.
        }
      };
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EEXIST") throw error;

      const owner = readLockOwner(lockPath);
      if (owner !== null && isAlive(owner)) {
        throw new Error(`another gateway is using this database (pid ${owner})`);
      }

      try {
        unlinkSync(lockPath);
      } catch {
        // Another process may have removed it; retry once.
      }
    }
  }

  throw new Error("could not acquire the database lock");
}

function createStore(db: Database.Database, releaseLock: () => void): Store {
  const insertInboundTx = db.transaction((input: MessageInput): Message => {
    const existing = db
      .prepare("SELECT * FROM messages WHERE client_msg_id = ?")
      .get(input.clientMsgId) as MessageRow | undefined;

    if (existing) {
      if (existing.text !== input.text || existing.conversation_id !== input.conversationId) {
        throw new StoreConflictError(
          `client_msg_id ${input.clientMsgId} already exists with different content`
        );
      }
      return toMessage(existing);
    }

    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO messages
          (id, conversation_id, direction, sender, type, text, client_msg_id, bot_message_id, created_at)
         VALUES (?, ?, 'in', 'user', 'text', ?, ?, NULL, ?)`
      )
      .run(`msg_${randomUUID()}`, input.conversationId, input.text, input.clientMsgId, now);

    const seq = Number(info.lastInsertRowid);
    db.prepare(
      `INSERT INTO outbox (seq, state, attempts, last_error, next_at, created_at)
       VALUES (?, 'pending', 0, NULL, ?, ?)`
    ).run(seq, Date.now(), now);

    return toMessage(db.prepare("SELECT * FROM messages WHERE seq = ?").get(seq) as MessageRow);
  });

  const insertOutboundTx = db.transaction((input: OutboundInput): Message => {
    const existing = db
      .prepare("SELECT * FROM messages WHERE bot_message_id = ?")
      .get(input.botMessageId) as MessageRow | undefined;

    if (existing) {
      if (existing.text !== input.text || existing.conversation_id !== input.conversationId) {
        throw new StoreConflictError(
          `bot_message_id ${input.botMessageId} already exists with different content`
        );
      }
      return toMessage(existing);
    }

    const now = new Date().toISOString();
    const info = db
      .prepare(
        `INSERT INTO messages
          (id, conversation_id, direction, sender, type, text, client_msg_id, bot_message_id, created_at)
         VALUES (?, ?, 'out', 'bot', 'text', ?, NULL, ?, ?)`
      )
      .run(`msg_${randomUUID()}`, input.conversationId, input.text, input.botMessageId, now);

    const seq = Number(info.lastInsertRowid);
    return toMessage(db.prepare("SELECT * FROM messages WHERE seq = ?").get(seq) as MessageRow);
  });

  return {
    insertInbound(input) {
      return insertInboundTx(input);
    },

    insertOutbound(input) {
      return insertOutboundTx(input);
    },

    getMessage(seq) {
      const row = db.prepare("SELECT * FROM messages WHERE seq = ?").get(seq) as
        | MessageRow
        | undefined;
      return row ? toMessage(row) : null;
    },

    getByClientMsgId(clientMsgId) {
      const row = db
        .prepare("SELECT * FROM messages WHERE client_msg_id = ?")
        .get(clientMsgId) as MessageRow | undefined;
      return row ? toMessage(row) : null;
    },

    listMessages(options) {
      const after = Math.max(0, Math.trunc(options.after ?? 0));
      const limit = Math.min(200, Math.max(1, Math.trunc(options.limit ?? 50)));
      const rows = db
        .prepare("SELECT * FROM messages WHERE seq > ? ORDER BY seq ASC LIMIT ?")
        .all(after, limit) as MessageRow[];
      const messages = rows.map(toMessage);
      const next_cursor =
        rows.length === limit ? messages[messages.length - 1]!.seq : null;
      return { messages, next_cursor };
    },

    pendingOutbox(options = {}) {
      const limit = Math.min(200, Math.max(1, Math.trunc(options.limit ?? 50)));
      const now = options.now ?? Date.now();
      return db
        .prepare(
          `SELECT seq, state, transport_state, runtime_state, runtime_acked_at,
                  attempts, last_error, next_at
           FROM outbox
           WHERE state = 'pending' AND next_at <= ?
           ORDER BY seq ASC
           LIMIT ?`
        )
        .all(now, limit) as OutboxItem[];
    },

    outboxItem(seq) {
      const row = db
        .prepare(
          `SELECT seq, state, transport_state, runtime_state, runtime_acked_at,
                  attempts, last_error, next_at
           FROM outbox WHERE seq = ?`
        )
        .get(seq) as OutboxItem | undefined;
      return row ?? null;
    },

    markOutboxSent(seq) {
      db.prepare(
        "UPDATE outbox SET state = 'sent', transport_state = 'sent', last_error = NULL WHERE seq = ?"
      ).run(seq);
    },

    markOutboxRetry(seq, error, nextAt) {
      db.prepare(
        `UPDATE outbox
         SET state = 'pending', transport_state = 'pending',
             attempts = attempts + 1, last_error = ?, next_at = ?
         WHERE seq = ?`
      ).run(error, nextAt, seq);
    },

    markOutboxFailed(seq, error) {
      db.prepare(
        `UPDATE outbox
         SET state = 'failed', transport_state = 'failed', last_error = ?
         WHERE seq = ?`
      ).run(error, seq);
    },

    markOutboxRuntimeAccepted(seq, at = Date.now()) {
      db.prepare(
        "UPDATE outbox SET runtime_state = 'accepted', runtime_acked_at = ? WHERE seq = ?"
      ).run(at, seq);
    },

    markOutboxRuntimeReplied(seq, at = Date.now()) {
      db.prepare(
        "UPDATE outbox SET runtime_state = 'replied', runtime_acked_at = ? WHERE seq = ?"
      ).run(at, seq);
    },

    markInbox(key, state = "processed") {
      db.prepare(
        `INSERT INTO inbox (key, state, received_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET state = excluded.state`
      ).run(key, state, new Date().toISOString());
    },

    hasInbox(key) {
      const row = db.prepare("SELECT 1 AS present FROM inbox WHERE key = ?").get(key) as
        | { present: number }
        | undefined;
      return row !== undefined;
    },

    info() {
      return {
        journalMode: db.pragma("journal_mode", { simple: true }) as string,
        userVersion: db.pragma("user_version", { simple: true }) as number
      };
    },

    close() {
      db.close();
      releaseLock();
    }
  };
}

export function openStore(options: StoreOptions): Store {
  const { path } = options;
  let releaseLock: () => void = () => {};

  if (path !== ":memory:" && options.lock !== false) {
    mkdirSync(dirname(path), { recursive: true });
    releaseLock = acquireLock(path);
  }

  let db: Database.Database | undefined;
  try {
    db = new Database(path);
    db.pragma("journal_mode = WAL");
    db.pragma("busy_timeout = 5000");
    db.pragma("foreign_keys = ON");
    db.pragma("synchronous = NORMAL");
    migrate(db);
  } catch (error) {
    db?.close();
    releaseLock();
    throw error;
  }

  if (!db) {
    releaseLock();
    throw new Error("failed to open the database");
  }

  return createStore(db, releaseLock);
}
