// Builds the recommendation list: Yahoo 1y chart per symbol, optional Finnhub beta and news (US, key set only).
import { ProviderError, fetchJson } from '../backoff';
import { finnhubProvider } from '../providers/finnhub';
import { HEADERS } from '../providers/yahoo';
import { num } from '../providers/util';
import { currencyOf } from '../symbols';
import type { Env, NewsItem } from '../types';
import { applyRules, volBand, type Volatility } from './rules';
import { annualisedVolPct, range52, rangePositionOf } from './stats';
import { UNIVERSE, type UniverseItem } from './universe';

export type Rec = {
  symbol: string;
  name: string;
  kind: 'ETF' | 'Stock';
  region: 'US' | 'EU';
  price: number | null;
  currency: string;
  beta: number | null;
  volatility: Volatility | null;
  annualisedVolPct: number | null;
  week52Low: number | null;
  week52High: number | null;
  rangePosition: number | null;
  rationale: string;
  rules: string[];
  news: Omit<NewsItem, 'summary'>[];
};

export type Recommendations = { items: Rec[]; asOf: string; disclaimer: 'Informational only. Not financial advice.' };

// Cloudflare free plan: 50 subrequests per invocation. Each fetch may retry once (backoff.ts), so worst case is
// 2 x (one chart per symbol + one metric + one news call per US symbol). 12 symbols, 5 US: 2 x (12 + 10) = 44.
// The Finnhub extras are skipped when that worst case would reach the limit.
const SUBREQUEST_LIMIT = 50;
const CONCURRENCY = 4;
const NEWS_DAYS = 7;
const NEWS_MAX = 2;

export const extrasFit = (universe: UniverseItem[]): boolean =>
  2 * (universe.length + 2 * universe.filter((u) => u.region === 'US').length) < SUBREQUEST_LIMIT;

type Chart = { price: number | null; high: number | null; low: number | null; closes: number[] };

export const parseChart = (body: unknown): Chart => {
  const result = (body as { chart?: { result?: { meta?: Record<string, unknown>; indicators?: { quote?: { close?: unknown }[] } }[] | null } })?.chart?.result?.[0];
  const raw = result?.indicators?.quote?.[0]?.close;
  if (!result || !Array.isArray(raw)) throw new ProviderError('no data');
  const closes = raw.flatMap((c) => {
    const n = num(c);
    return n !== null && n > 0 ? [n] : [];
  });
  if (closes.length === 0) throw new ProviderError('no data');
  const meta = result.meta ?? {};
  return { price: num(meta.regularMarketPrice) ?? closes[closes.length - 1], high: num(meta.fiftyTwoWeekHigh), low: num(meta.fiftyTwoWeekLow), closes };
};

const dayString = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const buildRec = async (item: UniverseItem, env: Env, withExtras: boolean, now = Date.now()): Promise<Rec> => {
  const chart = parseChart(await fetchJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(item.symbol)}?interval=1d&range=1y`, { headers: HEADERS }));
  const { high, low } = range52(chart.high, chart.low, chart.closes);
  const vol = annualisedVolPct(chart.closes);
  const rangePosition = rangePositionOf(chart.price, high, low);
  let beta: number | null = null;
  let news: Rec['news'] = [];
  if (withExtras && item.region === 'US' && env.FINNHUB_API_KEY) {
    const finnhub = finnhubProvider(env);
    const since = now - NEWS_DAYS * 86_400_000;
    const [metric, items] = await Promise.allSettled([
      finnhub.getBasicFinancials?.(item.symbol),
      finnhub.getCompanyNews?.(item.symbol, dayString(since), dayString(now)),
    ]);
    if (metric.status === 'fulfilled') beta = metric.value?.beta ?? null;
    if (items.status === 'fulfilled') {
      news = (items.value ?? [])
        .filter((n) => Date.parse(n.datetime) >= since)
        .sort((a, b) => Date.parse(b.datetime) - Date.parse(a.datetime))
        .slice(0, NEWS_MAX)
        .map(({ headline, url, source, datetime }) => ({ headline, url, source, datetime }));
    }
  }
  return {
    symbol: item.symbol,
    name: item.name,
    kind: item.kind,
    region: item.region,
    price: chart.price,
    currency: currencyOf(item.region),
    beta,
    volatility: volBand(vol),
    annualisedVolPct: vol,
    week52Low: low,
    week52High: high,
    rangePosition,
    ...applyRules({ kind: item.kind, annualisedVolPct: vol, rangePosition, beta }),
    news,
  };
};

// Per-symbol failures are skipped; throws only when nothing at all came back.
export const buildRecommendations = async (env: Env, universe: UniverseItem[] = UNIVERSE): Promise<Recommendations> => {
  const withExtras = extrasFit(universe);
  const items: Rec[] = [];
  for (let i = 0; i < universe.length; i += CONCURRENCY) {
    const settled = await Promise.allSettled(universe.slice(i, i + CONCURRENCY).map((u) => buildRec(u, env, withExtras)));
    for (const r of settled) if (r.status === 'fulfilled') items.push(r.value);
  }
  if (items.length === 0) throw new ProviderError('no data');
  return { items, asOf: new Date().toISOString(), disclaimer: 'Informational only. Not financial advice.' };
};
