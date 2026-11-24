// Pure chart maths: nice ticks, the monotone cubic path, x label thinning, pointer to index, keys, series morph and flatten.
import { describe, expect, it } from 'vitest';
import { curvePath, flattenValues, lerpValues, monotonePath, nearestIndex, niceStep, niceTicks, resample, stepIndex, thinLabels, valueAt } from '../src/components/charts/chartMath';
import type { Pt } from '../src/components/charts/chartMath';

const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe('niceTicks', () => {
  it('starts at 0 and ends at or above the max in 1-2-5 steps', () => {
    expect(niceTicks(0, 1000)).toEqual([0, 500, 1000]);
    expect(niceTicks(0, 87)).toEqual([0, 50, 100]);
    expect(niceTicks(0, 100)).toEqual([0, 50, 100]);
  });
  it('covers negative ranges and fractions without float noise', () => {
    expect(niceTicks(-30, 70)).toEqual([-50, 0, 50, 100]);
    expect(niceTicks(0, 0.3)).toEqual([0, 0.1, 0.2, 0.3]);
  });
  it('opens up a flat range and survives bad input', () => {
    expect(niceTicks(0, 0)).toEqual([0, 0.5, 1]);
    const flat = niceTicks(40, 40);
    expect(flat[0]).toBeLessThan(40);
    expect(flat[flat.length - 1]).toBeGreaterThan(40);
    expect(niceTicks(NaN, NaN).length).toBeGreaterThan(1);
  });
  it('niceStep rounds up to 1, 2, 5, 10', () => {
    expect([niceStep(0.8), niceStep(1.5), niceStep(3), niceStep(7), niceStep(0), niceStep(250)]).toEqual([1, 2, 5, 10, 1, 500]);
  });
});

describe('monotonePath', () => {
  const step: Pt[] = [[0, 100], [10, 100], [20, 0], [30, 0], [40, 0]];
  it('never overshoots a step: every y stays inside the data range', () => {
    const ys = numbers(monotonePath(step)).filter((_, i) => i % 2 === 1);
    // M x y then C x1 y1 x2 y2 x y: the y numbers are the odd positions
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(100);
  });
  it('is flat on a flat run (zero slope) and passes through every point', () => {
    const d = monotonePath(step);
    expect(d.startsWith('M0,100C')).toBe(true);
    for (const [x, y] of step) expect(d).toContain(`${x},${y}`);
  });
  it('keeps a monotone rise monotone', () => {
    const rise: Pt[] = [[0, 0], [1, 1], [2, 8], [3, 9], [4, 40]];
    const d = monotonePath(rise);
    const ends = d.split('C').slice(1).map((s) => s.trim().split(' ')[2]).map((p) => Number(p.split(',')[1]));
    expect(ends).toEqual([1, 8, 9, 40]);
    const all = numbers(d);
    for (let i = 3; i < all.length; i += 6) expect(all[i]).toBeGreaterThanOrEqual(0);
  });
  it('falls back to straight segments under three points', () => {
    expect(monotonePath([[0, 1], [5, 2]])).toBe('M0,1L5,2');
    expect(curvePath([], 'smooth')).toBe('');
    expect(curvePath([[0, 0], [1, 1], [2, 0]], 'linear')).toBe('M0,0L1,1L2,0');
  });
});

describe('thinLabels', () => {
  it('keeps labels at least minGap apart and starts at the first point', () => {
    const out = thinLabels(31, 300);
    expect(out[0]).toBe(0);
    out.slice(1).forEach((i, k) => expect((i - out[k]) * (300 / 30)).toBeGreaterThanOrEqual(76));
  });
  it('shows every point when there is room, and adds the last when it fits', () => {
    expect(thinLabels(4, 600)).toEqual([0, 1, 2, 3]);
    expect(thinLabels(31, 300)).toEqual([0, 10, 20, 30]);
    expect(thinLabels(1, 100)).toEqual([0]);
    expect(thinLabels(0, 100)).toEqual([]);
  });
  it('drops a last label that would crowd the previous one', () => {
    const out = thinLabels(26, 250); // step 10 at 10px a point, 25 is only 50px from 20
    expect(out).toEqual([0, 10, 20]);
  });
});

describe('nearestIndex and stepIndex', () => {
  it('maps an x to the nearest point and clamps outside the plot', () => {
    expect(nearestIndex(48, 48, 200, 5)).toBe(0);
    expect(nearestIndex(148, 48, 200, 5)).toBe(2);
    expect(nearestIndex(130, 48, 200, 5)).toBe(2);
    expect(nearestIndex(-50, 48, 200, 5)).toBe(0);
    expect(nearestIndex(900, 48, 200, 5)).toBe(4);
    expect(nearestIndex(10, 48, 200, 1)).toBe(0);
  });
  it('moves by one, a sixth, to the ends, and ignores other keys', () => {
    expect(stepIndex('ArrowRight', 3, 30)).toBe(4);
    expect(stepIndex('ArrowLeft', 0, 30)).toBe(0);
    expect(stepIndex('PageUp', 3, 30)).toBe(8);
    expect(stepIndex('PageDown', 3, 30)).toBe(0);
    expect(stepIndex('Home', 9, 30)).toBe(0);
    expect(stepIndex('End', 9, 30)).toBe(30);
    expect(stepIndex('a', 9, 30)).toBeNull();
  });
});

describe('series interpolation', () => {
  it('lerpValues goes from one shape to the next', () => {
    expect(lerpValues([0, 10], [10, 30], 0)).toEqual([0, 10]);
    expect(lerpValues([0, 10], [10, 30], 0.5)).toEqual([5, 20]);
    expect(lerpValues([0, 10], [10, 30], 1)).toEqual([10, 30]);
  });
  it('re-samples a different length by position', () => {
    expect(resample([0, 10, 20], 5)).toEqual([0, 5, 10, 15, 20]);
    expect(lerpValues([0, 10], [0, 0, 0], 0)).toEqual([0, 5, 10]);
    expect(resample([], 3)).toEqual([0, 0, 0]);
  });
  it('flattenValues pulls a series onto its baseline', () => {
    expect(flattenValues([10, 20], 0, 1)).toEqual([10, 20]);
    expect(flattenValues([10, 20], 0, 0.5)).toEqual([5, 10]);
    expect(flattenValues([10, 20], 4, 0)).toEqual([4, 4]);
  });
  it('valueAt reads between two points', () => {
    expect(valueAt([0, 10, 20], 0.5)).toBe(5);
    expect(valueAt([0, 10, 20], 5)).toBe(20);
    expect(valueAt([7], 0)).toBe(7);
  });
});
