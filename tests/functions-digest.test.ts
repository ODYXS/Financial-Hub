// Proves the newsletter digest: the feed parser (real OECD Ecoscope RSS, Federal Reserve RSS and GitHub Atom fixtures saved
// 2026-11-24), the hand-written Grok adapter fixture, the X bridge, merge/failure isolation and the /api/digest handler.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onRequestGet as digest } from '../functions/api/digest';
import { clearMemoryCache } from '../functions/_lib/cache';
import { allFailed, buildDigest, MAX_CARDS } from '../functions/_lib/digest';
import { cleanText, truncate } from '../functions/_lib/providers/digestutil';
import { grokProvider, parseGrokItems } from '../functions/_lib/providers/grok';
import { feedProvider, MAX_ITEMS, parseFeed } from '../functions/_lib/providers/rss';
import { buildQuery, cashtags, parseTweets, xProvider } from '../functions/_lib/providers/xbridge';
import { clearRateLimit } from '../functions/_lib/ratelimit';
import type { DigestCard, Env, NewsDigestProvider } from '../functions/_lib/types';
import atomRaw from './fixtures/github-vite-releases.atom?raw';
import fedRaw from './fixtures/fed-press-all.xml?raw';
import grokRaw from './fixtures/grok-digest-handwritten.json?raw';
import ecoscopeRaw from './fixtures/oecd-ecoscope-feed.xml?raw';

