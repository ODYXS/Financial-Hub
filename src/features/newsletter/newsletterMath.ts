// Pure helpers for the newsletter page: tolerant parsing of feed data, relative and absolute times, source counts, earnings windows,
// grouping by date and hour labels. Nothing here touches the DOM or the network.
import type { DigestCard, DigestCategory, DigestSource, EarningsEvent, EarningsHour } from '../../lib/apiTypes';
import { regionOfTicker } from '../../lib/portfolio';
import { localToday } from '../dashboard/dashboardMath';

const LOCALE = 'en-GB'; // the UI copy is English; fixed so times read the same everywhere
export const UNKNOWN_DATE = 'date unknown';

const isStr = (v: unknown): v is string => typeof v === 'string';
const SOURCE_ID = /^[a-z0-9-]{1,24}$/; // table ids from the server (fed, ecb, ...); anything else is dropped
const STATUSES = ['ok', 'skipped', 'error'];
// The server's fixed list (functions/_lib/categories.ts), in the order the chips show.
export const CATEGORIES: readonly DigestCategory[] = ['Markets', 'Economy', 'Central banks', 'Companies', 'Regulation'];

// ---- tolerant parsing of server data: drop what is malformed rather than render it ----

export const cleanCards = (raw: unknown): DigestCard[] =>
  (Array.isArray(raw) ? raw : []).flatMap((c: Partial<Record<keyof DigestCard, unknown>> | null) =>
    c && isStr(c.id) && isStr(c.sourceId) && SOURCE_ID.test(c.sourceId) && isStr(c.title) && c.title.trim() !== ''
      ? [{ id: c.id, sourceId: c.sourceId as DigestCard['sourceId'], source: isStr(c.source) && c.source.trim() ? c.source.trim() : c.sourceId.toUpperCase(),
          ...(CATEGORIES.includes(c.category as DigestCategory) ? { category: c.category as DigestCategory } : {}), title: c.title.trim(), summary: isStr(c.summary) ? c.summary.trim() : '', url: isStr(c.url) ? c.url : '', publishedAt: isStr(c.publishedAt) ? c.publishedAt : '' }]
      : [],
  );

export const cleanSources = (raw: unknown): DigestSource[] =>
  (Array.isArray(raw) ? raw : []).flatMap((s: Partial<Record<keyof DigestSource, unknown>> | null) =>
    s && isStr(s.id) && isStr(s.name) && isStr(s.status) && STATUSES.includes(s.status)
      ? [{ id: s.id, name: s.name, kind: s.kind === 'institution' ? 'institution' : 'news', status: s.status as DigestSource['status'], count: typeof s.count === 'number' && Number.isFinite(s.count) ? s.count : 0 }]
      : [],
  );

const fin = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const HOUR_CODES: readonly string[] = ['bmo', 'amc', 'dmh'];

// the same rules as the server (finnhub.ts parseEarningsRow), applied again so a stale or odd answer cannot reach the rows
export const cleanEvents = (raw: unknown): EarningsEvent[] =>
  (Array.isArray(raw) ? raw : []).flatMap((e: Partial<Record<keyof EarningsEvent, unknown>> | null) => {
    if (!e || !isStr(e.symbol) || e.symbol.trim() === '' || !isStr(e.date)) return [];
    const hour = isStr(e.hour) ? e.hour.trim().toLowerCase() : '';
    const [quarter, year] = [fin(e.quarter), fin(e.year)];
    const [epsActual, revenueEstimate, revenueActual] = [fin(e.epsActual), fin(e.revenueEstimate), fin(e.revenueActual)];
    return [{
      symbol: e.symbol.trim().toUpperCase(), date: e.date, epsEstimate: fin(e.epsEstimate) ?? null,
      ...(HOUR_CODES.includes(hour) ? { hour: hour as EarningsHour } : {}),
      ...(quarter !== undefined && Number.isInteger(quarter) && quarter >= 1 && quarter <= 4 ? { quarter } : {}),
      ...(year !== undefined && Number.isInteger(year) && year >= 1900 && year <= 2200 ? { year } : {}),
      ...(epsActual !== undefined ? { epsActual } : {}),
      ...(revenueEstimate !== undefined ? { revenueEstimate } : {}),
      ...(revenueActual !== undefined ? { revenueActual } : {}),
    }];
  });

// ---- times ----

const parse = (iso: string): number | null => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
};

// "24 Nov 2026, 14:05" in the reader's time zone; an unparseable value is "date unknown", never "Invalid Date"
export const absoluteTime = (iso: string): string => {
  const t = parse(iso);
  return t === null ? UNKNOWN_DATE : new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }).format(t);
};

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [['minute', 60_000], ['hour', 3_600_000], ['day', 86_400_000]];

