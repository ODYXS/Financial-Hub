-- Widens the display-currency choice from 5 to 15 codes (keep in sync with CURRENCIES in src/lib/currency.ts and FX_CURRENCIES in functions/_lib/currencies.ts).
-- 0001 left the check unnamed, so Postgres named it user_settings_currency_check. Existing rows stay valid: the new list contains the old one.
alter table user_settings drop constraint if exists user_settings_currency_check;
alter table user_settings add constraint user_settings_currency_check
  check (currency in ('EUR','USD','GBP','JPY','KRW','CHF','CAD','AUD','CNY','INR','SEK','NOK','DKK','SGD','HKD'));
