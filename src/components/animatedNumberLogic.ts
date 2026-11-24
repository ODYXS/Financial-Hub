// Pure logic behind AnimatedNumber: formatting a value into parts, splitting the parts into digit and static tokens with stable keys,
// choosing which way and how far each digit column rolls, and merging old and new tokens so columns can slide in and out.

export type NumberStyle = { currency?: string; decimals?: number; signDisplay?: Intl.NumberFormatOptions['signDisplay']; compact?: boolean; locale?: string };

export type Token = { key: string; kind: 'digit'; digit: number } | { key: string; kind: 'text'; text: string };
export type Slot = Token & { fresh?: boolean; exiting?: boolean };
export type Dir = -1 | 0 | 1;

export const makeFormatter = ({ currency, decimals, signDisplay, compact, locale }: NumberStyle) =>
  new Intl.NumberFormat(locale, {
    style: currency ? 'currency' : 'decimal',
    currency,
    // a currency keeps its fixed digits; a plain number stays as typed unless told; compact keeps one decimal at most
    ...(decimals !== undefined ? { minimumFractionDigits: decimals, maximumFractionDigits: decimals } : compact ? { maximumFractionDigits: 1 } : {}),
    notation: compact ? 'compact' : 'standard',
    signDisplay,
  });

// Digits in an integer part are keyed by their place counted from the decimal point (d0 = units), so a column keeps its identity when the
// number gains or loses digits on the left. Fraction digits are keyed by index, group separators by the place they sit before.
export const tokenise = (parts: Intl.NumberFormatPart[], prefix = '', suffix = ''): Token[] => {
  let place = parts.reduce((n, p) => n + (p.type === 'integer' ? p.value.length : 0), 0);
  const seen: Record<string, number> = {};
  const out: Token[] = [];
  if (prefix) out.push({ key: 'prefix', kind: 'text', text: prefix });
  parts.forEach((p) => {
    if (p.type === 'integer') {
      for (const ch of p.value) out.push({ key: `d${--place}`, kind: 'digit', digit: Number(ch) });
    } else if (p.type === 'fraction') {
      [...p.value].forEach((ch, i) => out.push({ key: `f${(seen.f ?? 0) + i}`, kind: 'digit', digit: Number(ch) }));
      seen.f = (seen.f ?? 0) + p.value.length;
    } else {
      const key = p.type === 'group' ? `g${place}` : `${p.type}${(seen[p.type] = (seen[p.type] ?? -1) + 1)}`;
      out.push({ key, kind: 'text', text: p.value });
    }
  });
  if (suffix) out.push({ key: 'suffix', kind: 'text', text: suffix });
  return out;
};

export const tokensText = (tokens: Token[]): string => tokens.map((t) => (t.kind === 'digit' ? String(t.digit) : t.text)).join('');

// which way the whole number moved: 1 grew, -1 shrank, 0 unchanged
export const direction = (from: number, to: number): Dir => (to > from ? 1 : to < from ? -1 : 0);

// A digit strip holds 0-9 three times and rests on the middle copy (index 10 + digit). Returns the strip index to roll to so the column always
// travels the way the number moved (a 9 -> 0 carry on a growing number goes on up, not back down); 10 + digit when it should not move.
export const rollTarget = (from: number, to: number, dir: Dir): number => {
  if (from === to || dir === 0) return 10 + to;
  if (dir > 0) return to > from ? 10 + to : 20 + to;
  return to < from ? 10 + to : to;
};

// Old slots plus new tokens, in display order: every new token is a slot (fresh when its key was not there), and old slots that are gone stay
// in place flagged exiting so they can shrink away. keepExiting=false drops them at once (reduced motion).
export const mergeSlots = (prev: Slot[], next: Token[], keepExiting = true): Slot[] => {
  const nextKeys = new Set(next.map((t) => t.key));
  const prevKeys = new Set(prev.map((s) => s.key));
  const out: Slot[] = [];
  let at = 0;
  const flush = (upTo: number) => {
    for (; at < upTo; at++) if (keepExiting && !nextKeys.has(prev[at].key)) out.push({ ...prev[at], exiting: true, fresh: false });
  };
  next.forEach((t) => {
    const found = prevKeys.has(t.key) ? prev.findIndex((s, i) => i >= at && s.key === t.key) : -1;
    if (found >= 0) {
      flush(found);
      at = found + 1;
      out.push({ ...t, fresh: false });
    } else {
      out.push({ ...t, fresh: true });
    }
  });
  flush(prev.length);
  return out;
};

// strong ease-out for the count-up (t and result are 0 to 1)
export const easeOutQuart = (t: number): number => 1 - (1 - Math.min(1, Math.max(0, t))) ** 4;
