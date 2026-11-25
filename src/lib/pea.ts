// PEA (French Plan d'Epargne en Actions) whole-share simulation for the savings calculator. Pure, no React, no network.
//
// Same conventions as lib/compound.ts: month by month, the monthly growth factor comes from the shared monthlyGrowthFactor, and each contribution
// lands at the END of its month. The share price starts at the chosen price (month 0) and grows with that same factor, so month m costs price * g^m.
// Month 0: the lump sum buys floor(lump / price) shares, the rest stays as cash. Every month: contribution into cash, then buy floor(cash / price)
// shares at that month's price. PEA cash earns nothing and cannot go negative. Final value = shares * final price + cash.
// With `fractions` on, every euro is invested (cash is always 0) and the result equals the plain compound formula.
// Deposits (lump sum + contributions) stop at PEA_CEILING (the classic PEA ceiling, 150,000 EUR); the month it is reached is reported.
// Taxes and fees are not modelled. Values are returned unrounded.
import { monthlyGrowthFactor, parseNumber } from './compound';
import type { ProjectParams, Projection, YearRow } from './compound';

export const PEA_CEILING = 150000;

export type PeaParams = ProjectParams & { price: number; fractions: boolean };

export type PeaRow = YearRow & { shares: number; cash: number };

export type PeaProjection = Omit<Projection, 'years'> & {
  years: PeaRow[];
  shares: number; // held at the end
  cash: number; // not invested at the end
  finalPrice: number;
  firstBuyMonth: number | null; // 0 = the lump sum buys at the start; null = nothing is ever bought
  ceilingMonth: number | null; // month the deposit ceiling is reached (0 = by the lump sum); null = not reached in the horizon
  initialCapped: boolean; // the lump sum alone was above the ceiling and was cut
};

const EPS = 1e-9; // keeps floor(0.3 / 0.1) at 3 instead of 2.9999999999999996
const positive = (x: number) => (Number.isFinite(x) && x > 0 ? x : 0); // NaN, Infinity and negatives count as 0

export const simulatePea = (p: PeaParams): PeaProjection => {
  const [lump, monthly, price] = [positive(p.initial), positive(p.monthly), positive(p.price)];
  const months = 12 * Math.trunc(Math.min(positive(p.years), 1000));
  const g = monthlyGrowthFactor(Number.isFinite(p.annualReturnPct) ? p.annualReturnPct : 0, p.frequency);
  const initial = Math.min(lump, PEA_CEILING);
  let [deposited, shares, cash] = [initial, 0, initial];
  let firstBuyMonth: number | null = null;
  let ceilingMonth: number | null = deposited >= PEA_CEILING ? 0 : null;

  const buy = (month: number, px: number) => {
    if (!price) return; // no usable price: the money just waits as cash
    const n = p.fractions ? cash / px : Math.floor(cash / px + EPS);
    if (n <= 0) return;
    shares += n;
    cash = p.fractions ? 0 : Math.max(0, cash - n * px);
    firstBuyMonth ??= month;
  };
  const rows: PeaRow[] = [];
  const snapshot = (year: number, px: number) => {
    const balance = shares * px + cash;
    rows.push({ year, contributed: deposited, balance, growth: balance - deposited, shares, cash });
  };

  buy(0, price);
  snapshot(0, price);
  for (let m = 1; m <= months; m++) {
    const px = price * g ** m;
    const room = PEA_CEILING - deposited;
    const add = Math.min(monthly, room);
    if (add > 0) {
      deposited = add === room ? PEA_CEILING : deposited + add; // exact at the ceiling, no float drift
      cash += add;
    }
    if (ceilingMonth === null && deposited >= PEA_CEILING) ceilingMonth = m;
    buy(m, px);
    if (m % 12 === 0) snapshot(m / 12, px);
  }

  const last = rows[rows.length - 1];
  return {
    years: rows,
    finalValue: last.balance,
    totalContributed: last.contributed,
    totalGrowth: last.growth,
    shares,
    cash,
    finalPrice: price * g ** months,
    firstBuyMonth,
    ceilingMonth,
    initialCapped: lump > PEA_CEILING,
  };
};

// "year 12, month 5" for month 137 (month 1 is year 1, month 1); for months 1 and up
export const yearMonth = (month: number): { year: number; month: number } => ({ year: Math.ceil(month / 12), month: ((month - 1) % 12) + 1 });

export const PRICE_MAX = 1e7;

// a typed share price: above 0 and at most PRICE_MAX, else NaN
export const parsePrice = (raw: string | number): number => {
  const price = parseNumber(raw);
  return price > 0 && price <= PRICE_MAX ? price : NaN;
};
