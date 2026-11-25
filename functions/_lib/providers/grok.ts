// Grok News Advisor adapter. The bot's output location and format are not known yet, so this reads JSON
// from GROK_DIGEST_URL (https only) and accepts either an array or { items: [...] } with tolerant field names.
// See the README "Newsletter data sources" section for the shape to produce.
import { ProviderError } from '../backoff';
import { categorize } from '../categories';
import type { DigestCard, Env, NewsDigestProvider } from '../types';
import { cardId, cleanText, fetchBounded, httpsUrl, SUMMARY_MAX, TITLE_MAX, toIso, webLink } from './digestutil';

const MAX_ITEMS = 15;

// First field of `names` holding a non-empty string (or number, for dates).
const pick = (o: Record<string, unknown>, names: string[]): string | number | undefined => {
  for (const n of names) {
    const v = o[n];
    if ((typeof v === 'string' && v.trim()) || (typeof v === 'number' && Number.isFinite(v))) return v;
  }
  return undefined;
};

export const parseGrokItems = (body: unknown): DigestCard[] => {
  const list = Array.isArray(body) ? body : (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(list)) throw new ProviderError('unexpected response');
  const cards: DigestCard[] = [];
  for (const raw of list) {
    if (cards.length >= MAX_ITEMS) break;
    if (typeof raw !== 'object' || raw === null) continue;
    const o = raw as Record<string, unknown>;
    const title = cleanText(String(pick(o, ['title', 'headline']) ?? ''), TITLE_MAX);
    const url = webLink(String(pick(o, ['url', 'link']) ?? ''));
    const when = pick(o, ['publishedAt', 'date', 'timestamp']);
    const publishedAt = when === undefined ? null : toIso(when);
    if (!title || !url || !publishedAt) continue; // malformed: skipped, not fatal
    const summary = cleanText(String(pick(o, ['summary', 'text', 'body']) ?? ''), SUMMARY_MAX);
    cards.push({ id: cardId('grok', url), sourceId: 'grok', source: 'Grok News Advisor', category: categorize({ title, summary }, 'grok'), title, summary, url, publishedAt });
  }
  return cards;
};

export const grokProvider = (env: Env): NewsDigestProvider => {
  const url = httpsUrl(env.GROK_DIGEST_URL);
  return {
    id: 'grok',
    name: 'Grok News Advisor',
    kind: 'news',
    configured: url !== null,
    fetchCards: async () => {
      if (!url) return [];
      const text = await fetchBounded(url, { headers: { Accept: 'application/json', 'User-Agent': 'FinancialHub/1.0 (news digest)' } });
      try {
        return parseGrokItems(JSON.parse(text));
      } catch (err) {
        throw err instanceof ProviderError ? err : new ProviderError('invalid JSON');
      }
    },
  };
};