beforeEach(() => {
  clearMemoryCache();
  clearRateLimit();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const card = (sourceId: DigestCard['sourceId'], url: string, publishedAt: string): DigestCard => ({ id: url, sourceId, source: sourceId, title: 't', summary: '', url, publishedAt });
const provider = (id: NewsDigestProvider['id'], fetchCards: () => Promise<DigestCard[]>, configured = true): NewsDigestProvider => ({ id, name: id, configured, fetchCards });
const rss = (items: string) => `<?xml version="1.0"?><rss version="2.0"><channel><title>c</title>${items}</channel></rss>`;
const item = (title: string, link: string, date = 'Fri, 20 Nov 2026 12:00:00 GMT') => `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate></item>`;

describe('cleanText', () => {
  it('handles CDATA, named, numeric and hex entities and strips tags', () => {
    expect(cleanText('<![CDATA[Fish &amp; <b>chips</b>]]>', 100)).toBe('Fish & chips');
    expect(cleanText('Tom &amp; Jerry&#8217;s &#x41;&nbsp;B &mdash; ok', 100)).toBe('Tom & Jerry’s A B — ok');
    expect(cleanText('&lt;p&gt;Hi &lt;script&gt;alert(1)&lt;/script&gt;there&lt;/p&gt;', 100)).toBe('Hi there');
  });
  it('does not double decode and keeps a lone less-than sign', () => {
    expect(cleanText('5 &lt; 6 and 7 &gt; 3', 100)).toBe('5 < 6 and 7 > 3');
    expect(cleanText('&amp;lt;b&amp;gt;bold&amp;lt;/b&amp;gt;', 100)).not.toContain('<');
    expect(cleanText('x &#9999999; y &#0; z', 100)).toBe('x y z');
  });
  it('truncates at a word boundary with an ellipsis, never over the limit', () => {
    const out = cleanText('alpha beta gamma delta epsilon', 18);
    expect(out).toBe('alpha beta gamma…');
    expect(truncate('x'.repeat(50), 10)).toHaveLength(10);
    expect(cleanText('w '.repeat(400), 280).length).toBeLessThanOrEqual(280);
  });
});

describe('parseFeed', () => {
  it('reads the real OECD Ecoscope RSS 2.0 feed (CDATA, entities, html description)', () => {
    const items = parseFeed(ecoscopeRaw);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      title: 'Colombia’s fiscal turning point: A chance to restore confidence and boost growth',
      url: 'https://oecdecoscope.blog/2026/11/20/colombias-fiscal-turning-point-a-chance-to-restore-confidence-and-boost-growth/',
      publishedAt: '2026-11-20T15:00:00.000Z',
    });
    for (const i of items) {
      expect(i.summary.length).toBeLessThanOrEqual(280);
      expect(i.summary).not.toMatch(/[<>]|&[a-z#0-9]+;/);
    }
    expect(items[0]?.summary).toMatch(/^Colombia has made considerable economic/);
  });
  it('reads the real Federal Reserve RSS (BOM, CDATA links and dates)', () => {
    const items = parseFeed(fedRaw);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ title: 'Federal Reserve announces College Fed Challenge winners', url: 'https://www.federalreserve.gov/newsevents/pressreleases/other20261120b.htm', publishedAt: '2026-11-20T21:15:00.000Z' });
  });
  it('reads the real GitHub Atom feed (href links, escaped html content)', () => {
    const items = parseFeed(atomRaw);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ title: 'v8.4.0-beta.1', url: 'https://github.com/vitejs/vite/releases/tag/v8.4.0-beta.1', publishedAt: '2026-11-16T07:18:47.000Z' });
    expect(items[0]?.summary).toContain('environment.addSafeModule');
    expect(items[0]?.summary).not.toMatch(/[<>]|&[a-z#0-9]+;/);
  });
  it('drops items with a non-http link, a missing title or a bad date', () => {
    const xml = rss(
      [
        item('ok', 'https://example.com/a'),
        item('js', 'javascript:alert(1)'),
        item('ftp', 'ftp://example.com/x'),
        item('relative', '/just/a/path'),
        item('nodate', 'https://example.com/b', 'garbage'),
        item('', 'https://example.com/c'),
        '<item><title>nolink</title><pubDate>Fri, 20 Nov 2026 12:00:00 GMT</pubDate></item>',
        '<items><title>not an item</title></items>',
      ].join(''),
    );
    expect(parseFeed(xml).map((i) => i.title)).toEqual(['ok']);
  });
  it('caps the item count and keeps complete items of a truncated feed', () => {
    const many = rss(Array.from({ length: 30 }, (_, i) => item(`n${i}`, `https://example.com/${i}`)).join(''));
    expect(parseFeed(many)).toHaveLength(MAX_ITEMS);
    const cut = `${item('first', 'https://example.com/1')}<item><title>second</title><link>https://exam`;
    expect(parseFeed(rss(cut)).map((i) => i.title)).toEqual(['first']);
  });
  it('does not blow up on many unclosed tags (no backtracking)', () => {
    const started = performance.now();
    expect(parseFeed('<item>'.repeat(50_000))).toEqual([]);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('feedProvider (fetch rules)', () => {
  it('is skipped (never fetches) without a URL, with http, or with credentials in the URL', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const url of [undefined, '', 'http://example.com/feed', 'https://user:pw@example.com/feed', 'not a url', 'file:///etc/passwd']) {
      const p = feedProvider('oecd', 'OECD', url);
      expect(p.configured).toBe(false);
      expect(await p.fetchCards()).toEqual([]);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('maps items to cards with source, id and no upstream text in errors', async () => {
    vi.stubGlobal('fetch', async () => new Response(ecoscopeRaw));
    const cards = await feedProvider('oecd', 'OECD', 'https://example.com/feed').fetchCards();
    expect(cards).toHaveLength(2);
    expect(cards[0]).toMatchObject({ sourceId: 'oecd', source: 'OECD' });
    expect(cards[0]?.id).toMatch(/^oecd-[0-9a-f]{8}$/);
    vi.stubGlobal('fetch', async () => new Response('<html>secret-upstream-body</html>'));
    await expect(feedProvider('oecd', 'OECD', 'https://example.com/feed').fetchCards()).rejects.toThrow('not a feed');
    vi.stubGlobal('fetch', async () => new Response('secret-upstream-body', { status: 503 }));
    await expect(feedProvider('oecd', 'OECD', 'https://example.com/feed?token=abc').fetchCards()).rejects.toThrow(/^HTTP 503$/);
  });
  it('treats a redirect that ends on a non-https URL as an error', async () => {
    vi.stubGlobal('fetch', async () => Object.defineProperty(new Response(ecoscopeRaw), 'url', { value: 'http://evil.test/feed' }));
    await expect(feedProvider('oecd', 'OECD', 'https://example.com/feed').fetchCards()).rejects.toThrow('non-https');
  });
  it('stops reading at the 1 MB cap', async () => {
    const late = item('beyond the cap', 'https://example.com/late');
    const body = rss(item('early', 'https://example.com/early') + '<!--' + 'x'.repeat(1_100_000) + '-->' + late);
    vi.stubGlobal('fetch', async () => new Response(body));
    const cards = await feedProvider('oecd', 'OECD', 'https://example.com/feed').fetchCards();
    expect(cards.map((c) => c.title)).toEqual(['early']);
  });
});

describe('grok adapter (hand-written fixture)', () => {
  it('accepts tolerant field names, sanitises text and skips malformed items', () => {
    const cards = parseGrokItems(JSON.parse(grokRaw));
    expect(cards.map((c) => c.title)).toEqual(['Fed holds rates steady', 'Oil slips on supply data', 'Chip stocks rally']);
    expect(cards[0]).toMatchObject({ sourceId: 'grok', source: 'Grok News Advisor', summary: 'Policy makers kept the range unchanged & signalled patience.', publishedAt: '2026-11-20T18:00:00.000Z' });
    expect(cards[1]).toMatchObject({ summary: 'Crude fell 2% after stockpiles rose.', url: 'https://example.com/oil-slips', publishedAt: '2026-11-20T12:00:00.000Z' });
    expect(cards[2]).toMatchObject({ summary: 'Semiconductor names led the index higher.', publishedAt: '2026-11-18T11:06:40.000Z' });
  });
  it('accepts a bare array and rejects other shapes', () => {
    expect(parseGrokItems([{ title: 'a', url: 'https://example.com/a', date: '2026-11-20T00:00:00Z' }])).toHaveLength(1);
    expect(() => parseGrokItems({ nope: 1 })).toThrow('unexpected response');
    expect(() => parseGrokItems('x')).toThrow('unexpected response');
  });
  it('is skipped without an https URL and errors on invalid JSON', async () => {
    expect(grokProvider({}).configured).toBe(false);
    expect(grokProvider({ GROK_DIGEST_URL: 'http://bot.test/out.json' }).configured).toBe(false);
    vi.stubGlobal('fetch', async () => new Response('<html>secret</html>'));
    await expect(grokProvider({ GROK_DIGEST_URL: 'https://bot.test/out.json' }).fetchCards()).rejects.toThrow('invalid JSON');
    vi.stubGlobal('fetch', async () => new Response(grokRaw));
    expect(await grokProvider({ GROK_DIGEST_URL: 'https://bot.test/out.json' }).fetchCards()).toHaveLength(3);
  });
});

describe('x bridge', () => {
  it('is skipped when neither X_RSS_URLS nor X_BEARER_TOKEN is usable', () => {
    expect(xProvider({}).configured).toBe(false);
    expect(xProvider({ X_RSS_URLS: 'http://a.test/rss, nonsense' }).configured).toBe(false);
  });
  it('builds a safe cashtag query', () => {
    expect(cashtags('$aapl, bad tag!, msft, MSFT')).toEqual(['AAPL', 'MSFT']);
    expect(cashtags(undefined)).toContain('NVDA');
    expect(buildQuery(['AAPL', 'MSFT'])).toBe('($AAPL OR $MSFT) -is:retweet lang:en');
  });
  it('parses tweets into cards and ignores malformed ones', () => {
    const cards = parseTweets({ data: [{ id: '123', text: '$AAPL up <b>big</b> today', created_at: '2026-11-20T10:00:00.000Z' }, { id: 'abc', text: 'bad id', created_at: '2026-11-20T10:00:00.000Z' }, { id: '5' }] });
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ sourceId: 'x', url: 'https://x.com/i/web/status/123', summary: '$AAPL up big today' });
    expect(parseTweets({ meta: { result_count: 0 } })).toEqual([]);
  });
  it('sends the token only in the Authorization header', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ data: [{ id: '9', text: 'hi', created_at: '2026-11-20T10:00:00.000Z' }] })));
    vi.stubGlobal('fetch', fetchMock);
    const cards = await xProvider({ X_BEARER_TOKEN: 'sekret-token', X_CASHTAGS: 'tsla' }).fetchCards();
    expect(cards).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain('/2/tweets/search/recent');
    expect(String(url)).not.toContain('sekret');
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer sekret-token');
  });
  it('errors generically on a 403 (Free tier) and survives when a feed still works', async () => {
    const env: Env = { X_BEARER_TOKEN: 'sekret-token' };
    vi.stubGlobal('fetch', async () => new Response('{"detail":"sekret-token forbidden"}', { status: 403 }));
    await expect(xProvider(env).fetchCards()).rejects.toThrow('x source unavailable');
    vi.stubGlobal('fetch', async (url: string) => (url.includes('api.x.com') ? new Response('no', { status: 403 }) : new Response(fedRaw)));
    const cards = await xProvider({ ...env, X_RSS_URLS: 'https://bridge.test/feed.xml' }).fetchCards();
    expect(cards).toHaveLength(3);
    expect(cards[0]?.sourceId).toBe('x');
  });
});

