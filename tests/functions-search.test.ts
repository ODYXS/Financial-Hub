// Proves /api/search and /api/names: the Yahoo search parser and filter (real fixtures), query validation, exact-symbol matching, cache TTLs,
// the separate limiter, fixed error messages with no upstream text, and that the client and server ticker rules agree.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as names } from '../functions/api/names';
import { onRequestGet as search } from '../functions/api/search';
import { clearMemoryCache, TTL } from '../functions/_lib/cache';
import { clearRateLimit, rateLimited } from '../functions/_lib/ratelimit';
import { matchSymbol, parseQuery, parseYahooSearch, QUERY_ERROR } from '../functions/_lib/search';
import { EURO_SUFFIXES, regionOf } from '../functions/_lib/symbols';
import { regionOfTicker, validateWatchlistTicker } from '../src/lib/portfolio';
import lvmhRaw from './fixtures/yahoo-search-lvmh.json?raw';
import nvRaw from './fixtures/yahoo-search-nv.json?raw';
import nvidiaRaw from './fixtures/yahoo-search-nvidia.json?raw';

const [nvidia, nv, lvmh] = [nvidiaRaw, nvRaw, lvmhRaw].map((raw) => JSON.parse(raw) as unknown);
const symbols = (body: unknown) => parseYahooSearch(body).map((r) => r.symbol);

describe('parseQuery', () => {
  it('trims, strips control characters and keeps 2 to 40 characters', () => {
    expect(parseQuery('  nvidia ')).toEqual({ q: 'nvidia' });
    expect(parseQuery('nv\u0000i\u001fd\u007fia\n')).toEqual({ q: 'nvidia' });
    expect(parseQuery('N' + 'x'.repeat(39))).toHaveProperty('q');
  });
  it('rejects missing, too short and too long input with the fixed message', () => {
    for (const raw of [null, '', ' ', 'a', ' a\u0000 ', 'x'.repeat(41)]) expect(parseQuery(raw)).toEqual({ error: QUERY_ERROR });
  });
});

describe('parseYahooSearch', () => {
  it('puts NVDA first for "nvidia" and "NV", and keeps Yahoo order', () => {
    expect(symbols(nvidia)[0]).toBe('NVDA');
    expect(symbols(nv)).toEqual(['NVDA', 'NVDL', 'NVTS', 'NVO', 'NVD', 'NVAX']);
  });
  it('keeps the euro-area listing for "lvmh" and drops OTC and other-country listings', () => {
    expect(symbols(lvmh)).toEqual(['MC.PA', 'MOH.DE', 'MC.VI']); // LVMUY and LVMHF are OTC, MOH.F and MOH.SG have no accepted suffix
    expect(parseYahooSearch(lvmh)[0]).toEqual({ symbol: 'MC.PA', name: 'LVMH Moët Hennessy - Louis Vuitton, Société Européenne', exchange: 'Paris', type: 'Equity', region: 'EU' });
  });
  it('drops futures, .TO, .SG, .L and OTC symbols', () => {
    const all = [...symbols(nvidia), ...symbols(nv), ...symbols(lvmh)];
    for (const bad of ['SNVDA=F', 'XNVDA=F', 'NVDA.TO', 'NV3S.L', 'MOH.SG', 'MOH.F', 'LVMUY', 'LVMHF']) expect(all).not.toContain(bad);
    expect(symbols(nvidia)).toEqual(['NVDA', 'NVDX', 'NVD.DE']);
  });
  it('shapes each result: type label, region and exchange name', () => {
    const [nvda, nvdl] = parseYahooSearch(nv);
    expect(nvda).toEqual({ symbol: 'NVDA', name: 'NVIDIA Corporation', exchange: 'NASDAQ', type: 'Equity', region: 'US' });
    expect(nvdl).toMatchObject({ type: 'ETF', exchange: 'NASDAQ' });
  });
  it('falls back from longname to shortname', () => {
    const nvdx = parseYahooSearch(nvidia).find((r) => r.symbol === 'NVDX');
    expect(nvdx?.name).toBe((nvidia as { quotes: { symbol: string; shortname: string }[] }).quotes.find((q) => q.symbol === 'NVDX')?.shortname);
  });
  it('keeps at most 8, trims names to 100 characters and strips control characters', () => {
    const many = { quotes: Array.from({ length: 20 }, (_, i) => ({ symbol: `AB${i}`, quoteType: 'EQUITY', exchDisp: 'NYSE', longname: `Name ${i}` })) };
    expect(parseYahooSearch(many)).toHaveLength(8);
    const [one] = parseYahooSearch({ quotes: [{ symbol: 'ABC', quoteType: 'EQUITY', exchDisp: 'NYSE\u0007', longname: `  Bad\u0000 ${'n'.repeat(200)}` }] });
    expect(one.name.length).toBeLessThanOrEqual(100);
    expect(one.name).toBe(`Bad ${'n'.repeat(96)}`);
    expect(one.exchange).toBe('NYSE');
  });
  it('drops rows without a usable name, repeats, other quote types and garbage', () => {
    const rows = [
      { symbol: 'AAA', quoteType: 'EQUITY' },
      { symbol: 'BBB', quoteType: 'INDEX', longname: 'Index' },
      { symbol: 'CCC', quoteType: 'MUTUALFUND', longname: 'Fund' },
      { symbol: 'DDD', quoteType: 'EQUITY', longname: 'Dee' },
      { symbol: 'ddd', quoteType: 'EQUITY', longname: 'Dee again' },
      null,
      { symbol: 42, quoteType: 'EQUITY', longname: 'No' },
    ];
    expect(symbols({ quotes: rows })).toEqual(['DDD']);
    for (const body of [null, {}, { quotes: 'x' }, []]) expect(parseYahooSearch(body)).toEqual([]);
  });
});

