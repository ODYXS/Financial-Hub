// PEA whole-share simulation (lib/pea.ts), the fund list helpers and the two result sentences. Hand-computed expectations, plus a check that
// the fractions-on result equals the plain compound formula of lib/compound.ts.
import { describe, expect, it } from 'vitest';
import type { Quote } from '../src/lib/apiTypes';
import { project } from '../src/lib/compound';
import type { Frequency } from '../src/lib/compound';
import { parsePrice, PEA_CEILING, PRICE_MAX, simulatePea, yearMonth } from '../src/lib/pea';
import type { PeaParams } from '../src/lib/pea';
import { groupByTier, PEA_FUNDS, PEA_SYMBOLS, priceFunds, tierOf } from '../src/features/savings/peaFunds';
import { ceilingLine, firstBuyLine } from '../src/features/savings/peaText';

const base: PeaParams = { initial: 0, monthly: 0, years: 1, annualReturnPct: 0, frequency: 'monthly', price: 100, fractions: false };
const sim = (over: Partial<PeaParams>) => simulatePea({ ...base, ...over });

describe('whole shares', () => {
  it('initial lump sum buys floor(initial / price) shares at month 0 and the rest stays cash', () => {
    const r = sim({ initial: 250 });
    expect([r.shares, r.cash, r.firstBuyMonth]).toEqual([2, 50, 0]);
    expect(r.finalValue).toBe(250);
  });
  it('contributions carry over: 30 a month at price 100 buys in months 4, 7 and 10', () => {
    const r = sim({ monthly: 30 });
    expect(r.firstBuyMonth).toBe(4);
    expect(r.shares).toBe(3);
    expect(r.cash).toBeCloseTo(60, 9);
    expect(r.finalValue).toBeCloseTo(360, 9);
  });
  it('the initial remainder joins the contributions: 150 then 30 a month buys at months 2, 5, 9 and 12', () => {
    const r = sim({ initial: 150, monthly: 30 });
    expect(r.firstBuyMonth).toBe(0);
    expect(r.years[0].shares).toBe(1);
    expect(r.shares).toBe(5);
    expect(r.cash).toBeCloseTo(10, 9); // 510 put in, 500 in shares
  });
  it('contributions too small to ever buy: value is the cash, no shares, no first purchase', () => {
    const r = sim({ price: 1000, monthly: 10 });
    expect([r.shares, r.firstBuyMonth]).toEqual([0, null]);
    expect(r.cash).toBeCloseTo(120, 9);
    expect(r.finalValue).toBeCloseTo(120, 9);
  });
  it('a price that is 0 or NaN keeps everything as cash and does not throw', () => {
    for (const price of [0, NaN, -5, Infinity]) {
      const r = sim({ price, initial: 500, monthly: 50 });
      expect(r.shares).toBe(0);
      expect(r.finalValue).toBeCloseTo(500 + 600, 9);
    }
  });
  it('the share price grows with the monthly rate: 100 at 12% monthly buys one share worth 100 * 1.01^12', () => {
    const r = sim({ initial: 100, annualReturnPct: 12 });
    expect(r.finalPrice).toBeCloseTo(100 * 1.01 ** 12, 9);
    expect(r.finalValue).toBeCloseTo(112.6825, 3);
    expect(r.cash).toBe(0);
  });
  it('a share bought later costs more: 100 a month at 12% (price 100) buys at 100, 101, 102.01 ...', () => {
    const r = sim({ monthly: 100, annualReturnPct: 12 });
    // month 1: cash 100 is under the price 101, nothing; month 2: cash 200 buys one share at 102.01
    expect(r.firstBuyMonth).toBe(2);
  });
  it('floating point does not lose a share: 0.3 at price 0.1 buys 3', () => {
    const r = sim({ initial: 0.3, price: 0.1 });
    expect(r.shares).toBe(3);
    expect(r.cash).toBe(0);
  });
  it('cash is never negative and shares never shrink, whatever the inputs', () => {
    for (const price of [0.37, 5, 32.42, 665, 12345]) {
      for (const annualReturnPct of [-10, 0, 7, 25]) {
        const r = sim({ initial: 777, monthly: 123.45, years: 15, annualReturnPct, price });
        let prev = 0;
        for (const y of r.years) {
          expect(y.cash).toBeGreaterThanOrEqual(0);
          expect(y.shares).toBeGreaterThanOrEqual(prev);
          prev = y.shares;
        }
      }
    }
  });
  it('with a rising price whole shares never beat the ideal result (idle cash earns nothing)', () => {
    const whole = sim({ initial: 1000, monthly: 200, years: 20, annualReturnPct: 7, price: 665 });
    const ideal = sim({ initial: 1000, monthly: 200, years: 20, annualReturnPct: 7, price: 665, fractions: true });
    expect(whole.finalValue).toBeLessThanOrEqual(ideal.finalValue);
    expect(whole.finalValue).toBeGreaterThan(0.5 * ideal.finalValue);
  });
});