describe('buildDigest', () => {
  it('dedupes by URL, sorts newest first, caps at 40 and counts per source', async () => {
    const many = Array.from({ length: 30 }, (_, i) => card('imf', `https://example.com/imf/${i}`, new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString()));
    const other = [card('oecd', 'https://example.com/imf/0', '2026-11-30T00:00:00.000Z'), ...Array.from({ length: 20 }, (_, i) => card('oecd', `https://example.com/o/${i}`, new Date(Date.UTC(2026, 10, 10, 0, i)).toISOString()))];
    const d = await buildDigest([provider('imf', async () => many), provider('oecd', async () => other)]);
    expect(d.cards).toHaveLength(MAX_CARDS);
    expect(new Set(d.cards.map((c) => c.url)).size).toBe(MAX_CARDS);
    expect(d.cards.map((c) => c.publishedAt)).toEqual([...d.cards.map((c) => c.publishedAt)].sort().reverse());
    expect(d.cards[0]?.url).toBe('https://example.com/o/19');
    expect(d.sources.map((s) => [s.id, s.status, s.count])).toEqual([['imf', 'ok', 20], ['oecd', 'ok', 20]]);
  });
  it('isolates failures and reports skipped sources', async () => {
    const d = await buildDigest([
      provider('imf', () => { throw new Error('sync boom'); }),
      provider('oecd', async () => [card('oecd', 'https://example.com/a', '2026-11-20T00:00:00.000Z')]),
      provider('grok', async () => { throw new Error('async boom'); }),
      provider('x', async () => [], false),
    ]);
    expect(d.cards).toHaveLength(1);
    expect(d.sources.map((s) => [s.id, s.status])).toEqual([['imf', 'error'], ['oecd', 'ok'], ['grok', 'error'], ['x', 'skipped']]);
    expect(allFailed(d)).toBe(false);
  });
  it('allFailed only when nothing came back and every configured source errored', async () => {
    const boom = async () => { throw new Error('x'); };
    expect(allFailed(await buildDigest([provider('imf', boom), provider('oecd', boom), provider('x', boom, false)]))).toBe(true);
    expect(allFailed(await buildDigest([provider('imf', boom, false), provider('oecd', boom, false)]))).toBe(false);
    expect(allFailed(await buildDigest([provider('imf', boom), provider('oecd', async () => [])]))).toBe(false);
  });
});

