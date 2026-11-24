// Pure maths for the portfolio line chart: value and invested (cost basis) per trading date, built from /api/history closes.
// Approximations (listed in `approximations` for the UI): closes only, today's FX rates for every past date, last close carried over gaps.
import type { HistoryPoint, HistoryRange, HistorySeries } from './apiTypes';
import { convert } from './currency';
import type { Rates } from './currency';
import type { Position } from './portfolio';

export type PortfolioPoint = { t: string; value: number; invested: number }; // t is YYYY-MM-DD, both money fields in the display currency

export type PortfolioSeries = {
  points: PortfolioPoint[]; // ascending by date, one point per date any used history has
  staleSymbols: string[]; // positions left out (no history, history in another currency, or no FX rate): never counted as zero
  firstDate: string | null; // t of the first point
  approximations: string[]; // plain-language caveats for the UI
};

export type PortfolioSeriesInput = {
  positions: Position[];
  histories: Record<string, HistorySeries>; // keyed by upper-case symbol
  rates: Rates; // units per 1 of any common base, as in lib/currency
  displayCurrency: string;
  range: HistoryRange;
};

const MONTHS: Record<HistoryRange, number> = { '1m': 1, '3m': 3, '6m': 6, '1y': 12, '5y': 60 };

const pad = (n: number) => String(n).padStart(2, '0');

// The calendar date `range` before `today` (both YYYY-MM-DD); a day past the end of the target month snaps to its last day.
export const rangeStart = (range: HistoryRange, today: string): string => {
  const [y, m, d] = today.split('-').map(Number);
  const months = y * 12 + (m - 1) - MONTHS[range];
  const year = Math.floor(months / 12);
  const month = months % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${pad(month + 1)}-${pad(Math.min(d, lastDay))}`;
};

// At most `max` points (raised to 2 so both ends survive), evenly spaced by index; the first and last are always kept.
export const downsample = <T,>(points: T[], max: number): T[] => {
  const keep = Math.max(2, Math.floor(max));
  if (points.length <= keep) return points;
  const step = (points.length - 1) / (keep - 1);
  return Array.from({ length: keep }, (_, i) => points[i === keep - 1 ? points.length - 1 : Math.round(i * step)]);
};

type Used = { start: string; quantity: number; fx: number; cost: number; closes: HistoryPoint[]; at: number; currency: string };

export const portfolioSeries = ({ positions, histories, rates, displayCurrency, range }: PortfolioSeriesInput): PortfolioSeries => {
  const staleSymbols: string[] = [];
  const used: Used[] = [];
  for (const p of positions) {
    const closes = histories[p.ticker.toUpperCase()]?.points ?? [];
    const fx = histories[p.ticker.toUpperCase()]?.currency === p.currency ? convert(1, p.currency, displayCurrency, rates) : null;
    if (closes.length === 0 || fx === null) {
      if (!staleSymbols.includes(p.ticker.toUpperCase())) staleSymbols.push(p.ticker.toUpperCase());
      continue;
    }
    // counted from the later of the buy date and its first close, so value and cost step up together (no dip before the first price)
    used.push({ start: p.buy_date > closes[0].t ? p.buy_date : closes[0].t, quantity: p.quantity, fx, cost: p.quantity * p.buy_price * fx, closes, at: -1, currency: p.currency });
  }
  if (used.length === 0) return { points: [], staleSymbols, firstDate: null, approximations: [] };

  const last = used.reduce((max, u) => (u.closes[u.closes.length - 1].t > max ? u.closes[u.closes.length - 1].t : max), '');
  const earliest = used.reduce((min, u) => (u.start < min ? u.start : min), used[0].start);
  const from = rangeStart(range, last) > earliest ? rangeStart(range, last) : earliest;
  const dates = [...new Set(used.flatMap((u) => u.closes.map((c) => c.t)))].filter((t) => t >= from).sort();

  let carried = false;
  const points = dates.map((t) => {
    let value = 0;
    let invested = 0;
    for (const u of used) {
      if (t < u.start) continue;
      while (u.at + 1 < u.closes.length && u.closes[u.at + 1].t <= t) u.at += 1;
      if (u.closes[u.at].t < t) carried = true;
      value += u.quantity * u.closes[u.at].c * u.fx;
      invested += u.cost;
    }
    return { t, value, invested };
  });

  const approximations = [range === '5y' ? 'Prices are weekly closes.' : 'Prices are daily closes.'];
  if (used.some((u) => u.currency !== displayCurrency)) approximations.push("Values and costs use today's exchange rates, not the rate on each past day.");
  if (carried) approximations.push('Days without a price (holidays, other exchanges) show the last known close.');
  return { points, staleSymbols, firstDate: points[0]?.t ?? null, approximations };
};
