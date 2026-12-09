// P0-10 helper: send one private text and print the stored message (no reply wait).

const BASE = process.env.MYCHAT_BASE ?? "http://127.0.0.1:18080";
const TOKEN = process.env.MYCHAT_TOKEN ?? "local-dev-token";
const TEXT = process.env.MYCHAT_TEXT ?? `Aurabot 停机测试 ${Date.now()}`;

const response = await fetch(`${BASE}/v1/messages`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    authorization: `Bearer ${TOKEN}`
  },
  body: JSON.stringify({
    client_msg_id: `p0-10-down-${Date.now()}`,
    conversation_id: "main",
    type: "text",
    text: TEXT
  })
});
const body = await response.text();
console.log(`${response.status} ${body}`);
if (!response.ok) process.exitCode = 1;
