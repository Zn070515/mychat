import type { IncomingMessage, Server as HttpServer } from "node:http";
import type { Duplex } from "node:stream";

export type UpgradeHandler = (
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer
) => boolean;

export function installUpgradeRouter(
  server: HttpServer,
  handlers: UpgradeHandler[]
): () => void {
  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    for (const handler of handlers) {
      if (handler(req, socket, head)) return;
    }
    socket.destroy();
  };

  server.on("upgrade", onUpgrade);
  return () => server.off("upgrade", onUpgrade);
}