// "just now", "5 minutes ago", "3 hours ago", "12 days ago"; past 30 days the date itself reads better, so the short date is returned
export const relativeTime = (iso: string, now: number = Date.now()): string => {
  const t = parse(iso);
  if (t === null) return UNKNOWN_DATE;
  const diff = t - now;
  if (Math.abs(diff) < 60_000) return 'just now';
  if (Math.abs(diff) >= 30 * 86_400_000) return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' }).format(t);
  const [unit, ms] = [...UNITS].reverse().find(([, size]) => Math.abs(diff) >= size) ?? UNITS[0];
  return new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' }).format(Math.trunc(diff / ms), unit);
};

// ---- digest ----

export type SourceCount = { sourceId: string; source: string; count: number };

// one entry per source that has at least one card, in first-seen order, with how many cards it has
export const sourceCounts = (cards: DigestCard[]): SourceCount[] => {
  const seen = new Map<string, SourceCount>();
  for (const c of cards) {
    const s = seen.get(c.sourceId);
    if (s) s.count += 1;
    else seen.set(c.sourceId, { sourceId: c.sourceId, source: c.source, count: 1 });
  }
  return [...seen.values()];
};

// Chips for the category filter: All first, then each category that has cards (with its count) in the fixed order. A card without a category is only in All.
export type CategoryChip = { value: 'all' | DigestCategory; label: string; count: number };
export const categoryChips = (cards: DigestCard[]): CategoryChip[] => [
  { value: 'all', label: 'All', count: cards.length },
  ...CATEGORIES.map((c) => ({ value: c, label: c, count: cards.filter((x) => x.category === c).length })).filter((c) => c.count > 0),
];

// filter is 'all' or a category; an unknown value shows everything
export const filterCards = (cards: DigestCard[], filter: string): DigestCard[] => (CATEGORIES.some((c) => c === filter) ? cards.filter((c) => c.category === filter) : cards);

// Up to `max` cards taking the newest of each source in turn, so Ask AI sees a mix and not eight headlines from one feed.
export const headlineMix = (cards: DigestCard[], max: number): DigestCard[] => {
  const by = new Map<string, DigestCard[]>();
  for (const c of cards) by.set(c.sourceId, [...(by.get(c.sourceId) ?? []), c]);
  const lanes = [...by.values()];
  const out: DigestCard[] = [];
  for (let round = 0; out.length < max && lanes.some((l) => l.length > round); round++) {
    for (const lane of lanes) if (lane[round] && out.length < max) out.push(lane[round] as DigestCard);
  }
  return out;
};

// newest first; cards with an unreadable date sink to the end, order otherwise kept (stable sort)
export const newestFirst = (cards: DigestCard[]): DigestCard[] =>
  [...cards].sort((a, b) => (parse(b.publishedAt) ?? -Infinity) - (parse(a.publishedAt) ?? -Infinity) || 0);

// Sources worth showing: live ones and failing ones. A source nobody configured ('skipped') is not listed.
export const visibleSources = (sources: DigestSource[]): DigestSource[] => sources.filter((s) => s.status !== 'skipped');

// plain-words text for one visible source in the sources line; the dot colour says live or not
export const sourceStatusText = (s: DigestSource): string => (s.status === 'ok' ? `${s.name} ${s.count}` : `${s.name}: temporarily unavailable`);

// ---- earnings ----

export type EarningsWindow = 'week' | 'two-weeks' | 'month';

const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// from is always today (it is an upcoming calendar); to is the coming Sunday, 14 days on, or the last day of the month
export const windowRange = (win: EarningsWindow, now: Date = new Date()): { from: string; to: string } => {
  const to = win === 'week' ? addDays(now, (7 - now.getDay()) % 7) : win === 'two-weeks' ? addDays(now, 14) : new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: localToday(now), to: localToday(to) };
};

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

// real calendar day as a local Date (rejects 2026-02-30 and non-dates), built from the parts so no time zone can shift the day
const parseDay = (s: string): Date | null => {
  const m = DAY_RE.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return localToday(d) === s ? d : null;
};

// "Wed 25 Nov"; with `today` (YYYY-MM-DD) the day itself reads "Today · Wed 25 Nov" and the next one "Tomorrow · Thu 26 Nov"
export const formatDay = (s: string, today?: string): string => {
  const d = parseDay(s);
  if (!d) return 'Date unknown';
  const text = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' }).format(d).replace(',', '');
  const base = today ? parseDay(today) : null;
  if (base && s === today) return `Today · ${text}`;
  if (base && s === localToday(addDays(base, 1))) return `Tomorrow · ${text}`;
  return text;
};

export type DayGroup = { date: string; events: EarningsEvent[] }; // date '' = events whose date could not be read, listed last

