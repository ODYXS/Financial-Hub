// Builds the newsletter digest: runs every configured source, isolates failures, merges, dedupes, sorts, caps.
import { feedProvider } from './providers/rss';
import { grokProvider } from './providers/grok';
import { xProvider } from './providers/xbridge';
import type { DigestCard, Env, NewsDigestProvider } from './types';

export const MAX_CARDS = 40;

// Verified live 2026-11-24 (see README): the OECD Economics Department blog feed. oecd.org itself answers every
// server request with a Cloudflare challenge. The IMF site has no RSS feed any more, so IMF has no default.
export const OECD_DEFAULT_URL = 'https://oecdecoscope.blog/feed/';

export type DigestSource = { id: string; name: string; status: 'ok' | 'skipped' | 'error'; count: number };
export type Digest = { cards: DigestCard[]; sources: DigestSource[]; asOf: string };

export const digestProviders = (env: Env): NewsDigestProvider[] => [
  grokProvider(env),
  feedProvider('imf', 'IMF', env.IMF_RSS_URL),
  feedProvider('oecd', 'OECD', env.OECD_RSS_URL || OECD_DEFAULT_URL),
  xProvider(env),
];

export const buildDigest = async (providers: NewsDigestProvider[]): Promise<Digest> => {
  const active = providers.filter((p) => p.configured);
  // async wrapper: a source that throws synchronously or rejects only marks itself as an error.
  const results = await Promise.allSettled(active.map(async (p) => p.fetchCards()));
  const status = new Map<string, 'ok' | 'error'>(active.map((p, i) => [p.id, results[i]?.status === 'fulfilled' ? 'ok' : 'error']));
  const seen = new Set<string>();
  const cards = results
    .flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    .filter((c) => {
      const key = c.url.split('#')[0] ?? c.url;
      return seen.has(key) ? false : (seen.add(key), true);
    })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, MAX_CARDS);
  const sources = providers.map((p): DigestSource => ({
    id: p.id,
    name: p.name,
    status: status.get(p.id) ?? 'skipped',
    count: cards.filter((c) => c.sourceId === p.id).length,
  }));
  return { cards, sources, asOf: new Date().toISOString() };
};

// 502 only when nothing came back and no source answered: every configured source errored (skipped ones do not count).
export const allFailed = (d: Digest): boolean => d.cards.length === 0 && d.sources.some((s) => s.status === 'error') && !d.sources.some((s) => s.status === 'ok');
