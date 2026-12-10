import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCompanionClient, CompanionError } from "../dist/companion.js";
import { buildServer } from "../dist/server.js";
import { openStore } from "../dist/store/db.js";

const auth = { authorization: "Bearer test-token" };

async function upstream(handler) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

function setup(companion) {
  const dir = mkdtempSync(join(tmpdir(), "mychat-companion-"));
  const store = openStore({ path: join(dir, "test.db") });
  const app = buildServer({ store, gatewayToken: "test-token", companion });
  return {
    app,
    async close() {
      await app.close();
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

function fakeCompanion(overrides = {}) {
  return {
    mood: async () => ({ ok: true, items: [] }),
    memories: async () => ({ ok: true, items: [], total: 0 }),
    insights: async () => ({ ok: true, items: [] }),
    timeline: async () => ({ ok: true, list: [] }),
    personaOverview: async () => ({ ok: true, list: [] }),
    personaGraph: async () => ({ ok: true, nodes: [], links: [] }),
    purpose: async () => ({ ok: true, status: { countToday: 3 } }),
    ...overrides
  };
}

test("companion client maps whitelisted paths, clamps limits and caches", async () => {
  const seen = [];
  const up = await upstream((req, res) => {
    seen.push(req.url);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ ok: true, url: req.url }));
  });

  try {
    const client = createCompanionClient({ baseUrl: up.base, ttlMs: 60_000 });

    assert.equal((await client.mood()).url, "/aurabot/api/mood/emotions");
    assert.equal((await client.memories(999)).url, "/aurabot/api/memories?limit=50");
    assert.equal((await client.insights(3)).url, "/aurabot/api/insights?limit=3");
    assert.equal((await client.timeline(0)).url, "/aurabot/api/memory/timeline?limit=1");
    assert.equal((await client.personaOverview()).url, "/aurabot/api/persona/overview");
    assert.equal((await client.personaGraph()).url, "/aurabot/api/persona/graph");
    assert.equal((await client.purpose()).url, "/aurabot/api/purpose/status");

    const hits = seen.length;
    await client.mood();
    assert.equal(seen.length, hits, "second read must come from the cache");
  } finally {
    await up.close();
  }
});

test("companion client reports upstream failures as CompanionError", async () => {
  const up = await upstream((req, res) => {
    res.statusCode = 500;
    res.end("boom");
  });

  try {
    const client = createCompanionClient({ baseUrl: up.base, ttlMs: 0 });
    await assert.rejects(
      () => client.mood(),
      (error) => error instanceof CompanionError && error.status === 503
    );
  } finally {
    await up.close();
  }
});

test("GET /v1/companion/mood requires auth and proxies the whitelisted read", async () => {
  const s = setup(fakeCompanion());
  try {
    const unauthorized = await s.app.inject({ method: "GET", url: "/v1/companion/mood" });
    assert.equal(unauthorized.statusCode, 401);

    const response = await s.app.inject({
      method: "GET",
      url: "/v1/companion/mood",
      headers: auth
    });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().ok, true);
  } finally {
    await s.close();
  }
});

test("a failing companion returns 503 COMPANION_UNAVAILABLE", async () => {
  const s = setup(fakeCompanion({
    memories: async () => {
      throw new CompanionError("down", 503);
    }
  }));

  try {
    const response = await s.app.inject({
      method: "GET",
      url: "/v1/companion/memories",
      headers: auth
    });
    assert.equal(response.statusCode, 503);
    assert.equal(response.json().error.code, "COMPANION_UNAVAILABLE");
  } finally {
    await s.close();
  }
});

test("capabilities degrade when the companion is unavailable", async () => {
  const healthy = setup(fakeCompanion());
  const degraded = setup(fakeCompanion({
    purpose: async () => {
      throw new CompanionError("down", 503);
    }
  }));

  try {
    const ok = await healthy.app.inject({ method: "GET", url: "/v1/capabilities", headers: auth });
    assert.equal(ok.statusCode, 200);
    assert.equal(ok.json().capabilities["companion.mood"], "available");
    assert.equal(ok.json().capabilities["chat.text"], "available");

    const down = await degraded.app.inject({
      method: "GET",
      url: "/v1/capabilities",
      headers: auth
    });
    assert.equal(down.statusCode, 200);
    assert.equal(down.json().capabilities["companion.mood"], "degraded");
  } finally {
    await healthy.close();
    await degraded.close();
  }
});