// Within a day: companies with an EPS estimate first, then by ticker (the company name is not known for rows that have not loaded yet,
// and a sort that waited for names would shuffle rows as they arrive and make the 25-row pages depend on them).
export const groupByDate = (events: EarningsEvent[]): DayGroup[] => {
  const by = new Map<string, EarningsEvent[]>();
  for (const e of events) {
    const key = parseDay(e.date) ? e.date : '';
    by.set(key, [...(by.get(key) ?? []), e]);
  }
  return [...by.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a < b ? -1 : a > b ? 1 : 0))
    .map(([date, list]) => ({ date, events: [...list].sort((a, b) => Number(b.epsEstimate !== null) - Number(a.epsEstimate !== null) || a.symbol.localeCompare(b.symbol)) }));
};

const HOURS: Record<EarningsHour, string> = { bmo: 'Before market opens', amc: 'After market closes', dmh: 'During market hours' };

export const hourLabel = (hour: string | undefined): string => (hour && HOUR_CODES.includes(hour) ? HOURS[hour as EarningsHour] : 'Time not given');

export const quarterLabel = (e: Pick<EarningsEvent, 'quarter' | 'year'>): string | null => (e.quarter && e.year ? `Q${e.quarter} ${e.year}` : null);

// Finnhub does not state the unit of revenueEstimate / revenueActual. Checked on live data (Deere revenue estimate 10,677,445,374 = 10.7 billion):
// plain currency units, in the company's reporting currency. If that ever changes, change this one constant.
export const REVENUE_SCALE = 1;

const MONEY = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// What goes before an amount, from the company's filing currency (/api/profiles): "$" for USD, the code and a thin space for any other
// three-letter code ("CNY "), nothing while the currency is unknown, missing or odd. USD is never assumed. The code is shown as the
// server sent it (already three upper-case letters): no symbol table, so no wrong guess such as "$" for CAD or "¥" for CNY and JPY.
export const currencyPrefix = (currency?: string): string => (currency === 'USD' ? '$' : currency && /^[A-Z]{3}$/.test(currency) ? currency + '\u2009' : '');

// "$1.93" or "CNY 1.93"; a loss is "-$0.35" or "-CNY 0.35" (a value that rounds to zero is just "$0.00"). Always two decimals, whatever the currency.
export const formatEps = (n: number, currency?: string): string => {
  const abs = MONEY.format(Math.abs(n));
  return (n < 0 && abs !== '0.00' ? '-' : '') + currencyPrefix(currency) + abs;
};

// compact money: "$12.4B", "CNY 2.5B", "$41.2M", "$950K", "$800"; without a currency just "2.5B"
export const formatRevenue = (n: number, currency?: string): string => {
  const v = Math.abs(n * REVENUE_SCALE);
  const [div, unit] = v >= 1e9 ? [1e9, 'B'] : v >= 1e6 ? [1e6, 'M'] : v >= 1e3 ? [1e3, 'K'] : [1, ''];
  const text = String(Number((v / div).toFixed(unit === '' ? 0 : 1))); // one decimal, a trailing .0 dropped
  return (n < 0 && Number(text) !== 0 ? '-' : '') + currencyPrefix(currency) + text + unit;
};

export type Verdict = { kind: 'beat' | 'miss' | 'inline'; label: string };

// Actual against estimate. A gap of at most `tol` is "In line" (EPS: 1 cent; the 1e-9 absorbs float noise such as 1.93 - 1.92).
// Beat or Missed carries the size of the gap, formatted by `fmt`.
export const verdict = (actual: number, estimate: number, tol: number, fmt: (n: number) => string): Verdict => {
  const gap = actual - estimate;
  if (Math.abs(gap) <= tol + 1e-9) return { kind: 'inline', label: 'In line' };
  return gap > 0 ? { kind: 'beat', label: 'Beat by ' + fmt(gap) } : { kind: 'miss', label: 'Missed by ' + fmt(-gap) };
};

// estimate and actual are in the same (filing) currency, so the gap needs no conversion
export const epsVerdict = (actual: number, estimate: number, currency?: string): Verdict => verdict(actual, estimate, 0.01, (n) => formatEps(n, currency));
// revenue has no cent rule: within half a percent of the estimate counts as in line (a choice of this app, see README)
export const revenueVerdict = (actual: number, estimate: number, currency?: string): Verdict => verdict(actual, estimate, Math.abs(estimate) * 0.005, (n) => formatRevenue(n, currency));

// The calendar covers US-listed companies: keep US tickers only (sorted, unique) and say whether any euro-area ticker was left out.
export const earningsTickers = (tickers: string[]): { us: string[]; hasEu: boolean } => {
  const clean = tickers.map((t) => t.trim().toUpperCase()).filter(Boolean);
  return {
    us: [...new Set(clean.filter((t) => regionOfTicker(t) === 'US'))].sort(),
    hasEu: clean.some((t) => regionOfTicker(t) === 'EU'),
  };
};
