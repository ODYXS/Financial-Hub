// Shared helpers for the newsletter digest sources: URL checks, bounded fetch, and text sanitising.
// All feed text is untrusted: tags are stripped here, and the UI escapes again.
import { ProviderError } from '../backoff';

const FETCH_TIMEOUT_MS = 5000;
export const MAX_BYTES = 1_000_000;
export const SUMMARY_MAX = 280;
export const TITLE_MAX = 200;

// Returns the normalised URL when it is https without embedded credentials, otherwise null.
export const httpsUrl = (raw: string | undefined): string | null => {
  try {
    const u = new URL((raw ?? '').trim());
    return u.protocol === 'https:' && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
};

// Link shown on a card: http(s) only (articles still exist on http sites), no credentials.
export const webLink = (raw: string | undefined): string | null => {
  try {
    const u = new URL((raw ?? '').trim());
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password && u.href.length <= 2048 ? u.href : null;
  } catch {
    return null;
  }
};

// GET with a timeout, a final-URL https check (redirects are followed) and a body size cap. Messages carry no URL or body.
export const fetchBounded = async (url: string, init: RequestInit = {}, maxBytes = MAX_BYTES): Promise<string> => {
  let res: Response;
  try {
    res = await fetch(url, { ...init, redirect: 'follow', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch {
    throw new ProviderError('network error or timeout');
  }
  if (res.url && !res.url.startsWith('https://')) {
    await res.body?.cancel();
    throw new ProviderError('redirected to a non-https URL');
  }
  if (!res.ok) {
    await res.body?.cancel();
    throw new ProviderError(`HTTP ${res.status}`);
  }
  try {
    const reader = res.body?.getReader();
    if (!reader) return (await res.text()).slice(0, maxBytes);
    const decoder = new TextDecoder();
    let text = '';
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      text += decoder.decode(value, { stream: true });
      if (bytes >= maxBytes) {
        await reader.cancel(); // oversized: keep what we have, the parsers only use complete items
        break;
      }
    }
    return text.slice(0, maxBytes);
  } catch {
    throw new ProviderError('network error or timeout');
  }
};

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…',
};

// One pass, so "&amp;lt;" becomes "&lt;" and not "<".
export const decodeEntities = (s: string): string =>
  s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]{2,8}));/g, (m, dec: string | undefined, hex: string | undefined, name: string | undefined) => {
    if (name) return NAMED[name] ?? m;
    const cp = dec ? Number(dec) : parseInt(hex ?? '', 16);
    return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : '';
  });

// Needs a letter or "/" after "<", so "5 < 6" survives. Script and style bodies go with their tags.
const stripTags = (s: string): string =>
  s
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?[a-zA-Z][^>]*>/g, ' ');

// Cuts at a word boundary and adds an ellipsis; the result never exceeds max characters.
export const truncate = (s: string, max: number): string => {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd().replace(/[.,;:!?-]+$/, '')}…`;
};

// Raw XML element text -> plain text. CDATA is taken as is, otherwise XML entities are decoded first
// (that turns escaped HTML into HTML), then tags are stripped, then HTML entities are decoded.
export const cleanText = (raw: string, max: number): string => {
  const cdata = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(raw);
  const html = cdata ? (cdata[1] ?? '') : decodeEntities(raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
  // The leading "Reading Time: N minutes" is a WordPress plugin label (the OECD Ecoscope feed has it), not content.
  const text = stripTags(decodeEntities(stripTags(html))).replace(/\s+/g, ' ').trim().replace(/^Reading Time: ?\d+ ?minutes? ?/i, '');
  return truncate(text, max);
};

// Stable card id from source and URL (FNV-1a), so the UI can key lists on it.
export const cardId = (sourceId: string, url: string): string => {
  let h = 0x811c9dc5;
  for (const ch of `${sourceId}|${url}`) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  return `${sourceId}-${h.toString(16).padStart(8, '0')}`;
};

// Valid date -> ISO, else null. Dates in the future are pulled back to now so a bad feed cannot pin itself on top.
export const toIso = (value: string | number): string | null => {
  const ms = typeof value === 'number' ? (value < 1e11 ? value * 1000 : value) : Date.parse(value.trim());
  return Number.isFinite(ms) ? new Date(Math.min(ms, Date.now())).toISOString() : null;
};
