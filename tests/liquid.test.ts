// Liquid indicator helper: the roving-key index.
import { describe, expect, it } from 'vitest';
import { stepIndex } from '../src/lib/liquid';

describe('stepIndex', () => {
  it('wraps the arrows and jumps on Home / End', () => {
    expect(stepIndex('ArrowRight', 4, 5)).toBe(0);
    expect(stepIndex('ArrowUp', 0, 5)).toBe(4);
    expect(stepIndex('Home', 3, 5)).toBe(0);
    expect(stepIndex('End', 0, 5)).toBe(4);
  });
  it('ignores other keys', () => {
    expect(stepIndex('a', 0, 5)).toBe(-1);
  });
});
