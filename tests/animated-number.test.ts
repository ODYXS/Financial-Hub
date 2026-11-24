// AnimatedNumber logic: parts to digit and static tokens with stable keys, roll direction and target, slot merging when the digit count changes.
import { describe, expect, it } from 'vitest';
import { direction, easeOutQuart, makeFormatter, mergeSlots, rollTarget, tokenise, tokensText } from '../src/components/animatedNumberLogic';

const tokens = (value: number, style = {}, prefix = '', suffix = '') => tokenise(makeFormatter({ locale: 'en-US', ...style }).formatToParts(value), prefix, suffix);

describe('tokenise', () => {
  it('splits a currency into static symbol, separators and one token per digit', () => {
    const t = tokens(1234.5, { currency: 'EUR', decimals: 2 });
    expect(tokensText(t)).toBe('€1,234.50');
    expect(t.filter((x) => x.kind === 'digit').map((x) => x.key)).toEqual(['d3', 'd2', 'd1', 'd0', 'f0', 'f1']);
    expect(t.filter((x) => x.kind === 'text').map((x) => x.key)).toEqual(['currency0', 'g3', 'decimal0']);
  });

  it('keys digits by place from the right so columns survive a change of length', () => {
    const keys = (v: number) => tokens(v).filter((x) => x.kind === 'digit').map((x) => x.key);
    expect(keys(999)).toEqual(['d2', 'd1', 'd0']);
    expect(keys(1000)).toEqual(['d3', 'd2', 'd1', 'd0']);
  });

  it('keeps the sign, compact suffix, prefix and suffix as static text', () => {
    expect(tokensText(tokens(-5, { signDisplay: 'exceptZero' }))).toBe('-5');
    expect(tokensText(tokens(5, { signDisplay: 'exceptZero' }))).toBe('+5');
    expect(tokensText(tokens(1500, { compact: true }))).toBe('1.5K');
    const t = tokens(7, { decimals: 1 }, 'x', '%');
    expect(tokensText(t)).toBe('x7.0%');
    expect(t[0]).toEqual({ key: 'prefix', kind: 'text', text: 'x' });
    expect(t[t.length - 1]).toEqual({ key: 'suffix', kind: 'text', text: '%' });
  });
});

describe('roll', () => {
  it('gives the direction of the whole number', () => {
    expect([direction(1, 2), direction(2, 1), direction(2, 2)]).toEqual([1, -1, 0]);
  });

  it('rolls up past the wrap on a growing number and down past it on a shrinking one', () => {
    expect(rollTarget(3, 7, 1)).toBe(17);
    expect(rollTarget(9, 0, 1)).toBe(20);
    expect(rollTarget(0, 9, -1)).toBe(9);
    expect(rollTarget(7, 3, -1)).toBe(13);
    expect(rollTarget(4, 4, 1)).toBe(14);
  });

  it('never leaves the 30-line strip', () => {
    for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) for (const d of [-1, 0, 1] as const) expect([rollTarget(a, b, d) >= 0, rollTarget(a, b, d) < 30]).toEqual([true, true]);
  });

  it('lands on the right glyph', () => {
    for (let a = 0; a < 10; a++) for (let b = 0; b < 10; b++) for (const d of [-1, 0, 1] as const) expect(rollTarget(a, b, d) % 10).toBe(b);
  });
});

describe('mergeSlots', () => {
  it('flags new columns fresh and keeps old ones in place, exiting', () => {
    const grow = mergeSlots(tokens(999), tokens(1000));
    expect(grow.map((s) => [s.key, s.fresh ? 'new' : 'same'])).toEqual([['d3', 'new'], ['g3', 'new'], ['d2', 'same'], ['d1', 'same'], ['d0', 'same']]);
    const shrink = mergeSlots(tokens(1000), tokens(999));
    expect(shrink.map((s) => [s.key, s.exiting ? 'out' : 'same'])).toEqual([['d3', 'out'], ['g3', 'out'], ['d2', 'same'], ['d1', 'same'], ['d0', 'same']]);
  });

  it('drops leaving slots at once when asked (reduced motion)', () => {
    expect(mergeSlots(tokens(1000), tokens(999), false).map((s) => s.key)).toEqual(['d2', 'd1', 'd0']);
  });

  it('identical tokens give identical slots, none fresh or exiting', () => {
    expect(mergeSlots(tokens(42), tokens(42)).every((s) => !s.fresh && !s.exiting)).toBe(true);
  });
});

describe('easeOutQuart', () => {
  it('runs from 0 to 1 and is steep first', () => {
    expect([easeOutQuart(0), easeOutQuart(1), easeOutQuart(-1), easeOutQuart(2)]).toEqual([0, 1, 0, 1]);
    expect(easeOutQuart(0.25)).toBeGreaterThan(0.6);
  });
});
