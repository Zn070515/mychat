import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocket, WebSocketServer } from "ws";
import { handleOneBotAction, OneBotActionError } from "./actions.js";
import type {
  OneBotActionRequest,
  OneBotActionResponse,
  OneBotPrivateMessageInput
} from "./types.js";

export interface OneBotWsOptions {
  path: string;
  token: string;
  selfId: number;
  onPrivateMessage: (
    input: OneBotPrivateMessageInput
  ) => Promise<{ messageId: number }> | { messageId: number };
}

export interface OneBotWsServer {
  handleUpgrade: (req: IncomingMessage, socket: Duplex, head: Buffer) => boolean;
  broadcast: (event: unknown) => number;
  close: () => Promise<void>;
}

function isAuthorized(req: IncomingMessage, url: URL, token: string): boolean {
  if (url.searchParams.get("access_token") === token) return true;
  return req.headers.authorization === `Bearer ${token}`;
}

export function createOneBotWs(options: OneBotWsOptions): OneBotWsServer {
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Set<WebSocket>();

  wss.on("connection", (ws) => {
    clients.add(ws);
    ws.on("close", () => clients.delete(ws));

    ws.on("message", async (raw) => {
      let request: OneBotActionRequest;
      try {
        request = JSON.parse(raw.toString()) as OneBotActionRequest;
      } catch {
        return;
      }
      if (!request || typeof request.action !== "string") return;

      let response: OneBotActionResponse;
      try {
        const data = await handleOneBotAction(
          request.action,
          (request.params ?? {}) as Record<string, unknown>,
          {
            selfId: options.selfId,
            onPrivateMessage: options.onPrivateMessage
          }
        );
        response = { status: "ok", retcode: 0, data, echo: request.echo };
      } catch (error) {
        const retcode = error instanceof OneBotActionError ? error.retcode : 1500;
        const message = error instanceof Error ? error.message : "internal error";
        response = { status: "failed", retcode, message, echo: request.echo };
      }

      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(response));
      }
    });
  });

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

    broadcast(event) {
      const payload = JSON.stringify(event);
      let sent = 0;
      for (const ws of clients) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
          sent += 1;
        }
      }
      return sent;
    },

    close() {
      return new Promise((resolve) => {
        for (const ws of clients) ws.close();
        clients.clear();
        wss.close(() => resolve());
      });
    }
  };
}
