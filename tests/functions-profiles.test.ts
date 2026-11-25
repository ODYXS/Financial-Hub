// Proves GET /api/profiles: the Finnhub profile parsers (country and filing currency), input validation, unconfigured mode, the 30-day cache key and what is (not) cached,
// partial failures and 429 from Finnhub, the separate limiter, and that no secret or upstream text reaches a response.
// The profile2 payload is hand-written from Finnhub's documented shape (no key was available to record a real one).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as profiles } from '../functions/api/profiles';
import { route } from '../functions/entry';
import { clearMemoryCache, TTL } from '../functions/_lib/cache';
import { profileKey } from '../functions/_lib/profiles';
import { parseFinnhubCountry, parseFinnhubCurrency } from '../functions/_lib/providers/finnhub';
import { clearRateLimit, rateLimited } from '../functions/_lib/ratelimit';
import type { Env } from '../functions/_lib/types';

const KEY = 'sekret-finnhub-key';
const env: Env = { FINNHUB_API_KEY: KEY };
const call = (path: string, e: Env = env, ip = '1.1.1.1') =>
  profiles({ request: new Request(`https://hub.test${path}`, { headers: { 'CF-Connecting-IP': ip } }), env: e } as unknown as Parameters<typeof profiles>[0]) as Promise<Response>;
type Body = { status: string; countries: Record<string, string>; currencies: Record<string, string>; errors: { symbol: string; reason: string }[]; asOf: string };
const profile = (country: unknown, currency?: unknown) => new Response(JSON.stringify({ country, currency, name: 'Some Inc', ticker: 'X', finnhubIndustry: 'Tech' }));
const COUNTRY: Record<string, string> = { AAPL: 'US', ASML: 'NL', MSFT: 'US', KZ: 'CN' };
const CURRENCY: Record<string, string> = { AAPL: 'USD', ASML: 'EUR', KZ: 'cny' }; // MSFT: no currency in the mock; KZ: lower case on purpose
const symbolOf = (url: string) => new URL(url).searchParams.get('symbol') ?? '';
const bySymbol = (url: string) => profile(COUNTRY[symbolOf(url)], CURRENCY[symbolOf(url)]);

