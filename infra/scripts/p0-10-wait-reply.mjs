// P0-10 helper: wait for the next bot message after the current latest seq.

import { WebSocket } from "ws";

const BASE = process.env.MYCHAT_BASE ?? "http://127.0.0.1:18080";
const WS_BASE = BASE.replace(/^http/, "ws");
const TOKEN = process.env.MYCHAT_TOKEN ?? "local-dev-token";
const TIMEOUT_MS = Number(process.env.MYCHAT_TIMEOUT_MS ?? 300_000);

const history = await fetch(`${BASE}/v1/messages?after=0&limit=200`, {
  headers: { authorization: `Bearer ${TOKEN}` }
});
if (!history.ok) {
  console.error(`FAIL: history ${history.status}: ${await history.text()}`);
  process.exit(1);
}
const body = await history.json();
const lastSeq = body.messages.at(-1)?.seq ?? 0;
console.log(`waiting after seq=${lastSeq} for the next bot reply`);

const ws = new WebSocket(`${WS_BASE}/v1/stream?access_token=${TOKEN}&after=${lastSeq}`);

const done = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("timeout waiting for bot reply")), TIMEOUT_MS);
  ws.on("message", (raw) => {
    const payload = JSON.parse(raw.toString());
    if (payload.type !== "message.created") return;
    const message = payload.message;
    if (message.sender !== "bot" || message.seq <= lastSeq) return;
    if (message.text.trim().length === 0) return;
    clearTimeout(timer);
    console.log(`bot[${message.seq}]: ${message.text}`);
    resolve(message);
  });
  ws.on("error", (error) => reject(error));
});

try {
  await done;
  console.log("PASS: received the queued reply");
  ws.close();
} catch (error) {
  console.error(`FAIL: ${error.message}`);
  ws.close();
  process.exitCode = 1;
}
