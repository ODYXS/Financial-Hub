// Pure maths behind DonutChart: dropping bad values, grouping small parts into "Other", arc angles with gaps, the ring-segment path,
// the legend shares (adding up to exactly 100) and stable colour slots per key. No DOM, no React.

export type DonutDatum = { key: string; label: string; value: number; color?: string };
export type DonutPart = DonutDatum & { members?: DonutDatum[] }; // members: what an "Other" part holds
export type Span = { start: number; end: number }; // radians clockwise from 12 o'clock

export const OTHER_KEY = 'other';
const TAU = Math.PI * 2;
const FULL = TAU - 0.0005; // a lone segment cannot be one arc of exactly 360 degrees

export const usable = (data: DonutDatum[]): DonutDatum[] => data.filter((d) => Number.isFinite(d.value) && d.value > 0);

// Biggest first. Parts under `groupBelow` of the total, and everything past `maxSegments - 1`, merge into one "Other" part
// (kept last). A single leftover is shown as itself, never as an "Other" of one.
export const groupParts = (data: DonutDatum[], groupBelow = 0.04, maxSegments = 6, otherLabel = 'Other'): DonutPart[] => {
  const sorted = usable(data).sort((a, b) => b.value - a.value);
  const total = sorted.reduce((s, d) => s + d.value, 0);
  let keep = sorted.filter((d) => d.value / total >= groupBelow);
  let rest = sorted.filter((d) => d.value / total < groupBelow);
  const room = Math.max(1, maxSegments);
  if (keep.length > room) {
    rest = [...keep.slice(room - 1), ...rest];
    keep = keep.slice(0, room - 1);
  }
  if (rest.length === 1) return [...keep, rest[0]];
  if (rest.length === 0) return keep;
  return [...keep, { key: OTHER_KEY, label: otherLabel, value: rest.reduce((s, d) => s + d.value, 0), members: rest }];
};

// One span per value, in order. `gap` radians are taken out between neighbours (half off each side); a value of 0 (a hidden part) is a
// zero-width span sitting on the boundary, so it can open from and close to that spot. One part alone fills the ring with no gap.
export const arcSpans = (values: number[], gap: number): Span[] => {
  const total = values.reduce((s, v) => s + (v > 0 ? v : 0), 0);
  if (total <= 0) return values.map(() => ({ start: 0, end: 0 }));
  if (values.filter((v) => v > 0).length === 1) {
    const only = values.findIndex((v) => v > 0);
    return values.map((_, i) => ({ start: 0, end: i === only ? FULL : 0 }));
  }
  let at = 0;
  return values.map((v) => {
    if (!(v > 0)) return { start: at, end: at };
    const sweep = (v / total) * TAU;
    const span = { start: at + gap / 2, end: Math.max(at + gap / 2, at + sweep - gap / 2) };
    at += sweep;
    return span;
  });
};

export const midAngle = (s: Span): number => (s.start + s.end) / 2;

const num = (n: number) => (Math.round(n * 100) / 100).toString();

// A ring segment between radii inner and outer. Empty string when it has no width (a hidden part).
export const arcPath = (cx: number, cy: number, outer: number, inner: number, a0: number, a1: number): string => {
  if (!(a1 - a0 > 1e-4)) return '';
  const p = (r: number, a: number) => `${num(cx + r * Math.sin(a))} ${num(cy - r * Math.cos(a))}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(outer, a0)}A${num(outer)} ${num(outer)} 0 ${large} 1 ${p(outer, a1)}L${p(inner, a1)}A${num(inner)} ${num(inner)} 0 ${large} 0 ${p(inner, a0)}Z`;
};

// Whole percents that add up to exactly 100 (largest remainder). Zero and bad values weigh 0.
export const shares = (values: number[]): number[] => {
  const clean = values.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = clean.reduce((a, b) => a + b, 0);
  if (total === 0) return clean.map(() => 0);
  const exact = clean.map((v) => (v / total) * 100);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  exact
    .map((e, i) => ({ i, frac: e - out[i] }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i)
    .forEach(({ i }) => {
      if (left > 0 && clean[i] > 0) {
        out[i] += 1;
        left -= 1;
      }
    });
  return out;
};

// A key keeps its colour slot once given (the map is filled in place); a new key takes the lowest free slot, then wraps round.
export const assignSlots = (slots: Map<string, number>, keys: string[], size: number): number[] =>
  keys.map((key) => {
    let slot = slots.get(key);
    if (slot === undefined) {
      const used = new Set(slots.values());
      slot = Array.from({ length: size }, (_, i) => i).find((i) => !used.has(i)) ?? slots.size % size;
      slots.set(key, slot);
    }
    return slot;
  });

// the next key from `from` in `step` direction, looping; -1 when there is nothing
export const stepIndex = (from: number, step: number, count: number): number => (count <= 0 ? -1 : (((from + step) % count) + count) % count);
