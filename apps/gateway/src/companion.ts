/**
 * Read-only client for Aurabot's loopback module routes.
 *
 * Only the whitelisted paths below are reachable. There is deliberately no
 * generic path passthrough: the upstream routes are unauthenticated on
 * 127.0.0.1 and some of them mutate memory/purpose state.
 */

export class CompanionError extends Error {
  constructor(
    message: string,
    public readonly status: number = 503
  ) {
    super(message);
    this.name = "CompanionError";
  }
}

export interface CompanionClient {
  mood(): Promise<unknown>;
  memories(limit?: number): Promise<unknown>;
  insights(limit?: number): Promise<unknown>;
  timeline(limit?: number): Promise<unknown>;
  personaOverview(): Promise<unknown>;
  personaGraph(): Promise<unknown>;
  purpose(): Promise<unknown>;
}

export interface CompanionOptions {
  baseUrl?: string;
  ttlMs?: number;
  timeoutMs?: number;
  now?: () => number;
  fetchImpl?: typeof fetch;
}

const API = "/aurabot/api";
const MAX_LIMIT = 50;
const DEFAULT_LIMIT = 20;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createCompanionClient(options: CompanionOptions = {}): CompanionClient {
  const baseUrl = (options.baseUrl ?? "http://127.0.0.1:18090").replace(/\/+$/, "");
  const ttlMs = options.ttlMs ?? 60_000;
  const timeoutMs = options.timeoutMs ?? 5_000;
  const now = options.now ?? Date.now;
  const fetchImpl = options.fetchImpl ?? fetch;
  const cache = new Map<string, { at: number; value: unknown }>();

  async function get(path: string): Promise<unknown> {
    const cached = cache.get(path);
    const current = now();
    if (cached && current - cached.at < ttlMs) {
      return cached.value;
    }

    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch (error) {
      throw new CompanionError(`companion request failed: ${errorMessage(error)}`, 503);
    }

    if (!response.ok) {
      throw new CompanionError(
        `companion responded ${response.status}`,
        response.status >= 500 ? 503 : response.status
      );
    }

    let value: unknown;
    try {
      value = await response.json();
    } catch (error) {
      throw new CompanionError(`invalid companion json: ${errorMessage(error)}`, 502);
    }

    if (ttlMs > 0) {
      cache.set(path, { at: current, value });
    }
    return value;
  }

  function withLimit(path: string, limit?: number): string {
    const bounded = Math.min(MAX_LIMIT, Math.max(1, Math.trunc(limit ?? DEFAULT_LIMIT)));
    return `${path}?limit=${bounded}`;
  }

  return {
    mood: () => get(`${API}/mood/emotions`),
    memories: (limit) => get(withLimit(`${API}/memories`, limit)),
    insights: (limit) => get(withLimit(`${API}/insights`, limit)),
    timeline: (limit) => get(withLimit(`${API}/memory/timeline`, limit)),
    personaOverview: () => get(`${API}/persona/overview`),
    personaGraph: () => get(`${API}/persona/graph`),
    purpose: () => get(`${API}/purpose/status`)
  };
}
