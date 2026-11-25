// Pure helpers for the portfolio evolution card, the stats band sparkline and the watchlist sparklines: range options and the /api/history request,
// the points handed to the line chart, the headline at the active point, and the last-month trend. No DOM, no React.
import type { LinePoint } from '../../components/charts/LineChart';
import type { SparklineTone } from '../../components/charts/Sparkline';
import type { HistoryRange } from '../../lib/apiTypes';
import { downsample, rangeStart } from '../../lib/portfolioSeries';
import type { PortfolioPoint } from '../../lib/portfolioSeries';

export const RANGE_OPTIONS: { value: HistoryRange; label: string }[] = [
  { value: '1m', label: '1M' },
  { value: '3m', label: '3M' },
  { value: '6m', label: '6M' },
  { value: '1y', label: '1Y' },
  { value: '5y', label: '5Y' },
];
export const DEFAULT_RANGE: HistoryRange = '1y';
export const RANGE_NAME: Record<HistoryRange, string> = { '1m': 'one month', '3m': 'three months', '6m': 'six months', '1y': 'one year', '5y': 'five years' };

// the request for one chunk of symbols (callers chunk to 25 and de-duplicate first)
export const historyPath = (symbols: string[], range: HistoryRange): string => `/api/history?symbols=${encodeURIComponent(symbols.join(','))}&range=${range}`;

// the most points the chart draws: a year of daily bars or five years of weekly ones are thinned (first and last kept) so scrubbing and morphing stay smooth
export const MAX_POINTS = 120;
export const chartPoints = (points: PortfolioPoint[], max = MAX_POINTS): PortfolioPoint[] => downsample(points, max);

const day = (t: string, opts: Intl.DateTimeFormatOptions, locale?: string) => new Date(`${t}T00:00:00Z`).toLocaleDateString(locale, { ...opts, timeZone: 'UTC' });
export const fullDate = (t: string, locale?: string) => day(t, { day: 'numeric', month: 'short', year: 'numeric' }, locale);
const axisDate = (t: string, range: HistoryRange, locale?: string) => (range === '1y' || range === '5y' ? day(t, { month: 'short', year: '2-digit' }, locale) : day(t, { day: 'numeric', month: 'short' }, locale));

export const toLinePoints = (points: PortfolioPoint[], range: HistoryRange, locale?: string): LinePoint[] =>
  points.map((p) => ({ key: p.t, label: fullDate(p.t, locale), axisLabel: axisDate(p.t, range, locale), values: { value: p.value, invested: p.invested } }));

export type Headline = { t: string; value: number; invested: number; change: number; changePct: number | null; since: string };

// the value at the active point (the latest at rest) and its change since the first point of the range, EXCLUDING purchases made in between:
// change = growth of (value - invested); the percent is against the money at work (the value at the start plus what was bought since)
export const headlineAt = (points: PortfolioPoint[], active: number | null): Headline | null => {
  if (points.length === 0) return null;
  const at = points[Math.min(Math.max(active ?? points.length - 1, 0), points.length - 1)];
  const first = points[0];
  const change = at.value - at.invested - (first.value - first.invested);
  const base = first.value + (at.invested - first.invested);
  return { t: at.t, value: at.value, invested: at.invested, change, changePct: base > 0 ? (change / base) * 100 : null, since: first.t };
};

// the portfolio value over the calendar month before the latest point; null when fewer than two points fall in it
export const lastMonthValues = (points: PortfolioPoint[]): number[] | null => {
  if (points.length === 0) return null;
  const from = rangeStart('1m', points[points.length - 1].t);
  const values = points.filter((p) => p.t >= from).map((p) => p.value);
  return values.length >= 2 ? values : null;
};

// the colour of a line that sits next to a signed percent: the same sign as that percent, so the two never disagree (green up, red down, accent level)
export const changeTone = (changePct: number): SparklineTone => (changePct > 0 ? 'success' : changePct < 0 ? 'danger' : 'accent');

// success when the line ends above where it began, danger when below, accent when level
export const trendTone = (values: number[]): SparklineTone => {
  const delta = values[values.length - 1] - values[0];
  return delta > 0 ? 'success' : delta < 0 ? 'danger' : 'accent';
};
