// Supported display currencies, conversion with any-base rates, and money / percent formatting. Pure.
// To add a currency: add one entry here and allow it in the user_settings check constraint and the /api/fx server.
// Order matters: the pager shows them five at a time (CURRENCY_PAGE_SIZE), so each row of five below is one page.
export const CURRENCIES = [
  { code: 'EUR', symbol: '€', fractionDigits: 2 },
  { code: 'USD', symbol: '$', fractionDigits: 2 },
  { code: 'GBP', symbol: '£', fractionDigits: 2 },
  { code: 'JPY', symbol: '¥', fractionDigits: 0 },
  { code: 'KRW', symbol: '₩', fractionDigits: 0 },
  { code: 'CHF', symbol: 'Fr.', fractionDigits: 2 },
  { code: 'CAD', symbol: 'C$', fractionDigits: 2 },
  { code: 'AUD', symbol: 'A$', fractionDigits: 2 },
  { code: 'CNY', symbol: 'CN¥', fractionDigits: 2 },
  { code: 'INR', symbol: '₹', fractionDigits: 2 },
  { code: 'SEK', symbol: 'kr', fractionDigits: 2 },
  { code: 'NOK', symbol: 'kr', fractionDigits: 2 },
  { code: 'DKK', symbol: 'kr', fractionDigits: 2 },
  { code: 'SGD', symbol: 'S$', fractionDigits: 2 },
  { code: 'HKD', symbol: 'HK$', fractionDigits: 2 },
] as const;

export type CurrencyCode = (typeof CURRENCIES)[number]['code'];

// units of each currency per 1 of any common base
export type Rates = Partial<Record<string, number>>;

export const DEFAULT_CURRENCY: CurrencyCode = 'EUR';

export const CURRENCY_PAGE_SIZE = 5;

export const currencyPageCount = (): number => Math.ceil(CURRENCIES.length / CURRENCY_PAGE_SIZE);

// the page (0-based) that holds a currency; an unknown code lands on page 0
export const currencyPageOf = (code: string): number => Math.floor(Math.max(0, CURRENCIES.findIndex((c) => c.code === code)) / CURRENCY_PAGE_SIZE);

// pages move by whole pages and stop at both ends (no wrap), so the arrows can disable there
export const clampCurrencyPage = (page: number): number => Math.min(Math.max(0, Math.trunc(page) || 0), currencyPageCount() - 1);

export const isCurrencyCode = (value: unknown): value is CurrencyCode => CURRENCIES.some((c) => c.code === value);

// amount * rates[to] / rates[from]; null when a needed rate is missing or unusable (never guesses)
export const convert = (amount: number, from: string, to: string, rates: Rates): number | null => {
  if (from === to) return amount;
  const rateFrom = rates[from];
  const rateTo = rates[to];
  if (!rateFrom || !rateTo || !Number.isFinite(rateFrom) || !Number.isFinite(rateTo)) return null;
  return (amount * rateTo) / rateFrom;
};

export const formatMoney = (amount: number, currency: string, locale?: string): string => {
  const digits = CURRENCIES.find((c) => c.code === currency)?.fractionDigits ?? 2;
  return new Intl.NumberFormat(locale, { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
};

// n is already a percent (1.5 means 1.5%); explicit + for gains, no sign for zero
export const formatPct = (n: number, locale?: string): string =>
  `${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' }).format(n)}%`;
