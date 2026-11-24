// Currency conversion with any-base rates, and money / percent formatting.
import { describe, expect, it } from 'vitest';
import { FX_CURRENCIES } from '../functions/_lib/currencies';
import { CURRENCIES, CURRENCY_PAGE_SIZE, clampCurrencyPage, convert, currencyPageCount, currencyPageOf, formatMoney, formatPct, isCurrencyCode } from '../src/lib/currency';

const eurRates = { EUR: 1, USD: 1.1, GBP: 0.85, JPY: 160, KRW: 1500 };

describe('convert', () => {
  it('converts from the base and into the base', () => {
    expect(convert(100, 'EUR', 'USD', eurRates)).toBeCloseTo(110);
    expect(convert(110, 'USD', 'EUR', eurRates)).toBeCloseTo(100);
  });
  it('converts between two non-base currencies (cross rate)', () => {
    expect(convert(110, 'USD', 'JPY', eurRates)).toBeCloseTo(16000);
  });
  it('works with rates quoted against another base', () => {
    expect(convert(100, 'USD', 'EUR', { USD: 1, EUR: 0.9 })).toBeCloseTo(90);
  });
  it('returns the amount untouched for the same currency, even without rates', () => {
    expect(convert(42, 'USD', 'USD', {})).toBe(42);
  });
  it('returns null when a rate is missing or unusable', () => {
    expect(convert(1, 'EUR', 'USD', {})).toBeNull();
    expect(convert(1, 'EUR', 'USD', { EUR: 1 })).toBeNull();
    expect(convert(1, 'EUR', 'USD', { EUR: 0, USD: 1 })).toBeNull();
    expect(convert(1, 'EUR', 'USD', { EUR: 1, USD: Number.NaN })).toBeNull();
  });
});

describe('formatMoney', () => {
  it('uses 2 decimals for EUR and 0 for JPY and KRW', () => {
    expect(formatMoney(1234.5, 'EUR', 'en-US')).toBe('€1,234.50');
    expect(formatMoney(1234.5, 'USD', 'en-US')).toBe('$1,234.50');
    expect(formatMoney(1234.5, 'JPY', 'en-US')).toBe('¥1,235');
    expect(formatMoney(1234.5, 'KRW', 'en-US')).toBe('₩1,235');
  });
  it('uses 2 decimals for the new currencies and 0 only for JPY and KRW', () => {
    expect(formatMoney(5, 'CHF', 'en-US')).toContain('5.00');
    expect(formatMoney(5, 'HKD', 'en-US')).toContain('5.00');
    expect(CURRENCIES.filter((c) => c.fractionDigits === 0).map((c) => c.code)).toEqual(['JPY', 'KRW']);
    for (const c of CURRENCIES) expect(formatMoney(1234.5, c.code, 'en-US')).toMatch(c.fractionDigits === 0 ? /1,235$/ : /1,234\.50$/);
  });
  it('formats a code outside the list with 2 decimals', () => {
    expect(formatMoney(5, 'XXX', 'en-US')).toContain('5.00');
  });
});

describe('formatPct', () => {
  it('always shows the sign except for zero', () => {
    expect(formatPct(1.5, 'en-US')).toBe('+1.50%');
    expect(formatPct(-1.5, 'en-US')).toBe('-1.50%');
    expect(formatPct(0, 'en-US')).toBe('0.00%');
  });
});

describe('CURRENCIES', () => {
  it('lists the fifteen supported codes in pages of five and guards them', () => {
    expect(CURRENCIES.map((c) => c.code)).toEqual(['EUR', 'USD', 'GBP', 'JPY', 'KRW', 'CHF', 'CAD', 'AUD', 'CNY', 'INR', 'SEK', 'NOK', 'DKK', 'SGD', 'HKD']);
    expect(isCurrencyCode('GBP')).toBe(true);
    expect(isCurrencyCode('HKD')).toBe(true);
    expect(isCurrencyCode('RUB')).toBe(false);
    expect(isCurrencyCode(undefined)).toBe(false);
  });
  it('matches the list the /api/fx server allows', () => {
    expect(FX_CURRENCIES).toEqual(CURRENCIES.map((c) => c.code));
  });
});

describe('currency paging', () => {
  it('has three pages of five', () => {
    expect(CURRENCY_PAGE_SIZE).toBe(5);
    expect(currencyPageCount()).toBe(3);
  });
  it('finds the page of a currency, page 0 for an unknown code', () => {
    expect(['EUR', 'KRW', 'CHF', 'INR', 'SEK', 'HKD'].map(currencyPageOf)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(currencyPageOf('ZZZ')).toBe(0);
  });
  it('clamps a page to the ends and ignores junk', () => {
    expect([-3, 0, 1, 2, 3, 99].map(clampCurrencyPage)).toEqual([0, 0, 1, 2, 2, 2]);
    expect(clampCurrencyPage(Number.NaN)).toBe(0);
  });
});
