// Pure helpers of the smooth hash scroll (app/useHashScroll.ts): how long a scroll takes and the easing curve read from a CSS token.

// gentle with distance: 0.75 * short duration for a hop, then +0.2ms per px, never longer than the long duration (both in ms)
export const scrollMs = (distance: number, short: number, long: number) => Math.min(long, short * 0.75 + Math.abs(distance) * 0.2);

// progress -> eased progress for a CSS cubic-bezier(x1, y1, x2, y2) string such as the --ease token; a string it cannot read is linear
export const bezier = (css: string) => {
  const m = css.match(/cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/);
  if (!m) return (t: number) => t;
  const [x1, y1, x2, y2] = m.slice(1).map(Number);
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  return (t: number) => {
    let [lo, hi] = [0, 1];
    for (let i = 0; i < 24; i++) { // bisection: the curve is monotonic in x for the tokens
      const mid = (lo + hi) / 2;
      if (at(x1, x2, mid) < t) lo = mid; else hi = mid;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
};
