// P0-08 smoke: send a private text through the MyChat gateway and wait for a bot reply.

import { WebSocket } from "ws";

const BASE = process.env.MYCHAT_BASE ?? "http://127.0.0.1:18080";
const WS_BASE = BASE.replace(/^http/, "ws");
const TOKEN = process.env.MYCHAT_TOKEN ?? "local-dev-token";
const TIMEOUT_MS = Number(process.env.MYCHAT_TIMEOUT_MS ?? 180_000);
const TEXT = process.env.MYCHAT_TEXT ?? "你好，我是主人。请用一句话回应我。";
const clientMsgId = `p0-08-${Date.now()}`;

const ws = new WebSocket(`${WS_BASE}/v1/stream?access_token=${TOKEN}&after=0`);
const replies = [];
let baselineSeq = 0;
let maxSeq = 0;
let sent = false;

function fail(reject, error) {
  reject(error instanceof Error ? error : new Error(String(error)));
}

const done = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("timeout waiting for bot reply")), TIMEOUT_MS);

  ws.on("open", () => {
    // Let the gateway finish replaying history first; only bot messages after
    // this baseline can be treated as the reply to this probe.
    setTimeout(() => {
      baselineSeq = maxSeq;
      sent = true;
      void (async () => {
        try {
          const response = await fetch(`${BASE}/v1/messages`, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: `Bearer ${TOKEN}`
            },
            body: JSON.stringify({
              client_msg_id: clientMsgId,
              conversation_id: "main",
              type: "text",
              text: TEXT
            })
          });
          if (!response.ok) {
            throw new Error(`POST /v1/messages failed ${response.status}: ${await response.text()}`);
          }
          console.log(`sent client_msg_id=${clientMsgId}`);
        } catch (error) {
          fail(reject, error);
        }
      })();
    }, 500);
  });

  ws.on("message", (raw) => {
    const payload = JSON.parse(raw.toString());
    if (payload.type !== "message.created") return;
    const message = payload.message;
    if (typeof message.seq === "number") maxSeq = Math.max(maxSeq, message.seq);
    if (message.sender !== "bot") return;
    if (!sent || message.seq <= baselineSeq) return;
    replies.push(message);
    console.log(`bot[${message.seq}]: ${message.text}`);
    if (message.text.trim().length > 0) {
      clearTimeout(timer);
      resolve();
    }
  });

  ws.on("error", (error) => fail(reject, error));
});

try {
  await done;
  console.log(`PASS: received ${replies.length} bot message(s)`);
  ws.close();
} catch (error) {
  console.error(`FAIL: ${error.message}`);
  ws.close();
  process.exitCode = 1;
}
