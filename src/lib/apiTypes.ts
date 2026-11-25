// Client copies of the /api/quotes and /api/fx response shapes (server contract). Keep in sync with functions/.
import type { CurrencyCode } from './currency';

export type Quote = {
  symbol: string;
  price: number;
  change: number;
  changePct: number;
  currency: string;
  asOf: string; // ISO timestamp
  source: string;
};

export type QuoteError = { symbol: string; reason: string };

export type QuotesResponse = { quotes: Quote[]; errors: QuoteError[] };

// rates are units of that currency per 1 base
export type FxRates = { base: string; rates: Record<CurrencyCode, number>; asOf: string; source: string };

// /api/recommendations: a rule-based screen of a curated list. Descriptive facts only, never advice.
export type Volatility = 'low' | 'moderate' | 'high';

export type RecommendationNews = { headline: string; url: string; source: string; datetime: string }; // datetime is ISO

export type Recommendation = {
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
  rangePosition: number | null; // 0 = at the 52-week low, 1 = at the high
  rationale: string;
  rules: string[];
  news: RecommendationNews[];
};

export type RecommendationsResponse = { items: Recommendation[]; asOf: string; disclaimer: string };

// /api/digest: headline cards from the configured sources. A source that is not configured comes back as 'skipped'.
export type DigestSourceId = string;
export type DigestSourceKind = 'institution' | 'news';
export type DigestCategory = 'Markets' | 'Economy' | 'Central banks' | 'Companies' | 'Regulation';

export type DigestCard = {
  id: string;
  sourceId: DigestSourceId;
  source: string; // display name
  category?: DigestCategory; // missing only in an answer cached before categories existed
  title: string;
  summary: string;
  url: string;
  publishedAt: string; // ISO
};

export type DigestSource = { id: string; name: string; kind: DigestSourceKind; status: 'ok' | 'skipped' | 'error'; count: number };

export type DigestResponse = { cards: DigestCard[]; sources: DigestSource[]; asOf: string };

// /api/earnings: US-centric calendar. 'unconfigured' means the server has no market-data key yet.
// date is YYYY-MM-DD. hour: bmo before market open, amc after close, dmh during market hours. EPS and revenue are adjusted (non-GAAP);
// the optional fields are absent when Finnhub has no value. Revenue unit is unverified (see README).
export type EarningsHour = 'bmo' | 'amc' | 'dmh';
export type EarningsEvent = {
  symbol: string;
  date: string;
  epsEstimate: number | null;
  hour?: EarningsHour;
  quarter?: number;
  year?: number;
  epsActual?: number;
  revenueEstimate?: number;
  revenueActual?: number;
};

export type EarningsResponse = { status: 'ok' | 'unconfigured'; events: EarningsEvent[]; from: string; to: string; asOf: string };

// /api/ask (POST): a plain-text AI answer. Errors come back as { error } with 400, 403, 429, 502 or 503.
export type AskProvider = 'gemini' | 'groq';

export type AskResponse = { answer: string; provider: AskProvider; disclaimer: string };

// /api/history: closes per symbol. t is the exchange's local date (YYYY-MM-DD), ascending; c is the close in `currency`.
// Daily bars for 1m to 1y, weekly for 5y. A symbol that failed is in `errors`, not in `series`.
export type HistoryRange = '1m' | '3m' | '6m' | '1y' | '5y';

export type HistoryPoint = { t: string; c: number };

export type HistorySeries = { symbol: string; currency: string; points: HistoryPoint[] };

export type HistoryError = { symbol: string; reason: string };

export type HistoryResponse = { series: HistorySeries[]; errors: HistoryError[]; range: HistoryRange; asOf: string };

// /api/search (ticker suggestions) and /api/names (company names). Only US and euro-area stocks and ETFs; Yahoo's relevance order.
export type SearchResult = { symbol: string; name: string; exchange: string; type: 'Equity' | 'ETF'; region: 'US' | 'EU' };

export type SearchResponse = { results: SearchResult[]; asOf: string };

// /api/profiles: for each US symbol the headquarters country (two letters) and the currency of the company's filings (three letters, e.g. USD, CNY).
export type ProfilesResponse = { status: 'ok' | 'unconfigured'; countries: Record<string, string>; currencies: Record<string, string>; errors: { symbol: string; reason: string }[]; asOf: string };

export type NamesResponse = { names: Record<string, string>; sectors: Record<string, string>; errors: { symbol: string; reason: string }[]; asOf: string };
