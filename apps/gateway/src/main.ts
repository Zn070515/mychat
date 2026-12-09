import { loadConfig } from "./config.js";
import { attachOneBotWs } from "./onebot/ws.js";
import { buildServer } from "./server.js";

const ONE_BOT_SELF_ID = 10000;
let nextMessageId = 1;

const config = loadConfig();
const app = buildServer();

try {
  await app.listen({ host: config.host, port: config.port });
  console.log(`gateway listening on http://${config.host}:${config.port}`);

  const onebot = attachOneBotWs(app.server, {
    path: "/onebot/v11/ws",
    token: config.onebotAccessToken,
    selfId: ONE_BOT_SELF_ID,
    onPrivateMessage: async ({ userId, text }) => {
      // 日志不记录正文；B4/B5 会把消息持久化并推给客户端。
      console.log(`[onebot] private message from ${userId} (${text.length} chars)`);
      return { messageId: nextMessageId++ };
    }
  });
  console.log(`onebot ws on ws://${config.host}:${config.port}/onebot/v11/ws`);

  const shutdown = async () => {
    await onebot.close();
    await app.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
} catch (error) {
  console.error(error);
  process.exit(1);
}
