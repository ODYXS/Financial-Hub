// ruleLabel: every id the server can emit has a plain label, and unknown ids never show a colon.
import { describe, expect, it } from 'vitest';
import { applyRules } from '../functions/_lib/recommendations/rules';
import { ruleLabel } from '../src/features/dashboard/ruleLabel';

describe('ruleLabel', () => {
  it('labels every rule id applyRules can emit', () => {
    const ids = new Set<string>();
    for (const kind of ['ETF', 'Stock'] as const)
      for (const annualisedVolPct of [null, 10, 20, 30])
        for (const rangePosition of [null, 0.1, 0.5, 0.9])
          for (const beta of [null, 0.5, 1, 1.5]) applyRules({ kind, annualisedVolPct, rangePosition, beta }).rules.forEach((r) => ids.add(r));
    expect(ids.size).toBe(11);
    for (const id of ids) {
      expect(ruleLabel(id)).not.toContain(':');
      expect(ruleLabel(id)).not.toBe(id);
    }
    expect(ruleLabel('range:upper-third')).toBe('Upper third of 52-week range');
  });

  it('turns unknown ids into readable words', () => {
    expect(ruleLabel('esg:high-score')).toBe('Esg high score');
    expect(ruleLabel('')).toBe('Other rule');
  });
});
