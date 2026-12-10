import Database from "better-sqlite3";
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
  writeSync
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type {
  Attachment,
  Message,
  MessageDelivery,
  MessageSegment
} from "@mychat/protocol";

const SCHEMA_VERSION = 4;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  conversation_id TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  sender TEXT NOT NULL CHECK (sender IN ('user', 'bot')),
  type TEXT NOT NULL CHECK (type = 'text'),
  text TEXT NOT NULL,
  segments TEXT,
  attachments TEXT,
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

CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  hash TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'voice')),
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  path TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`;

const JOBS_SCHEMA = `
CREATE TABLE IF NOT EXISTS jobs (
  job_id TEXT PRIMARY KEY,
  job_type TEXT NOT NULL,
  priority INTEGER NOT NULL,
  status TEXT NOT NULL
    CHECK (status IN ('queued', 'leased', 'retry_wait', 'succeeded', 'dead', 'cancelled')),
  idempotency_key TEXT UNIQUE,
  payload TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  run_after INTEGER NOT NULL,
  lease_until INTEGER,
  worker_id TEXT,
  deadline INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_error TEXT
);

CREATE INDEX IF NOT EXISTS idx_jobs_claim ON jobs(status, priority, run_after);
`;

export interface StoreOptions {
  path: string;
  lock?: boolean;
  mediaDir?: string;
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
  segments?: MessageSegment[];
  attachments?: Attachment[];
}

export type MediaKind = "image" | "voice";

export interface MediaInput {
  bytes: Buffer;
  mime: string;
  kind: MediaKind;
}

export interface MediaRecord {
  id: string;
  hash: string;
  kind: MediaKind;
  mime: string;
  size: number;
  path: string;
  createdAt: number;
}

interface MediaRow {
  id: string;
  hash: string;
  kind: string;
  mime: string;
  size: number;
  path: string;
  created_at: number;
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

export type JobStatus =
  | "queued"
  | "leased"
  | "retry_wait"
  | "succeeded"
  | "dead"
  | "cancelled";

export interface Job {
  jobId: string;
  jobType: string;
  priority: number;
  status: JobStatus;
  idempotencyKey: string | null;
  payload: unknown;
  attempts: number;
  maxAttempts: number;
  runAfter: number;
  leaseUntil: number | null;
  workerId: string | null;
  deadline: number | null;
  createdAt: number;
  updatedAt: number;
  lastError: string | null;
}

interface JobRow {
  job_id: string;
  job_type: string;
  priority: number;
  status: string;
  idempotency_key: string | null;
  payload: string;
  attempts: number;
  max_attempts: number;
  run_after: number;
  lease_until: number | null;
  worker_id: string | null;
  deadline: number | null;
  created_at: number;
  updated_at: number;
  last_error: string | null;
}

export interface EnqueueJobInput {
  jobType: string;
  payload: unknown;
  priority?: number;
  maxAttempts?: number;
  runAfter?: number;
  deadline?: number;
  idempotencyKey?: string;
  now?: number;
}

export interface ClaimJobInput {
  workerId: string;
  now?: number;
  leaseMs?: number;
}

function toJob(row: JobRow): Job {
  let payload: unknown = null;
  try {
    payload = JSON.parse(row.payload);
  } catch {
    payload = null;
  }
  return {
    jobId: row.job_id,
    jobType: row.job_type,
    priority: row.priority,
    status: row.status as JobStatus,
    idempotencyKey: row.idempotency_key,
    payload,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    runAfter: row.run_after,
    leaseUntil: row.lease_until,
    workerId: row.worker_id,
    deadline: row.deadline,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastError: row.last_error
  };
}

function retryDelayMs(attempts: number): number {
  return Math.min(60_000, 1_000 * 2 ** Math.max(0, attempts - 1));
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
  enqueueJob(input: EnqueueJobInput): { job: Job; created: boolean };
  claimJob(input: ClaimJobInput): Job | null;
  heartbeatJob(input: { jobId: string; workerId: string; leaseMs: number; now?: number }): boolean;
  completeJob(input: { jobId: string; workerId: string; now?: number }): boolean;
  failJob(input: { jobId: string; workerId: string; error: string; now?: number }): {
    status: "retry" | "dead";
    job: Job;
  };
  reclaimExpiredJobs(now?: number): number;
  getJob(jobId: string): Job | null;
  jobStats(): Record<JobStatus, number>;
  saveMedia(input: MediaInput): MediaRecord;
  getMedia(id: string): MediaRecord | null;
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
  segments: string | null;
  attachments: string | null;
  client_msg_id: string | null;
  bot_message_id: string | null;
  created_at: string;
  transport_state: string | null;
  runtime_state: string | null;
}

const MESSAGE_SELECT = `
  SELECT m.*, o.transport_state AS transport_state, o.runtime_state AS runtime_state
  FROM messages m
  LEFT JOIN outbox o ON o.seq = m.seq
