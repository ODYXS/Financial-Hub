// Pure helpers for the newsletter page: tolerant parsing of feed data, relative and absolute times, source counts, earnings windows,
// grouping by date and hour labels. Nothing here touches the DOM or the network.
import type { DigestCard, DigestCategory, DigestSource, EarningsEvent } from '../../lib/apiTypes';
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

export const cleanEvents = (raw: unknown): EarningsEvent[] =>
  (Array.isArray(raw) ? raw : []).flatMap((e: Partial<Record<keyof EarningsEvent, unknown>> | null) =>
    e && isStr(e.symbol) && e.symbol.trim() !== '' && isStr(e.date)
      ? [{ symbol: e.symbol.trim().toUpperCase(), date: e.date, epsEstimate: typeof e.epsEstimate === 'number' && Number.isFinite(e.epsEstimate) ? e.epsEstimate : null, ...(isStr(e.hour) && e.hour.trim() ? { hour: e.hour.trim() } : {}) }]
      : [],
  );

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

export const formatDay = (s: string): string => {
  const d = parseDay(s);
  return d ? new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }).format(d) : 'Date unknown';
};

export type DayGroup = { date: string; events: EarningsEvent[] }; // date '' = events whose date could not be read, listed last

export const groupByDate = (events: EarningsEvent[]): DayGroup[] => {
  const by = new Map<string, EarningsEvent[]>();
  for (const e of events) {
    const key = parseDay(e.date) ? e.date : '';
    by.set(key, [...(by.get(key) ?? []), e]);
  }
  return [...by.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a < b ? -1 : a > b ? 1 : 0))
    .map(([date, list]) => ({ date, events: [...list].sort((a, b) => a.symbol.localeCompare(b.symbol)) }));
};

const HOURS: Record<string, string> = { bmo: 'Before market open', amc: 'After market close', dmh: 'During market hours' };

// known codes get words; anything else is shown as the server sent it (React escapes it); none gives null
export const hourLabel = (hour: string | undefined): string | null => {
  const h = hour?.trim();
  return h ? (HOURS[h.toLowerCase()] ?? h.slice(0, 24)) : null;
};

export const formatEps = (n: number | null): string => (n === null || !Number.isFinite(n) ? 'n/a' : new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n));

// The calendar covers US-listed companies: keep US tickers only (sorted, unique) and say whether any euro-area ticker was left out.
export const earningsTickers = (tickers: string[]): { us: string[]; hasEu: boolean } => {
  const clean = tickers.map((t) => t.trim().toUpperCase()).filter(Boolean);
  return {
    us: [...new Set(clean.filter((t) => regionOfTicker(t) === 'US'))].sort(),
    hasEu: clean.some((t) => regionOfTicker(t) === 'EU'),
  };
};
