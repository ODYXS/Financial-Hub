// Plain-English wording and filters for the recommendation cards. Pure functions, no jargon in the summary line.
// The thresholds match the server rules (functions/_lib/recommendations/rules.ts): range thirds at 1/3 and 2/3, beta at 0.8 and 1.2.
import type { Recommendation, Volatility } from '../../lib/apiTypes';
import type { RecRegion } from './useRecommendations';

export type RecTypeFilter = 'all' | 'ETF' | 'Stock';

const SWINGS: Record<Volatility, string> = { low: 'Low swings', moderate: 'Moderate swings', high: 'High swings' };
export const swingLabel = (vol: Volatility | null): string | null => (vol ? SWINGS[vol] : null);

const LEAD: Record<Volatility, string> = { low: 'Steady', moderate: '', high: 'Bumpy' };
const SWING_CLAUSE: Record<Volatility, string> = { low: 'swings little', moderate: 'swings a fair amount', high: 'swings a lot' };

export const rangeThird = (position: number | null): 'lower' | 'middle' | 'upper' | null =>
  position === null || !Number.isFinite(position) ? null : position < 1 / 3 ? 'lower' : position > 2 / 3 ? 'upper' : 'middle';

const RANGE_CLAUSE = { lower: 'near the bottom of its yearly range', middle: 'trades in the middle of its yearly range', upper: 'near the top of its yearly range' } as const;

// "Steady fund: swings little, trades in the middle of its yearly range". A missing figure leaves its clause out.
export const summaryLine = ({ kind, volatility, rangePosition }: Pick<Recommendation, 'kind' | 'volatility' | 'rangePosition'>): string => {
  const noun = kind === 'ETF' ? 'fund' : 'stock';
  const lead = volatility && LEAD[volatility] ? `${LEAD[volatility]} ${noun}` : noun[0].toUpperCase() + noun.slice(1);
  const third = rangeThird(rangePosition);
  const parts = [volatility ? SWING_CLAUSE[volatility] : null, third ? RANGE_CLAUSE[third] : null].filter((p): p is string => p !== null);
  return parts.length ? `${lead}: ${parts.join(', ')}` : `${lead}: not enough data yet`;
};

export const swingText = (pct: number | null): string | null => (pct === null || !Number.isFinite(pct) ? null : `Swings about ${Math.round(pct)}% a year`);

// the number stays out of the sentence so the card can show it muted in brackets
export const betaText = (beta: number | null): { text: string; value: string } | null => {
  if (beta === null || !Number.isFinite(beta)) return null;
  const text = beta < 0.8 ? 'Moves less than the market' : beta <= 1.2 ? 'Moves about as much as the market' : 'Moves more than the market';
  return { text, value: beta.toFixed(2) };
};

export const filterRecs = (items: readonly Recommendation[], region: RecRegion, type: RecTypeFilter): Recommendation[] =>
  items.filter((r) => (region === 'all' || r.region === region) && (type === 'all' || r.kind === type));

export const countLabel = (shown: number, total: number): string => `${shown} of ${total}`;