describe('year rows', () => {
  it('year 0 is the start, then one row a year with the total = shares * price + cash', () => {
    const r = sim({ initial: 1000, monthly: 200, years: 5, annualReturnPct: 7, price: 56 });
    expect(r.years.map((y) => y.year)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(r.years[0].contributed).toBe(1000);
    expect(r.years[3].contributed).toBe(1000 + 200 * 36);
    const last = r.years[5];
    expect(last.balance).toBeCloseTo(last.shares * r.finalPrice + last.cash, 6);
    expect(last.growth).toBeCloseTo(last.balance - last.contributed, 6);
    expect(r.finalValue).toBe(last.balance);
    expect(r.totalContributed).toBe(last.contributed);
    expect(r.totalGrowth).toBe(last.growth);
    expect([r.shares, r.cash]).toEqual([last.shares, last.cash]);
  });
});

describe('fractions on equals the ideal compound result', () => {
  const frequencies: Frequency[] = ['monthly', 'quarterly', 'annually'];
  for (const frequency of frequencies) {
    it(`${frequency}: same final value and same yearly rows as project()`, () => {
      const p = { initial: 1000, monthly: 200, years: 20, annualReturnPct: 7, frequency };
      const ideal = project(p);
      const r = simulatePea({ ...p, price: 665, fractions: true });
      expect(r.cash).toBe(0);
      expect(r.finalValue).toBeCloseTo(ideal.finalValue, 6);
      r.years.forEach((y, i) => expect(y.balance).toBeCloseTo(ideal.years[i].balance, 6));
    });
  }
  it('also at a negative rate, with a zero lump sum, and over 60 years (contributions stop at the ceiling, so compare month by month)', () => {
    const neg = { initial: 0, monthly: 100, years: 10, annualReturnPct: -5, frequency: 'annually' as const };
    expect(simulatePea({ ...neg, price: 50, fractions: true }).finalValue).toBeCloseTo(project(neg).finalValue, 6);
    const small = { initial: 100, monthly: 10, years: 60, annualReturnPct: 7, frequency: 'monthly' as const }; // 100 + 7200 < ceiling
    expect(simulatePea({ ...small, price: 3, fractions: true }).finalValue).toBeCloseTo(project(small).finalValue, 4);
  });
  it('the fractions result does not depend on the share price', () => {
    const p = { ...base, initial: 5000, monthly: 300, years: 10, annualReturnPct: 6, fractions: true };
    expect(sim({ ...p, price: 2 }).finalValue).toBeCloseTo(sim({ ...p, price: 9000 }).finalValue, 6);
  });
  it('buys at month 0 and month 1: a first purchase in month 1 with 200 a month and a price under 200', () => {
    expect(sim({ monthly: 200, price: 32, fractions: true }).firstBuyMonth).toBe(1);
  });
});

describe('deposit ceiling', () => {
  it('exposes 150,000 EUR', () => expect(PEA_CEILING).toBe(150000));
  it('contributions stop at the ceiling and the month is reported: 10000 + 1000 a month hits it in month 140 (year 12, month 8)', () => {
    const r = sim({ initial: 10000, monthly: 1000, years: 20, price: 10 });
    expect(r.ceilingMonth).toBe(140);
    expect(yearMonth(140)).toEqual({ year: 12, month: 8 });
    expect(r.totalContributed).toBe(PEA_CEILING);
    expect(r.years[11].contributed).toBe(10000 + 1000 * 132);
    expect(r.years[12].contributed).toBe(PEA_CEILING);
    expect(r.years[20].contributed).toBe(PEA_CEILING);
    expect(r.finalValue).toBeCloseTo(PEA_CEILING, 6); // 0% return
  });
  it('the last contribution is cut to what fits: 700 a month reaches 150000 in month 215 with a part of 200', () => {
    const r = sim({ monthly: 700, years: 20, price: 1 });
    expect(r.ceilingMonth).toBe(215);
    expect(r.totalContributed).toBe(PEA_CEILING);
    expect(r.finalValue).toBeCloseTo(PEA_CEILING, 6);
  });
  it('a lump sum above the ceiling is cut, flagged, and no contribution follows', () => {
    const r = sim({ initial: 200000, monthly: 500, years: 3, price: 50 });
    expect([r.initialCapped, r.ceilingMonth, r.totalContributed]).toEqual([true, 0, PEA_CEILING]);
    expect(r.finalValue).toBeCloseTo(PEA_CEILING, 6);
  });
  it('a lump sum of exactly 150000 is not flagged as capped but stops the contributions', () => {
    const r = sim({ initial: PEA_CEILING, monthly: 500 });
    expect([r.initialCapped, r.ceilingMonth, r.totalContributed]).toEqual([false, 0, PEA_CEILING]);
  });
  it('not reached within the horizon: ceilingMonth is null', () => {
    const r = sim({ initial: 1000, monthly: 100, years: 5 });
    expect([r.ceilingMonth, r.initialCapped]).toEqual([null, false]);
  });
  it('a 60-year plan of 5000 a month stays at the ceiling with finite values', () => {
    const r = sim({ initial: 0, monthly: 5000, years: 60, annualReturnPct: 7, price: 665 });
    expect(r.totalContributed).toBe(PEA_CEILING);
    expect(Number.isFinite(r.finalValue)).toBe(true);
    expect(r.finalValue).toBeGreaterThan(PEA_CEILING);
  });
});

describe('guards', () => {
  it('NaN, negative and infinite inputs never produce NaN or throw', () => {
    const bad = [NaN, -1, Infinity, -Infinity];
    for (const v of bad) {
      for (const key of ['initial', 'monthly', 'years', 'price', 'annualReturnPct'] as const) {
        const r = sim({ [key]: v, initial: key === 'initial' ? v : 100, monthly: key === 'monthly' ? v : 10 });
        for (const n of [r.finalValue, r.totalContributed, r.totalGrowth, r.shares, r.cash]) expect(Number.isFinite(n)).toBe(true);
      }
    }
  });
  it('zero years is just the start row', () => {
    const r = sim({ initial: 250, years: 0 });
    expect(r.years).toHaveLength(1);
    expect(r.finalValue).toBe(250);
  });
  it('no money at all is a flat zero', () => {
    const r = sim({});
    expect([r.finalValue, r.shares, r.cash, r.firstBuyMonth]).toEqual([0, 0, 0, null]);
  });
});

describe('parsePrice and yearMonth', () => {
  it('accepts a price from above 0 to the maximum, with either decimal mark', () => {
    expect(parsePrice('32,42')).toBe(32.42);
    expect(parsePrice('1 234.5')).toBe(1234.5);
    expect(parsePrice(PRICE_MAX)).toBe(PRICE_MAX);
  });
  it('rejects 0, negatives, too large and unreadable values with NaN', () => {
    for (const v of ['0', '-3', '', 'abc', PRICE_MAX + 1, NaN]) expect(parsePrice(v)).toBeNaN();
  });
  it('yearMonth: month 1 is year 1 month 1, month 12 is year 1 month 12, month 13 is year 2 month 1', () => {
    expect(yearMonth(1)).toEqual({ year: 1, month: 1 });
    expect(yearMonth(12)).toEqual({ year: 1, month: 12 });
    expect(yearMonth(13)).toEqual({ year: 2, month: 1 });
  });
});

const quote = (symbol: string, price: number, currency = 'EUR'): Quote => ({ symbol, price, change: 0, changePct: 0, currency, asOf: '2026-11-25T16:00:00.000Z', source: 'yahoo' });

describe('fund list', () => {
  it('has the seven funds, unique .PA symbols, no invented TER for the unverified unknowns', () => {
    expect(PEA_SYMBOLS).toHaveLength(7);
    expect(new Set(PEA_SYMBOLS).size).toBe(7);
    expect(PEA_SYMBOLS.every((s) => s.endsWith('.PA'))).toBe(true);
    expect(PEA_FUNDS.find((f) => f.symbol === 'PAEEM.PA')?.ter).toBeNull();
    expect(PEA_FUNDS.find((f) => f.symbol === 'PE500.PA')?.verified).toBe(false);
  });
  it('tier boundaries: under 50 low, 50 to 200 mid, over 200 high', () => {
    expect([49.99, 50, 200, 200.01].map(tierOf)).toEqual(['low', 'mid', 'mid', 'high']);
  });
  it('without quotes every fund keeps its reference price and is not live', () => {
    const funds = priceFunds(null);
    expect(funds.every((f) => !f.live && f.price === f.refPrice && f.asOf === null)).toBe(true);
  });
  it('a live EUR quote wins, a non-EUR or invalid quote is ignored', () => {
    const funds = priceFunds([quote('ESE.PA', 33.1), quote('CW8.PA', 700, 'USD'), quote('CAC.PA', NaN), quote('PSP5.PA', 0)]);
    const get = (s: string) => funds.find((f) => f.symbol === s)!;
    expect([get('ESE.PA').price, get('ESE.PA').live, get('ESE.PA').asOf]).toEqual([33.1, true, '2026-11-25T16:00:00.000Z']);
    expect(get('CW8.PA').live).toBe(false);
    expect(get('CAC.PA').price).toBe(81);
    expect(get('PSP5.PA').live).toBe(false);
  });
  it('the group follows the live price and each group is sorted by price', () => {
    const groups = groupByTier(priceFunds([quote('PSP5.PA', 45), quote('CW8.PA', 150)]));
    const low = groups.find((g) => g.tier === 'low')!.funds.map((f) => f.symbol);
    expect(low).toEqual(['PAEEM.PA', 'ESE.PA', 'PSP5.PA']);
    expect(groups.find((g) => g.tier === 'high')).toBeUndefined();
    expect(groups.map((g) => g.tier)).toEqual(['low', 'mid']);
  });
});

describe('result sentences', () => {
  const fmt = (n: number) => `${n} EUR`;
  it('first purchase in month 4', () => {
    expect(firstBuyLine({ firstBuyMonth: 4 }, 200, 'CW8', fmt)).toBe('With 200 EUR a month, your first share of CW8 is bought in month 4.');
  });
  it('a later month also names year and month', () => {
    expect(firstBuyLine({ firstBuyMonth: 14 }, 50, 'CW8', fmt)).toContain('month 14 (year 2, month 2)');
  });
  it('bought at once, and never bought', () => {
    expect(firstBuyLine({ firstBuyMonth: 0 }, 200, 'ESE', fmt)).toContain('straight away');
    expect(firstBuyLine({ firstBuyMonth: null }, 10, 'CW8', fmt)).toContain('stays as cash');
    expect(firstBuyLine({ firstBuyMonth: null }, 0, 'CW8', fmt)).toContain('this lump sum');
  });
  it('ceiling: silent when not reached, says year and month, says when the lump sum is cut', () => {
    expect(ceilingLine({ ceilingMonth: null, initialCapped: false }, 150000, fmt)).toBe('');
    expect(ceilingLine({ ceilingMonth: 140, initialCapped: false }, 150000, fmt)).toContain('year 12, month 8');
    expect(ceilingLine({ ceilingMonth: 0, initialCapped: true }, 150000, fmt)).toContain('above the 150000 EUR PEA ceiling');
    expect(ceilingLine({ ceilingMonth: 0, initialCapped: false }, 150000, fmt)).toContain('reaches');
  });
});
