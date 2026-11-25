// Optional X signals. (a) X_RSS_URLS: https RSS/Atom feeds from an RSS/X bridge, read with the RSS parser.
// (b) X_BEARER_TOKEN: X API v2 recent search on cashtags. UNTESTED against the live API (no token was available);
// the Free tier is expected to answer 403, which just makes the source 'error'. Neither set => skipped.
import { ProviderError } from '../backoff';
import { categorize } from '../categories';
import type { DigestCard, Env, NewsDigestProvider } from '../types';
import { cardId, cleanText, fetchBounded, httpsUrl, SUMMARY_MAX, toIso } from './digestutil';
import { fetchFeedCards } from './rss';

const MAX_FEEDS = 5; // keeps the subrequest count small (Cloudflare free plan allows 50 per invocation)
const DEFAULT_CASHTAGS = ['AAPL', 'MSFT', 'NVDA', 'TSLA', 'AMZN', 'GOOGL', 'META'];
const API = 'https://api.x.com/2/tweets/search/recent';

const feedUrls = (env: Env): string[] =>
  (env.X_RSS_URLS ?? '')
    .split(',')
    .map((u) => httpsUrl(u))
    .filter((u): u is string => u !== null)
    .slice(0, MAX_FEEDS);

export const cashtags = (raw: string | undefined): string[] => {
  const tags = (raw ?? '').split(',').map((t) => t.trim().replace(/^\$/, '').toUpperCase()).filter((t) => /^[A-Z][A-Z0-9]{0,5}$/.test(t));
  return tags.length > 0 ? [...new Set(tags)].slice(0, 10) : DEFAULT_CASHTAGS;
};

// Query stays well under the 512 character limit of the Basic tier: at most 10 tags of 7 characters plus operators.
export const buildQuery = (tags: string[]): string => `(${tags.map((t) => `$${t}`).join(' OR ')}) -is:retweet lang:en`;

export const parseTweets = (body: unknown): DigestCard[] => {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return []; // no tweets matched: X omits "data"
  const cards: DigestCard[] = [];
  for (const t of data as Record<string, unknown>[]) {
    const id = typeof t?.id === 'string' && /^\d{1,25}$/.test(t.id) ? t.id : null;
    const text = typeof t?.text === 'string' ? cleanText(t.text, 1000) : '';
    const publishedAt = typeof t?.created_at === 'string' ? toIso(t.created_at) : null;
    if (!id || !text || !publishedAt) continue;
    const url = `https://x.com/i/web/status/${id}`;
    const title = cleanText(text, 120);
    const summary = cleanText(text, SUMMARY_MAX);
    cards.push({ id: cardId('x', url), sourceId: 'x', source: 'X', category: categorize({ title, summary }, 'x'), title, summary, url, publishedAt });
  }
  return cards;
};

const searchTweets = async (token: string, tags: string[]): Promise<DigestCard[]> => {
  const params = new URLSearchParams({ query: buildQuery(tags), max_results: '15', 'tweet.fields': 'created_at' });
  const text = await fetchBounded(`${API}?${params}`, { headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'FinancialHub/1.0 (news digest)' } });
  try {
    return parseTweets(JSON.parse(text));
  } catch {
    throw new ProviderError('invalid JSON');
  }
};

export const xProvider = (env: Env): NewsDigestProvider => {
  const urls = feedUrls(env);
  const token = env.X_BEARER_TOKEN?.trim();
  return {
    id: 'x',
    name: 'X',
    kind: 'news',
    configured: urls.length > 0 || !!token,
    fetchCards: async () => {
      const jobs = [...urls.map((u) => fetchFeedCards(u, 'x', 'X', 'news', false)), ...(token ? [searchTweets(token, cashtags(env.X_CASHTAGS))] : [])];
      const results = await Promise.allSettled(jobs);
      // One working part is enough; the source fails only when every configured part failed.
      if (results.every((r) => r.status === 'rejected')) throw new ProviderError('x source unavailable');
      return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    },
  };
};
