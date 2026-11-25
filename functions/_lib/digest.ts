// Builds the newsletter digest: runs every configured source, isolates failures, merges, dedupes, sorts, caps per source and in total.
import { feedProvider } from './providers/rss';
import { grokProvider } from './providers/grok';
import { xProvider } from './providers/xbridge';
import type { DigestCard, DigestSourceKind, Env, NewsDigestProvider } from './types';

export const MAX_CARDS = 60;
export const MAX_PER_SOURCE = 8; // a fast news feed must not push every institution out of the merged list

// THE list of default keyless sources. One line per source: delete a line to drop it, add one to add it (https RSS, Atom or RDF
// only). `env` names an optional override variable for the URL; a source without a url (IMF) stays unconfigured until it is set.
// All checked with curl 2026-11-25 (see README). Do not add imf.org, oecd.org or home.treasury.gov: they block servers.
type FeedSource = { id: string; name: string; kind: DigestSourceKind; url?: string; env?: 'OECD_RSS_URL' | 'IMF_RSS_URL' };
export const FEED_SOURCES: FeedSource[] = [
  { id: 'fed', name: 'Federal Reserve', kind: 'institution', url: 'https://www.federalreserve.gov/feeds/press_all.xml' },
  { id: 'ecb', name: 'ECB', kind: 'institution', url: 'https://www.ecb.europa.eu/rss/press.xml' },
  { id: 'boe', name: 'Bank of England', kind: 'institution', url: 'https://www.bankofengland.co.uk/rss/news' },
  { id: 'bis', name: 'BIS', kind: 'institution', url: 'https://www.bis.org/doclist/all_pressrels.rss' },
  { id: 'sec', name: 'SEC', kind: 'institution', url: 'https://www.sec.gov/news/pressreleases.rss' },
  { id: 'oecd', name: 'OECD', kind: 'institution', url: 'https://oecdecoscope.blog/feed/', env: 'OECD_RSS_URL' }, // the Economics Department blog: oecd.org itself blocks servers
  { id: 'imf', name: 'IMF', kind: 'institution', env: 'IMF_RSS_URL' }, // imf.org has no usable feed: set IMF_RSS_URL when one exists
  { id: 'bbc', name: 'BBC Business', kind: 'news', url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
  { id: 'cnbc', name: 'CNBC', kind: 'news', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664' },
];

export type DigestSource = { id: string; name: string; kind: DigestSourceKind; status: 'ok' | 'skipped' | 'error'; count: number };
export type Digest = { cards: DigestCard[]; sources: DigestSource[]; asOf: string };

export const digestProviders = (env: Env): NewsDigestProvider[] => [
  ...FEED_SOURCES.map((f) => feedProvider(f.id, f.name, (f.env && env[f.env]) || f.url, f.kind)),
  grokProvider(env),
  xProvider(env),
];

export const buildDigest = async (providers: NewsDigestProvider[]): Promise<Digest> => {
  const active = providers.filter((p) => p.configured);
  // async wrapper: a source that throws synchronously or rejects only marks itself as an error.
  const results = await Promise.allSettled(active.map(async (p) => p.fetchCards()));
  const status = new Map<string, 'ok' | 'error'>(active.map((p, i) => [p.id, results[i]?.status === 'fulfilled' ? 'ok' : 'error']));
  const seen = new Set<string>();
  const perSource = new Map<string, number>();
  const cards = results
    .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    .filter((c) => {
      const key = c.url.split('#')[0] ?? c.url;
      return seen.has(key) ? false : (seen.add(key), true);
    })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .filter((c) => {
      const n = perSource.get(c.sourceId) ?? 0;
      perSource.set(c.sourceId, n + 1);
      return n < MAX_PER_SOURCE; // newest first, so each source keeps its newest cards
    })
    .slice(0, MAX_CARDS);
  const sources = providers.map((p): DigestSource => ({
    id: p.id,
    name: p.name,
    kind: p.kind,
    status: status.get(p.id) ?? 'skipped',
    count: cards.filter((c) => c.sourceId === p.id).length,
  }));
  return { cards, sources, asOf: new Date().toISOString() };
};

// 502 only when nothing came back and no source answered: every configured source errored (skipped ones do not count).
export const allFailed = (d: Digest): boolean => d.cards.length === 0 && d.sources.some((s) => s.status === 'error') && !d.sources.some((s) => s.status === 'ok');
