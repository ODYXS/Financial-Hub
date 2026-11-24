// Smooth hash scroll helpers: duration by distance and the easing curve read from a token.
import { describe, expect, it } from 'vitest';
import { bezier, scrollMs } from '../src/lib/scroll';

describe('scrollMs', () => {
  it('grows gently with distance and is capped', () => {
    expect(scrollMs(0, 400, 700)).toBe(300);
    expect(scrollMs(-1000, 400, 700)).toBe(500);
    expect(scrollMs(50000, 400, 700)).toBe(700);
  });
});

describe('bezier', () => {
  it('runs from 0 to 1 and never overshoots the --ease token', () => {
    const ease = bezier('cubic-bezier(.22,1,.36,1)');
    expect(ease(0)).toBeCloseTo(0, 3);
    expect(ease(1)).toBeCloseTo(1, 3);
    expect(ease(0.5)).toBeGreaterThan(0.5);
    for (let t = 0; t <= 1; t += 0.05) expect(ease(t)).toBeLessThanOrEqual(1.0001);
  });
  it('is linear for a value it cannot read', () => {
    expect(bezier('ease')(0.3)).toBe(0.3);
  });
});
