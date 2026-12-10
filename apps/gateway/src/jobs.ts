import type { Job, Store } from "./store/db.js";

export type JobHandler = (
  job: Job,
  context: { signal: AbortSignal | undefined }
) => Promise<void> | void;

export interface JobRunnerOptions {
  store: Store;
  handlers: Record<string, JobHandler>;
  workerId?: string;
  leaseMs?: number;
  intervalMs?: number;
  now?: () => number;
  log?: (message: string) => void;
}

export interface JobRunner {
  tick: () => Promise<number>;
  start: () => void;
  stop: () => void;
}

/**
 * Cooperative, single-process worker. One job per tick keeps the event loop
 * free and makes priority/lease behaviour easy to reason about.
 */
export function createJobRunner(options: JobRunnerOptions): JobRunner {
  const { store, handlers } = options;
  const workerId = options.workerId ?? `worker-${process.pid}`;
  const leaseMs = options.leaseMs ?? 30_000;
  const intervalMs = options.intervalMs ?? 1_000;
  const now = options.now ?? Date.now;
  const log = options.log ?? (() => {});

  let timer: NodeJS.Timeout | undefined;
  let running = false;

  async function tick(): Promise<number> {
    const current = now();
    store.reclaimExpiredJobs(current);

    const job = store.claimJob({ workerId, now: current, leaseMs });
    if (!job) return 0;

    if (job.deadline !== null && job.deadline <= current) {
      store.failJob({
        jobId: job.jobId,
        workerId,
        error: "deadline exceeded",
        now: current
      });
      return 1;
    }

    const handler = handlers[job.jobType];
    if (!handler) {
      store.failJob({
        jobId: job.jobId,
        workerId,
        error: `no handler for ${job.jobType}`,
        now: now()
      });
      return 1;
    }

    const timeoutMs =
      job.deadline !== null ? Math.max(1, job.deadline - current) : undefined;
    const signal = timeoutMs !== undefined ? AbortSignal.timeout(timeoutMs) : undefined;

    try {
      await handler(job, { signal });
      store.completeJob({ jobId: job.jobId, workerId, now: now() });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      store.failJob({ jobId: job.jobId, workerId, error: message, now: now() });
      log(`job ${job.jobId} (${job.jobType}) failed: ${message}`);
    }

    return 1;
  }

  return {
    tick,
    start() {
      if (timer) return;
      timer = setInterval(() => {
        if (running) return;
        running = true;
        void tick().finally(() => {
          running = false;
        });
      }, intervalMs);
      timer.unref?.();
    },
    stop() {
      if (timer) {
        clearInterval(timer);
        timer = undefined;
      }
    }
  };
}
