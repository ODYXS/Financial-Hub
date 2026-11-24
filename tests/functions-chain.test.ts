// Proves provider ordering, per-symbol fill-in, 429 backoff then fallthrough, cache TTL and the rate limiter.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cached, clearMemoryCache } from '../functions/_lib/cache';
import { providersFor, runChain } from '../functions/_lib/chain';
import { clearRateLimit, rateLimited } from '../functions/_lib/ratelimit';
import type { MarketDataProvider, Quote } from '../functions/_lib/types';
import yahooRaw from './fixtures/yahoo-chart-mc-pa.json?raw';

const quote = (symbol: string, source: string): Quote => ({ symbol, price: 1, change: 0, changePct: 0, currency: 'USD', asOf: '2026-01-01T00:00:00.000Z', source });
const fake = (id: string, answers: string[], calls: string[][] = [], supported = true): MarketDataProvider => ({
  id,
  supports: () => supported,
  getQuotes: async (symbols) => {
    calls.push(symbols);
    return symbols.filter((s) => answers.includes(s)).map((s) => quote(s, id));
  },
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('runChain', () => {
  it('fills symbols the first provider missed from the next, in order, and skips unsupported ones', async () => {
    const aCalls: string[][] = [];
    const bCalls: string[][] = [];
    const cCalls: string[][] = [];
    const out = await runChain(['AAPL', 'MSFT', 'MC.PA'], {
      US: [fake('a', ['AAPL'], aCalls), fake('skipped', ['MSFT'], [], false), fake('b', ['MSFT'], bCalls), fake('c', ['MSFT'], cCalls)],
      EU: [fake('eu', ['MC.PA'])],
    });
    expect(out.quotes.map((q) => `${q.symbol}:${q.source}`).sort()).toEqual(['AAPL:a', 'MC.PA:eu', 'MSFT:b']);
    expect(aCalls).toEqual([['AAPL', 'MSFT']]);
    expect(bCalls).toEqual([['MSFT']]);
    expect(cCalls).toEqual([]);
    expect(out.errors).toEqual([]);
  });

  it('collects a per-symbol error when nobody answers, without leaking raw error text', async () => {
    const boom: MarketDataProvider = { id: 'boom', supports: () => true, getQuotes: async () => { throw new Error('secret-url?token=abc'); } };
    const out = await runChain(['AAPL'], { US: [boom, fake('b', [])], EU: [] });
    expect(out.quotes).toEqual([]);
    expect(out.errors).toEqual([{ symbol: 'AAPL', reason: 'boom: upstream error; b: no data' }]);
  });

  it('retries a 429 once, then falls through to the next provider', async () => {
    vi.useFakeTimers();
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      return url.includes('finnhub.io') ? new Response('slow down', { status: 429 }) : new Response(yahooRaw, { status: 200 });
    });
    const run = runChain(['MC.PA', 'AAPL'], providersFor({ FINNHUB_API_KEY: 'k' }));
    await vi.advanceTimersByTimeAsync(2000);
    const out = await run;
    expect(urls.filter((u) => u.includes('finnhub.io'))).toHaveLength(2); // first try + one retry
    expect(out.quotes.find((q) => q.symbol === 'AAPL')?.source).toBe('yahoo');
  });

  it('skips key-based providers when the key is absent', () => {
    const p = providersFor({});
    expect(p.US.filter((x) => x.supports('US')).map((x) => x.id)).toEqual(['yahoo']);
    expect(p.EU.filter((x) => x.supports('EU')).map((x) => x.id)).toEqual(['yahoo', 'stooq']);
  });
});

describe('cached', () => {
  beforeEach(() => {
    clearMemoryCache();
    vi.useFakeTimers();
  });

  it('hits within the TTL and refetches after it', async () => {
    const fn = vi.fn(async () => 'v');
    await cached({}, 'k', 60, fn);
    await cached({}, 'k', 60, fn);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(61_000);
    await cached({}, 'k', 60, fn);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('uses KV only for long TTLs and reads from it on a memory miss', async () => {
    const store = new Map<string, string>();
    const kv = { get: vi.fn(async (k: string) => (store.has(k) ? JSON.parse(store.get(k) as string) : null)), put: vi.fn(async (k: string, v: string) => void store.set(k, v)) };
    const env = { MARKET_CACHE: kv as unknown as KVNamespace };
    await cached(env, 'short', 60, async () => 1);
    expect(kv.put).not.toHaveBeenCalled();
    await cached(env, 'long', 21600, async () => 2);
    expect(kv.put).toHaveBeenCalledWith('long', '2', { expirationTtl: 21600 });
    clearMemoryCache();
    const fn = vi.fn(async () => 3);
    expect(await cached(env, 'long', 21600, fn)).toBe(2);
    expect(fn).not.toHaveBeenCalled();
  });
});

describe('rateLimited', () => {
  const req = (ip: string) => new Request('https://x.test/api/quotes', { headers: { 'CF-Connecting-IP': ip } });

  it('returns 429 with Retry-After after 60 hits per window, per IP, and resets', () => {
    clearRateLimit();
    const t0 = 1_000_000;
    for (let i = 0; i < 60; i++) expect(rateLimited(req('1.1.1.1'), t0)).toBeNull();
    const blocked = rateLimited(req('1.1.1.1'), t0 + 10_000);
    expect(blocked?.status).toBe(429);
    expect(blocked?.headers.get('Retry-After')).toBe('50');
    expect(rateLimited(req('2.2.2.2'), t0)).toBeNull();
    expect(rateLimited(req('1.1.1.1'), t0 + 60_001)).toBeNull();
  });
});
