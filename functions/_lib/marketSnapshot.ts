// Live market snapshot for Ask AI: five index levels (Yahoo chart endpoint, keyless) and EUR/USD (Frankfurter), so questions about
// "today" have real numbers to quote. Server-made, cached 60 s in memory, never throws: a failed symbol is left out, no data = no snapshot.
import { HEADERS } from './providers/yahoo';
import { parseFrankfurter } from './providers/frankfurter';
import { num } from './providers/util';
import { cached } from './cache';
import type { Env } from './types';

export const SNAPSHOT_TIMEOUT_MS = 2500;
export const SNAPSHOT_TTL_S = 60;
// All five answered live on 2026-11-25 (with a User-Agent).
export const SNAPSHOT_INDICES: readonly { symbol: string; name: string }[] = [
  { symbol: '^GSPC', name: 'S&P 500' },
  { symbol: '^IXIC', name: 'Nasdaq Composite' },
  { symbol: '^DJI', name: 'Dow Jones' },
  { symbol: '^FCHI', name: 'CAC 40' },
  { symbol: '^GDAXI', name: 'DAX' },
];

// asOf is the newest quote time ("2026-11-25 14:53 UTC"); every line also carries its own, since Paris and New York close at different hours.
export type MarketSnapshot = { asOf: string; lines: string[] };

const utc = (seconds: number) => `${new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const signed = (n: number, digits: number) => `${n < 0 ? '-' : '+'}${Math.abs(n).toFixed(digits)}`;

// Yahoo chart body -> one text line plus its unix time, or null when a number is missing. Same fields as providers/yahoo.ts (range=1d).
export const indexLine = (name: string, body: unknown): { line: string; time: number } | null => {
  const meta = (body as { chart?: { result?: { meta?: Record<string, unknown> }[] | null } })?.chart?.result?.[0]?.meta;
  const price = num(meta?.regularMarketPrice);
  const prev = num(meta?.chartPreviousClose);
  const time = num(meta?.regularMarketTime);
  if (price === null || prev === null || prev === 0 || time === null) return null;
  const currency = typeof meta?.currency === 'string' && /^[A-Z]{3}$/.test(meta.currency) ? ` ${meta.currency}` : '';
  const change = price - prev;
  return { line: `${name}: ${price.toFixed(2)}${currency}, change ${signed(change, 2)} (${signed((change / prev) * 100, 2)}%), as of ${utc(time)}`, time };
};

const getJson = async (url: string, signal: AbortSignal, headers?: Record<string, string>): Promise<unknown> => {
  const res = await fetch(url, { headers, signal });
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new Error('HTTP error');
  }
  return res.json();
};

// One shared timeout covers every request, so the whole build stays under SNAPSHOT_TIMEOUT_MS.
export const buildSnapshot = async (): Promise<MarketSnapshot | null> => {
  const signal = AbortSignal.timeout(SNAPSHOT_TIMEOUT_MS);
  const [indices, fx] = await Promise.all([
    Promise.allSettled(
      SNAPSHOT_INDICES.map(async ({ symbol, name }) =>
        indexLine(name, await getJson(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`, signal, HEADERS)),
      ),
    ),
    getJson(`https://api.frankfurter.dev/v1/latest?${new URLSearchParams({ base: 'EUR', symbols: 'USD' })}`, signal).then(parseFrankfurter).catch(() => null),
  ]);
  const found = indices.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
  if (found.length === 0) return null;
  const lines = found.map((f) => f.line);
  if (fx?.rates.USD) lines.push(`EUR/USD: ${fx.rates.USD.toFixed(4)} (ECB reference rate, ${fx.asOf})`);
  return { asOf: utc(Math.max(...found.map((f) => f.time))), lines };
};

// Cached 60 s. A failed or empty build throws inside the cache callback so it is not remembered, then becomes null here.
export const getMarketSnapshot = async (env: Env): Promise<MarketSnapshot | null> => {
  try {
    return await cached(env, 'ask:snapshot', SNAPSHOT_TTL_S, async () => {
      const snapshot = await buildSnapshot();
      if (!snapshot) throw new Error('no snapshot');
      return snapshot;
    });
  } catch {
    return null;
  }
};