describe('matchSymbol', () => {
  it('finds the exact symbol, case-insensitive, never a near one', () => {
    const results = parseYahooSearch(nv);
    expect(matchSymbol(results, 'nvda')?.name).toBe('NVIDIA Corporation');
    expect(matchSymbol(results, 'NV')).toBeUndefined();
    expect(matchSymbol(parseYahooSearch(lvmh), 'MC.PA')?.region).toBe('EU');
  });
});

describe('ticker rules, one source', () => {
  // the client (src/lib/portfolio.ts) keeps its own copy of the rules; this fails when the two drift
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const suffixes = [...letters].flatMap((a) => [...letters].map((b) => `X.${a}${b}`));
  const sample = [...symbols(nvidia), ...symbols(nv), ...symbols(lvmh), 'BRK-B', 'VOD.L', 'BRK.B', 'A.B.PA', '.PA', '^GSPC', 'SNVDA=F', 'TOOLONGSYMBOL1', 'MC.pa', 'X.F', 'X.SG', 'X.TO', ...suffixes];

  it('the client accepts exactly what the server accepts, with the same region', () => {
    for (const s of sample) {
      const v = validateWatchlistTicker(s);
      expect(v.ok, s).toBe(regionOf(s) !== null);
      if (v.ok) expect(v.value.region, s).toBe(regionOf(s));
      if (/^[A-Za-z0-9.-]{1,12}$/.test(s)) expect(regionOfTicker(s), s).toBe(regionOf(s));
    }
  });
  it('covers every euro-area suffix, and no other two-letter one', () => {
    const accepted = suffixes.filter((s) => regionOf(s) === 'EU').map((s) => s.slice(2)).sort();
    expect(accepted).toEqual([...EURO_SUFFIXES].sort());
  });
});

const call = (handler: typeof search, path: string, ip = '1.1.1.1') =>
  handler({ request: new Request(`https://hub.test${path}`, { headers: { 'CF-Connecting-IP': ip } }), env: {} } as unknown as Parameters<typeof search>[0]) as Promise<Response>;

beforeEach(() => {
  clearMemoryCache();
  clearRateLimit();
});
afterEach(() => vi.unstubAllGlobals());

