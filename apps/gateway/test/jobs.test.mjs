import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "../dist/store/db.js";

function withStore(fn) {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), "mychat-jobs-"));
    const store = openStore({ path: join(dir, "test.db") });
    try {
      await fn(store);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

test("enqueue is idempotent and claims the highest priority first", withStore(async (store) => {
  const now = Date.now();
  const first = store.enqueueJob({
    jobType: "maintenance",
    payload: { n: 1 },
    priority: 3,
    idempotencyKey: "same",
    now
  });
  assert.equal(first.created, true);

  const duplicate = store.enqueueJob({
    jobType: "maintenance",
    payload: { n: 1 },
    priority: 3,
    idempotencyKey: "same",
    now
  });
  assert.equal(duplicate.created, false);
  assert.equal(duplicate.job.jobId, first.job.jobId);

  store.enqueueJob({ jobType: "chat.turn", payload: {}, priority: 0, now });

  const claimed = store.claimJob({ workerId: "w1", now, leaseMs: 1000 });
  assert.equal(claimed.jobType, "chat.turn");
  assert.equal(claimed.status, "leased");
  assert.equal(claimed.workerId, "w1");
}));

test("an expired lease is reclaimed and can be claimed again", withStore(async (store) => {
  const now = Date.now();
  const { job } = store.enqueueJob({ jobType: "media.fetch", payload: {}, now });

  const first = store.claimJob({ workerId: "w1", now, leaseMs: 100 });
  assert.equal(first.jobId, job.jobId);
  assert.equal(store.claimJob({ workerId: "w2", now: now + 50, leaseMs: 100 }), null);

  assert.equal(store.reclaimExpiredJobs(now + 101), 1);
  assert.equal(store.getJob(job.jobId).status, "retry_wait");
  assert.equal(store.getJob(job.jobId).attempts, 1);

  const second = store.claimJob({ workerId: "w2", now: now + 102, leaseMs: 100 });
  assert.equal(second.jobId, job.jobId);
  assert.equal(second.workerId, "w2");
}));

test("a failure backs off and exhausts attempts into dead", withStore(async (store) => {
  const now = Date.now();
  const { job } = store.enqueueJob({
    jobType: "media.fetch",
    payload: {},
    maxAttempts: 2,
    now
  });

  const first = store.claimJob({ workerId: "w1", now, leaseMs: 1000 });
  const retry = store.failJob({
    jobId: first.jobId,
    workerId: "w1",
    error: "boom",
    now
  });
  assert.equal(retry.status, "retry");
  assert.equal(store.getJob(job.jobId).status, "retry_wait");
  assert.ok(store.getJob(job.jobId).runAfter > now);
  assert.equal(store.claimJob({ workerId: "w2", now: now + 1, leaseMs: 1000 }), null);

  const runAt = store.getJob(job.jobId).runAfter;
  const second = store.claimJob({ workerId: "w2", now: runAt, leaseMs: 1000 });
  assert.equal(second.jobId, job.jobId);
  const dead = store.failJob({ jobId: second.jobId, workerId: "w2", error: "again", now: runAt });
  assert.equal(dead.status, "dead");
  assert.equal(store.getJob(job.jobId).status, "dead");
}));

test("completing a job removes it from the claimable set", withStore(async (store) => {
  const now = Date.now();
  const { job } = store.enqueueJob({ jobType: "media.fetch", payload: {}, now });
  const claimed = store.claimJob({ workerId: "w1", now, leaseMs: 1000 });

  assert.equal(store.completeJob({ jobId: claimed.jobId, workerId: "w1", now }), true);
  assert.equal(store.getJob(job.jobId).status, "succeeded");
  assert.equal(store.claimJob({ workerId: "w2", now: now + 1, leaseMs: 1000 }), null);
}));
