// Stage 1 vertical slice: client -> gateway -> stub Aurabot -> gateway -> client.
// Run from the repository root after `npm run build`.

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { WebSocket } from "ws";

const PORT = process.env.DEMO_PORT ?? "18081";
const GATEWAY_TOKEN = "demo-gateway-token";
const ONEBOT_TOKEN = "demo-onebot-token";
const DB_DIR = mkdtempSync(join(tmpdir(), "mychat-demo-"));
const DB_PATH = join(DB_DIR, "demo.db");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForHealth() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/healthz`);
      if (response.ok) return;
    } catch {
      // Gateway is still starting.
    }
    await sleep(100);
  }
  throw new Error("gateway did not start");
}

async function waitFor(predicate, timeoutMs = 5000) {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error("timeout");
    await sleep(50);
  }
}

const gateway = spawn(process.execPath, ["apps/gateway/dist/main.js"], {
  env: {
    ...process.env,
    GATEWAY_HOST: "127.0.0.1",
    GATEWAY_PORT: PORT,
    GATEWAY_TOKEN,
    ONEBOT_ACCESS_TOKEN: ONEBOT_TOKEN,
    MYCHAT_DB_PATH: DB_PATH
  },
  stdio: ["ignore", "pipe", "pipe"]
});

gateway.stdout.on("data", (chunk) => process.stdout.write(`[gateway] ${chunk}`));
gateway.stderr.on("data", (chunk) => process.stderr.write(`[gateway] ${chunk}`));

try {
  await waitForHealth();

  const aurabot = new WebSocket(
    `ws://127.0.0.1:${PORT}/onebot/v11/ws?access_token=${ONEBOT_TOKEN}`
  );
  await once(aurabot, "open");

  let receivedEvent = false;
  aurabot.on("message", (raw) => {
    const payload = JSON.parse(raw.toString());
    if (payload.post_type !== "message" || payload.message_type !== "private") return;
    receivedEvent = true;
    const text = payload.message?.[0]?.data?.text ?? "";
    aurabot.send(
      JSON.stringify({
        action: "send_private_msg",
        params: {
          user_id: 10001,
          message: [{ type: "text", data: { text: `收到：${text}` } }]
        },
        echo: "reply"
      })
    );
  });

  const client = new WebSocket(
    `ws://127.0.0.1:${PORT}/v1/stream?access_token=${GATEWAY_TOKEN}&after=0`
  );
  await once(client, "open");

  const replies = [];
  client.on("message", (raw) => {
    const payload = JSON.parse(raw.toString());
    if (payload.type === "message.created") replies.push(payload.message);
  });

  const response = await fetch(`http://127.0.0.1:${PORT}/v1/messages`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${GATEWAY_TOKEN}`
    },
    body: JSON.stringify({
      client_msg_id: "demo-1",
      conversation_id: "main",
      type: "text",
      text: "你好"
    })
  });

  if (!response.ok) {
    throw new Error(`POST /v1/messages failed: ${response.status} ${await response.text()}`);
  }

  await waitFor(() => receivedEvent);
  await waitFor(() => replies.some((message) => message.text === "收到：你好"));

  console.log("PASS: client -> gateway -> stub Aurabot -> gateway -> client");
  client.close();
  aurabot.close();
} catch (error) {
  console.error(`FAIL: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  gateway.kill();
  await once(gateway, "exit").catch(() => {});
  rmSync(DB_DIR, { recursive: true, force: true });
}
