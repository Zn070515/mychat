import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../dist/store/db.js";
import { createJobRunner } from "../dist/jobs.js";

function withStore(fn) {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), "mychat-runner-"));
    const store = openStore({ path: join(dir, "test.db") });
    try {
      await fn(store);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

test("the runner claims, runs and completes a job", withStore(async (store) => {
  const seen = [];
  const runner = createJobRunner({
    store,
    workerId: "w1",
    handlers: {
      "test.echo": async (job) => {
        seen.push(job.payload);
      }
    }
  });

  const { job } = store.enqueueJob({ jobType: "test.echo", payload: { n: 1 } });
  assert.equal(await runner.tick(), 1);
  assert.deepEqual(seen, [{ n: 1 }]);
  assert.equal(store.getJob(job.jobId).status, "succeeded");
}));

test("a failing handler is retried after its backoff", withStore(async (store) => {
  let now = Date.now();
  let attempts = 0;
  const runner = createJobRunner({
    store,
    workerId: "w1",
    now: () => now,
    handlers: {
      "test.fail": () => {
        attempts += 1;
        throw new Error("boom");
      }
    }
  });

  const { job } = store.enqueueJob({ jobType: "test.fail", payload: {}, maxAttempts: 2, now });

  assert.equal(await runner.tick(), 1);
  assert.equal(attempts, 1);
  assert.equal(store.getJob(job.jobId).status, "retry_wait");
  assert.equal(await runner.tick(), 0);

  now = store.getJob(job.jobId).runAfter;
  assert.equal(await runner.tick(), 1);
  assert.equal(attempts, 2);
  assert.equal(store.getJob(job.jobId).status, "dead");
}));

test("a job without a handler is failed, not left leased", withStore(async (store) => {
  const runner = createJobRunner({ store, workerId: "w1", handlers: {} });
  const { job } = store.enqueueJob({ jobType: "unknown", payload: {}, maxAttempts: 1 });

  assert.equal(await runner.tick(), 1);
  assert.equal(store.getJob(job.jobId).status, "dead");
  assert.match(store.getJob(job.jobId).lastError, /no handler/i);
}));

test("the runner reclaims an expired lease before claiming", withStore(async (store) => {
  const now = Date.now();
  const { job } = store.enqueueJob({ jobType: "test.echo", payload: {}, now });

  const stale = store.claimJob({ workerId: "crashed", now, leaseMs: 10 });
  assert.equal(stale.jobId, job.jobId);

  const ran = [];
  const runner = createJobRunner({
    store,
    workerId: "w2",
    now: () => now + 20,
    handlers: {
      "test.echo": async () => {
        ran.push(job.jobId);
      }
    }
  });

  assert.equal(await runner.tick(), 1);
  assert.deepEqual(ran, [job.jobId]);
  assert.equal(store.getJob(job.jobId).status, "succeeded");
}));
