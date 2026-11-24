// Small pure helpers for the dashboard UI: allocation weights, 52-week marker, gain tone, safe links and safe money text.

// Percent weights of `values`, rounded to `decimals` places so that they add up to exactly 100 (largest remainder).
// Negative, zero and non-finite values weigh 0. An all-zero input gives all zeros.
export const allocationWeights = (values: number[], decimals = 1): number[] => {
  const clean = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = clean.reduce((a, b) => a + b, 0);
  if (total === 0) return clean.map(() => 0);
  const unit = 10 ** decimals;
  const exact = clean.map((v) => (v / total) * 100 * unit);
  const units = exact.map(Math.floor);
  let left = 100 * unit - units.reduce((a, b) => a + b, 0);
  exact
    .map((e, i) => ({ i, frac: e - units[i] }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i)
    .forEach(({ i }) => {
      if (left > 0 && clean[i] > 0) {
        units[i] += 1;
        left -= 1;
      }
    });
  return units.map((u) => u / unit);
};

// Where the marker sits on the 52-week bar, 0 to 100 percent; null (no marker) when the position is missing or not a number.
export const rangeMarker = (position: number | null): number | null =>
  position === null || !Number.isFinite(position) ? null : Math.min(100, Math.max(0, position * 100));

export type Tone = 'gain' | 'loss' | 'flat';

// tone by the value as it will be shown: anything that rounds to 0 at `digits` places is flat (no arrow direction, no sign)
export const toneOf = (n: number, digits = 2): Tone => {
  const r = Math.round(n * 10 ** digits);
  return r > 0 ? 'gain' : r < 0 ? 'loss' : 'flat';
};

// Only http(s) links from outside data become an href; anything else (javascript:, data:, junk) is dropped.
export const safeHttpUrl = (raw: string): string | null => {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
};

// Intl throws on a malformed currency code from outside data; never let that blank the page.
export const safeMoney = (format: (amount: number, currency?: string) => string, amount: number, currency?: string): string => {
  try {
    return format(amount, currency);
  } catch {
    return `${amount} ${currency ?? ''}`.trim();
  }
};

// Segment colour i of n: a ramp from the accent towards the ink, both tokens, so Night and Day follow. Light-on-dark and dark-on-pale
// stay above 3:1 against the room at every step.
export const segmentColour = (i: number, n: number): string => `color-mix(in oklab, var(--accent) ${100 - (n < 2 ? 0 : Math.round((i / (n - 1)) * 80))}%, var(--ink))`;

// today as YYYY-MM-DD in the local calendar (the form's default buy date)
export const localToday = (now: Date = new Date()): string => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
