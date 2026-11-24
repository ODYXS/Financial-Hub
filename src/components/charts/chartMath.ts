// Pure helpers for the line chart and the sparkline: nice axis ticks, curve paths (monotone cubic never overshoots), x label thinning,
// pointer and key to point index, and the interpolation behind morphing and flattening a series. No DOM, no React.

export type Pt = readonly [number, number];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (n: number) => String(Math.round(n * 100) / 100);

// the next 1, 2, 5 or 10 times a power of ten at or above raw
export const niceStep = (raw: number): number => {
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
};

// round numbers that cover min..max, about `count` steps apart; a flat range is opened up so the line sits mid-plot
export const niceTicks = (min: number, max: number, count = 4): number[] => {
  let lo = Number.isFinite(min) ? min : 0;
  let hi = Number.isFinite(max) ? max : 1;
  if (lo > hi) [lo, hi] = [hi, lo];
  if (lo === hi) {
    if (lo === 0) hi = 1;
    else {
      const pad = Math.abs(lo) / 2;
      lo -= pad;
      hi += pad;
    }
  }
  const step = niceStep((hi - lo) / count);
  const first = Math.floor(lo / step + 1e-9);
  const last = Math.ceil(hi / step - 1e-9);
  return Array.from({ length: last - first + 1 }, (_, k) => Number(((first + k) * step).toPrecision(12)));
};

const linear = (pts: readonly Pt[]) => `M${pts.map(([x, y]) => `${num(x)},${num(y)}`).join('L')}`;

// Fritsch-Carlson monotone cubic: the curve never leaves the range of its two neighbouring points, so a step never rings
export const monotonePath = (pts: readonly Pt[]): string => {
  const n = pts.length;
  if (n < 3) return linear(pts);
  const dx = pts.slice(1).map((p, i) => p[0] - pts[i][0]);
  const sec = pts.slice(1).map((p, i) => (dx[i] ? (p[1] - pts[i][1]) / dx[i] : 0));
  const m = pts.map((_, i) => (i === 0 ? sec[0] : i === n - 1 ? sec[n - 2] : sec[i - 1] * sec[i] <= 0 ? 0 : (sec[i - 1] + sec[i]) / 2));
  sec.forEach((d, i) => {
    if (d === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      return;
    }
    const a = m[i] / d;
    const b = m[i + 1] / d;
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d;
      m[i + 1] = t * b * d;
    }
  });
  const seg = pts.slice(1).map(([x, y], i) => {
    const [x0, y0] = pts[i];
    const h = dx[i] / 3;
    return `C${num(x0 + h)},${num(y0 + m[i] * h)} ${num(x - h)},${num(y - m[i + 1] * h)} ${num(x)},${num(y)}`;
  });
  return `M${num(pts[0][0])},${num(pts[0][1])}${seg.join('')}`;
};

export type Curve = 'smooth' | 'linear';
export const curvePath = (pts: readonly Pt[], curve: Curve): string => (pts.length === 0 ? '' : curve === 'linear' ? linear(pts) : monotonePath(pts));

// which x labels to draw: a round step (1, 2, 5, 10...) so no two are closer than minGap px, always from the first point; the last one only if it has room
export const thinLabels = (count: number, plotW: number, minGap = 76): number[] => {
  if (count <= 0) return [];
  if (count === 1) return [0];
  const per = plotW / (count - 1);
  const step = niceStep(Math.max(1, minGap / Math.max(per, 1e-6)));
  const out: number[] = [];
  for (let i = 0; i < count; i += step) out.push(i);
  const shown = out[out.length - 1];
  if (shown !== count - 1 && (count - 1 - shown) * per >= minGap) out.push(count - 1);
  return out;
};

// the point nearest to a pointer x (same space as left), for a plot starting at left and plotW wide with count evenly spaced points
export const nearestIndex = (x: number, left: number, plotW: number, count: number): number =>
  count <= 1 || plotW <= 0 ? 0 : clamp(Math.round(((x - left) / plotW) * (count - 1)), 0, count - 1);

// where a key moves the active point (null = not a movement key); PageUp / PageDown jump about a sixth of the range
export const stepIndex = (key: string, at: number, last: number): number | null => {
  const page = Math.max(1, Math.round(last / 6));
  const next =
    key === 'ArrowRight' || key === 'ArrowUp' ? at + 1 : key === 'ArrowLeft' || key === 'ArrowDown' ? at - 1 : key === 'PageUp' ? at + page : key === 'PageDown' ? at - page : key === 'Home' ? 0 : key === 'End' ? last : null;
  return next === null ? null : clamp(next, 0, last);
};

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeOutCubic = (t: number) => 1 - (1 - clamp(t, 0, 1)) ** 3;

// a series re-sampled to n points by position (so a 30 year line can morph into a 20 year one)
export const resample = (values: readonly number[], n: number): number[] => {
  if (values.length === n || values.length === 0) return values.length === 0 ? Array(n).fill(0) : [...values];
  if (values.length === 1) return Array(n).fill(values[0]);
  return Array.from({ length: n }, (_, i) => {
    const p = (i / Math.max(n - 1, 1)) * (values.length - 1);
    const k = Math.min(Math.floor(p), values.length - 2);
    return lerp(values[k], values[k + 1], p - k);
  });
};

// the in-between shape while one series morphs into another (t 0 = from, 1 = to)
export const lerpValues = (from: readonly number[], to: readonly number[], t: number): number[] => {
  const a = resample(from, to.length);
  return to.map((v, i) => lerp(a[i], v, t));
};

// a series pulled to its baseline: vis 1 = as is, 0 = flat on the baseline (a hidden series)
export const flattenValues = (values: readonly number[], baseline: number, vis: number): number[] => values.map((v) => baseline + (v - baseline) * vis);

// the value of a series between two points, at a fractional index
export const valueAt = (values: readonly number[], index: number): number => {
  if (values.length === 0) return 0;
  const i = clamp(index, 0, values.length - 1);
  const k = Math.min(Math.floor(i), values.length - 2);
  return k < 0 ? values[0] : lerp(values[k], values[k + 1], i - k);
};
