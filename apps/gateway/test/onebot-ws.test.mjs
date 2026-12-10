import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import { createOneBotWs } from "../dist/onebot/ws.js";
import { installUpgradeRouter } from "../dist/wsRouter.js";

async function startGateway(overrides = {}) {
  const server = createServer();
  const calls = [];
  const onebot = createOneBotWs({
    path: "/onebot/v11/ws",
    token: "test-token",
    selfId: 10000,
    onPrivateMessage: async (message) => {
      calls.push(message);
      return { messageId: 9001 };
    },
    ...overrides
  });
  const uninstall = installUpgradeRouter(server, [onebot.handleUpgrade]);

  const port = await new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });

  return {
    server,
    onebot,
    port,
    calls,
    async close() {
      uninstall();
      await onebot.close();
      await new Promise((resolve) => server.close(resolve));
    }
  };
}

function connect(port, token = "test-token") {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/onebot/v11/ws?access_token=${token}`);
    ws.on("open", () => resolve(ws));
    ws.on("error", reject);
  });
}

function callAction(ws, action, params, echo) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off("message", onMessage);
      reject(new Error(`timeout waiting for echo ${echo}`));
    }, 2000);

    function onMessage(raw) {
      const message = JSON.parse(raw.toString());
      if (message.echo !== echo) return;
      clearTimeout(timer);
      ws.off("message", onMessage);
      resolve(message);
    }

    ws.on("message", onMessage);
    ws.send(JSON.stringify({ action, params, echo }));
  });
}

test("get_login_info returns the configured bot id", async () => {
  const gw = await startGateway();
  const ws = await connect(gw.port);

  const response = await callAction(ws, "get_login_info", {}, "1");
  assert.equal(response.status, "ok");
  assert.equal(response.retcode, 0);
  assert.equal(response.data.user_id, 10000);
  assert.equal(response.data.nickname, "大肥鱼");

  ws.close();
  await gw.close();
});

test("send_private_msg extracts text and returns message_id", async () => {
  const gw = await startGateway();
  const ws = await connect(gw.port);

  const response = await callAction(
    ws,
    "send_private_msg",
    { user_id: 10001, message: [{ type: "text", data: { text: "你好" } }] },
    "2"
  );

  assert.equal(response.status, "ok");
  assert.deepEqual(response.data, { message_id: 9001 });
  assert.equal(gw.calls.length, 1);
  assert.equal(gw.calls[0].userId, 10001);
  assert.equal(gw.calls[0].text, "你好");

  ws.close();
  await gw.close();
});

test("unknown actions return retcode 1404", async () => {
  const gw = await startGateway();
  const ws = await connect(gw.port);

  const response = await callAction(ws, "get_group_list", {}, "3");
  assert.equal(response.status, "failed");
  assert.equal(response.retcode, 1404);

  ws.close();
  await gw.close();
});

test("a bad access token is rejected", async () => {
  const gw = await startGateway();

  await assert.rejects(
    new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${gw.port}/onebot/v11/ws?access_token=bad`);
      ws.on("open", () => {
        ws.close();
        resolve();
      });
      ws.on("error", reject);
    })
  );

  await gw.close();
});

test("send_private_msg accepts a base64 voice segment", async () => {
  const gw = await startGateway();
  const ws = await connect(gw.port);

  const audio = Buffer.from([0xff, 0xfb, 0x90, 0x64]);
  const response = await callAction(
    ws,
    "send_private_msg",
    {
      user_id: 10001,
      message: [
        { type: "record", data: { file: "base64://" + audio.toString("base64") } }
      ]
    },
    "voice-1"
  );

  assert.equal(response.status, "ok");
  const call = gw.calls[0];
  assert.equal(call.text, "");
  assert.equal(call.media.length, 1);
  assert.equal(call.media[0].kind, "voice");
  assert.equal(call.media[0].mime, "audio/mpeg");
  assert.equal(call.media[0].bytes.toString("base64"), audio.toString("base64"));

  ws.close();
  await gw.close();
});

function wavBuffer(seconds, sampleRate = 8000) {
  const byteRate = sampleRate * 2;
  const data = Buffer.alloc(byteRate * seconds);
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

test("send_private_msg reports the WAV duration", async () => {
  const gw = await startGateway();
  const ws = await connect(gw.port);

  const audio = wavBuffer(1);
  await callAction(
    ws,
    "send_private_msg",
    {
      user_id: 10001,
      message: [
        { type: "record", data: { file: "base64://" + audio.toString("base64") } }
      ]
    },
    "voice-2"
  );

  const call = gw.calls[0];
  assert.ok(call.media[0].durationMS >= 950 && call.media[0].durationMS <= 1050);

  ws.close();
  await gw.close();
});
