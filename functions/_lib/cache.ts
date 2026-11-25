// Two-layer cache: in-memory Map per isolate, plus KV (MARKET_CACHE) when bound and the TTL is long enough.
import type { Env } from './types';

export const TTL = { quotes: 60, fx: 21600, basicFinancials: 86400, news: 900, earnings: 21600, recommendations: 21600, digest: 1800, history: 21600, search: 3600, names: 604800, profiles: 2592000 } as const;

// KV free tier allows ~1000 writes a day, so short-lived entries (quotes) stay in memory only.
const KV_MIN_TTL = 900;
const MEM_MAX = 500;
const mem = new Map<string, { value: unknown; expires: number }>();

export const clearMemoryCache = () => mem.clear();

export const cached = async <T>(env: Env, key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> => {
  const hit = mem.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  const kv = ttlSeconds >= KV_MIN_TTL ? env.MARKET_CACHE : undefined;
  let value: T | null = null;
  try {
    value = (await kv?.get<T>(key, 'json')) ?? null;
  } catch {
    // KV trouble must not break the request: fall through to the provider.
  }
  if (value === null) {
    value = await fn();
    try {
      await kv?.put(key, JSON.stringify(value), { expirationTtl: ttlSeconds });
    } catch {
      // same: a failed write only costs a later cache miss.
    }
  }
  if (mem.size >= MEM_MAX) mem.delete(mem.keys().next().value as string);
  mem.set(key, { value, expires: Date.now() + ttlSeconds * 1000 });
  return value;
};
