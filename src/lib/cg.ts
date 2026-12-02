// Server-only CoinGecko client. The API key never leaves the server.
import "server-only";

type Plan = "pro" | "demo";
const KEY = process.env.COINGECKO_API_KEY || "";
let plan: Plan | null =
  process.env.COINGECKO_PLAN === "pro" || process.env.COINGECKO_PLAN === "demo"
    ? (process.env.COINGECKO_PLAN as Plan)
    : null;

const BASE: Record<Plan, string> = {
  pro: "https://pro-api.coingecko.com/api/v3",
  demo: "https://api.coingecko.com/api/v3",
};
const HEADER: Record<Plan, string> = { pro: "x-cg-pro-api-key", demo: "x-cg-demo-api-key" };

export class CgError extends Error {
  constructor(public status: number, msg: string) {
    super(msg);
  }
}

// Optional override, used only for local testing against a mock server
const OVERRIDE = process.env.COINGECKO_BASE_URL;

async function call(p: Plan, path: string) {
  const res = await fetch((OVERRIDE || BASE[p]) + path, {
    headers: { [HEADER[p]]: KEY, accept: "application/json" },
    cache: "no-store",
  });
  return res;
}

async function request<T>(path: string): Promise<T> {
  if (!KEY) throw new CgError(500, "COINGECKO_API_KEY is not set");
  if (!plan) {
    // Auto-detect: Analyst/paid keys use pro-api, demo keys use api.coingecko.com
    const r = await call("pro", path);
    if (r.ok) {
      plan = "pro";
      return (await r.json()) as T;
    }
    if (r.status === 400 || r.status === 401 || r.status === 403) {
      const r2 = await call("demo", path);
      if (r2.ok) {
        plan = "demo";
        return (await r2.json()) as T;
      }
      throw new CgError(r2.status, `CoinGecko ${r2.status} on ${path}`);
    }
    throw new CgError(r.status, `CoinGecko ${r.status} on ${path}`);
  }
  const r = await call(plan, path);
  if (!r.ok) throw new CgError(r.status, `CoinGecko ${r.status} on ${path}`);
  return (await r.json()) as T;
}

type Entry = { t: number; v?: unknown; p?: Promise<unknown> };
const g = globalThis as unknown as { __cgCache?: Map<string, Entry> };
const cache = (g.__cgCache ??= new Map());

/** Cached GET. Concurrent callers share one in-flight request; stale data is served if a refresh fails. */
export async function cg<T>(path: string, ttlMs: number): Promise<T> {
  const now = Date.now();
  const e = cache.get(path);
  if (e && e.v !== undefined && now - e.t < ttlMs) return e.v as T;
  if (e?.p) return e.p as Promise<T>;
  const p = request<T>(path)
    .then((v) => {
      cache.set(path, { t: Date.now(), v });
      return v;
    })
    .catch((err) => {
      const old = cache.get(path);
      if (old && old.v !== undefined) {
        cache.set(path, { t: old.t, v: old.v });
        return old.v as T;
      }
      cache.delete(path);
      throw err;
    });
  cache.set(path, { t: e?.t ?? 0, v: e?.v, p });
  return p;
}

export function cacheAge(path: string): number | null {
  const e = cache.get(path);
  return e && e.v !== undefined ? Date.now() - e.t : null;
}
