// Compound projection maths and the tolerant input parser / range checks for the savings calculator.
import { describe, expect, it } from 'vitest';
import { parseNumber, project, validateInputs } from '../src/lib/compound';
import type { ProjectParams, RawInputs } from '../src/lib/compound';

const base: ProjectParams = { initial: 0, monthly: 0, years: 1, annualReturnPct: 0, frequency: 'monthly' };

describe('project', () => {
  it('grows a lump sum annually: 10000 at 5% for 10 years = 16288.95 (10000 * 1.05^10)', () => {
    const r = project({ ...base, initial: 10000, years: 10, annualReturnPct: 5, frequency: 'annually' });
    expect(r.finalValue).toBeCloseTo(16288.95, 2);
    expect(r.totalContributed).toBe(10000);
    expect(r.totalGrowth).toBeCloseTo(6288.95, 2);
  });
  it('monthly deposits at 12% nominal compounded monthly = 1% a month: 100 a month for 1 year = 1268.25', () => {
    // independent annuity formula: 100 * (1.01^12 - 1) / 0.01
    expect(project({ ...base, monthly: 100, annualReturnPct: 12 }).finalValue).toBeCloseTo(1268.25, 2);
  });
  it('quarterly compounding of a lump sum: 1000 at 8% for 1 year = 1000 * 1.02^4 = 1082.43', () => {
    expect(project({ ...base, initial: 1000, annualReturnPct: 8, frequency: 'quarterly' }).finalValue).toBeCloseTo(1082.43, 2);
  });
  it('deposits at the end of the month with annual compounding: 100 a month at 12% for 1 year = 1264.65', () => {
    // i = 1.12^(1/12) - 1, annuity 100 * 0.12 / i
    expect(project({ ...base, monthly: 100, annualReturnPct: 12, frequency: 'annually' }).finalValue).toBeCloseTo(1264.65, 2);
  });
  it('0% return is just the money put in', () => {
    const r = project({ initial: 500, monthly: 50, years: 7, annualReturnPct: 0, frequency: 'monthly' });
    expect(r.finalValue).toBeCloseTo(500 + 50 * 12 * 7, 8);
    expect(r.totalGrowth).toBeCloseTo(0, 8);
  });
  it('a negative rate shrinks the money: 10000 at -5% for 10 years annually = 5987.37', () => {
    const r = project({ ...base, initial: 10000, years: 10, annualReturnPct: -5, frequency: 'annually' });
    expect(r.finalValue).toBeCloseTo(5987.37, 2);
    expect(r.totalGrowth).toBeLessThan(0);
  });
  it('a more frequent compounding never pays less at a positive rate', () => {
    const run = (frequency: ProjectParams['frequency']) => project({ initial: 1000, monthly: 200, years: 20, annualReturnPct: 7, frequency }).finalValue;
    expect(run('monthly')).toBeGreaterThan(run('quarterly'));
    expect(run('quarterly')).toBeGreaterThan(run('annually'));
  });
  it('the default plan matches the closed form (1000 + 200 a month, 7% monthly, 20 years = 108224.07)', () => {
    expect(project({ initial: 1000, monthly: 200, years: 20, annualReturnPct: 7, frequency: 'monthly' }).finalValue).toBeCloseTo(108224.07, 2);
  });
  it('returns one row per year from 0 to years with cumulative principal and growth = balance - contributed', () => {
    const r = project({ initial: 1000, monthly: 100, years: 3, annualReturnPct: 5, frequency: 'monthly' });
    expect(r.years.map((y) => y.year)).toEqual([0, 1, 2, 3]);
    expect(r.years[0]).toEqual({ year: 0, contributed: 1000, balance: 1000, growth: 0 });
    expect(r.years[2].contributed).toBe(1000 + 100 * 24);
    for (const y of r.years) expect(y.growth).toBeCloseTo(y.balance - y.contributed, 8);
    expect(r.finalValue).toBe(r.years[3].balance);
  });
  it('stays finite at the largest allowed inputs', () => {
    const r = project({ initial: 1e9, monthly: 1e7, years: 60, annualReturnPct: 30, frequency: 'monthly' });
    expect(Number.isFinite(r.finalValue)).toBe(true);
  });
});

describe('parseNumber', () => {
  it.each([
    ['1 234,5', 1234.5],
    ['1,234.5', 1234.5],
    ['1.234,5', 1234.5],
    ['1,234,567', 1234567],
    ['1.234.567', 1234567],
    ['1,5', 1.5],
    ['1234.5', 1234.5],
    ['  42  ', 42],
    ['1 234', 1234],
    ['-5', -5],
    ['−5.5', -5.5],
    ['.5', 0.5],
  ])('reads %j as %d', (text, expected) => expect(parseNumber(text)).toBe(expected));
  it('passes finite numbers through', () => expect(parseNumber(7.25)).toBe(7.25));
  it.each(['', '  ', 'abc', '1e3', '1,2.3.4', '--1', '1-', '12abc', 'Infinity'])('rejects %j', (text) => expect(parseNumber(text)).toBeNaN());
  it('rejects NaN and infinite numbers', () => {
    expect(parseNumber(Number.NaN)).toBeNaN();
    expect(parseNumber(Infinity)).toBeNaN();
  });
});

describe('validateInputs', () => {
  const ok: RawInputs = { initial: '1 000', monthly: '200,5', years: '20', annualReturnPct: '7', frequency: 'monthly' };
  const errorsOf = (patch: Partial<RawInputs>) => {
    const r = validateInputs({ ...ok, ...patch });
    return r.ok ? {} : r.errors;
  };

  it('parses tolerant strings into numbers', () => {
    expect(validateInputs(ok)).toEqual({ ok: true, value: { initial: 1000, monthly: 200.5, years: 20, annualReturnPct: 7, frequency: 'monthly' } });
  });
  it('accepts the range limits', () => {
    expect(validateInputs({ initial: 0, monthly: 0, years: 1, annualReturnPct: -20, frequency: 'annually' }).ok).toBe(true);
    expect(validateInputs({ initial: 1e9, monthly: 1e7, years: 60, annualReturnPct: 30, frequency: 'quarterly' }).ok).toBe(true);
  });
  it('rejects values outside the ranges, one error per field', () => {
    expect(errorsOf({ initial: -1 })).toHaveProperty('initial');
    expect(errorsOf({ initial: 1e9 + 1 })).toHaveProperty('initial');
    expect(errorsOf({ monthly: -0.01 })).toHaveProperty('monthly');
    expect(errorsOf({ monthly: 1e7 + 1 })).toHaveProperty('monthly');
    expect(errorsOf({ years: 0 })).toHaveProperty('years');
    expect(errorsOf({ years: 61 })).toHaveProperty('years');
    expect(errorsOf({ years: '2,5' })).toHaveProperty('years');
    expect(errorsOf({ annualReturnPct: -20.1 })).toHaveProperty('annualReturnPct');
    expect(errorsOf({ annualReturnPct: 30.1 })).toHaveProperty('annualReturnPct');
    expect(Object.keys(errorsOf({ initial: 'x', monthly: '', years: 'y', annualReturnPct: 'z' })).sort()).toEqual(['annualReturnPct', 'initial', 'monthly', 'years']);
  });
  it('rejects NaN and a frequency that is not one of the three', () => {
    expect(errorsOf({ initial: Number.NaN })).toHaveProperty('initial');
    expect(errorsOf({ frequency: 'weekly' as RawInputs['frequency'] })).toHaveProperty('frequency');
    expect(errorsOf({ frequency: 'toString' as RawInputs['frequency'] })).toHaveProperty('frequency');
  });
});
