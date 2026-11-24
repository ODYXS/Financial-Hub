// Pure "ways to reduce this risk" for the Risk check: for every factor on watch or alert, one idea card with the user's own number, generic
// categories to look into and, when the curated screen (/api/recommendations) is loaded, a few of its real items that match the need.
// Informational only: no buy or sell wording, a symbol the user already holds is never shown as an example, nothing is invented.
import type { Recommendation } from '../../lib/apiTypes';
import { REGION_LABEL } from './holdingsMath';
import type { Factor, FactorId, Kind } from './riskMath';

export type IdeaExample = { symbol: string; name: string; detail: string };
export type Idea = { factorId: FactorId; title: string; status: 'watch' | 'alert'; why: string; options: string[]; examples: IdeaExample[] };

export const MAX_EXAMPLES = 3;

const BROAD_FUNDS = 'Broad-market index funds that hold hundreds of companies';
const OPTIONS: Record<FactorId, string[]> = {
  concentration: ['More holdings across different companies', BROAD_FUNDS],
  diversification: ['More holdings across different companies and sectors', BROAD_FUNDS],
  region: ['Holdings in other regions or currencies', 'Funds that cover several regions'],
  currency: ['Holdings priced in your display currency', 'Funds that hedge currency exposure (check each fund document)'],
  volatility: ['Funds with lower historical volatility', 'More holdings, so one big move counts for less'],
  drawdown: ['Funds with smaller historical falls', 'More holdings across different companies and regions'],
};

const n = (f: Factor, key: string) => f.numbers[key] ?? 0;
const whole = (x: number) => `${Math.round(x)}%`;

const WHY: Record<FactorId, (f: Factor) => string> = {
  concentration: (f) => `${f.tag} is ${whole(n(f, 'top'))} of your portfolio value, so one holding drives much of your result.`,
  diversification: (f) => `You hold ${n(f, 'holdings')} ${n(f, 'holdings') === 1 ? 'position' : 'positions'}${f.numbers.fundSharePct === undefined ? '' : `, and ${whole(n(f, 'fundSharePct'))} of the value we can classify is in broad funds`}.`,
  region: (f) => `${whole(n(f, 'share'))} of your value sits in ${f.tag === 'US' ? 'the US' : f.tag === 'EU' ? REGION_LABEL.EU : 'one region'}, so one market drives much of your result.`,
  currency: (f) => `${whole(n(f, 'share'))} of your value is not in ${f.tag}, so exchange rates change what it is worth to you.`,
  volatility: (f) => `Your portfolio moved about ${whole(n(f, 'volatilityPct'))} a year over the range shown.`,
  drawdown: (f) => `Your portfolio fell ${whole(n(f, 'drawdownPct'))} from its peak at its worst point in the range shown.`,
};

const fromScreen = (r: Recommendation): IdeaExample => ({
  symbol: r.symbol,
  name: r.name,
  detail: [r.kind, r.region, r.annualisedVolPct === null ? null : `${r.annualisedVolPct.toFixed(1)}% annual volatility, 12 months`].filter(Boolean).join(' · '),
});

// the screen items that fit a factor's need, in screen order (volatility: lowest volatility first)
const matching = (f: Factor, items: Recommendation[]): Recommendation[] => {
  switch (f.id) {
    case 'concentration':
    case 'diversification':
      return items.filter((r) => r.kind === 'ETF');
    case 'region':
      return items.filter((r) => r.kind === 'ETF' && r.region !== f.tag);
    case 'currency':
      return items.filter((r) => r.currency.toUpperCase() === f.tag?.toUpperCase());
    case 'volatility':
    case 'drawdown':
      return items.filter((r) => r.annualisedVolPct !== null).sort((a, b) => (a.annualisedVolPct ?? 0) - (b.annualisedVolPct ?? 0));
  }
};

// held: the tickers the user owns (any case); screen: the items of /api/recommendations, or null while not loaded
export const ideasFor = (factors: Factor[], screen: Recommendation[] | null, held: string[]): Idea[] => {
  const owned = new Set(held.map((s) => s.toUpperCase()));
  return factors
    .flatMap((f) => (f.status === 'watch' || f.status === 'alert' ? [{ f, status: f.status }] : []))
    .sort((a, b) => Number(b.status === 'alert') - Number(a.status === 'alert')) // stable: the factor order is kept inside each status
    .map(({ f, status }) => ({
      factorId: f.id,
      title: f.title,
      status,
      why: WHY[f.id](f),
      options: OPTIONS[f.id],
      examples: screen ? matching(f, screen).filter((r) => !owned.has(r.symbol.toUpperCase())).slice(0, MAX_EXAMPLES).map(fromScreen) : [],
    }));
};

// curated list membership by upper-case symbol, for the diversification factor
export const kindsOf = (screen: Recommendation[] | null): Record<string, Kind> => Object.fromEntries((screen ?? []).map((r) => [r.symbol.toUpperCase(), r.kind]));
