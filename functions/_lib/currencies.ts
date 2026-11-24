// The currencies /api/fx serves, in page order (five per page in the UI). Keep in sync with CURRENCIES in src/lib/currency.ts
// and the user_settings check constraint; tests/functions-handlers.test.ts fails when the two lists drift.
export const FX_CURRENCIES = ['EUR', 'USD', 'GBP', 'JPY', 'KRW', 'CHF', 'CAD', 'AUD', 'CNY', 'INR', 'SEK', 'NOK', 'DKK', 'SGD', 'HKD'] as const;

export const isFxCurrency = (value: string): boolean => (FX_CURRENCIES as readonly string[]).includes(value);
