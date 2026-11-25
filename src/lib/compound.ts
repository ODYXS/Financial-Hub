// Compound-growth projection and input parsing for the savings calculator. Pure, no React, no network.
//
// Method: simulate month by month. The chosen compounding frequency has n periods a year (monthly 12, quarterly 4, annually 1) and the
// effective monthly rate is i = (1 + r / n)^(n / 12) - 1 with r = annualReturnPct / 100, so monthly compounding at 12% nominal is exactly
// 1% a month and a lower frequency gives a lower result. Each month: balance = balance * (1 + i) + monthly (deposit at the END of the month).
// Year 0 is the initial deposit. Values are returned unrounded; round only for display.
import type { Validation } from './portfolio';

export type Frequency = 'monthly' | 'quarterly' | 'annually';

export type ProjectParams = { initial: number; monthly: number; years: number; annualReturnPct: number; frequency: Frequency };

export type YearRow = { year: number; contributed: number; balance: number; growth: number };

export type Projection = { years: YearRow[]; finalValue: number; totalContributed: number; totalGrowth: number };

const PERIODS: Record<Frequency, number> = { monthly: 12, quarterly: 4, annually: 1 };

// 1 + i, the monthly growth factor; shared with the PEA simulation (lib/pea.ts) so both use the same rate maths
export const monthlyGrowthFactor = (annualReturnPct: number, frequency: Frequency): number => {
  const n = PERIODS[frequency];
  return (1 + annualReturnPct / 100 / n) ** (n / 12);
};

export const project = ({ initial, monthly, years, annualReturnPct, frequency }: ProjectParams): Projection => {
  const growthFactor = monthlyGrowthFactor(annualReturnPct, frequency);
  const rows: YearRow[] = [{ year: 0, contributed: initial, balance: initial, growth: 0 }];
  let balance = initial;
  for (let year = 1; year <= years; year++) {
    for (let month = 0; month < 12; month++) balance = balance * growthFactor + monthly;
    const contributed = initial + monthly * 12 * year;
    rows.push({ year, contributed, balance, growth: balance - contributed });
  }
  const last = rows[rows.length - 1];
  return { years: rows, finalValue: last.balance, totalContributed: last.contributed, totalGrowth: last.growth };
};

// Tolerant number parser: "1 234,5", "1,234.5", "1.234,5", "1234.5" and plain numbers. When both separators appear the last one is the
// decimal mark; a single separator is the decimal mark ("1,5" is 1.5); a repeated one is a thousands mark ("1,234,567"). NaN when unreadable.
export const parseNumber = (raw: string | number): number => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  let s = raw.replace(/[\s  ]/g, '').replace('−', '-');
  const count = (c: string) => s.split(c).length - 1;
  const decimal = s.includes('.') && s.includes(',') ? (s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',') : count(',') === 1 ? ',' : count('.') === 1 ? '.' : '';
  if (decimal && count(decimal) > 1) return NaN;
  s = decimal ? s.replace(decimal === '.' ? /,/g : /\./g, '').replace(',', '.') : s.replace(/[.,]/g, '');
  return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s) ? Number(s) : NaN;
};

export type RawInputs = { initial: string | number; monthly: string | number; years: string | number; annualReturnPct: string | number; frequency: Frequency };

const FREQUENCIES: readonly string[] = Object.keys(PERIODS);

const inRange = (value: number, min: number, max: number, whole = false) => Number.isFinite(value) && value >= min && value <= max && (!whole || Number.isInteger(value));

export const validateInputs = (raw: RawInputs): Validation<ProjectParams> => {
  const initial = parseNumber(raw.initial);
  const monthly = parseNumber(raw.monthly);
  const years = parseNumber(raw.years);
  const annualReturnPct = parseNumber(raw.annualReturnPct);
  const errors: Record<string, string> = {};
  if (!inRange(initial, 0, 1e9)) errors.initial = 'Enter an amount from 0 to 1,000,000,000.';
  if (!inRange(monthly, 0, 1e7)) errors.monthly = 'Enter an amount from 0 to 10,000,000.';
  if (!inRange(years, 1, 60, true)) errors.years = 'Enter a whole number of years from 1 to 60.';
  if (!inRange(annualReturnPct, -20, 30)) errors.annualReturnPct = 'Enter a rate from -20 to 30.';
  if (!FREQUENCIES.includes(raw.frequency)) errors.frequency = 'Choose monthly, quarterly or annually.';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { initial, monthly, years, annualReturnPct, frequency: raw.frequency } };
};
