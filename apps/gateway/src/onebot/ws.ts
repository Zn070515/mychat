import type { IncomingMessage, Server as HttpServer } from "node:http";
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
  broadcast: (event: unknown) => void;
  close: () => Promise<void>;
}

function isAuthorized(req: IncomingMessage, url: URL, token: string): boolean {
  if (url.searchParams.get("access_token") === token) return true;
  return req.headers.authorization === `Bearer ${token}`;
}

export function attachOneBotWs(server: HttpServer, options: OneBotWsOptions): OneBotWsServer {
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Set<WebSocket>();

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== options.path) {
      socket.destroy();
      return;
    }
    if (!isAuthorized(req, url, options.token)) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  };

  server.on("upgrade", onUpgrade);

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
    broadcast(event) {
      const payload = JSON.stringify(event);
      for (const ws of clients) {
        if (ws.readyState === WebSocket.OPEN) ws.send(payload);
      }
    },
    close() {
      return new Promise((resolve) => {
        server.off("upgrade", onUpgrade);
        for (const ws of clients) ws.close();
        clients.clear();
        wss.close(() => resolve());
      });
    }
  };
}
