import type { Store } from "./store/db.js";
import { privateMessageEvent } from "./onebot/events.js";

export interface OutboxFlusherOptions {
  store: Store;
  sendToOneBot: (event: unknown) => number;
  intervalMs?: number;
  now?: () => number;
  log?: (message: string) => void;
}

const RETRY_BASE_MS = 1_000;
const RETRY_MAX_MS = 30_000;

function retryDelayMs(attempts: number): number {
  return Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, attempts));
}

export interface OutboxFlusher {
  start: () => void;
  stop: () => void;
  flushOnce: () => number;
}

export function createOutboxFlusher(options: OutboxFlusherOptions): OutboxFlusher {
  const { store, sendToOneBot, intervalMs = 1000, now = Date.now, log = () => {} } = options;
  let timer: NodeJS.Timeout | undefined;
  let flushing = false;

  function flushOnce(): number {
    if (flushing) return 0;
    flushing = true;
    let sent = 0;

    try {
      for (const item of store.pendingOutbox({ limit: 50, now: now() })) {
        const message = store.getMessage(item.seq);
        if (!message) {
          store.markOutboxFailed(item.seq, "message missing");
          continue;
        }

        const delivered = sendToOneBot(privateMessageEvent(message));
        if (delivered > 0) {
          store.markOutboxSent(item.seq);
          sent += 1;
        } else {
          const delay = retryDelayMs(item.attempts);
          store.markOutboxRetry(item.seq, "no OneBot client", now() + delay);
          log(`outbox seq=${item.seq} deferred ${delay}ms (no OneBot client)`);
          break;
        }
      }
    } catch (error) {
      log(`outbox flush failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      flushing = false;
    }

    return sent;
  }

  return {
    flushOnce,
    start() {
      if (timer) return;
      timer = setInterval(flushOnce, intervalMs);
      timer.unref();
    },
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = undefined;
      }
    }
  };
}
