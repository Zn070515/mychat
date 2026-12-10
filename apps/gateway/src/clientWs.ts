import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import type { Message } from "@mychat/protocol";
import type { Store } from "./store/db.js";

const REPLAY_PAGE_SIZE = 200;
/** Bound replay so a large backlog cannot hold the socket indefinitely; older history stays available over HTTP. */
const MAX_REPLAY_MESSAGES = 2000;

export interface ClientWsOptions {
  path: string;
  token: string;
  store: Store;
  heartbeatMs?: number;
}

export interface ClientHub {
  handleUpgrade: (req: IncomingMessage, socket: Duplex, head: Buffer) => boolean;
  broadcast: (message: Message) => number;
  broadcastEvent: (event: unknown) => number;
  close: () => Promise<void>;
}

function isAuthorized(req: IncomingMessage, url: URL, token: string): boolean {
  if (url.searchParams.get("access_token") === token) return true;
  return req.headers.authorization === `Bearer ${token}`;
}

export function createClientWs(options: ClientWsOptions): ClientHub {
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Set<WebSocket>();
  const alive = new WeakMap<WebSocket, boolean>();

  wss.on("connection", (ws, req) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const afterParam = url.searchParams.get("after");
    const replay = afterParam !== null;
    const parsedAfter = Number(afterParam);
    const after = Number.isFinite(parsedAfter) ? Math.max(0, Math.trunc(parsedAfter)) : 0;

    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));
    ws.on("message", (raw) => {
      try {
        const payload = JSON.parse(raw.toString()) as { type?: string };
        if (payload.type === "pong") alive.set(ws, true);
      } catch {
        // Ignore malformed client frames.
      }
    });
    ws.on("close", () => clients.delete(ws));

    clients.add(ws);

    if (replay) {
      let cursor = after;
      let replayed = 0;
      while (replayed < MAX_REPLAY_MESSAGES && ws.readyState === WebSocket.OPEN) {
        const page = options.store.listMessages({ after: cursor, limit: REPLAY_PAGE_SIZE });
        if (page.messages.length === 0) break;
        for (const message of page.messages) {
          if (ws.readyState !== WebSocket.OPEN) break;
          ws.send(JSON.stringify({ type: "message.created", message }));
          replayed += 1;
        }
        if (page.next_cursor === null) break;
        cursor = page.next_cursor;
      }
    }
  });

  const heartbeat = setInterval(() => {
    for (const ws of clients) {
      if (alive.get(ws) === false) {
        ws.terminate();
        clients.delete(ws);
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, options.heartbeatMs ?? 20_000);
  heartbeat.unref();

  function broadcastEvent(event: unknown): number {
    const payload = JSON.stringify(event);
    let sent = 0;
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(payload);
        sent += 1;
      }
    }
    return sent;
  }

  return {
    handleUpgrade(req, socket, head) {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname !== options.path) return false;

      if (!isAuthorized(req, url, options.token)) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return true;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
      return true;
    },

    broadcast(message) {
      return broadcastEvent({ type: "message.created", message });
    },

    broadcastEvent,

    close() {
      return new Promise((resolve) => {
        clearInterval(heartbeat);
        for (const ws of clients) ws.close();
        clients.clear();
        wss.close(() => resolve());
      });
    }
  };
}