beforeEach(() => {
  clearMemoryCache();
  clearRateLimit();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('parseFinnhubCountry', () => {
  it('reads a two-letter code, trimmed and upper-cased', () => {
    expect(parseFinnhubCountry({ country: 'US' })).toBe('US');
    expect(parseFinnhubCountry({ country: ' gb ' })).toBe('GB');
  });
  it('is null when missing, the wrong shape, or not exactly two letters', () => {
    for (const body of [{}, null, undefined, 'US', [], { country: null }, { country: 840 }, { country: '' }, { country: 'U' }, { country: 'USA' }, { country: 'U1' }, { country: 'United States' }, { country: ['US'] }]) {
      expect(parseFinnhubCountry(body)).toBeNull();
    }
  });
});

describe('parseFinnhubCurrency', () => {
  it('reads a three-letter code, trimmed and upper-cased', () => {
    expect(parseFinnhubCurrency({ currency: 'USD' })).toBe('USD');
    expect(parseFinnhubCurrency({ currency: ' cny ' })).toBe('CNY');
  });
  it('is null when missing, the wrong shape, or not exactly three ASCII letters', () => {
    for (const body of [{}, null, undefined, 'USD', [], { currency: null }, { currency: 840 }, { currency: '' }, { currency: 'US' }, { currency: 'USDT' }, { currency: 'U5D' }, { currency: 'US Dollar' }, { currency: ['USD'] }, { currency: '€ur' }]) {
      expect(parseFinnhubCurrency(body)).toBeNull();
    }
  });
});

describe('GET /api/profiles', () => {
  it('answers 400 on missing, invalid, unsupported or oversized symbols', async () => {
    for (const q of ['', '?symbols=', '?symbols=VOD.L', '?symbols=%3Cscript%3E', `?symbols=${Array.from({ length: 26 }, (_, i) => `S${i}`).join(',')}`]) {
      expect((await call(`/api/profiles${q}`)).status).toBe(400);
    }
  });

  it('answers 200 unconfigured with no countries and no upstream call when there is no key', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const res = await call('/api/profiles?symbols=AAPL', {});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'unconfigured', countries: {}, currencies: {}, errors: [], asOf: expect.any(String) });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns the country per symbol, sends the key in the header only, and asks profile2 with the Finnhub symbol form', async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => bySymbol(url));
    vi.stubGlobal('fetch', fetchMock);
    const res = await call('/api/profiles?symbols=aapl,MSFT,brk-b');
    const text = await res.text();
    const body = JSON.parse(text) as Body;
    expect(res.status).toBe(200);
    expect(body).toMatchObject({ status: 'ok', countries: { AAPL: 'US', MSFT: 'US' }, currencies: { AAPL: 'USD' }, errors: [] }); // BRK-B: nothing in the mock = absent; MSFT: no currency
    expect(Number.isNaN(Date.parse(body.asOf))).toBe(false);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=86400');
    const urls = fetchMock.mock.calls.map((c) => c[0]);
    expect(urls.every((u) => u.startsWith('https://finnhub.io/api/v1/stock/profile2?symbol='))).toBe(true);
    expect(urls.some((u) => u.endsWith('symbol=BRK.B'))).toBe(true);
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).not.toContain(KEY);
      expect((init?.headers as Record<string, string>)['X-Finnhub-Token']).toBe(KEY);
    }
    expect(text).not.toContain(KEY);
  });

  it('skips euro-area symbols: no call, no entry, no error', async () => {
    const fetchMock = vi.fn(async (url: string) => bySymbol(url));
    vi.stubGlobal('fetch', fetchMock);
    const body = (await (await call('/api/profiles?symbols=ASML.AS,AAPL')).json()) as Body;
    expect(body.countries).toEqual({ AAPL: 'US' });
    expect(body.currencies).toEqual({ AAPL: 'USD' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns a non-USD filing currency, upper-cased, next to the country; a currency without a country still counts', async () => {
    vi.stubGlobal('fetch', async (url: string) => (symbolOf(url) === 'ONLYCCY' ? profile(undefined, 'jpy') : bySymbol(url)));
    const body = (await (await call('/api/profiles?symbols=KZ,ONLYCCY,MSFT')).json()) as Body;
    expect(body.countries).toEqual({ KZ: 'CN', MSFT: 'US' });
    expect(body.currencies).toEqual({ KZ: 'CNY', ONLYCCY: 'JPY' });
    expect(body.errors).toEqual([]);
  });

  it('ignores a malformed currency but keeps the country', async () => {
    vi.stubGlobal('fetch', async () => profile('US', 'US Dollar'));
    const body = (await (await call('/api/profiles?symbols=AAPL')).json()) as Body;
    expect(body).toMatchObject({ countries: { AAPL: 'US' }, currencies: {}, errors: [] });
  });

  it('caches country and currency together 30 days under profile:v2:SYMBOL, never reads v1, and never caches a missing or failed lookup', async () => {
    const store = new Map<string, string>();
    const ttls: number[] = [];
    const kv = {
      get: async (k: string) => (store.has(k) ? JSON.parse(store.get(k) as string) : null),
      put: async (k: string, v: string, o: { expirationTtl: number }) => {
        store.set(k, v);
        ttls.push(o.expirationTtl);
      },
    };
    const fetchMock = vi.fn(async (url: string) => (symbolOf(url) === 'FAIL' ? new Response('x', { status: 403 }) : bySymbol(url)));
    vi.stubGlobal('fetch', fetchMock);
    store.set('profile:v1:AAPL', JSON.stringify('US')); // an old country-only entry: must not be served
    const withKv = { ...env, MARKET_CACHE: kv } as unknown as Env;
    await call('/api/profiles?symbols=AAPL,NOPE,FAIL', withKv);
    expect(TTL.profiles).toBe(30 * 86400);
    expect(profileKey('AAPL')).toBe('profile:v2:AAPL');
    expect([...store.keys()].sort()).toEqual(['profile:v1:AAPL', 'profile:v2:AAPL']);
    expect(JSON.parse(store.get('profile:v2:AAPL') as string)).toEqual({ country: 'US', currency: 'USD' });
    expect(ttls).toEqual([30 * 86400]);
    const before = fetchMock.mock.calls.length;
    clearMemoryCache();
    const again = (await (await call('/api/profiles?symbols=AAPL', withKv)).json()) as Body;
    expect(fetchMock.mock.calls.length).toBe(before); // AAPL came from KV
    expect(again).toMatchObject({ countries: { AAPL: 'US' }, currencies: { AAPL: 'USD' } });
  });

  it('reports a failed symbol in errors with a fixed reason and still answers the rest, uncached by the browser', async () => {
    vi.stubGlobal('fetch', async (url: string) => (symbolOf(url) === 'MSFT' ? new Response('upstream says sekret', { status: 403 }) : bySymbol(url)));
    const res = await call('/api/profiles?symbols=AAPL,MSFT');
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(JSON.parse(text)).toMatchObject({ countries: { AAPL: 'US' }, currencies: { AAPL: 'USD' }, errors: [{ symbol: 'MSFT', reason: 'finnhub: HTTP 403' }] });
    expect(text).not.toContain('sekret');
  });

  it('treats HTTP 429 from Finnhub as an absent symbol after the single retry, and 502 only when every lookup failed', async () => {
    vi.useFakeTimers();
    let n = 0;
    vi.stubGlobal('fetch', async (url: string) => {
      n++;
      return symbolOf(url) === 'AAPL' ? new Response('slow down sekret', { status: 429 }) : bySymbol(url);
    });
    const partial = call('/api/profiles?symbols=AAPL,MSFT');
    await vi.advanceTimersByTimeAsync(1000);
    const body = (await (await partial).json()) as Body;
    expect(body.countries).toEqual({ MSFT: 'US' });
    expect(body.currencies).toEqual({}); // MSFT has no currency in the mock
    expect(body.errors).toEqual([{ symbol: 'AAPL', reason: 'finnhub: HTTP 429' }]);
    expect(n).toBe(3); // MSFT once, AAPL twice
    vi.stubGlobal('fetch', async () => new Response('upstream says sekret', { status: 429 }));
    const all = call('/api/profiles?symbols=ZZA,ZZB');
    await vi.advanceTimersByTimeAsync(1000);
    const res = await all;
    const text = await res.text();
    expect(res.status).toBe(502);
    expect(JSON.parse(text)).toEqual({ error: 'profiles unavailable' });
    expect(text).not.toContain('sekret');
  });

  it('answers 429 with Retry-After after 10 a minute, on its own counter', async () => {
    vi.stubGlobal('fetch', async (url: string) => bySymbol(url));
    for (let i = 0; i < 10; i++) expect((await call('/api/profiles?symbols=AAPL')).status).toBe(200);
    const res = await call('/api/profiles?symbols=AAPL');
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(rateLimited(new Request('https://hub.test/api/quotes', { headers: { 'CF-Connecting-IP': '1.1.1.1' } }))).toBeNull(); // the data budget is untouched
    expect((await call('/api/profiles?symbols=AAPL', env, '2.2.2.2')).status).toBe(200);
  });

  it('is routed by the Worker entry for GET and HEAD only', async () => {
    const assets = { fetch: vi.fn() };
    vi.stubGlobal('fetch', async (url: string) => bySymbol(url));
    const ok = await route(new Request('https://hub.test/api/profiles?symbols=AAPL'), { ...env, ASSETS: assets });
    expect(((await ok.json()) as Body).countries).toEqual({ AAPL: 'US' });
    const post = await route(new Request('https://hub.test/api/profiles', { method: 'POST' }), { ...env, ASSETS: assets });
    expect(post.status).toBe(405);
    expect(post.headers.get('Allow')).toBe('GET, HEAD');
    expect(assets.fetch).not.toHaveBeenCalled();
  });
});
