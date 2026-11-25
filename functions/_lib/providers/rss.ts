// Small RSS 2.0 + Atom + RSS 1.0 (RDF) reader for the digest. No DOMParser in Workers and no dependency, so it scans the text:
// indexOf for the item blocks (linear, no backtracking on hostile input), small regexes inside one block.
// shortcut: not a full XML parser (no namespaces, no nested items); fine for news feeds, swap for a lib if one breaks.
import { ProviderError } from '../backoff';
import { categorize } from '../categories';
import { isRelevant } from '../relevance';
import type { DigestCard, DigestSourceId, DigestSourceKind, NewsDigestProvider } from '../types';
import { cardId, cleanText, decodeEntities, fetchBounded, httpsUrl, SUMMARY_MAX, TITLE_MAX, toIso, webLink } from './digestutil';

export const MAX_ITEMS = 25; // read this many, filter for relevance, and the digest then keeps at most MAX_PER_SOURCE of what is left

export type FeedItem = { title: string; summary: string; url: string; publishedAt: string };

const blocks = (xml: string, tag: 'item' | 'entry'): string[] => {
  const lower = xml.toLowerCase();
  const out: string[] = [];
  let pos = 0;
  for (;;) {
    const start = lower.indexOf(`<${tag}`, pos);
    if (start < 0) return out;
    pos = start + 1;
    if (!/[\s>]/.test(lower[start + tag.length + 1] ?? '')) continue; // <items>, <entryfoo>: not ours
    const open = lower.indexOf('>', start);
    const end = lower.indexOf(`</${tag}>`, start);
    if (open < 0 || end < 0) return out; // truncated feed: keep the complete items already found
    out.push(xml.slice(open + 1, end));
    pos = end;
  }
};

// Raw inner text of the first <name>...</name>, or undefined. The name never comes from input.
const inner = (block: string, name: string): string | undefined =>
  new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block)?.[1];

// Atom <link href="..."/>: the alternate link, or one without rel.
const atomHref = (block: string): string | undefined => {
  for (const [, attrs = ''] of block.matchAll(/<link\s([^>]*)>/gi)) {
    const get = (name: string) => {
      const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attrs);
      return m ? (m[1] ?? m[2] ?? '') : undefined;
    };
    const rel = get('rel');
    const href = get('href');
    if (href && (rel === undefined || rel.toLowerCase() === 'alternate')) return decodeEntities(href);
  }
  return undefined;
};

const parseItem = (block: string): FeedItem | null => {
  const title = cleanText(inner(block, 'title') ?? '', TITLE_MAX);
  const linkText = cleanText(inner(block, 'link') ?? '', 2048);
  const guid = cleanText(inner(block, 'guid') ?? '', 2048);
  const url = webLink(linkText || atomHref(block) || (/^https?:\/\//i.test(guid) ? guid : undefined));
  const date = inner(block, 'pubDate') ?? inner(block, 'published') ?? inner(block, 'updated') ?? inner(block, 'dc:date');
  const publishedAt = date === undefined ? null : toIso(cleanText(date, 100));
  if (!title || !url || !publishedAt) return null;
  const body = inner(block, 'description') ?? inner(block, 'summary') ?? inner(block, 'content:encoded') ?? inner(block, 'content') ?? '';
  return { title, url, publishedAt, summary: cleanText(body, SUMMARY_MAX) };
};

// Items without a title, a http(s) link or a valid date are dropped; at most MAX_ITEMS come back.
export const parseFeed = (xml: string): FeedItem[] => {
  const found = blocks(xml, 'item');
  const raw = found.length > 0 ? found : blocks(xml, 'entry');
  const items: FeedItem[] = [];
  for (const block of raw) {
    const item = parseItem(block);
    if (item) items.push(item);
    if (items.length >= MAX_ITEMS) break;
  }
  return items;
};

// Fetches one feed. The URL must already be https (see httpsUrl); failures throw ProviderError. Unless `filter` is off (feeds the owner picked
// on purpose, like an X bridge), items that fail the relevance rules are dropped here; every card that stays gets its one category.
export const fetchFeedCards = async (url: string, sourceId: DigestSourceId, source: string, kind: DigestSourceKind = 'news', filter = true): Promise<DigestCard[]> => {
  const xml = await fetchBounded(url, { headers: { 'User-Agent': 'FinancialHub/1.0 (news digest)', Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8' } });
  if (!/<(rss|feed|rdf:rdf)\b/i.test(xml)) throw new ProviderError('not a feed');
  return parseFeed(xml)
    .filter((i) => !filter || isRelevant(i, kind))
    .map((i) => ({ ...i, id: cardId(sourceId, i.url), sourceId, source, category: categorize(i, sourceId) }));
};

// One named feed. A missing or non-https URL means "not configured" (skipped), so nothing is fetched.
export const feedProvider = (id: DigestSourceId, name: string, rawUrl: string | undefined, kind: DigestSourceKind = 'news'): NewsDigestProvider => {
  const url = httpsUrl(rawUrl);
  return { id, name, kind, configured: url !== null, fetchCards: () => (url ? fetchFeedCards(url, id, name, kind) : Promise.resolve([])) };
};
