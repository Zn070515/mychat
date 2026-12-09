// Gateway stress test: 500 concurrent-ish writes, history pagination, WS replay, outbox, DB size, RSS.
// Runs a dedicated gateway on STRESS_PORT with its own temp DB. No Aurabot/OneBot client is connected.

import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import Database from "better-sqlite3";
import { WebSocket } from "ws";

const PORT = Number(process.env.STRESS_PORT ?? 18081);
const TOTAL = Number(process.env.STRESS_TOTAL ?? 500);
const CONCURRENCY = Number(process.env.STRESS_CONCURRENCY ?? 25);
const TOKEN = "stress-token";
const ONEBOT_TOKEN = "stress-onebot-token";
const BASE = `http://127.0.0.1:${PORT}`;
const WS_BASE = `ws://127.0.0.1:${PORT}`;
const auth = { authorization: `Bearer ${TOKEN}` };
const dir = mkdtempSync(join(tmpdir(), "mychat-stress-"));
const dbPath = join(dir, "stress.db");

const gateway = spawn(process.execPath, ["apps/gateway/dist/main.js"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    GATEWAY_HOST: "127.0.0.1",
    GATEWAY_PORT: String(PORT),
    GATEWAY_TOKEN: TOKEN,
    ONEBOT_ACCESS_TOKEN: ONEBOT_TOKEN,
    MYCHAT_DB_PATH: dbPath
  },
  stdio: ["ignore", "pipe", "pipe"]
});
gateway.stderr.on("data", (chunk) => process.stderr.write(`[gateway] ${chunk}`));

async function waitHealth() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`${BASE}/healthz`);
      if (response.ok) return;
    } catch {
      // still starting
    }
    await sleep(100);
  }
  throw new Error("stress gateway did not start");
}

try {
  await waitHealth();

  const latencies = [];
  let ok = 0;
  let conflicts = 0;
  let errors = 0;
  let next = 0;
  const started = performance.now();

  async function worker() {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= TOTAL) return;

      const t0 = performance.now();
      try {
        const response = await fetch(`${BASE}/v1/messages`, {
          method: "POST",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify({
            client_msg_id: `stress-${index}`,
            conversation_id: "main",
            type: "text",
            text: `压测消息 ${index}`
          })
        });
        latencies.push(performance.now() - t0);
        if (response.status === 200) ok += 1;
        else if (response.status === 409) conflicts += 1;
        else {
          errors += 1;
          console.error(`POST ${index}: ${response.status} ${await response.text()}`);
        }
      } catch (error) {
        errors += 1;
        console.error(`POST ${index}: ${error.message}`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const elapsedSeconds = (performance.now() - started) / 1000;

  let after = 0;
  const history = [];
  for (;;) {
    const response = await fetch(`${BASE}/v1/messages?after=${after}&limit=200`, { headers: auth });
    const body = await response.json();
    history.push(...body.messages);
    if (body.next_cursor === null) break;
    after = body.next_cursor;
  }

  const replayStart = performance.now();
  let replay = 0;
  const ws = new WebSocket(`${WS_BASE}/v1/stream?access_token=${TOKEN}&after=0`);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("ws replay timeout")), 30000);
    ws.on("message", (raw) => {
      const payload = JSON.parse(raw.toString());
      if (payload.type !== "message.created") return;
      replay += 1;
      if (replay >= TOTAL) {
        clearTimeout(timer);
        resolve();
      }
    });
    ws.on("error", reject);
  });
  const replayMs = performance.now() - replayStart;
  ws.close();

  const sorted = [...latencies].sort((a, b) => a - b);
  const percentile = (p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p / 100))] ?? 0;

  const db = new Database(dbPath, { readonly: true });
  const messageCount = db.prepare("select count(*) as c from messages").get().c;
  const pending = db.prepare("select count(*) as c from outbox where state = 'pending'").get().c;
  db.close();

  let gatewayRssMb = null;
  try {
    const raw = execFileSync("powershell.exe", [
      "-NoProfile",
      "-Command",
      `(Get-Process -Id ${gateway.pid}).WorkingSet64`
    ], { encoding: "utf8" }).trim();
    gatewayRssMb = Math.round(Number(raw) / 1048576 * 10) / 10;
  } catch {
    // RSS is diagnostic only
  }

  const clientIds = history.map((message) => message.client_msg_id).filter(Boolean);
  const seqs = history.map((message) => message.seq);

  const result = {
    total: TOTAL,
    concurrency: CONCURRENCY,
    ok,
    conflicts,
    errors,
    elapsedSeconds: Math.round(elapsedSeconds * 1000) / 1000,
    throughputPerSecond: Math.round(TOTAL / elapsedSeconds * 10) / 10,
    p50Ms: Math.round(percentile(50) * 10) / 10,
    p95Ms: Math.round(percentile(95) * 10) / 10,
    p99Ms: Math.round(percentile(99) * 10) / 10,
    historyMessages: messageCount,
    replayedOverWs: replay,
    replayMs: Math.round(replayMs * 10) / 10,
    uniqueClientIds: new Set(clientIds).size,
    seqStrictlyIncreasing: seqs.every((seq, index) => index === 0 || seq > seqs[index - 1]),
    outboxPending: pending,
    dbBytes: statSync(dbPath).size,
    gatewayRssMb
  };
  console.log(JSON.stringify(result, null, 2));

  if (ok !== TOTAL
    || conflicts !== 0
    || errors !== 0
    || messageCount !== TOTAL
    || replay !== TOTAL
    || new Set(clientIds).size !== TOTAL
    || !result.seqStrictlyIncreasing) {
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`FAIL: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  gateway.kill();
  await new Promise((resolve) => {
    gateway.once("exit", resolve);
    setTimeout(resolve, 2000);
  });
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // temp cleanup is best-effort
  }
}
