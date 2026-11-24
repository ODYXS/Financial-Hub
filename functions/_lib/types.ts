// Shared types for the server-side market layer. Providers hide behind these, so the UI never knows who answered.

export type Region = 'US' | 'EU';

export type Quote = {
  symbol: string;
  price: number;
  change: number;
  changePct: number;
  currency: string;
  asOf: string; // ISO
  source: string;
};

export type BasicFinancials = {
  beta: number | null;
  week52High: number | null;
  week52Low: number | null;
};

export type NewsItem = {
  headline: string;
  url: string;
  source: string;
  datetime: string; // ISO
  summary?: string;
};

export type EarningsEvent = {
  symbol: string;
  date: string;
  epsEstimate: number | null;
  hour?: string;
};

export type FxRates = {
  base: string;
  rates: Record<string, number>;
  asOf: string;
  source: string;
};

export type DigestSourceId = 'grok' | 'imf' | 'oecd' | 'x' | 'rss';

export type DigestCard = {
  id: string;
  sourceId: DigestSourceId;
  source: string; // display name, e.g. "IMF"
  title: string;
  summary: string;
  url: string;
  publishedAt: string; // ISO
};

export type Env = {
  FINNHUB_API_KEY?: string;
  TWELVE_DATA_API_KEY?: string;
  X_BEARER_TOKEN?: string;
  GROK_DIGEST_URL?: string;
  X_RSS_URLS?: string;
  X_CASHTAGS?: string;
  IMF_RSS_URL?: string;
  OECD_RSS_URL?: string;
  MARKET_CACHE?: KVNamespace;
};

// getQuotes returns only the symbols it answered; it throws when the whole call failed.
export type MarketDataProvider = {
  id: string;
  supports: (region: Region) => boolean;
  getQuotes: (symbols: string[]) => Promise<Quote[]>;
  getBasicFinancials?: (symbol: string) => Promise<BasicFinancials>;
  getCompanyNews?: (symbol: string, from: string, to: string) => Promise<NewsItem[]>;
  getEarnings?: (from: string, to: string, symbols?: string[]) => Promise<EarningsEvent[]>;
};

export type FxProvider = {
  id: string;
  getRates: (base: string, symbols: string[]) => Promise<FxRates>;
};

// configured=false means the operator did not set it up: reported as 'skipped', never fetched.
export type NewsDigestProvider = {
  id: DigestSourceId;
  name: string;
  configured: boolean;
  fetchCards: () => Promise<DigestCard[]>;
};

// Daily (or weekly, for 5y) closes of one symbol: t is the exchange's local date, ascending.
export type HistoryRange = '1m' | '3m' | '6m' | '1y' | '5y';
export type HistorySeries = { symbol: string; currency: string; points: { t: string; c: number }[] };
