// P0-10 client reconnect smoke: send, receive, drop the WS, resume by cursor, ensure no duplicates/loss.

import { WebSocket } from "ws";

const BASE = process.env.MYCHAT_BASE ?? "http://127.0.0.1:18080";
const WS_BASE = BASE.replace(/^http/, "ws");
const TOKEN = process.env.MYCHAT_TOKEN ?? "local-dev-token";
const REPLY_TIMEOUT_MS = Number(process.env.MYCHAT_REPLY_TIMEOUT_MS ?? 180_000);

const auth = { authorization: `Bearer ${TOKEN}` };

async function history() {
  const response = await fetch(`${BASE}/v1/messages?after=0&limit=200`, { headers: auth });
  if (!response.ok) throw new Error(`history ${response.status}: ${await response.text()}`);
  return response.json();
}

function connect(after) {
  return new WebSocket(`${WS_BASE}/v1/stream?access_token=${TOKEN}&after=${after}`);
}

function waitForBot(ws, afterSeq, timeoutMs = REPLY_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout waiting for bot reply")), timeoutMs);
    const onMessage = (raw) => {
      const payload = JSON.parse(raw.toString());
      if (payload.type !== "message.created") return;
      const message = payload.message;
      if (message.sender !== "bot") return;
      if (message.seq <= afterSeq) return;
      if (message.text.trim().length === 0) return;
      clearTimeout(timer);
      ws.off("message", onMessage);
      resolve(message);
    };
    ws.on("message", onMessage);
    ws.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

async function send(text) {
  const clientMsgId = `p0-10-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const response = await fetch(`${BASE}/v1/messages`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({
      client_msg_id: clientMsgId,
      conversation_id: "main",
      type: "text",
      text
    })
  });
  if (!response.ok) throw new Error(`send ${response.status}: ${await response.text()}`);
  const body = await response.json();
  return body.message;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const first = await history();
const firstSeq = first.messages.at(-1)?.seq ?? 0;
console.log(`initial last seq=${firstSeq}`);

const ws1 = connect(firstSeq);
await new Promise((resolve, reject) => {
  ws1.once("open", resolve);
  ws1.once("error", reject);
});
const sent1 = await send(`连接测试一 ${Date.now()}`);
const reply1 = await waitForBot(ws1, firstSeq);
console.log(`reply1 seq=${reply1.seq}: ${reply1.text}`);
ws1.close();

// Give the gateway a moment to persist the close and reply.
await new Promise((resolve) => setTimeout(resolve, 500));
const second = await history();
const secondSeq = second.messages.at(-1)?.seq ?? 0;

const ws2 = connect(secondSeq);
await new Promise((resolve, reject) => {
  ws2.once("open", resolve);
  ws2.once("error", reject);
});
const sent2 = await send(`连接测试二 ${Date.now()}`);
const reply2 = await waitForBot(ws2, secondSeq);
console.log(`reply2 seq=${reply2.seq}: ${reply2.text}`);
ws2.close();

const final = await history();
const seqs = final.messages.map((message) => message.seq);
const clientIds = final.messages.map((message) => message.client_msg_id).filter(Boolean);

assert(seqs.every((seq, index) => index === 0 || seq > seqs[index - 1]), "history seq is not strictly increasing");
assert(new Set(seqs).size === seqs.length, "duplicate seq in history");
assert(new Set(clientIds).size === clientIds.length, "duplicate client_msg_id in history");
assert(final.messages.filter((message) => message.client_msg_id === sent1.client_msg_id).length === 1, "sent1 appears more than once");
assert(final.messages.filter((message) => message.client_msg_id === sent2.client_msg_id).length === 1, "sent2 appears more than once");
assert(reply1.seq !== reply2.seq, "reply seqs collided");

console.log(`PASS: ${final.messages.length} messages, no duplicate seq/client_msg_id`);