`;

export class StoreConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreConflictError";
  }
}

function parseJsonArray<T>(text: string | null): T[] | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text);
    return Array.isArray(value) ? (value as T[]) : null;
  } catch {
    return null;
  }
}

function toMessage(row: MessageRow): Message {
  const segments = parseJsonArray<MessageSegment>(row.segments);
  const attachments = parseJsonArray<Attachment>(row.attachments);
  const delivery: MessageDelivery | undefined =
    row.transport_state !== null
      ? {
          transport: row.transport_state as TransportState,
          runtime: (row.runtime_state ?? "unknown") as RuntimeState
        }
      : undefined;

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
    created_at: row.created_at,
    ...(delivery !== undefined ? { delivery } : {}),
    ...(segments !== null ? { segments } : {}),
    ...(attachments !== null ? { attachments } : {})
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
      db.exec(JOBS_SCHEMA);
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
      db.pragma("user_version = 2");
    })();
  }

  if (version <= 2) {
    db.transaction(() => {
      db.exec(JOBS_SCHEMA);
      db.pragma("user_version = 3");
    })();
  }

  if (version <= 3) {
    db.transaction(() => {
      db.exec(`
        ALTER TABLE messages ADD COLUMN segments TEXT;
        ALTER TABLE messages ADD COLUMN attachments TEXT;
        CREATE TABLE IF NOT EXISTS media (
          id TEXT PRIMARY KEY,
          hash TEXT NOT NULL UNIQUE,
          kind TEXT NOT NULL CHECK (kind IN ('image', 'voice')),
          mime TEXT NOT NULL,
          size INTEGER NOT NULL,
          path TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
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

function toMedia(row: MediaRow): MediaRecord {
  return {
    id: row.id,
    hash: row.hash,
    kind: row.kind as MediaKind,
    mime: row.mime,
    size: row.size,
    path: row.path,
    createdAt: row.created_at
  };
}

function extensionFor(mime: string): string {
  switch (mime) {
    case "audio/mpeg": return "mp3";
    case "audio/wav":
    case "audio/x-wav": return "wav";
    case "audio/ogg": return "ogg";
    case "image/jpeg": return "jpg";
    case "image/png": return "png";
    case "image/gif": return "gif";
    case "image/webp": return "webp";
    default: return "bin";
  }
}

function createStore(
  db: Database.Database,
  releaseLock: () => void,
  mediaDir: string
): Store {
  const insertInboundTx = db.transaction((input: MessageInput): Message => {
    const existing = db
      .prepare(`${MESSAGE_SELECT} WHERE m.client_msg_id = ?`)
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

    return toMessage(
      db.prepare(`${MESSAGE_SELECT} WHERE m.seq = ?`).get(seq) as MessageRow
    );
  });

  const insertOutboundTx = db.transaction((input: OutboundInput): Message => {
    const existing = db
      .prepare(`${MESSAGE_SELECT} WHERE m.bot_message_id = ?`)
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
    const segmentsJson = input.segments?.length ? JSON.stringify(input.segments) : null;
    const attachmentsJson = input.attachments?.length
      ? JSON.stringify(input.attachments)
      : null;
    const info = db
      .prepare(
        `INSERT INTO messages
          (id, conversation_id, direction, sender, type, text,
           segments, attachments, client_msg_id, bot_message_id, created_at)
         VALUES (?, ?, 'out', 'bot', 'text', ?, ?, ?, NULL, ?, ?)`
      )
      .run(
        `msg_${randomUUID()}`,
        input.conversationId,
        input.text,
        segmentsJson,
        attachmentsJson,
        input.botMessageId,
        now
      );

    const seq = Number(info.lastInsertRowid);
    return toMessage(
      db.prepare(`${MESSAGE_SELECT} WHERE m.seq = ?`).get(seq) as MessageRow
    );
  });

  return {
    insertInbound(input) {
      return insertInboundTx(input);
    },

    insertOutbound(input) {
      return insertOutboundTx(input);
    },

    getMessage(seq) {
      const row = db.prepare(`${MESSAGE_SELECT} WHERE m.seq = ?`).get(seq) as
        | MessageRow
        | undefined;
      return row ? toMessage(row) : null;
    },

    getByClientMsgId(clientMsgId) {
      const row = db
        .prepare(`${MESSAGE_SELECT} WHERE m.client_msg_id = ?`)
        .get(clientMsgId) as MessageRow | undefined;
      return row ? toMessage(row) : null;
    },

    listMessages(options) {
      const after = Math.max(0, Math.trunc(options.after ?? 0));
      const limit = Math.min(200, Math.max(1, Math.trunc(options.limit ?? 50)));
      const rows = db
        .prepare(`${MESSAGE_SELECT} WHERE m.seq > ? ORDER BY m.seq ASC LIMIT ?`)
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

    enqueueJob(input) {
      const now = input.now ?? Date.now();
      const insert = db.transaction(() => {
        if (input.idempotencyKey) {
          const existing = db
            .prepare("SELECT * FROM jobs WHERE idempotency_key = ?")
            .get(input.idempotencyKey) as JobRow | undefined;
          if (existing) return { job: toJob(existing), created: false };
        }

        const jobId = `job_${randomUUID()}`;
        db.prepare(
          `INSERT INTO jobs
            (job_id, job_type, priority, status, idempotency_key, payload,
             attempts, max_attempts, run_after, lease_until, worker_id,
             deadline, created_at, updated_at, last_error)
           VALUES (?, ?, ?, 'queued', ?, ?, 0, ?, ?, NULL, NULL, ?, ?, ?, NULL)`
        ).run(
          jobId,
          input.jobType,
          input.priority ?? 2,
          input.idempotencyKey ?? null,
          JSON.stringify(input.payload ?? null),
          input.maxAttempts ?? 3,
          input.runAfter ?? now,
          input.deadline ?? null,
          now,
          now
        );

        const row = db.prepare("SELECT * FROM jobs WHERE job_id = ?").get(jobId) as JobRow;
        return { job: toJob(row), created: true };
      });
      return insert();
    },

    claimJob(input) {
      const now = input.now ?? Date.now();
      const leaseUntil = now + (input.leaseMs ?? 30_000);
      const claim = db.transaction(() => {
        const row = db
          .prepare(
            `SELECT * FROM jobs
             WHERE status IN ('queued', 'retry_wait') AND run_after <= ?
             ORDER BY priority ASC, run_after ASC
             LIMIT 1`
          )
          .get(now) as JobRow | undefined;
        if (!row) return null;

        const result = db
          .prepare(
            `UPDATE jobs SET status = 'leased', worker_id = ?, lease_until = ?, updated_at = ?
             WHERE job_id = ? AND status IN ('queued', 'retry_wait')`
          )
          .run(input.workerId, leaseUntil, now, row.job_id);
        if (result.changes !== 1) return null;

        return toJob(db.prepare("SELECT * FROM jobs WHERE job_id = ?").get(row.job_id) as JobRow);
      });
      return claim();
    },

    heartbeatJob(input) {
      const now = input.now ?? Date.now();
      const result = db
        .prepare(
          `UPDATE jobs SET lease_until = ?, updated_at = ?
           WHERE job_id = ? AND worker_id = ? AND status = 'leased'`
        )
        .run(now + input.leaseMs, now, input.jobId, input.workerId);
      return result.changes === 1;
    },

    completeJob(input) {
      const now = input.now ?? Date.now();
      const result = db
        .prepare(
          `UPDATE jobs SET status = 'succeeded', lease_until = NULL, worker_id = NULL, updated_at = ?
           WHERE job_id = ? AND worker_id = ? AND status = 'leased'`
        )
        .run(now, input.jobId, input.workerId);
      return result.changes === 1;
    },

    failJob(input) {
      const now = input.now ?? Date.now();
      const fail = db.transaction(() => {
        const row = db.prepare("SELECT * FROM jobs WHERE job_id = ?").get(input.jobId) as
          | JobRow
          | undefined;
        if (!row || row.status !== "leased" || row.worker_id !== input.workerId) {
          throw new Error(`job ${input.jobId} is not leased by ${input.workerId}`);
        }

        const attempts = row.attempts + 1;
        const dead = attempts >= row.max_attempts;
        if (dead) {
          db.prepare(
            `UPDATE jobs SET status = 'dead', attempts = ?, last_error = ?,
                    lease_until = NULL, worker_id = NULL, updated_at = ?
             WHERE job_id = ?`
          ).run(attempts, input.error, now, input.jobId);
        } else {
          db.prepare(
            `UPDATE jobs SET status = 'retry_wait', attempts = ?, last_error = ?,
                    run_after = ?, lease_until = NULL, worker_id = NULL, updated_at = ?
             WHERE job_id = ?`
          ).run(attempts, input.error, now + retryDelayMs(attempts), now, input.jobId);
        }

        const updated = db
          .prepare("SELECT * FROM jobs WHERE job_id = ?")
          .get(input.jobId) as JobRow;
        return {
          status: (dead ? "dead" : "retry") as "retry" | "dead",
          job: toJob(updated)
        };
      });
      return fail();
    },

    reclaimExpiredJobs(now = Date.now()) {
      const result = db
        .prepare(
          `UPDATE jobs
           SET attempts = attempts + 1,
               status = CASE WHEN attempts + 1 >= max_attempts THEN 'dead' ELSE 'retry_wait' END,
               worker_id = NULL, lease_until = NULL,
               last_error = 'lease expired', updated_at = ?
           WHERE status = 'leased' AND lease_until IS NOT NULL AND lease_until <= ?`
        )
        .run(now, now);
      return result.changes;
    },

    getJob(jobId) {
      const row = db.prepare("SELECT * FROM jobs WHERE job_id = ?").get(jobId) as
        | JobRow
        | undefined;
      return row ? toJob(row) : null;
    },

    jobStats() {
      const rows = db
        .prepare("SELECT status, COUNT(*) AS count FROM jobs GROUP BY status")
        .all() as Array<{ status: JobStatus; count: number }>;
      const stats: Record<JobStatus, number> = {
        queued: 0,
        leased: 0,
        retry_wait: 0,
        succeeded: 0,
        dead: 0,
        cancelled: 0
      };
      for (const row of rows) stats[row.status] = row.count;
      return stats;
    },

    saveMedia(input) {
      const hash = createHash("sha256").update(input.bytes).digest("hex");
      const existing = db.prepare("SELECT * FROM media WHERE hash = ?").get(hash) as
        | MediaRow
        | undefined;
      if (existing) return toMedia(existing);

      const id = `att_${randomUUID()}`;
      mkdirSync(mediaDir, { recursive: true });
      const filePath = join(mediaDir, `${id}.${extensionFor(input.mime)}`);
      writeFileSync(filePath, input.bytes);

      const createdAt = Date.now();
      db.prepare(
        `INSERT INTO media (id, hash, kind, mime, size, path, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, hash, input.kind, input.mime, input.bytes.length, filePath, createdAt);

      return {
        id,
        hash,
        kind: input.kind,
        mime: input.mime,
        size: input.bytes.length,
        path: filePath,
        createdAt
      };
    },

    getMedia(id) {
      const row = db.prepare("SELECT * FROM media WHERE id = ?").get(id) as
        | MediaRow
        | undefined;
      return row ? toMedia(row) : null;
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
  const mediaDir =
    options.mediaDir ??
    (path === ":memory:"
      ? join(tmpdir(), `mychat-media-${process.pid}`)
      : join(dirname(path), "media"));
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

  return createStore(db, releaseLock, mediaDir);
}
