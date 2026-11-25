// The two plain sentences under the PEA results: when the first share is bought, and whether the deposit ceiling stopped the contributions.
// Pure so they can be tested; money is formatted by the caller (fmt) so the page's EUR formatter is used.
import { yearMonth } from '../../lib/pea';
import type { PeaProjection } from '../../lib/pea';

type Fmt = (amount: number) => string;

// whole euros without the cents, cents only when there are some ("200 EUR a month", not "200,00 EUR")
export const eur: Fmt = (n) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);

export const firstBuyLine = (r: Pick<PeaProjection, 'firstBuyMonth'>, monthly: number, label: string, fmt: Fmt): string => {
  const lead = monthly > 0 ? `With ${fmt(monthly)} a month` : 'With this lump sum';
  if (r.firstBuyMonth === null) return `${lead}, your cash never reaches the price of one share of ${label}. Nothing is invested and it all stays as cash.`;
  if (r.firstBuyMonth === 0) return `Your lump sum buys your first share of ${label} straight away.`;
  const ym = yearMonth(r.firstBuyMonth);
  return `${lead}, your first share of ${label} is bought in month ${r.firstBuyMonth}${r.firstBuyMonth > 12 ? ` (year ${ym.year}, month ${ym.month})` : ''}.`;
};

export const ceilingLine = (r: Pick<PeaProjection, 'ceilingMonth' | 'initialCapped'>, ceiling: number, fmt: Fmt): string => {
  if (r.ceilingMonth === null) return '';
  if (r.initialCapped) return `Your lump sum is above the ${fmt(ceiling)} PEA ceiling, so ${fmt(ceiling)} is used and no contribution is added.`;
  if (r.ceilingMonth === 0) return `Your lump sum reaches the ${fmt(ceiling)} PEA ceiling, so no contribution is added.`;
  const ym = yearMonth(r.ceilingMonth);
  return `Deposits reach the ${fmt(ceiling)} PEA ceiling in year ${ym.year}, month ${ym.month}. Contributions stop there.`;
};
