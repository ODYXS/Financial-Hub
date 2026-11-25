// Pure helpers for the Earnings list: which rows are on screen (pages of 25 in the long "All upcoming" list, everything in "My tickers")
// and which tickers need a company name for them. Nothing here touches the DOM or the network.
import type { EarningsEvent } from '../../lib/apiTypes';
import { groupByDate } from './newsletterMath';
import type { EarningsScope } from './useEarnings';

export const PAGE_SIZE = 25; // one /api/names call per page, and /api/names takes at most 25 symbols

// Rows in the order the page lists them (by day, then ticker). `pages` is how many pages were revealed; "mine" is short and shows all.
export const visibleEvents = (events: EarningsEvent[], scope: EarningsScope, pages: number): { shown: EarningsEvent[]; hidden: number } => {
  const ordered = groupByDate(events).flatMap((g) => g.events);
  const shown = scope === 'mine' ? ordered : ordered.slice(0, Math.max(1, pages) * PAGE_SIZE);
  return { shown, hidden: ordered.length - shown.length };
};

// each ticker once, in row order: these are the names to ask for
export const rowSymbols = (shown: EarningsEvent[]): string[] => [...new Set(shown.map((e) => e.symbol))];
