# ODYXS

Market discovery, a personal dashboard (positions, watchlist, recommendations), savings tools and a newsletter of macro and market headlines. Informational only: nothing here is financial advice, and projections are illustrative.

Routes: `/` (Discover), `/dashboard` (needs sign-in), `/savings`, `/newsletter`, `/legal`.

## Contents

1. [Stack](#stack)
2. [Local setup and scripts](#local-setup-and-scripts)
3. [Environment variables](#environment-variables)
4. [Market data providers](#market-data-providers)
5. [Savings calculator and the PEA mode](#savings-calculator-and-the-pea-mode)
6. [Free-tier limits](#free-tier-limits)
7. [Caching](#caching)
8. [Newsletter data sources](#newsletter-data-sources)
9. [Grok brief](#grok-brief)
10. [Ask AI](#ask-ai)
11. [Risk check and the daily AI check](#risk-check-and-the-daily-ai-check)
12. [Deployment (Cloudflare Workers)](#deployment-cloudflare-workers)
13. [Supabase setup](#supabase-setup)
14. [Ongoing maintenance](#ongoing-maintenance)
15. [Known limitations](#known-limitations)
16. [Design kit](#design-kit)
17. [Brand and logo](#brand-and-logo)

## Stack

| Layer | Choice |
|---|---|
| Front end | React 18, React Router 7, Vite 8, TypeScript 7 |
| Back end | Cloudflare Worker (`functions/entry.ts`) routing `/api/*` to the handlers in `functions/api/`, static site served from `dist`, no server of our own |
| Auth and data | Supabase (Google sign-in, Postgres with row level security) |
| Cache | In-memory per isolate, plus optional Cloudflare KV (`MARKET_CACHE`) |
| Tests | Vitest, files in `tests/` |

## Local setup and scripts

```
npm install
cp .env.example .env     # fill in the values
npm run dev              # Vite on http://localhost:5173
```

The browser reads `VITE_*` from `.env`. The Worker reads secrets from `.dev.vars` (same `NAME=value` format, git-ignored). Copy the server-side lines there.

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server. Proxies `/api` to `http://localhost:8788` (`vite.config.ts`) |
| `npm run build` | Typecheck (`tsc -b`), then production build to `dist/` |
| `npm run typecheck` | `tsc -b` over the app and `functions/` |
| `npm test` | Vitest, single run |
| `npm run check` | Typecheck, test, build; prints `ALL GREEN` if all pass |

### Running the API locally

The API only exists once the Worker runs. In a second terminal:

```
npm run build
npx wrangler dev --port 8788
```

Then `npm run dev` in the first terminal and the Vite proxy forwards `/api/*` to it. Check with `http://localhost:8788/api/health` (answers `{"ok":true}`). Port 8788 serves the built `dist/`, so rebuild it if you browse that port directly. Restart wrangler if a change under `functions/` does not show.

Warning: two wrangler servers on the same port make requests hang instead of failing. If `/api` calls hang or return stale answers, look for a stale `workerd` process from an earlier run (Windows PowerShell):

```
Get-NetTCPConnection -LocalPort 8788 | Select-Object OwningProcess
Get-Process workerd | Select-Object Id, StartTime
Stop-Process -Name workerd -Force      # or: taskkill /F /IM workerd.exe
```

Then start wrangler once.

## Environment variables

All server variables are optional: a missing one skips that source, it never breaks the site. Never put a Supabase `service_role` key anywhere in this repo.

| Name | Required | Read in | When absent |
|---|---|---|---|
| `VITE_SUPABASE_URL` | yes, for sign-in | browser (build time) | Sign in button disabled; `/dashboard` says sign-in is not configured |
| `VITE_SUPABASE_ANON_KEY` | yes, for sign-in | browser (build time) | Same as above |
| `FINNHUB_API_KEY` | no | `providers/finnhub.ts`, `recommendations/screen.ts`, `api/earnings.ts` | US quotes use Yahoo only; no beta or news in recommendations; `/api/earnings` answers `status: "unconfigured"` |
| `TWELVE_DATA_API_KEY` | no | `providers/twelvedata.ts` | Twelve Data skipped; EU quotes use Yahoo, then Stooq |
| `X_BEARER_TOKEN` | no | `providers/xbridge.ts` | X API source `skipped` |
| `X_CASHTAGS` | no | `providers/xbridge.ts` | Built-in default list of cashtags (see `.env.example`) |
| `X_RSS_URLS` | no | `providers/xbridge.ts` | X bridge feeds `skipped` |
| `GROK_DIGEST_URL` | no | `providers/grok.ts` | Grok source `skipped` |
| `IMF_RSS_URL` | no | `digest.ts` | IMF `skipped` (no default feed exists) |
| `OECD_RSS_URL` | no | `digest.ts` | Default `https://oecdecoscope.blog/feed/` (the only default feed with an override; the others are changed in the table in `digest.ts`) |
| `GEMINI_API_KEY` | no, runtime secret | `providers/gemini.ts` | Gemini skipped; Ask AI uses Groq only. Without either key `/api/ask` answers 503 "AI answers are not set up yet." |
| `GROQ_API_KEY` | no, runtime secret | `providers/groq.ts` | Groq skipped; no fallback when Gemini fails (it walks a model list, see Ask AI) |
| `GEMINI_MODEL` | no | `providers/gemini.ts` | Default `gemini-3.5-flash-lite`. Must match `^[A-Za-z0-9._-]{1,64}$`, otherwise the default is used |
| `GROQ_MODEL` | no | `providers/groq.ts` | Optional, tried first. Same rule as `GEMINI_MODEL` plus `/` (for ids like `openai/gpt-oss-20b`); an invalid value is ignored. Then `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, `openai/gpt-oss-20b` |
| `SUPABASE_URL` | no, runtime variable | `_lib/riskAdvice.ts` | The same public project URL as `VITE_SUPABASE_URL`, read by the Worker for the daily AI risk check. Without it (or with an unusable value) `/api/risk-advice` answers 503 "Daily AI check is not set up yet." |
| `SUPABASE_ANON_KEY` | no, runtime variable | `_lib/riskAdvice.ts` | The same public anon or publishable key as `VITE_SUPABASE_ANON_KEY`. Never the service_role or a secret key (a key of another shape counts as not set). Same 503 without it |
| `MARKET_CACHE` | no | `_lib/cache.ts` | KV binding, not a variable; without it only the in-memory cache is used |

## Market data providers

`GET /api/quotes?symbols=AAPL,MC.PA` and `GET /api/fx?base=EUR` run in Pages Functions behind provider interfaces (`functions/_lib/types.ts`), so the browser never knows which provider answered. Symbols are Yahoo-style: no dot or a dash (`BRK-B`) is US, a euro-area suffix (`PA DE AS MI MC BR LS HE VI IR`) is EU, anything else is rejected with 400. Max 25 symbols per request. Currency comes from the region (USD or EUR). `/api/fx` serves 15 currencies (EUR USD GBP JPY KRW CHF CAD AUD CNY INR SEK NOK DKK SGD HKD), all from Frankfurter, and answers 502 rather than inventing a rate when one is missing. Other endpoints: `/api/history`, `/api/search`, `/api/names`, `/api/profiles`, `/api/recommendations`, `/api/digest`, `/api/earnings`, `/api/health`, all GET (and HEAD), and `POST /api/ask` (see Ask AI) and `POST /api/risk-advice` (see Risk check and the daily AI check). Any other method is 405 with an `Allow` header.

Fallback order (`functions/_lib/chain.ts`, `functions/api/fx.ts`):

| Feed | Order | Notes |
|---|---|---|
| US quotes | Finnhub, then Yahoo | Finnhub needs `FINNHUB_API_KEY`; skipped without it |
| EU quotes | Twelve Data, then Yahoo, then Stooq | Twelve Data needs `TWELVE_DATA_API_KEY`. Stooq is last because it currently answers server requests with a challenge page or 404, so putting it first only wastes a request |
| FX | Frankfurter only | ECB rates, keyless, no fallback; base and quotes limited to EUR USD GBP JPY KRW; 502 on failure |
| Recommendations | Yahoo 1y chart; Finnhub for beta and news (US, key set) | See Recommendations below |
| Earnings | Finnhub only | No fallback |
| Digest | All configured sources in parallel | See Newsletter data sources |

A provider only receives the symbols the previous one did not answer. On HTTP 429 or 5xx a provider call is retried once after 250-500 ms (4 s timeout per attempt), then the next provider is tried. Failed symbols come back in `errors` (partial success is normal); error text never contains keys, URLs or upstream bodies. Each client IP is limited to 60 requests per minute on every `/api` data endpoint, best effort (in memory, per isolate), answered with 429 and `Retry-After`.

Status of each provider (checked 2026-11-24):

| Provider | Verified live | Notes |
|---|---|---|
| Frankfurter | yes, curl | `https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD,GBP` |
| Yahoo chart | yes, curl | Unofficial and undocumented, may break or block at any time. Needs a User-Agent header (429 without) |
| Stooq | no | Server fetches get a JavaScript proof-of-work page (`/q/d/l/`) or 404 (`/q/l/`). Parser follows the documented daily CSV and fails safely. Suffix map unverified |
| Twelve Data | no, no key | Coded from its docs; exchange codes unverified |
| Finnhub | no, no key | Coded from its docs |

### Recommendations

`GET /api/recommendations?region=US|EU|all` (default `all`, anything else is 400) returns `{ items, asOf, disclaimer }`: a rule-based screen of a curated universe of 12 names (`functions/_lib/recommendations/universe.ts`: VOO, QQQ, VT, MSFT, AAPL, CW8.PA, EUNL.DE, VWCE.DE, ESE.PA, MC.PA, ASML.AS, SAP.DE). No model, no ranking: items keep the curated order, and a missing figure is `null` and its clause is left out. The response carries the disclaimer "Informational only. Not financial advice."

Data comes from the keyless Yahoo 1y daily chart (annualised volatility = stdev of daily log returns x sqrt(252) x 100; 52-week range from Yahoo, else min/max of the closes). Each rule adds an id to `rules` and a clause to `rationale` (`functions/_lib/recommendations/rules.ts`). The UI turns the ids into plain words in `src/features/dashboard/ruleLabel.ts` and keeps the raw id in the chip tooltip.

| Rule | Ids |
|---|---|
| Volatility: under 15 low, 15 to 25 moderate, over 25 high | `vol:low` `vol:moderate` `vol:high` |
| 52-week position: under 1/3 lower third, over 2/3 upper third, else middle | `range:lower-third` `range:middle` `range:upper-third` |
| Kind | `kind:broad-etf` `kind:single-stock` |
| Beta (only when known): under 0.8, 0.8 to 1.2, over 1.2 | `beta:low` `beta:market` `beta:high` |

On the page (`RecommendationsSection.tsx`, wording and filters in `recView.ts`, tests in `tests/rec-view.test.ts`) a card is short by default: ticker and company name, an ETF or Stock pill and a US or EU pill, the price, a small marker with the word Low, Moderate or High swings (neutral and accent tones, never the gain and loss colours), and one plain-English line such as "Steady fund: swings little, trades in the middle of its yearly range" (built from the kind, the volatility band and the range third; a missing figure drops its clause). The "Details" button (`aria-expanded`, several cards can be open) opens, in this order: the yearly price range bar with the low, the current price marker and the high; "Swings about X% a year"; when beta is known, "Moves less than / about as much as / more than the market" with the number in muted brackets; at most 3 rule chips (the tooltip keeps the raw id); at most 2 news links (https only). The server `rationale` is not shown: it only repeats those facts. There is one disclaimer line under the intro, none per card. Two filters, region (All, US, EU) and type (All types, ETFs, Stocks), work in the browser on one `region=all` fetch, keep the curated order and show the count ("9 of 12"); "Expand all" and "Collapse all" act on the cards shown.

When you add a rule id on the server, add its label in `ruleLabel.ts`; `tests/rule-label.test.ts` fails if a server id has no label.

`FINNHUB_API_KEY` adds beta and up to 2 news items from the last 7 days, US symbols only. Without it `beta` is `null` and `news` is `[]`. The extras are skipped if the worst case (retries included) would reach Cloudflare's 50-subrequest cap. If no symbol answers, the endpoint returns 502 with a fixed message.

### History

`GET /api/history?symbols=AAPL,MC.PA&range=1m|3m|6m|1y|5y` (default `1y`; a bad range or symbol, or more than 25 symbols, is 400) returns `{ series: [{ symbol, currency, points: [{ t, c }] }], errors: [{ symbol, reason }], range, asOf }`. `t` is the exchange's local date (`YYYY-MM-DD`, ascending), `c` the close rounded to 4 decimals, `currency` comes from the region rule (USD or EUR). Source: the keyless Yahoo chart endpoint (`interval=1d` with `range=1mo|3mo|6mo|1y`, `interval=1wk&range=5y`, via `getYahooHistory` in `providers/yahoo.ts`), one request per symbol. Null or NaN closes are dropped. A symbol that fails goes to `errors` (fixed reason such as `yahoo: HTTP 404`, never an upstream body or URL) and the rest still answer; 502 only when nothing came back. Each symbol+range is cached 6 h, and the per-IP rate limit is the same as the other endpoints.

On the client, `usePortfolioSeries(positions, range)` (`src/features/dashboard/data/usePortfolioHistory.ts`) fetches the history once per symbol set and range (no polling) and feeds `portfolioSeries` (`src/lib/portfolioSeries.ts`): `value` is quantity times the close of each date, `invested` is the cost basis stepping up on buy dates. It is an approximation and says so in `approximations`: daily closes only, today's exchange rates for every past date, and the last close carried over holidays. Positions without history or without an FX rate are listed in `staleSymbols`, not counted as zero.

### Search and names

`GET /api/search?q=nvidia` and `GET /api/names?symbols=AAPL,MC.PA` feed the ticker suggestions and the company names on the dashboard. Source for both: Yahoo's keyless search endpoint (`query2.finance.yahoo.com/v1/finance/search`, via `providers/yahooSearch.ts`, parser and filter in `functions/_lib/search.ts`, tests in `tests/functions-search.test.ts` with real answers saved in `tests/fixtures/yahoo-search-*.json`). **It is unofficial and undocumented: it can change shape, rate-limit or block at any time.** Both endpoints fail softly: the form shows "Search is not available right now. You can still type the ticker." and lists show the ticker without a name; nothing else breaks.

| Endpoint | Input | Answer |
|---|---|---|
| `/api/search` | `q`: trimmed, control characters stripped, 2 to 40 characters, else 400 `q must be 2 to 40 characters` | `{ results: [{ symbol, name, exchange, type: 'Equity' \| 'ETF', region: 'US' \| 'EU' }], asOf }`, at most 8, in Yahoo's relevance order. 502 `search unavailable` when Yahoo fails (never upstream text) |
| `/api/names` | `symbols`: same rules as `/api/quotes` (max 25, 400 on bad input) | `{ names: { SYMBOL: name }, sectors: { SYMBOL: sector }, errors: [{ symbol, reason }], asOf }`. One search per symbol, the result whose symbol equals the requested one. A symbol Yahoo does not know is absent. 502 `names unavailable` only when every lookup failed |

- Filter: only `EQUITY` and `ETF` rows whose symbol passes the app's ticker rule (`regionOf` in `functions/_lib/symbols.ts`: US = no dot, EU = the euro-area suffixes). Futures (`SNVDA=F`), indices, funds, other countries (`.TO`, `.SG`, `.L`, `.F`) and OTC listings (`LVMUY`) are dropped, so fewer than 8 rows can come back. `name` is `longname`, else `shortname` (Yahoo cuts that at 30 characters), at most 100 characters, control characters stripped. `tests/functions-search.test.ts` also compares the client rule in `src/lib/portfolio.ts` with the server rule on every two-letter suffix, so the two lists cannot drift apart silently.
- Caches: search answers 1 h per lowercase query, in memory only (each typed prefix is its own key and KV allows about 1000 writes a day); names 7 days per symbol (KV when bound). Failures and "no match" are never cached. The browser may keep a search answer 1 h and a complete names answer 1 day.
- Sectors (`/api/names`): `sectors` maps a symbol to a short English label: Yahoo's `sectorDisp`, else `sector` (for example `Technology`, `Consumer Defensive`), trimmed, control characters stripped, at most 40 characters; an ETF reads `ETF`. A symbol with no sector is absent from `sectors` (it can still have a name). Name and sector are cached together for 7 days under the key `name:v2:SYMBOL` (the older name-only `name:SYMBOL` entries are never read, so they cannot hide a sector and simply expire); failed and unmatched lookups are not cached. Fixtures: `tests/fixtures/yahoo-search-msft.json` and `yahoo-search-voo.json` (real answers).
- Limits: their own per-IP counter of 40 a minute, shared by the two endpoints and separate from the 60 a minute of the data endpoints, so typing cannot eat the quote budget. Over it: 429 with `Retry-After`. `/api/names` makes at most 25 searches per call (two requests each with the single retry), inside the 50-subrequest free-plan cap.

### Profiles (company country and filing currency)

`GET /api/profiles?symbols=AAPL,MSFT` returns `{ status, countries: { SYMBOL: "US" }, currencies: { SYMBOL: "USD" }, errors: [{ symbol, reason }], asOf }`: the country where each company is headquartered and the currency of its filings, for the Earnings tab. Source: Finnhub `GET /stock/profile2?symbol=` (Finnhub's swagger calls it "the free version of Company Profile"; the key goes in the `X-Finnhub-Token` header like every other Finnhub call). Code: `functions/api/profiles.ts`, lookup and cache in `functions/_lib/profiles.ts`, parsers `parseFinnhubCountry` and `parseFinnhubCurrency` in `providers/finnhub.ts`, tests `tests/functions-profiles.test.ts`.

- Input: `symbols`, same rules as `/api/names` (max 25, 400 on bad input). Euro-area symbols are skipped (no call, absent from the answer): the free plan covers US companies, so a call would only spend quota. One `profile2` call per US symbol, in parallel.
- Country: Finnhub says `country` is the headquarters country but does not state the format. It is an ISO 3166 two-letter code in practice; the parser accepts any string of exactly two letters (upper-cased) and ignores everything else. The browser shows the English name (`Intl.DisplayNames`, `countryName` in `earningsRows.ts`) and the raw code if the platform does not know it. No flag emoji: they do not render on Windows Chrome.
- Currency: Finnhub documents `currency` as "Currency used in company filings" without stating the format (live format not checked: no key was available). The parser accepts exactly three ASCII letters (trimmed, upper-cased) and ignores everything else (`usd` becomes `USD`, `US Dollar` and `USDT` are dropped). It is the currency the earnings revenue and EPS figures are assumed to be in. Absent = unknown.
- Cache: 30 days per symbol under `profile:v2:SYMBOL` (KV when bound), holding country and currency together as `{ country?, currency? }`. The key is versioned so the old country-only `profile:v1:SYMBOL` entries are never read (they expire by themselves). A lookup is a success, and cached, when it has at least one of the two; a symbol with neither and a failed lookup are never cached. The browser may keep a complete answer 1 day.
- Failures: a failed lookup (HTTP error, 429 after the single retry, bad JSON) goes to `errors` with a fixed reason such as `finnhub: HTTP 429` (never upstream text or the key) and the symbol is simply absent. 502 `profiles unavailable` only when every lookup failed. Without `FINNHUB_API_KEY`: 200 with `status: "unconfigured"` and no countries or currencies, like earnings.
- Limits: the free plan is about 60 Finnhub calls a minute, shared with quotes and earnings. So `/api/profiles` has its own per-IP counter of 10 a minute (a page of rows costs one call of at most 25 lookups), separate from the data and the search and names counters. At most 25 lookups with one retry each stay inside the 50-subrequest cap.
- Why not inside `/api/names`: names already spends up to 25 Yahoo requests per call (50 with retries), which is the whole Worker subrequest cap, and the two sources fail independently. The browser therefore asks for countries only after the names of the same page answered, in its own call of at most 25.

### Market check on entry

The add and edit position dialog and the watchlist form ask the market before they save (`src/features/dashboard/marketCheck.ts` for the rules, `data/useMarketCheck.ts` for the requests, tests in `tests/market-check.test.ts`).

| Check | Rule | Outcome |
|---|---|---|
| Ticker (positions and watchlist) | `GET /api/quotes?symbols=T`: a quote with a finite price | Found: continue. The API answered with no quote for it: blocked, field error "We could not find this ticker on the market. Check the symbol." The lookup itself failed (network, timeout of 8 s, 429, 5xx, 502): blocked, form message "Could not check the market right now. Try again in a moment.", nothing is saved |
| Preview under the ticker field | Same lookup, once the ticker is valid and has settled for 500 ms or the field loses focus | "Now 354.07 USD" or "Not found". Cached per ticker while the dialog is open, so saving does not repeat the call |
| Buy price (positions only) | `GET /api/history?symbols=T&range=...` with the smallest range (1m, 3m, 6m, 1y, 5y) that reaches 5 days past the buy date; the last close on or before the buy date is compared with the entered price | Soft warning only: "On 12 Mar 2024 AAPL closed at 171.48 USD. You entered 50.00 USD. Check the price and date." with Edit and Save anyway. Never blocks |

- Bands: more than 25 percent away from the close on daily ranges (1m to 1y), more than 40 percent on 5y, whose closes are weekly. Intraday prices, splits and dividend adjustments can legitimately differ, which is why it is a warning.
- Skipped without a word: a buy date older than the 5y range, a buy date before the first close (before the listing), any history failure.
- Editing a position runs the checks only when the ticker, buy price or buy date changed. The watchlist runs the ticker check only.
- Cost: one quote call per save (none when the preview already looked the ticker up) and at most one history call. Both go through the same per-IP rate limit and 6 h or short caches as the dashboard's own requests.
- This is a convenience for the person typing, not a security control. The database is written straight from the browser (Supabase with row level security), so anyone can bypass these checks; the only protection of the data is the row level security policies.

### Ticker suggestions and names (dashboard)

- The ticker field of the add / edit position dialog and of the watchlist form is a combobox (`TickerCombobox.tsx`, ARIA 1.2: `role=combobox`, `aria-expanded`, `aria-controls`, `aria-autocomplete=list`, `aria-activedescendant`, listbox of options). After 2 characters and a 250 ms pause it shows up to 8 suggestions ("NVDA  NVIDIA Corporation" over a muted "NASDAQ · Equity"). Typing "NVIDIA" finds NVDA, "NV" proposes NVDA, NVDL, NVO and the like.
- Keys (`comboKeys.ts`, a pure function with tests): ArrowDown / ArrowUp open and move (wrapping), Enter picks the highlighted row (with none highlighted it submits the form as before), Escape closes the list only and a second Escape closes the dialog, Tab closes the list and keeps the typed text. A click or tap picks. Picking fills the ticker in capitals; the preview line then reads "NVIDIA Corporation · Now 354.07 USD".
- States: "Searching", "No match. You can still type the exact ticker.", "Search is not available right now. You can still type the ticker.". Typing a full ticker by hand works exactly as before and the market check on save is unchanged. The panel flips above the field when there is no room below and stays inside the viewport at 360 px; the preview line waits while the panel is open.
- The field accepts up to 40 characters now (a company name); saving still requires a valid ticker, with the same messages as before.
- Names: the positions table and cards and the watchlist rows show the company name under the ticker, muted and cut with an ellipsis. `useNames` (`data/useNames.ts`) asks `/api/names` once per ticker per session, shares the answers between components and never blocks rendering; no name means the ticker alone. `useSymbolSearch` (`data/useSymbolSearch.ts`) debounces, cancels and ignores stale answers and keeps a 50-entry memory cache.

### Positions: lots folded by ticker (dashboard)

- Several lots of one ticker (same currency) fold into one line, in the order the ticker first appears. The grouping is pure (`src/features/dashboard/positionGroups.ts`, tests in `tests/position-groups.test.ts`); a ticker with one lot looks exactly as before.
- A group line shows the ticker with its market pill, a muted "3 lots" badge, the company name, the total quantity, the average buy price (marked "avg"), the one live price, the total value and the total gain in percent and money, with the usual arrows and signs. Groups of two or more lots start folded; the chevron button on the line (`aria-expanded`, `aria-controls`, "Show 3 lots of SPCX" / "Hide lots of SPCX") unfolds them. "Unfold all" / "Fold all" next to "Add position" appears only when a group has two or more lots. The folded state is kept in memory for the session only (nothing in localStorage or cookies); a lot added to a folded group keeps it folded.
- Unfolded, each lot is an indented line with its own quantity, buy price, buy date ("Bought 12 Mar 2025"), price, value, gain % and gain. **Edit and delete act on lots**, never on the group line. The group line has one "Add a lot" button that opens the Add position dialog with the ticker and market filled in and the keyboard on Quantity. After deleting a lot the keyboard goes to the next lot (or the previous one); a group left with one lot is a plain line again.
- How the numbers are made: the average buy price is the total cost divided by the total quantity, in the position's own currency (cost = quantity x buy price, summed). Value, gain and gain % are the sum of the lots, each valued by the same `valuePosition` the summary uses (display currency at today's rate); the group's gain % is the total gain over the total cost, not an average of the lot percentages. So a group always equals the sum of its lots and the summary tiles do not change. With no quote, no exchange rate or a quote in another currency, the group shows the same dash and note as a single line, never a zero.
- Phones (under 700 px) use the card list: the group card has the same buttons and the lots open as indented cards under it. The dev route `/dev/dashboard` has a "Several lots" scenario (development only, not in the production build).

## Savings calculator and the PEA mode

`/savings` projects regular saving month by month (`src/lib/compound.ts`, tests in `tests/savings-compound.test.ts`). The annual return is always the user's own assumption (7 by default, a neutral start, never a forecast), and the index or fund name is only a label.

**Account type.** A switch at the top of "Your plan" (a radio group with arrow keys): **Standard** (the plain compound formula, unchanged) or **PEA**. In PEA mode the currency is fixed to EUR for the whole page (`EuroOnly.tsx` overrides the display currency for the page; the saved currency choice is not touched, and the currency pager is replaced by a one-line reason), the "Index" select becomes a fund select, and the plain formula is replaced by a whole-share simulation. Choices live in memory only (no localStorage, no cookies).

**The model** (`src/lib/pea.ts`, tests in `tests/pea.test.ts`). Same conventions as Standard: month by month, the same monthly rate from the annual return and the compounding frequency, each contribution at the END of its month. The share price starts at the chosen price and grows with that same monthly rate. The lump sum buys `floor(lump / price)` shares at month 0 and the remainder stays as cash. Each month the contribution goes into cash, then `floor(cash / price)` shares are bought at that month's price and the remainder stays as cash, which earns nothing and never goes negative. Final value = shares x final price + cash. With the switch **My broker allows fractions** on, fractions are bought, cash is always zero and the result equals the Standard result (tested to 6 decimals for the three frequencies). Deposits (lump sum + contributions) stop at the 150,000 EUR ceiling; the page says from which year and month, and says when a lump sum above the ceiling was cut. If the contributions never add up to one share, the value is the cash and the page says so. Results show the three usual tiles, the chart and the table, plus "Shares held", "Cash not invested" and one plain sentence such as "With 200 EUR a month, your first share of CW8 is bought in month 4." The "?" next to the account type holds the PEA facts below in five short lines.

**Verified facts** (Service Public and BOFiP, checked 2026-11-25): classic PEA deposit ceiling 150,000 EUR; a withdrawal before the end of the 5th year closes the plan (legal exceptions exist) and the gains are taxed (12.8% flat tax or the income scale, plus social charges); after 5 years a partial withdrawal does not close the plan, the gains are free of income tax but social charges still apply; the cash account earns nothing and cannot be negative; a purchase is debited from the available cash.

**Not verified, so never stated as fact.** The 2026 social-charge rate on PEA gains (the page shows no rate and points to service-public.gouv.fr or the broker). Whether a given broker allows fractional shares (whole shares by default, the switch turns the rule off). Taxes and fund fees are not in the projection: the TER is shown for information and is NOT subtracted from the return.

**The asset list.** One file, `src/features/savings/peaFunds.ts`, holds `PEA_FUNDS`: symbol (Yahoo ticker), name, index, replication (`Swap`, `Physical` or `null`), TER in percent or `null`, a `verified` flag, and the reference price (`refPrice`, with its date in `REF_DATE`). To add or change a fund, edit that array only. Never invent a TER or ISIN: use `null`. `verified: true` is only for a fund whose profile page showed it as PEA-eligible (justETF, 2026-11-25); `false` means "PEA in its name: confirm with your broker". Seven funds today: CW8 (MSCI World, swap), PSP5, PE500, PUST, CAC, ESE and PAEEM. There is also a "Custom share price" choice for any price per share, to test a low, mid or high price.

**Live prices and the three price groups.** The first time PEA is selected the page makes ONE `GET /api/quotes?symbols=...` call for all the symbols (`usePeaPrices.ts`, shared for the session, a failure is forgotten so the next visit to PEA tries again). The list is grouped by the LIVE price: Low (under 50 EUR), Mid (50 to 200), High (over 200), so a fund moves group when its price does. The line under the select reads "Live price as of <time> (delayed)" or, when the call fails or a fund has no EUR quote, "Reference price from 25 Nov 2026, live price unavailable". This matters for a PEA because a share is bought whole: one share of an index fund can cost several hundred euros, while other funds on the same index cost far less.

**Known limits of this mode.** Yahoo prices are delayed and unofficial. PEA eligibility and TER can change, and the reference prices and the list age: check the broker. Fractions depend on the broker. No tax is computed. The price is assumed to grow smoothly at the assumed return; a real share moves up and down, which changes which month a share becomes affordable.

## Free-tier limits

Figures marked "documented" come from comments in this code or the provider docs when it was written and were not re-verified. Where unsure, check the provider's current terms.

| Service | Limit | Effect here |
|---|---|---|
| Finnhub free | About 60 calls/min (per the project brief); US coverage only on free tier | Each US quote is one call, and so is each profile lookup (country and currency, one call) of `/api/profiles` (up to 25 per request, cached 30 days per symbol, own limiter of 10 requests a minute per IP). The per-IP limiters do not cap Finnhub calls in total. Check the provider's current terms |
| Twelve Data free | 8 credits/min, 800/day. Its free (Basic) plan covers US stocks, forex and crypto only; Paris, Frankfurt and Amsterdam need a paid plan (checked on its pricing and exchanges pages, 2026-11-24) | On the free plan do NOT set `TWELVE_DATA_API_KEY`: every EU symbol would spend a call on a refused request before Yahoo answers. EU quotes come from Yahoo |
| Frankfurter | No key; limits not verified | Check the provider's current terms. FX is cached 6 h, so few calls |
| Yahoo chart | Unofficial, no published limits, may block or break | Check for 429s; it is the fallback and the recommendations source |
| Yahoo search | Unofficial, no published limits, may block or change shape | `/api/search` and `/api/names` only: a failure costs the suggestions and the names, nothing else. Own limiter, 40 a minute per IP |
| X API | Free tier does not include recent search (403) | The X API source shows `error`, nothing else breaks |
| Cloudflare Pages Functions, free plan | 50 subrequests per invocation; free-plan request and CPU limits apply (check current terms) | 25 symbols falling through several providers can hit 50. Recommendations budget their extras for it |
| Cloudflare KV, free tier | About 1000 writes a day (per `cache.ts`) | Only entries with TTL of 15 min or more go to KV |
| Supabase free tier | Check the provider's current terms (project pause on inactivity, size and request limits) | Auth, the three portfolio tables, the Grok briefs and one small row per daily AI check (`risk_ai_runs`) |
| Google Gemini API free tier | Not verified here; the model page lists `gemini-3.5-flash-lite` as free of charge. Check the current rate limits in AI Studio | At most two Gemini calls per Ask AI request (the second only after a 500 or 503), capped at 800 output tokens. Ask AI allows 5 requests a minute and 30 an hour per IP. Each daily AI risk check is one more Gemini call (same retry rule), at most one success per account per day, 5 a minute and 20 an hour per IP |
| Groq free tier | Not published on the model pages; check the limits page in the Groq console | Called only when Gemini fails, at most once per request, capped at 400 completion tokens |

## Caching

`functions/_lib/cache.ts`. An in-memory layer (500 entries per isolate) is always on. KV (`MARKET_CACHE`) is used only for TTLs of 15 min (900 s) or more, so quotes never touch it. A KV error never fails a request.

| Data | TTL | Notes |
|---|---|---|
| Quotes | 60 s | Memory only |
| FX | 6 h | |
| Earnings | 6 h | Raw calendar cached per (from, to) and filtered afterwards |
| Recommendations | 6 h | One entry for the whole universe; the region filter is applied after |
| History | 6 h | One entry per symbol and range (KV when bound) |
| Search | 1 h | One entry per lowercase query, memory only |
| Names | 7 days | One entry per symbol (KV when bound); a symbol Yahoo does not know is not cached |
| Profiles (country, filing currency) | 30 days | One entry per symbol, `profile:v2:SYMBOL` (KV when bound); a symbol with neither or a failed lookup is not cached |
| Digest | 30 min | Not cached when every source errored. The browser cache drops to 60 s when a source errored |
| News | 15 min | Defined in `TTL`, not used by any endpoint at the time of writing |
| Basic financials | 24 h | Defined in `TTL`, not used by any endpoint at the time of writing |

## Newsletter data sources

`GET /api/digest` returns `{ cards, sources, asOf }`: the sources below merged, duplicates by URL dropped, newest first. Each source reads its newest 25 items, the relevance rules below drop the off-topic ones, and what is left contributes at most 8 cards (its newest), so a fast news feed cannot push the institutions out, and the merged list holds at most 60 cards (about 35 KB of JSON). Every card carries one `category` (see below). `sources` lists every source as `{ id, name, kind, status, count }` (`count` is the cards kept, so a feed whose items were all filtered is `ok` with count 0): `kind` is `institution` or `news`, `status` is `ok`, `error` (a status only, never a reason or URL) or `skipped` (not configured), and the others still answer. Every feed is fetched in parallel, so one failing source never breaks the rest. The endpoint returns 502 only when no card came back and every configured source errored. Each source reads at most 25 items and 1 MB with a 5 s timeout, over https only: a redirect that ends on http is an error and URLs with credentials are rejected. All feed text is untrusted: tags are stripped and summaries cut to about 280 characters. The parser reads RSS 2.0, Atom and RSS 1.0 (RDF, as the BIS publishes). The default feeds and the optional Grok and X sources use at most 15 subrequests (8 feeds, Grok, up to 5 X feeds and the X API), far below the Workers cap of 50.

**The sources table.** The default keyless sources live in one small table, `FEED_SOURCES` in `functions/_lib/digest.ts`: one line each with `id`, `name`, `kind` and `url`. To remove a source, delete its line. To add one, add a line with a new `id` and an https RSS, Atom or RDF URL (check it with the curl command below first). Only OECD and IMF have an optional env override (`OECD_RSS_URL`, `IMF_RSS_URL`); do not add one per feed.

**The sources line.** Under the digest header the page shows "Sources" and one chip per source that is live (green dot, name and item count) or failing (warning dot, "temporarily unavailable"). Sources nobody configured (Grok, IMF and X until their variables are set) are not listed. Under it, category chips (All, then Markets, Economy, Central banks, Companies and Regulation, each with its count, only those that have cards) filter the list; they appear when at least two categories have cards. Each card shows its publisher as a badge, its category as a small label, and a "Read at ..." link. Ask AI receives up to eight headlines picked round-robin across sources (the newest of each source in turn), not eight from one feed.

**Relevance filter and categories.** Feeds carry noise (sport, celebrities, recipes, staff appointments), so each item is checked before it becomes a card. It is keyword matching on the title and summary: deterministic, free, no AI call, and it can misjudge a headline (a company story hidden behind a sports word is dropped, a vague one can slip through). The rules and every list live in two plain files, each constant commented at the top:

- `functions/_lib/relevance.ts`. News sources (BBC, CNBC): a score is built from `FINANCE_STRONG` (+2 per distinct word, e.g. stocks, inflation, tariffs, central bank), `FINANCE_ACRONYMS` (+2, case-sensitive so "Fed" and "SEC" count but "fed up" does not), `FINANCE_WEAK` (+1, everyday words such as bank, growth, jobs and big company names, so two of them equal one strong word) and `NOISE_TERMS` (-3 each: football, celebrity, recipe, weather warning, ...). A card stays when the score reaches `RELEVANCE_MIN` (2); raise it to be stricter, lower it to keep more. Words match whole, case-insensitive, and a trailing `*` accepts any ending (`invest*`).
- Official institutions (Fed, ECB, BoE, BIS, SEC, OECD) are kept by default, because policy, markets, statistics, regulation and speeches all matter. Only titles that match `INSTITUTION_DENY` are dropped: appointments and retirements, "statement on the passing of", job and procurement notices, museum, library and banknote-design items, student challenges, webinars and "to host" event notices, and minutes of technical committees (the FOMC, Monetary Policy Committee and discount rate minutes stay). Each pattern is a specific phrase, so one common word never drops an item. Grok and X cards are never filtered (curated or chosen by the owner); they are only categorised.
- `functions/_lib/categories.ts`. Each kept card gets exactly one category from `CATEGORIES`: Markets (stocks, indices, bonds, commodities, forex, ETFs, crypto, IPOs), Economy (inflation, GDP, jobs, trade, tariffs, growth, budgets, tax), Central banks (rates, monetary policy, Fed, ECB, BoE, BIS), Companies (earnings, deals, layoffs, firms) and Regulation (SEC, enforcement, rules, supervision, sanctions). Each category has a word list (`CATEGORY_TERMS`, plus case-sensitive `CATEGORY_ACRONYMS`); the one with the most distinct matches wins and a match in the title counts double. On a tie the source's usual subject wins (`SOURCE_HINT`: Fed, ECB, BoE and BIS to Central banks, SEC to Regulation, OECD to Economy, BBC and CNBC to Markets); a card that matches nothing gets the same hint, and an unknown source gets Markets.

To tune: edit a list or `RELEVANCE_MIN`, run `npm test` (`tests/functions-relevance.test.ts` pins the obvious cases on the saved real feeds), and to see the effect on live feeds read `/api/digest` (cached 30 min). The page only shows the categories the API sends, so adding a category means adding it to `CATEGORIES` in both `categories.ts` and `src/features/newsletter/newsletterMath.ts`, and to the `DigestCategory` type in both type files.

**Publishers' terms.** Headlines, short summaries and links belong to their publishers and are shown with a link back. Read each publisher's feed terms before relying on a feed: the BBC and CNBC feeds in particular are aimed at personal, non-commercial use, and the owner decides whether they stay. The Legal page says only that the text comes from public RSS feeds and belongs to the publishers, and lists each source; it makes no claim about any licence. Skipped on purpose because of stricter terms: FT, MarketWatch and the Guardian.

`GET /api/earnings?symbols=AAPL,MSFT&scope=mine|market&from=YYYY-MM-DD&to=YYYY-MM-DD` returns `{ status, events, from, to, asOf }` from Finnhub's earnings calendar (US-centric on the free tier). The default window is today to +14 days and a longer one is clamped to 31 days; bad dates or symbols are 400. `scope=mine` requires `symbols` (max 50); `market` (default) returns everything sorted by date, capped at 200. Without `FINNHUB_API_KEY` it answers 200 with `status: "unconfigured"` and no events.

**Event fields** (`parseEarningsRow` in `functions/_lib/providers/finnhub.ts`, shape in `functions/_lib/types.ts` and `src/lib/apiTypes.ts`). Per Finnhub's swagger, EPS and revenue here are non-GAAP: adjusted to leave out one-off items, so they can differ from the headline profit. Estimates come from sell-side and buy-side analysts. The raw calendar is cached under `earnings:v2:<from>:<to>` (the version changes whenever the stored shape does, so an old entry is never served in a new shape).

| Field | Meaning | When absent |
|---|---|---|
| `symbol`, `date` | Ticker and report day (YYYY-MM-DD) | Row dropped |
| `epsEstimate` | Analysts' expected earnings per share, adjusted | `null`: nobody covers the company (small caps) |
| `hour` | `bmo` before market opens, `amc` after market closes, `dmh` during market hours. Trimmed and lower-cased; anything else is dropped | Shown as "Time not given" |
| `quarter`, `year` | Fiscal quarter (1 to 4) and year. Shown as "Q3 2026" only when both exist | Not shown |
| `epsActual` | Reported EPS, only once the company has reported | Not shown |
| `revenueEstimate`, `revenueActual` | Revenue, including Finnhub's proprietary estimates | Not shown |

Every optional number is a finite number or missing, never `null` or `NaN`. The client cleans the answer again (`cleanEvents`).

**Assumptions to know.** (1) The revenue unit: Finnhub's spec does not state it, but live data confirms plain currency units (Deere's estimate of 10,677,445,374 is 10.7 billion). The app shortens it to B, M or K; the single constant `REVENUE_SCALE` in `src/features/newsletter/newsletterMath.ts` rescales it if that ever changes. (2) The amounts are in the **company's reporting currency, not always dollars**: calls use `international=false` (US listings), yet foreign companies that trade in the US appear, for example Kanzhun (BZ) and Didi (DIDIY), whose figures are almost certainly Chinese yuan. The currency of each company comes from `/api/profiles` (`currency` of Finnhub's `profile2`, "Currency used in company filings"). USD shows `$`; any other three-letter code shows the code and a thin space before the number (`CNY 2.5B`, `EUR 1.2B`, `-CNY 0.35` for a negative EPS); while the currency is not known (profile still loading, failed, or no key) the number shows with no symbol at all, and USD is never assumed. No conversion is done: the Beat / Missed gap compares estimate and actual in the same currency. If Finnhub's `currency` is the listing currency rather than the reporting one, or is missing for some companies, those rows show the wrong code or none (unverified live). (3) The Beat / Missed / In line badge compares actual with estimate: for EPS, a gap of 1 cent or less is "In line"; for revenue, within 0.5% of the estimate is "In line" (a choice of this app, not Finnhub's). Informational only, not financial advice.

**Earnings tab rows.** Rows sit under day headers ("Today · Wed 25 Nov", "Tomorrow · Thu 26 Nov", then "Sat 28 Nov", each with its number of reports), in date order. Inside a day the companies with an EPS estimate come first, then by ticker (not by company name: names load per page, and a sort that waited for them would shuffle rows as they arrive and make the pages depend on them). Each row shows the company name (bold) with the ticker beside it (muted), a sector pill from `/api/names` and a country pill from `/api/profiles` (the full English name, for example "United States", no flag; nothing when Finnhub has no country), then a labelled details list (`<dl>`), each item only when it has a value: Reports ("Before market opens", "After market closes", "During market hours" or "Time not given"), Quarter, EPS estimate (a negative one reads "-$0.35 loss expected", or "-CNY 0.35" for a company reporting in yuan; a missing one reads "No estimate"), EPS actual with a Beat by / Missed by / In line badge (colour, arrow and words), Revenue estimate and Revenue actual (compact, same badge). Every amount uses the company's filing currency as described under Assumptions (`$` for USD, the code for others, nothing while unknown). On phones each company is a card with a two-column label / value grid; from 720px it is a hairline row with the details in four aligned columns. A "?" next to the heading (the same `PopoverHelp` as Savings) explains EPS, estimates, adjusted numbers, before / after market, where the company is headquartered, the currency of the amounts ("Amounts are in the currency the company reports in (some foreign companies report in their own currency)."), "No estimate", Beat and Missed.

**Only companies with an estimate.** A switch under the controls, on by default, for "All upcoming" only. It leaves out the rows with no EPS estimate (most small caps) and says "N hidden without an estimate" so nothing disappears silently; turn it off to see them. "My tickers" always shows everything. It is not saved (no storage): it starts on at every visit, and changing it starts the list back at the first page. If every company in the window lacks an estimate, a line says so. Logic: `filterEstimate` in `earningsRows.ts`.

Names load lazily so the shared 40 a minute limit holds: "My tickers" is short (at most 40 tickers) and asks for all of them at once (two calls); the long "All upcoming" list (up to 200 rows) shows 25 rows and a "Show N more" button, and each revealed page asks for its own tickers (one call of at most 25), so a full read of the list costs at most 8 calls, only when the reader asks for them. Day headers are not rows: they do not count toward the 25, and a day split across two pages shows its full report count on both. While a name loads the row shows a calm placeholder bar next to the ticker (no motion under reduced motion). A ticker with no match, a failed lookup or a symbol the app cannot price (for example `BRK.B`, with a dot) shows the ticker alone, with no error text. The names store (`useCompanyInfo` in `src/features/dashboard/data/useNames.ts`) is shared with the dashboard: a ticker is asked once per session. Countries and filing currencies load together, after the names of the same page have answered (never in parallel), in calls of at most 25 to `/api/profiles`, once per ticker per session: a failed call is not retried until the page is reloaded, and a row without a country shows nothing (no placeholder, no error). Until its currency arrives a row shows bare numbers, then the code or `$` is added in place (the details are no-wrap and the columns are fixed, so the row keeps its height). A revealed page of 25 rows therefore costs one names call and then one profiles call. Countries and currencies need `FINNHUB_API_KEY` like the calendar itself. Page logic: `src/features/newsletter/earningsRows.ts` and `newsletterMath.ts`, styles `src/theme/earnings.css`, tests `tests/earnings-rows.test.ts`, `tests/newsletter-math.test.ts` and `tests/functions-earnings.test.ts` (fixture `tests/fixtures/finnhub-earnings-sample.json`, written by hand from the schema). A sector filter was left out on purpose: with pages, it would only filter the rows revealed so far.

| Source | Kind | URL (override variable) | Status (checked 2026-11-25) |
|---|---|---|---|
| Federal Reserve | institution | `https://www.federalreserve.gov/feeds/press_all.xml` | RSS 2.0 with a UTF-8 BOM, press releases. Verified with curl (200) |
| ECB | institution | `https://www.ecb.europa.eu/rss/press.xml` | RSS 2.0, press releases, speeches and interviews, no summaries. Verified with curl (200) |
| Bank of England | institution | `https://www.bankofengland.co.uk/rss/news` | RSS 2.0, news. Dates end in a bare `Z`, which the parser accepts. Verified with curl (200) |
| BIS | institution | `https://www.bis.org/doclist/all_pressrels.rss` | RSS 1.0 (RDF), media releases: `rdf:RDF` root, items are siblings of the channel and the date is `dc:date`. The existing parser reads it unchanged. Verified with curl (200) |
| SEC | institution | `https://www.sec.gov/news/pressreleases.rss` | RSS 2.0, press releases. Verified with curl (200) using the app's descriptive User-Agent |
| OECD | institution | `https://oecdecoscope.blog/feed/` (`OECD_RSS_URL`) | Valid RSS 2.0. This is the OECD Economics Department blog, not the oecd.org press-release feed: oecd.org answers every server request with a Cloudflare bot challenge (403) |
| IMF | institution | none (`IMF_RSS_URL`) | No working feed: imf.org answers 403 Access Denied to servers and its pages link no feed. Unconfigured, so it is not shown on the page. Set `IMF_RSS_URL` once a valid feed is known |
| BBC Business | news | `https://feeds.bbci.co.uk/news/business/rss.xml` | RSS 2.0. Verified with curl (200). Aimed at personal, non-commercial use: read the BBC's terms |
| CNBC | news | `https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664` | RSS 2.0, finance. Verified with curl (200). Aimed at personal, non-commercial use: read CNBC's terms |
| Grok News Advisor | news | none (`GROK_DIGEST_URL`) | Adapter only: the bot's real output was never seen. Tested with a hand-written fixture |
| X via RSS bridge | news | none (`X_RSS_URLS`) | Parsed like any feed. No bridge verified |
| X API | news | none (`X_BEARER_TOKEN`, optional `X_CASHTAGS`) | UNTESTED against the live API (no token). The Free tier does not include recent search (403): the source shows as `error`. The token only travels in the Authorization header |

Blocked for servers, do not use: imf.org (403), oecd.org (Cloudflare challenge), home.treasury.gov (404). The curl checks above ran from a normal machine, not from Cloudflare's network: some hosts may block Workers, which shows up as `error` in `sources`. Fixtures in `tests/fixtures` (`ecb-press.xml`, `boe-news.xml`, `bis-pressrels-rdf.xml`, `bbc-business.xml`, `cnbc-finance.xml`, `fed-press-all.xml`) are the first items of real responses.

Expected Grok JSON: a bare array or `{ "items": [...] }`, so reshape the bot output to this:

```json
{ "items": [
  { "title": "Fed holds rates steady", "summary": "One or two sentences.", "url": "https://example.com/story", "publishedAt": "2026-11-20T18:00:00Z" }
] }
```

Accepted field names: `title` or `headline` (required); `summary`, `text` or `body` (optional); `url` or `link` (required, http or https); `publishedAt`, `date` or `timestamp` (required: an ISO or RFC 2822 string, or unix time in seconds or milliseconds). Items missing a required field are skipped and the rest still show. Example: `tests/fixtures/grok-digest-handwritten.json`.

Checking a feed: open `/api/digest` and read `sources`. A source stuck on `error` means its URL changed or the host blocks servers. Re-check with `curl -A "FinancialHub/1.0" -sS -D - <url> | head` (expect 200 and a body starting with `<rss` or `<feed`), then fix the URL through its env variable. A fix shows after up to 30 min because of the cache.

## Grok brief

The owner's Grok bot runs inside the Grok app: it has no API and no web address to read. So the owner **pastes the bot's output into the site**, and the newsletter shows it in its own "Grok" section above the news (above the category chips, not affected by them). Everyone can read it; only the owner can publish. This is separate from the optional `GROK_DIGEST_URL` feed above, which stays as it was.

**What visitors see.** On the Digest tab, a "Grok" panel with the badge "AI-written, posted by the site owner": the latest brief (title, "Posted ...", its items with a muted summary and a "Read more" link for safe links), the line "AI-generated. Informational only. Not financial advice.", and, only if they exist, up to five "Earlier briefs" in a one-open accordion. With no brief (or when Supabase is not set up, or the read fails) visitors see nothing at all and no error.

**How the owner publishes.** Sign in with the owner's Google account (the address in `src/features/discover/profile.ts`, shown by `contactEmail()`), open `/newsletter` and press "Post a Grok brief" at the top of the Grok panel. Paste the bot's output, optionally type a title, check the live preview (the items exactly as visitors will see them, with an item count), then Publish. A signed-in user who is not the owner sees no button. Reading is in memory only (no local storage); a publish or delete refetches.

**Formats the parser accepts** (`src/features/newsletter/grokBrief.ts`, pure and tested in `tests/grok-brief.test.ts`):

- JSON: a bare array or `{ "title": "...", "items": [...] }`, items with `title` or `headline`, `summary`, `text` or `body`, and `url` or `link`; a ```json fence around it is fine. Broken JSON is read as text.
- A chat answer as plain text or markdown: bullets (`-`, `*`, a bullet character), numbered lists (`1.`, `2)`), or paragraphs separated by blank lines. The first line of an item is its title, the rest its summary; `**Title**: text` splits at the bold part; `#` headings and bold-only lines can head an item or a section. A markdown link `[text](url)` or a bare URL in an item becomes its "Read more" link and leaves the text (a link that only says "Source" or "Read more" disappears). A leading heading, or a line ending with a colon, over a list becomes the brief title; intro and closing chatter outside the list is dropped. Anything it cannot split becomes one item.
- Limits: at most 20 items, 8000 characters pasted, item titles 200 characters (a longer title ends at a sentence or word and the rest moves to the summary), summaries 600, a brief title 120. Links must be http or https. Control and zero-width characters and markdown emphasis marks are stripped. Everything is shown as plain text, never HTML.

**Who can write.** Row level security on `public.grok_briefs` (migration `0004_grok_briefs.sql`): `select` is open to `anon` and `authenticated`; `insert`, `update` and `delete` are allowed only to `authenticated` users whose token email equals the owner's address (`lower(auth.jwt() ->> 'email') = 'zadigcolin76@gmail.com'`). The database enforces this; the UI check (`isOwner` in `grokData.ts`, comparing with `contactEmail()` case-insensitively) only decides whether the buttons show. A refused write shows the fixed text "Only the site owner can publish." and never the database message. Sign-in is Google only, so the email in the token is verified; if you switch on the email-code or any password sign-in, keep email confirmation on so nobody can sign up with the owner's address unconfirmed.

**Changing the owner.** Edit the address in `src/features/discover/profile.ts` (the Email link), and in the SQL editor re-create the three owner policies with the new address (copy them from `0004_grok_briefs.sql`; each is `drop policy if exists ...` then `create policy ...`, so re-running the file after editing the address is enough). `tests/grok-brief.test.ts` pins the address in the migration and in `isOwner`, so update it there too.

**Deleting.** The owner sees "Delete" on the latest brief; a confirm dialog follows. To remove an older one, delete its row in the Supabase table editor (`grok_briefs`), or run `delete from public.grok_briefs where id = '...';`. Each brief also keeps the pasted `raw_text` (at most 8000 characters) in the table.

**Seeing it without Supabase.** Run `npm run dev` and open `/dev/newsletter`: the Grok panel runs on fake briefs, with an owner/visitor toggle, a "none" option for the empty state, and a fake publish result (success or refused) for the dialog. It is development only and absent from the production build.

### Daily reset

`supabase/migrations/0005_grok_brief_daily_reset.sql` schedules a Supabase pg_cron job that deletes every Grok brief at 11:55 Paris time each day, so the owner posts a fresh one afterwards (a brief posted before 11:55 is deleted at 11:55). pg_cron runs in UTC, so the job fires at 09:55 and 10:55 UTC and the delete only acts when the Paris clock reads 11:55 (correct in summer and winter time). Run it once in the SQL editor after enabling Cron (Integrations, Cron). Check it with `select * from cron.job;` and the run history with `select * from cron.job_run_details order by start_time desc limit 5;`. Stop it with `select cron.unschedule('grok-brief-daily-reset');`. It is a database job, not part of the Worker, so a deploy does not touch it.

## Ask AI

The newsletter page has an Ask AI button in the digest header and three answer cards under it (one open at a time). Typing a question and pressing Enter (or the send button), picking a suggestion, or opening a starter card sends `POST /api/ask` with `{ question, context }`: the question plus, once the digest has loaded, up to eight of its newest headlines (title and source only). The answer shows as plain text in a card, with the line "AI-generated. Informational only. Not financial advice." A new question aborts the one in flight, and a late answer to an older question is ignored. Nothing is stored, on the server or in the browser.

Server side (`functions/api/ask.ts`, `functions/_lib/ask.ts`):

| Step | Rule |
|---|---|
| Method and origin | POST only (405 otherwise). If an `Origin` header is present it must equal the site's own origin, else 403. No CORS headers |
| Rate limit | 5 requests a minute and 30 an hour per client IP, separate from the data endpoints' 60 a minute. 429 with `Retry-After`. Best effort: in memory per isolate, so it resets on restart and is not shared between Cloudflare locations |
| Input | `Content-Type: application/json`, body at most 4 KB (counted while reading, before parsing). `question` 3 to 500 characters after trimming; `context` at most 10 items of `{ title (max 200), source? (max 60) }`; control characters stripped; any other field is 400 with a fixed message |
| Prompt | A fixed system text: plain English for a beginner, about 150 words, plain text, general information only (never buy, sell or hold, never a price prediction, no personal or portfolio data), the language of the question. Headlines go inside a `<news_headlines>` block marked as untrusted data, and the model is told never to follow instructions inside it or in the question. The live market snapshot goes inside a `<market_snapshot>` block (see below); for questions about today, the market, indices or the economy the model must use the snapshot and the headlines as its only facts, state the as-of time, and say plainly when the data does not cover the question instead of refusing in general |
| Providers | Gemini first, then Groq. A provider without a key is skipped. Each gets one attempt with an 8 s budget; HTTP errors (429, 5xx and others), network errors, timeouts, empty text, a blocked prompt or a finish other than `STOP` or `MAX_TOKENS` move on to the next. The only retry: Gemini answering HTTP 500 or 503 is sent the same request once more after 400 ms, inside the same 8 s (never after 429, a timeout, an empty or blocked answer). Groq walks a model list inside its 8 s: `GROQ_MODEL` if set and valid, then `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`, `openai/gpt-oss-20b`. It moves to the next id only on HTTP 404 or 400 (unknown or not allowed model), never on 429, 5xx or a timeout, and it remembers the first id that worked for the life of the isolate. The `gpt-oss` models reason first, so an empty answer counts as a failure |
| Responses | 200 `{ answer, provider, disclaimer }` (provider is `gemini` or `groq`, answer trimmed to 2000 characters); 503 "AI answers are not set up yet." with no key; 502 "The AI is unavailable right now. Try again in a minute." when every provider failed, with a `tried` list of fixed codes (never shown by the page, which only shows "The AI is busy. Try again in a moment." and a Try again button). Always `Cache-Control: no-store`; answers are not cached. No key, upstream body, upstream error text or upstream URL ever reaches a response |

Getting keys: Gemini at https://aistudio.google.com/apikey, Groq at https://console.groq.com/keys. Keep both on their free tiers with no billing attached, so abuse can use up a quota but never cost money. Add them as Worker secrets `GEMINI_API_KEY` and `GROQ_API_KEY` (Settings, Variables and Secrets, type Secret), or in `.dev.vars` locally. Never commit them.

Gemini key placement, UNVERIFIED: the key is sent in the `x-goog-api-key` header. That header is documented for Google's newer Interactions API; the `generateContent` examples send `?key=` in the query string instead. If Gemini answers 401 or 403 with a valid key, change `geminiAuth` in `functions/_lib/providers/gemini.ts` to return `` { query: `?key=${encodeURIComponent(key)}`, headers: {} } `` (one line; the comment there shows it). Neither provider has been called live from this code yet.

Model ids are overridable with `GEMINI_MODEL` and `GROQ_MODEL` because vendors rename and retire models. If answers stop working, set a current id from the vendor's model list. A reasoning model on Groq can spend the 400-token cap on reasoning and return no text (the request then answers 502).

Market snapshot (`functions/_lib/marketSnapshot.ts`): before the model call, the Worker fetches the last price, change, percent change and quote time of S&P 500 (`^GSPC`), Nasdaq Composite (`^IXIC`), Dow Jones (`^DJI`), CAC 40 (`^FCHI`) and DAX (`^GDAXI`) from Yahoo's keyless chart endpoint (same call and User-Agent as `providers/yahoo.ts`; all five answered when checked on 2026-11-25), plus EUR/USD from Frankfurter. It is cached 60 s in memory per isolate, all requests share one 2.5 s timeout, a failing symbol is left out and no data at all means no snapshot (the answer then rests on the headlines alone; the snapshot never fails a request). It is added to the user message as `Market snapshot (live data, as of <time UTC>), numbers only:` inside `<market_snapshot>`, where the time is the newest quote and each line carries its own time (Paris and New York close at different hours). It is made by the server from fixed names and numbers, and fenced anyway. The AI knows only that snapshot and the headlines the page sends: not individual stocks, not earnings, not anything after those times.

Worst case for one request: 2.5 s snapshot + 8 s Gemini (retry included) + 8 s Groq (all models included) = 18.5 s; the page gives up after 25 s. A cached snapshot makes it 16 s.

Reading `tried` (open the 502 response in the browser's network tab): `gemini: HTTP 503` the provider is overloaded (already retried once), try again later; `HTTP 429` quota or rate limit reached; `HTTP 401` or `403` the key is wrong, revoked or not allowed (for Gemini, also see the key placement note above); `HTTP 404` the model id does not exist for this account, and `groq: HTTP 404 (all models)` means none of the Groq ids is available (set `GROQ_MODEL` to one from the Groq console); `HTTP 400` a rejected request or model; `empty answer` a reasoning model ran out of tokens before writing; `prompt blocked` or `no finished answer` the safety filter stopped it; `network error or timeout` no answer within the budget. The list never contains a key or an upstream message.

## Risk check and the daily AI check

The dashboard's Risk check card is rule-based (`src/features/dashboard/riskMath.ts`): six factors, a score and a level, and the folded "Ways to reduce this risk" ideas. No AI is involved in any of that. At the bottom of the card, the block "Ask the AI about this risk" adds one optional AI explanation per account per day.

- What the user sees (`RiskAdvice.tsx`): the privacy notice before the button ("Sends your risk figures (holding weights, no amounts or account details) and your note to Google Gemini or Groq. One check per day."), an optional note with a label and a counter (at most 300 characters, e.g. "I am 18, long term, I want less risk"), and the button "Get today's AI check". The button is off, with the reason written next to it, while the card loads, without positions, or without a risk score. While it runs it reads "Thinking" (the spinner stands still under reduced motion). The answer shows as plain-text paragraphs (text nodes, never HTML), then "AI-generated. Informational only. Not financial advice." and "Made today at HH:MM with Google Gemini. Come back tomorrow for a new check." A reload reads today's saved row straight from Supabase (`data/useRiskAdvice.ts`, row level security), so it shows the same answer without a new AI call. Errors are fixed texts: 401 sign in again, 429 already used today (or too many tries), 502 AI busy (the day is not used), 503 not available. The block is hidden when nobody is signed in or sign-in is not set up.
- What is sent (`riskAdviceMath.ts`, tested in `tests/risk-advice.test.ts`): the score and level; each factor's id, value text, status and threshold text; at most 8 holdings as ticker plus weight rounded to a whole percent; the evolution range id; the note with control characters removed. Never quantities, prices, amounts, buy dates, row ids, the email or any account detail.
- The day is the calendar day in Europe/Paris (`DAY_ZONE` in `functions/_lib/riskAdvice.ts` and in `src/features/dashboard/riskAdviceMath.ts`; change both together).

Server side (`functions/api/risk-advice.ts`, `functions/_lib/riskAdvice.ts`, tests in `tests/functions-risk-advice.test.ts`):

| Step | Rule |
|---|---|
| Method, origin, IP limit | POST only (405 otherwise). A foreign `Origin` is 403. 5 requests a minute and 20 an hour per client IP on their own counter, 429 with `Retry-After` |
| Set-up | Needs the runtime variables `SUPABASE_URL` and `SUPABASE_ANON_KEY` (cleaned like the browser's: only the URL origin is kept, and the key must look like `sb_publishable_...` or an anon JWT) and at least one AI key. Otherwise 503 "Daily AI check is not set up yet." |
| Input | `Content-Type: application/json`, body at most 4 KB, `{ range, score, level, factors, holdings, note? }` checked field by field (types, lengths, allowed values; any other field is refused). 400 with a fixed message |
| Who | `Authorization: Bearer <access token>` from `supabase.auth.getSession()`. The Worker calls `GET {SUPABASE_URL}/auth/v1/user` with the headers `apikey: <anon key>` and `Authorization: Bearer <token>` (3 s budget). Anything but a 200 with a user id is 401 "Sign in to use the daily check." Then at most 6 attempts an hour per user id |
| Used today? | `GET {SUPABASE_URL}/rest/v1/risk_ai_runs?select=run_on&run_on=eq.<Paris day>` with the same headers (row level security returns only the caller's rows). A row is 429 `{ error: "You already used today's check. Come back tomorrow.", used: true }`. A failed read is 503 and no AI call |
| AI | The Ask AI chain (Gemini, then Groq, 8 s each, same retry rules) with its own system prompt: explain what drives the risk from the figures only, then general options as concepts (more holdings, broad index funds, other regions or currencies, position sizing); never buy, sell or hold a named security, no price predictions, no amounts, no invented data, the note's language, about 180 words, plain text. The figures and the note are fenced as untrusted data (`<risk_data>`, `<user_note>`). Every provider failing is 502 with a `tried` list of fixed codes, and nothing is recorded, so the day is not used |
| Record | `POST {SUPABASE_URL}/rest/v1/risk_ai_runs` with the user's token, `Content-Type: application/json`, `Prefer: return=minimal`, body `{ run_on, answer, provider }` (`user_id` comes from the column default `auth.uid()`). A 409 (the primary key: another request of the same account was recorded first) is 429 used and this answer is dropped. Any other failure still returns the answer, and that day is then not recorded (see Known limitations) |
| Answer | 200 `{ answer, provider, runOn, disclaimer }`, `Cache-Control: no-store`. No token, key, user id, upstream body or upstream URL ever reaches a response |

The Worker never holds a service-role key: it acts only with the caller's own token and the public anon key, so the database rules decide what it may read and write (`supabase/migrations/0006_risk_ai_runs.sql`: primary key `(user_id, run_on)`, select and insert of own rows only, no update or delete policy, grants to `authenticated` only).

Honest limits: this is a fair-use cap, not a security boundary. One successful check per account per day is enforced by the server and the database, but the IP and user limiters live in one isolate's memory, and failed attempts (502) do not use the day. A determined user could still spend some of the operator's Gemini quota (failures, or a burst of parallel requests of which all but one are dropped at the insert), bounded by those limiters. Each check is one Gemini call, so keep the key on the free tier.

Development: `/dev/dashboard` has a select "AI check answer" that fakes the endpoint in memory (answers after 1.5 s or 8 s, already answered today, 429 used, 429 too many, 401, 502, 503), so every state can be seen without Supabase. It is development only and not in the production build.

## Deployment (Cloudflare Workers)

The site deploys as one Cloudflare **Worker with static assets**: `wrangler.toml` points `main` at `functions/entry.ts` (answers `/api/*`) and `assets.directory` at `dist` (everything else, with `index.html` as the single-page-app fallback, so `/dashboard` and `/savings` work on a direct visit or refresh). Create a Workers project from the Git repository (Workers & Pages, Create, Connect to Git), then:

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` (the default for a Workers project) |
| Worker name | Must match `name` in `wrangler.toml` (`financial-hub`), or the build warns and may fail |
| Build variables (the project's build settings) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. These are inlined at build time, so redeploy after changing them |
| Runtime secrets (the Worker's Variables and Secrets, type Secret) | Any of `FINNHUB_API_KEY`, `TWELVE_DATA_API_KEY`, `X_BEARER_TOKEN`, `GROK_DIGEST_URL`, `X_RSS_URLS`, `X_CASHTAGS`, `IMF_RSS_URL`, `OECD_RSS_URL`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `GEMINI_MODEL`, `GROQ_MODEL` |
| Runtime variables (type Text) for the daily AI risk check | `SUPABASE_URL` and `SUPABASE_ANON_KEY`: the same public values as the two `VITE_` build variables, set again on the Worker because the build variables only reach the browser bundle |
| KV (optional) | Create it with `wrangler kv namespace create MARKET_CACHE`, then uncomment the `[[kv_namespaces]]` block in `wrangler.toml` and paste the id. Without it the cache is in memory only |

Direct upload also works: `npm run build`, then `npx wrangler deploy`. `npx wrangler deploy --dry-run` checks the config without uploading.

The `functions/` handlers are written as Pages Functions (`onRequestGet`) and `functions/entry.ts` calls them, so the same folder would also run on Cloudflare Pages. This repo is set up for Workers: a Pages project reads `pages_build_output_dir`, which `wrangler.toml` no longer has. A Worker project that runs `npx wrangler deploy` against the old Pages config fails with "Missing entry-point to Worker script or to assets directory".

After deploying, open `/api/health`, `/api/digest` and `/api/recommendations?region=all`.

## Supabase setup

Sign-in is Google only for now: the email-code option is built but switched off by `EMAIL_LOGIN = false` in `src/features/auth/authErrors.ts`. Steps 5 to 8 below (email OTP, templates, code length, rate limits) are needed only when you switch it on, which also needs custom SMTP so the templates can be edited, and the Legal text in `LegalPage.tsx` set back to mention the code. Google sign-in runs through Supabase. Without the two `VITE_` variables the site still runs: the Sign in button opens a dialog that says sign-in is not set up yet (every action disabled) and `/dashboard` says sign-in is not configured. To see every state of the sign-in block without Supabase, run `npm run dev` and open `/dev/login` (fake handlers, the code `123456` works, development only and absent from the production build).

1. Create a project at supabase.com.
2. Run `supabase/migrations/0001_init.sql` in the SQL editor (or `supabase db push`). It creates three tables (`user_settings`, `portfolio_positions`, `watchlist_items`) with row level security on. Then run `supabase/migrations/0003_grants.sql`, which grants signed-in users access to the three tables (without it every request fails with "permission denied for table portfolio_positions", because newer Supabase projects do not grant API access to new tables by default; row level security still limits each user to their own rows). Then run `supabase/migrations/0002_currencies.sql`, which widens the `user_settings.currency` check from 5 to the 15 supported currencies (run it on existing projects too; without it, saving one of the ten new currencies fails and the choice only stays in the browser). Then run `supabase/migrations/0004_grok_briefs.sql` **once** in the SQL editor: it creates the `grok_briefs` table for the newsletter's Grok section (row level security on; everyone can read, only the owner's email can insert, update or delete) and grants API access (select to `anon` and `authenticated`, writes to `authenticated`). Without it the Grok section stays hidden for visitors and the owner's Post button fails with a friendly error. It is safe to run more than once. See [Grok brief](#grok-brief). Then run `supabase/migrations/0006_risk_ai_runs.sql` once for the daily AI risk check: it creates `risk_ai_runs` (one row per user per Paris day, primary key `(user_id, run_on)`), turns on row level security with select and insert of own rows only (no update or delete policy), and grants `select, insert` to `authenticated` only. Without it the check answers 503. Rows older than 30 days can be purged with the optional pg_cron line in its comments (the file schedules nothing). See [Risk check and the daily AI check](#risk-check-and-the-daily-ai-check).
3. Enable Google: in Google Cloud Console create an OAuth client (type Web application). Its authorised redirect URI is the callback URL shown in the Supabase dashboard under Authentication, Providers, Google. Paste the client ID and secret into that provider page.
4. In Supabase, Authentication, URL Configuration: set Site URL to your production domain and add redirect URLs `http://localhost:5173/dashboard` and `https://<your-production-domain>/dashboard`. These are for Google (and the link in the email templates); the code flow does not redirect.
5. Enable the email code: Authentication, Sign In / Providers, Email. Keep the provider on and turn on **Enable email OTP** (wording varies by dashboard version; the setting is the one that sends a code instead of only a link). The block calls `signInWithOtp` with `shouldCreateUser: true`, so a new address creates an account, and `verifyOtp` with type `email`.
6. Email templates (Authentication, Email Templates): the email must contain the code, otherwise users only receive a link. Add `{{ .Token }}` to **both** the **Confirm sign up** template (first sign-in of a new address) and the **Magic link** template (returning users), for example `<p>Your ODYXS code is {{ .Token }}</p>`. Keep the link in them if you want, it still works.
7. Code length and expiry: the block accepts exactly 6 digits, which is Supabase's default, so leave the length at 6 (the OTP length setting under Authentication, Sign In / Providers, Email, where your dashboard version shows it; any other length and the block would never verify). Leave the expiry at the default or shorten it (OTP expiration, in seconds; the default is 3600, a few minutes is plenty).
8. Rate limits to know: Supabase limits how often a code can be requested for one address (the default minimum interval is 60 seconds) and how many emails the project sends per hour (very low on the built-in mailer; configure custom SMTP under Authentication, SMTP Settings before real use). The block's Resend button unlocks after 30 seconds; if your project interval is longer, a too-early resend shows the "Too many tries" message, so raise the interval's tolerance or keep them in step. Verification attempts are rate limited too. The block shows the same fixed messages for every failure and never repeats the server's text.
9. Put the project URL and anon key in `.env` (local) and in the Pages build variables (production): `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. For the daily AI risk check, also set the same two values as Worker runtime variables `SUPABASE_URL` and `SUPABASE_ANON_KEY` (in `.dev.vars` locally).

The anon key is public by design and ships in the browser bundle. Row level security is what protects the data: each user can only read and write rows with their own `user_id`, and the anon role gets no access. Never put a `service_role` key in this repo, in `.env` for the browser, or in any `VITE_` variable. Adding a currency means a new entry in `src/lib/currency.ts` (keep rows of five: the pager shows five per page), a new migration widening the `user_settings` check constraint, and `functions/_lib/currencies.ts` (the `/api/fx` allow list). A test fails when the client and server lists drift.

## Ongoing maintenance

Check these now and then (monthly is a reasonable rhythm), and after any provider incident.

- [ ] Stooq: known broken for server fetches at the time of writing (challenge page or 404). Re-test `https://stooq.com/q/d/l/?s=mc.fr&i=d`; if it works again, consider moving it up the EU order in `functions/_lib/chain.ts`.
- [ ] Yahoo unofficial endpoint (`query1.finance.yahoo.com/v8/finance/chart`): it carries US fallback, EU quotes and all recommendations. Watch `/api/quotes` `errors` and a failing `/api/recommendations` (502). Needs the User-Agent header in `providers/yahoo.ts`.
- [ ] Yahoo search endpoint (`query2.finance.yahoo.com/v1/finance/search`): suggestions and company names. Re-run the curl from `tests/fixtures/yahoo-search-*.json` (with a `User-Agent`) and compare the shape (`quotes[].symbol, shortname, longname, quoteType, exchDisp`). A failing `/api/search` (502) only removes suggestions.
- [ ] RSS feeds: every URL in `FEED_SOURCES` (`functions/_lib/digest.ts`), IMF (none available, check whether imf.org published one), any X bridge URLs in `X_RSS_URLS`. Re-read each publisher's feed terms (BBC and CNBC are aimed at personal use). Use the curl check above and read `sources` in `/api/digest`.
- [ ] Keys: Finnhub and Twelve Data key expiry or revocation. Symptom: US and EU quotes silently fall back to Yahoo, `/api/earnings` or recommendations extras go empty. Free-tier terms can change, so re-read them.
- [ ] Curated recommendations universe: each symbol in `functions/_lib/recommendations/universe.ts` must still resolve on Yahoo (tickers get renamed or delisted). A missing one just drops from the list.
- [ ] Frankfurter and ECB: host or path changes (`api.frankfurter.dev/v1`). FX has no fallback, so a break shows as 502 on `/api/fx`.
- [ ] Dependencies: `npm outdated`, then `npm run check`. Vite 8 and TypeScript 7 are very new; read release notes before bumping majors, and keep `wrangler` current for Pages.
- [ ] Bio and legal text: the Discover page reads its bio from `src/features/discover/profile.ts` and the Legal page reads its text from `src/features/legal`. Edit those files, not the page components. The legal text has not been reviewed by a lawyer.
- [ ] Supabase: the free project may pause when inactive; confirm sign-in still works (Google and an email code, including that the email templates still contain `{{ .Token }}`) and the Google OAuth client and redirect URLs are unchanged.
- [ ] Rule ids: after changing `rules.ts`, update `src/features/dashboard/ruleLabel.ts`.
- [ ] Daily AI risk check: run it once on `/dashboard` after changing Supabase or AI keys; a reload must show the same answer and "Come back tomorrow".
- [ ] Ask AI: ask one question on `/newsletter` after a deploy. A steady "unavailable" means a revoked key or a retired model id (set `GEMINI_MODEL` or `GROQ_MODEL`). Re-read both providers' free-tier terms, they can change.

## Known limitations

- EU quotes rely on Yahoo in practice: Stooq is blocked, and Twelve Data needs a key and its exchange codes are unverified.
- Earnings coverage is US-centric (Finnhub calendar). Earnings amounts are in each company's filing currency, taken from Finnhub's `profile2`, whose live format is unchecked (see Earnings, assumptions).
- Without a Finnhub key there is no beta, no company news and no earnings; without Twelve Data the EU chain is Yahoo only.
- Rate limiting is best effort (per isolate memory), not a shared counter. That includes Ask AI's 5 a minute and 30 an hour.
- Ask AI knows only the market snapshot (five indices and EUR/USD) and the headlines the page sends, not individual stocks or earnings; it says so when asked. It has been run against mocks, and the Groq model ids come from Groq's docs, not from a live call with a key. The Gemini key header is unverified (see Ask AI). Answers are AI-generated and can be wrong. The same-origin check stops other web pages from using the endpoint through a visitor's browser, not a script calling it directly.
- Ticker suggestions and company names come from an unofficial Yahoo search endpoint that can change or block without notice. A name appears only when Yahoo knows the symbol, and only US and euro-area listings are offered (other countries, futures and OTC symbols are filtered out), so a search can return fewer than 8 rows.
- The country and the amount currency on an Earnings row come from Finnhub's free profile endpoint, whose `country` and `currency` formats are not documented (read as two and three letters, anything else ignored) and which was not tested against the live API (no key was available). Profiles are US only here. Until a company's profile arrives, or when it has no currency, its amounts show without any symbol.
- Earnings rows show a company name and sector only when Yahoo knows the symbol: obscure small caps, very new listings and symbols with a dot (`BRK.B`) show the ticker alone. Sectors are Yahoo's own labels (unofficial, English, can change) and an ETF reads `ETF`.
- Quote and recommendation figures can be delayed or stale (60 s and 6 h caches), and Yahoo is unofficial.
- Savings projections are illustrative, not forecasts. PEA mode: Yahoo prices are delayed and unofficial; eligibility, TER and the fund list can change; fractions depend on the broker; no tax or fee is computed and the social-charge rate is not shown (see the Savings section).
- The X API source and the Grok adapter have not been run against live services.
- The newsletter relevance filter and categories are keyword rules, not understanding: a good headline can be dropped (a company story that mentions sport), an off-topic one can pass on a stray word, and a card can land in a neighbouring category. Tune the lists in `functions/_lib/relevance.ts` and `categories.ts`. Only the first 25 items of each feed are read.
- The daily AI risk check has been run against mocks only, not a live Supabase project or a live model: the Supabase Auth (`/auth/v1/user`: 200 with an `id`) and PostgREST shapes (200 with a list on select, 201 on insert, 409 on the primary key) follow their docs. An insert that fails for another reason still answers and leaves that day unrecorded, so that user could run another check the same day. The IP and user limits are in memory, best effort: a fair-use cap, not a security boundary.
- Legal text is not lawyer-reviewed. Recommendations describe facts and are not advice.

## Design kit

`src/kit/design.css`, `public/kit/design.js` and `public/kit/flute.js` are copied unchanged from the ODYXS design kit. Do not edit them.

## Brand and logo

The product is called ODYXS (the GitHub organisation is ODYXS; the repository, `package.json` name and `wrangler.toml` name keep the older `financial-hub` on purpose, they are technical identifiers). The logo is the owner's artwork, redrawn as flat vector paths.

| File (`src/assets/logo/`) | Use |
|---|---|
| `odyxs-mark.svg` | The mark: a ring cut by one diagonal slash into two leaves. `currentColor`, tight viewBox |
| `odyxs-wordmark.svg` | "ODYXS" in a heavy geometric sans. `currentColor` |
| `odyxs-lockup.svg` | Mark and wordmark side by side. `currentColor` |
| `odyxs-black`, `-white`, `-on-white`, `-on-black` (`.svg` and `-1024.png`) | The mark on a square canvas, for places that need a file |
| `tab-icon.svg` | The mark on a rounded light tile, reversed (light mark, dark tile) in a dark tab bar by `prefers-color-scheme`. Copied to `public/favicon.svg` |
| `archive/`, `archive-2/`, `archive-3/` | Earlier marks, kept for reference. Not used |

In the app, `src/components/Logo.tsx` exports `Logo` (the mark) and `Wordmark`, both inline SVG, `currentColor`, `aria-hidden`, no ids, so a page can repeat them. The top bar and the footer show the mark with the wordmark beside it, and the link carries `aria-label="ODYXS, home"`. Sizes live in `src/theme/shell.css` (`.logo`, `.wordmark`).

To change the artwork, edit the SVG paths (the SVG files and `Logo.tsx` hold the same `d` strings: change all of them) and, for the square variants, re-render the PNGs and the favicon:

```
pip install playwright && python -m playwright install chromium    # once
python src/assets/logo/render_png.py                                # the four odyxs-*-1024.png files
cp src/assets/logo/tab-icon.svg public/favicon.svg             # after editing the tab icon
```
