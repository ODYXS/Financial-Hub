# ODYXS

Market discovery, a personal dashboard (positions, watchlist, recommendations), savings tools and a newsletter of macro and market headlines. Informational only: nothing here is financial advice, and projections are illustrative.

Routes: `/` (Discover), `/dashboard` (needs sign-in), `/savings`, `/newsletter`, `/legal`.

## Contents

1. [Stack](#stack)
2. [Local setup and scripts](#local-setup-and-scripts)
3. [Environment variables](#environment-variables)
4. [Market data providers](#market-data-providers)
5. [Free-tier limits](#free-tier-limits)
6. [Caching](#caching)
7. [Newsletter data sources](#newsletter-data-sources)
8. [Deployment (Cloudflare Workers)](#deployment-cloudflare-workers)
9. [Supabase setup](#supabase-setup)
10. [Ongoing maintenance](#ongoing-maintenance)
11. [Known limitations](#known-limitations)
12. [Design kit](#design-kit)
13. [Brand and logo](#brand-and-logo)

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
| `OECD_RSS_URL` | no | `digest.ts` | Default `https://oecdecoscope.blog/feed/` |
| `MARKET_CACHE` | no | `_lib/cache.ts` | KV binding, not a variable; without it only the in-memory cache is used |

## Market data providers

`GET /api/quotes?symbols=AAPL,MC.PA` and `GET /api/fx?base=EUR` run in Pages Functions behind provider interfaces (`functions/_lib/types.ts`), so the browser never knows which provider answered. Symbols are Yahoo-style: no dot or a dash (`BRK-B`) is US, a euro-area suffix (`PA DE AS MI MC BR LS HE VI IR`) is EU, anything else is rejected with 400. Max 25 symbols per request. Currency comes from the region (USD or EUR). `/api/fx` serves 15 currencies (EUR USD GBP JPY KRW CHF CAD AUD CNY INR SEK NOK DKK SGD HKD), all from Frankfurter, and answers 502 rather than inventing a rate when one is missing. Other endpoints: `/api/history`, `/api/recommendations`, `/api/digest`, `/api/earnings`, `/api/health`.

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

When you add a rule id on the server, add its label in `ruleLabel.ts`; `tests/rule-label.test.ts` fails if a server id has no label.

`FINNHUB_API_KEY` adds beta and up to 2 news items from the last 7 days, US symbols only. Without it `beta` is `null` and `news` is `[]`. The extras are skipped if the worst case (retries included) would reach Cloudflare's 50-subrequest cap. If no symbol answers, the endpoint returns 502 with a fixed message.

### History

`GET /api/history?symbols=AAPL,MC.PA&range=1m|3m|6m|1y|5y` (default `1y`; a bad range or symbol, or more than 25 symbols, is 400) returns `{ series: [{ symbol, currency, points: [{ t, c }] }], errors: [{ symbol, reason }], range, asOf }`. `t` is the exchange's local date (`YYYY-MM-DD`, ascending), `c` the close rounded to 4 decimals, `currency` comes from the region rule (USD or EUR). Source: the keyless Yahoo chart endpoint (`interval=1d` with `range=1mo|3mo|6mo|1y`, `interval=1wk&range=5y`, via `getYahooHistory` in `providers/yahoo.ts`), one request per symbol. Null or NaN closes are dropped. A symbol that fails goes to `errors` (fixed reason such as `yahoo: HTTP 404`, never an upstream body or URL) and the rest still answer; 502 only when nothing came back. Each symbol+range is cached 6 h, and the per-IP rate limit is the same as the other endpoints.

On the client, `usePortfolioSeries(positions, range)` (`src/features/dashboard/data/usePortfolioHistory.ts`) fetches the history once per symbol set and range (no polling) and feeds `portfolioSeries` (`src/lib/portfolioSeries.ts`): `value` is quantity times the close of each date, `invested` is the cost basis stepping up on buy dates. It is an approximation and says so in `approximations`: daily closes only, today's exchange rates for every past date, and the last close carried over holidays. Positions without history or without an FX rate are listed in `staleSymbols`, not counted as zero.

## Free-tier limits

Figures marked "documented" come from comments in this code or the provider docs when it was written and were not re-verified. Where unsure, check the provider's current terms.

| Service | Limit | Effect here |
|---|---|---|
| Finnhub free | About 60 calls/min (per the project brief); US coverage only on free tier | Each US quote is one call. The 60 requests/min per-IP limiter does not cap Finnhub calls. Check the provider's current terms |
| Twelve Data free | Documented 8 calls/min, 800/day (not verified) | One call per EU symbol. Check the provider's current terms |
| Frankfurter | No key; limits not verified | Check the provider's current terms. FX is cached 6 h, so few calls |
| Yahoo chart | Unofficial, no published limits, may block or break | Check for 429s; it is the fallback and the recommendations source |
| X API | Free tier does not include recent search (403) | The X API source shows `error`, nothing else breaks |
| Cloudflare Pages Functions, free plan | 50 subrequests per invocation; free-plan request and CPU limits apply (check current terms) | 25 symbols falling through several providers can hit 50. Recommendations budget their extras for it |
| Cloudflare KV, free tier | About 1000 writes a day (per `cache.ts`) | Only entries with TTL of 15 min or more go to KV |
| Supabase free tier | Check the provider's current terms (project pause on inactivity, size and request limits) | Auth and three small tables |

## Caching

`functions/_lib/cache.ts`. An in-memory layer (500 entries per isolate) is always on. KV (`MARKET_CACHE`) is used only for TTLs of 15 min (900 s) or more, so quotes never touch it. A KV error never fails a request.

| Data | TTL | Notes |
|---|---|---|
| Quotes | 60 s | Memory only |
| FX | 6 h | |
| Earnings | 6 h | Raw calendar cached per (from, to) and filtered afterwards |
| Recommendations | 6 h | One entry for the whole universe; the region filter is applied after |
| History | 6 h | One entry per symbol and range (KV when bound) |
| Digest | 30 min | Not cached when every source errored. The browser cache drops to 60 s when a source errored |
| News | 15 min | Defined in `TTL`, not used by any endpoint at the time of writing |
| Basic financials | 24 h | Defined in `TTL`, not used by any endpoint at the time of writing |

## Newsletter data sources

`GET /api/digest` returns `{ cards, sources, asOf }`: the sources below merged, duplicates by URL dropped, newest first, at most 40 cards. A source that is not configured is reported as `skipped`, one that fails as `error` (a status only, never a reason or URL), and the others still answer. The endpoint returns 502 only when no card came back and every configured source errored. Each source reads at most 15 items and 1 MB with a 5 s timeout, over https only: a redirect that ends on http is an error and URLs with credentials are rejected. All feed text is untrusted: tags are stripped and summaries cut to about 280 characters.

`GET /api/earnings?symbols=AAPL,MSFT&scope=mine|market&from=YYYY-MM-DD&to=YYYY-MM-DD` returns `{ status, events, from, to, asOf }` from Finnhub's earnings calendar (US-centric on the free tier). The default window is today to +14 days and a longer one is clamped to 31 days; bad dates or symbols are 400. `scope=mine` requires `symbols` (max 50); `market` (default) returns everything sorted by date, capped at 200. Without `FINNHUB_API_KEY` it answers 200 with `status: "unconfigured"` and no events.

| Source | Needs | Status (checked 2026-11-24) |
|---|---|---|
| OECD | nothing (default `https://oecdecoscope.blog/feed/`, override with `OECD_RSS_URL`) | Verified live with curl: valid RSS 2.0 with items. This is the OECD Economics Department blog, not the oecd.org press-release feed: oecd.org answered every `.rss` and `.xml` URL tried with a Cloudflare bot challenge (403) |
| IMF | `IMF_RSS_URL` | No working feed found, so skipped by default. imf.org returned `{"error":"Blob not found"}` for every RSS path tried and its pages link no feed. Set `IMF_RSS_URL` once a valid feed is known |
| Grok News Advisor | `GROK_DIGEST_URL` | Adapter only: the bot's real output was never seen. Tested with a hand-written fixture |
| X via RSS bridge | `X_RSS_URLS` | Parsed like any feed. No bridge verified |
| X API | `X_BEARER_TOKEN`, optional `X_CASHTAGS` | UNTESTED against the live API (no token). The Free tier does not include recent search (403): the source shows as `error`. The token only travels in the Authorization header |

Expected Grok JSON: a bare array or `{ "items": [...] }`, so reshape the bot output to this:

```json
{ "items": [
  { "title": "Fed holds rates steady", "summary": "One or two sentences.", "url": "https://example.com/story", "publishedAt": "2026-11-20T18:00:00Z" }
] }
```

Accepted field names: `title` or `headline` (required); `summary`, `text` or `body` (optional); `url` or `link` (required, http or https); `publishedAt`, `date` or `timestamp` (required: an ISO or RFC 2822 string, or unix time in seconds or milliseconds). Items missing a required field are skipped and the rest still show. Example: `tests/fixtures/grok-digest-handwritten.json`.

Checking a feed: open `/api/digest` and read `sources`. A source stuck on `error` means its URL changed or the host blocks servers. Re-check with `curl -A "FinancialHub/1.0" -sS -D - <url> | head` (expect 200 and a body starting with `<rss` or `<feed`), then fix the URL through its env variable. A fix shows after up to 30 min because of the cache.

## Deployment (Cloudflare Workers)

The site deploys as one Cloudflare **Worker with static assets**: `wrangler.toml` points `main` at `functions/entry.ts` (answers `/api/*`) and `assets.directory` at `dist` (everything else, with `index.html` as the single-page-app fallback, so `/dashboard` and `/savings` work on a direct visit or refresh). Create a Workers project from the Git repository (Workers & Pages, Create, Connect to Git), then:

| Setting | Value |
|---|---|
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` (the default for a Workers project) |
| Worker name | Must match `name` in `wrangler.toml` (`financial-hub`), or the build warns and may fail |
| Build variables (the project's build settings) | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. These are inlined at build time, so redeploy after changing them |
| Runtime secrets (the Worker's Variables and Secrets, type Secret) | Any of `FINNHUB_API_KEY`, `TWELVE_DATA_API_KEY`, `X_BEARER_TOKEN`, `GROK_DIGEST_URL`, `X_RSS_URLS`, `X_CASHTAGS`, `IMF_RSS_URL`, `OECD_RSS_URL` |
| KV (optional) | Create it with `wrangler kv namespace create MARKET_CACHE`, then uncomment the `[[kv_namespaces]]` block in `wrangler.toml` and paste the id. Without it the cache is in memory only |

Direct upload also works: `npm run build`, then `npx wrangler deploy`. `npx wrangler deploy --dry-run` checks the config without uploading.

The `functions/` handlers are written as Pages Functions (`onRequestGet`) and `functions/entry.ts` calls them, so the same folder would also run on Cloudflare Pages. This repo is set up for Workers: a Pages project reads `pages_build_output_dir`, which `wrangler.toml` no longer has. A Worker project that runs `npx wrangler deploy` against the old Pages config fails with "Missing entry-point to Worker script or to assets directory".

After deploying, open `/api/health`, `/api/digest` and `/api/recommendations?region=all`.

## Supabase setup

Sign-in is Google only for now: the email-code option is built but switched off by `EMAIL_LOGIN = false` in `src/features/auth/authErrors.ts`. Steps 5 to 8 below (email OTP, templates, code length, rate limits) are needed only when you switch it on, which also needs custom SMTP so the templates can be edited, and the Legal text in `LegalPage.tsx` set back to mention the code. Google sign-in runs through Supabase. Without the two `VITE_` variables the site still runs: the Sign in button opens a dialog that says sign-in is not set up yet (every action disabled) and `/dashboard` says sign-in is not configured. To see every state of the sign-in block without Supabase, run `npm run dev` and open `/dev/login` (fake handlers, the code `123456` works, development only and absent from the production build).

1. Create a project at supabase.com.
2. Run `supabase/migrations/0001_init.sql` in the SQL editor (or `supabase db push`). It creates three tables (`user_settings`, `portfolio_positions`, `watchlist_items`) with row level security on. Then run `supabase/migrations/0002_currencies.sql`, which widens the `user_settings.currency` check from 5 to the 15 supported currencies (run it on existing projects too; without it, saving one of the ten new currencies fails and the choice only stays in the browser).
3. Enable Google: in Google Cloud Console create an OAuth client (type Web application). Its authorised redirect URI is the callback URL shown in the Supabase dashboard under Authentication, Providers, Google. Paste the client ID and secret into that provider page.
4. In Supabase, Authentication, URL Configuration: set Site URL to your production domain and add redirect URLs `http://localhost:5173/dashboard` and `https://<your-production-domain>/dashboard`. These are for Google (and the link in the email templates); the code flow does not redirect.
5. Enable the email code: Authentication, Sign In / Providers, Email. Keep the provider on and turn on **Enable email OTP** (wording varies by dashboard version; the setting is the one that sends a code instead of only a link). The block calls `signInWithOtp` with `shouldCreateUser: true`, so a new address creates an account, and `verifyOtp` with type `email`.
6. Email templates (Authentication, Email Templates): the email must contain the code, otherwise users only receive a link. Add `{{ .Token }}` to **both** the **Confirm sign up** template (first sign-in of a new address) and the **Magic link** template (returning users), for example `<p>Your ODYXS code is {{ .Token }}</p>`. Keep the link in them if you want, it still works.
7. Code length and expiry: the block accepts exactly 6 digits, which is Supabase's default, so leave the length at 6 (the OTP length setting under Authentication, Sign In / Providers, Email, where your dashboard version shows it; any other length and the block would never verify). Leave the expiry at the default or shorten it (OTP expiration, in seconds; the default is 3600, a few minutes is plenty).
8. Rate limits to know: Supabase limits how often a code can be requested for one address (the default minimum interval is 60 seconds) and how many emails the project sends per hour (very low on the built-in mailer; configure custom SMTP under Authentication, SMTP Settings before real use). The block's Resend button unlocks after 30 seconds; if your project interval is longer, a too-early resend shows the "Too many tries" message, so raise the interval's tolerance or keep them in step. Verification attempts are rate limited too. The block shows the same fixed messages for every failure and never repeats the server's text.
9. Put the project URL and anon key in `.env` (local) and in the Pages build variables (production): `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

The anon key is public by design and ships in the browser bundle. Row level security is what protects the data: each user can only read and write rows with their own `user_id`, and the anon role gets no access. Never put a `service_role` key in this repo, in `.env` for the browser, or in any `VITE_` variable. Adding a currency means a new entry in `src/lib/currency.ts` (keep rows of five: the pager shows five per page), a new migration widening the `user_settings` check constraint, and `functions/_lib/currencies.ts` (the `/api/fx` allow list). A test fails when the client and server lists drift.

## Ongoing maintenance

Check these now and then (monthly is a reasonable rhythm), and after any provider incident.

- [ ] Stooq: known broken for server fetches at the time of writing (challenge page or 404). Re-test `https://stooq.com/q/d/l/?s=mc.fr&i=d`; if it works again, consider moving it up the EU order in `functions/_lib/chain.ts`.
- [ ] Yahoo unofficial endpoint (`query1.finance.yahoo.com/v8/finance/chart`): it carries US fallback, EU quotes and all recommendations. Watch `/api/quotes` `errors` and a failing `/api/recommendations` (502). Needs the User-Agent header in `providers/yahoo.ts`.
- [ ] RSS feeds: OECD Ecoscope URL (`oecdecoscope.blog/feed/`), IMF (none available, check whether imf.org published one), any X bridge URLs in `X_RSS_URLS`. Use the curl check above and read `sources` in `/api/digest`.
- [ ] Keys: Finnhub and Twelve Data key expiry or revocation. Symptom: US and EU quotes silently fall back to Yahoo, `/api/earnings` or recommendations extras go empty. Free-tier terms can change, so re-read them.
- [ ] Curated recommendations universe: each symbol in `functions/_lib/recommendations/universe.ts` must still resolve on Yahoo (tickers get renamed or delisted). A missing one just drops from the list.
- [ ] Frankfurter and ECB: host or path changes (`api.frankfurter.dev/v1`). FX has no fallback, so a break shows as 502 on `/api/fx`.
- [ ] Dependencies: `npm outdated`, then `npm run check`. Vite 8 and TypeScript 7 are very new; read release notes before bumping majors, and keep `wrangler` current for Pages.
- [ ] Bio and legal text: the Discover page reads its bio from `src/features/discover/profile.ts` and the Legal page reads its text from `src/features/legal`. Edit those files, not the page components. The legal text has not been reviewed by a lawyer.
- [ ] Supabase: the free project may pause when inactive; confirm sign-in still works (Google and an email code, including that the email templates still contain `{{ .Token }}`) and the Google OAuth client and redirect URLs are unchanged.
- [ ] Rule ids: after changing `rules.ts`, update `src/features/dashboard/ruleLabel.ts`.

## Known limitations

- EU quotes rely on Yahoo in practice: Stooq is blocked, and Twelve Data needs a key and its exchange codes are unverified.
- Earnings coverage is US-centric (Finnhub calendar).
- Without a Finnhub key there is no beta, no company news and no earnings; without Twelve Data the EU chain is Yahoo only.
- Rate limiting is best effort (per isolate memory), not a shared counter.
- Quote and recommendation figures can be delayed or stale (60 s and 6 h caches), and Yahoo is unofficial.
- Savings projections are illustrative, not forecasts.
- The X API source and the Grok adapter have not been run against live services.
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