describe('GET /api/search', () => {
  it('answers 400 with the fixed message on a bad q', async () => {
    for (const q of ['', '?q=', '?q=a', '?q=%00%00', `?q=${'x'.repeat(41)}`]) {
      const res = await call(search, `/api/search${q}`);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: QUERY_ERROR });
    }
  });

  it('returns the filtered results with a 1 hour cache header, and asks Yahoo once per lowercase query', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(nvRaw));
    vi.stubGlobal('fetch', fetchMock);
    const res = await call(search, '/api/search?q=NV');
    const body = (await res.json()) as { results: { symbol: string }[]; asOf: string };
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe(`public, max-age=${TTL.search}`);
    expect(TTL.search).toBe(3600);
    expect(body.results.map((r) => r.symbol)).toEqual(['NVDA', 'NVDL', 'NVTS', 'NVO', 'NVD', 'NVAX']);
    expect(Number.isNaN(Date.parse(body.asOf))).toBe(false);
    await call(search, '/api/search?q=nv');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain('/v1/finance/search?q=NV&quotesCount=8&newsCount=0&listsCount=0');
  });

  it('answers 502 with a fixed message, never upstream text, and does not cache the failure', async () => {
    vi.stubGlobal('fetch', async () => new Response('upstream says sekret https://query2.finance.yahoo.com/x', { status: 403 }));
    const res = await call(search, '/api/search?q=nvidia');
    expect(res.status).toBe(502);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: 'search unavailable' });
    for (const bad of ['sekret', 'upstream', 'https://']) expect(text).not.toContain(bad);
    vi.stubGlobal('fetch', async () => new Response(nvidiaRaw));
    expect((await call(search, '/api/search?q=nvidia')).status).toBe(200);
  });

  it('answers 429 with Retry-After after 40 a minute, on its own counter', async () => {
    vi.stubGlobal('fetch', async () => new Response(nvRaw));
    for (let i = 0; i < 40; i++) expect((await call(search, `/api/search?q=nv${i}`)).status).toBe(200);
    const res = await call(search, '/api/search?q=nv');
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
    expect(await res.json()).toEqual({ error: 'too many requests' });
    expect(rateLimited(new Request('https://hub.test/api/quotes', { headers: { 'CF-Connecting-IP': '1.1.1.1' } }))).toBeNull(); // the data budget is untouched
    expect((await call(search, '/api/search?q=nv', '2.2.2.2')).status).toBe(200); // another IP
  });
});

describe('GET /api/names', () => {
  const byQuery = (url: string) => {
    const q = new URL(url).searchParams.get('q');
    return new Response(q === 'NVDA' ? nvRaw : q === 'MC.PA' ? lvmhRaw : '{"quotes":[]}');
  };

  it('answers 400 on missing, invalid, unsupported or oversized symbols', async () => {
    for (const q of ['', '?symbols=', '?symbols=VOD.L', '?symbols=%3Cscript%3E', `?symbols=${Array.from({ length: 26 }, (_, i) => `S${i}`).join(',')}`]) {
      expect((await call(names, `/api/names${q}`)).status).toBe(400);
    }
  });

  it('returns the exact-symbol name, leaves unknown symbols out, and caches each name for 7 days', async () => {
    const fetchMock = vi.fn(async (url: string) => byQuery(url));
    vi.stubGlobal('fetch', fetchMock);
    const res = await call(names, '/api/names?symbols=nvda,MC.PA,ZZZZ');
    const body = (await res.json()) as { names: Record<string, string>; errors: unknown[] };
    expect(res.status).toBe(200);
    expect(body.names).toEqual({ NVDA: 'NVIDIA Corporation', 'MC.PA': 'LVMH Moët Hennessy - Louis Vuitton, Société Européenne' });
    expect(body.errors).toEqual([]);
    expect(TTL.names).toBe(7 * 86400);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await call(names, '/api/names?symbols=NVDA,MC.PA');
    expect(fetchMock).toHaveBeenCalledTimes(3); // both names came from the cache
  });

  it('reports a failed symbol in errors and still answers the rest', async () => {
    vi.stubGlobal('fetch', async (url: string) => (new URL(url).searchParams.get('q') === 'NVDA' ? new Response(nvRaw) : new Response('x', { status: 403 })));
    const res = await call(names, '/api/names?symbols=NVDA,MC.PA');
    const body = (await res.json()) as { names: Record<string, string>; errors: { symbol: string; reason: string }[] };
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(body.names).toEqual({ NVDA: 'NVIDIA Corporation' });
    expect(body.errors).toEqual([{ symbol: 'MC.PA', reason: 'yahoo: HTTP 403' }]);
  });

  it('answers 502 with a fixed message only when every lookup failed', async () => {
    vi.stubGlobal('fetch', async () => new Response('upstream says sekret', { status: 403 }));
    const res = await call(names, '/api/names?symbols=NVDA,MC.PA');
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: 'names unavailable' });
    expect(text).not.toContain('sekret');
  });

  it('shares the search limiter: 429 with Retry-After once it is used up', async () => {
    vi.stubGlobal('fetch', async (url: string) => byQuery(url));
    for (let i = 0; i < 40; i++) await call(names, '/api/names?symbols=NVDA');
    const res = await call(names, '/api/names?symbols=NVDA');
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).not.toBeNull();
  });
});