const call = (env: Env = {}) => digest({ request: new Request('https://hub.test/api/digest'), env } as unknown as Parameters<typeof digest>[0]) as Promise<Response>;

describe('GET /api/digest', () => {
  it('returns the OECD feed by default, reports the other sources as skipped and caches 30 min', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(ecoscopeRaw));
    vi.stubGlobal('fetch', fetchMock);
    const res = await call();
    const body = (await res.json()) as { cards: DigestCard[]; sources: { id: string; status: string; count: number }[]; asOf: string };
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=1800');
    expect(body.cards).toHaveLength(2);
    expect(body.asOf).toBe('2026-12-01T00:00:00.000Z');
    expect(body.sources).toEqual([
      { id: 'grok', name: 'Grok News Advisor', status: 'skipped', count: 0 },
      { id: 'imf', name: 'IMF', status: 'skipped', count: 0 },
      { id: 'oecd', name: 'OECD', status: 'ok', count: 2 },
      { id: 'x', name: 'X', status: 'skipped', count: 0 },
    ]);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://oecdecoscope.blog/feed/');
    await call();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('merges configured sources and one failing source does not break the response', async () => {
    const env: Env = { GROK_DIGEST_URL: 'https://bot.test/out.json', IMF_RSS_URL: 'https://imf.test/feed', OECD_RSS_URL: 'https://oecd.test/feed' };
    vi.stubGlobal('fetch', async (url: string) => (url.includes('bot.test') ? new Response(grokRaw) : url.includes('imf.test') ? new Response('nope', { status: 500 }) : new Response(fedRaw)));
    const res = await call(env);
    const body = (await res.json()) as { cards: DigestCard[]; sources: { id: string; status: string }[] };
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=60');
    expect(body.sources.map((s) => `${s.id}:${s.status}`)).toEqual(['grok:ok', 'imf:error', 'oecd:ok', 'x:skipped']);
    expect(body.cards).toHaveLength(6);
    const dates = body.cards.map((c) => c.publishedAt);
    expect(dates).toEqual([...dates].sort().reverse());
  });
  it('answers 200 with no cards when every source is skipped', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const res = await call({ OECD_RSS_URL: 'http://insecure.test/feed' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { cards: unknown[] }).cards).toEqual([]);
  });
  it('answers 502 when every configured source errored, with no key, URL or upstream text', async () => {
    const env: Env = { GROK_DIGEST_URL: 'https://bot.test/out.json?token=sekret-grok', X_BEARER_TOKEN: 'sekret-x', FINNHUB_API_KEY: 'sekret-fh' };
    vi.stubGlobal('fetch', async () => new Response('upstream says sekret-grok https://bot.test', { status: 500 }));
    const res = await call(env);
    const text = await res.text();
    expect(res.status).toBe(502);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    for (const bad of ['sekret', 'upstream says', 'https://', 'bot.test']) expect(text).not.toContain(bad);
    const retry = vi.fn(async () => new Response(ecoscopeRaw));
    vi.stubGlobal('fetch', retry);
    expect((await call(env)).status).toBe(200); // the failure was not cached
  });
});
