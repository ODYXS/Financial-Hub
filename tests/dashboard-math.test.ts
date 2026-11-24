// Dashboard pure helpers: allocation weights add up to 100, the 52-week marker clamps, links are http(s) only.
import { describe, expect, it } from 'vitest';
import { allocationWeights, rangeMarker, safeHttpUrl, toneOf } from '../src/features/dashboard/dashboardMath';

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe('allocationWeights', () => {
  it('adds up to exactly 100 when thirds round badly', () => {
    const w = allocationWeights([1, 1, 1]);
    expect(sum(w)).toBeCloseTo(100, 10);
    expect([...w].sort()).toEqual([33.3, 33.3, 33.4]);
  });
  it('keeps proportions and sums to 100 for uneven values', () => {
    const w = allocationWeights([5000, 3000, 1999.99, 0.01]);
    expect(sum(w)).toBeCloseTo(100, 10);
    expect(w[0]).toBeGreaterThan(w[1]);
  });
  it('gives zero to bad values and all zeros for an empty total', () => {
    expect(allocationWeights([10, -5, NaN, 0])).toEqual([100, 0, 0, 0]);
    expect(allocationWeights([0, 0])).toEqual([0, 0]);
    expect(allocationWeights([])).toEqual([]);
  });
  it('honours the decimals argument', () => {
    expect(allocationWeights([1, 2], 0)).toEqual([33, 67]);
  });
});

describe('rangeMarker', () => {
  it('maps a 0..1 position to percent and clamps outside values', () => {
    expect(rangeMarker(0.25)).toBe(25);
    expect(rangeMarker(-0.2)).toBe(0);
    expect(rangeMarker(1.7)).toBe(100);
  });
  it('shows no marker without a usable position', () => {
    expect(rangeMarker(null)).toBeNull();
    expect(rangeMarker(NaN)).toBeNull();
  });
});

describe('toneOf', () => {
  it('is flat when the shown value rounds to zero', () => {
    expect(toneOf(0.004)).toBe('flat');
    expect(toneOf(-0.004)).toBe('flat');
    expect(toneOf(0.4, 0)).toBe('flat');
    expect(toneOf(0.01)).toBe('gain');
    expect(toneOf(-1)).toBe('loss');
  });
});

describe('safeHttpUrl', () => {
  it('allows http and https only', () => {
    expect(safeHttpUrl('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpUrl('data:text/html,x')).toBeNull();
    expect(safeHttpUrl('not a url')).toBeNull();
  });
});
