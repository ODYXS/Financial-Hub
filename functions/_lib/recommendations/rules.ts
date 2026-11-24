// The screening rules, all in one place. Each fired rule adds an id to `rules` and a clause to the rationale.
// Missing input means the rule does not fire. Nothing here ranks or predicts; it only describes.

export type RuleInput = { kind: 'ETF' | 'Stock'; annualisedVolPct: number | null; rangePosition: number | null; beta: number | null };
export type Volatility = 'low' | 'moderate' | 'high';

export const volBand = (pct: number | null): Volatility | null => (pct === null ? null : pct < 15 ? 'low' : pct <= 25 ? 'moderate' : 'high');

const betaBand = (beta: number): { id: string; text: string } =>
  beta < 0.8 ? { id: 'low', text: 'lower than the market' } : beta <= 1.2 ? { id: 'market', text: 'close to the market' } : { id: 'high', text: 'higher than the market' };

const rangeBand = (position: number): { id: string; text: string } =>
  position < 1 / 3 ? { id: 'lower-third', text: 'lower third' } : position > 2 / 3 ? { id: 'upper-third', text: 'upper third' } : { id: 'middle', text: 'middle' };

export const applyRules = (input: RuleInput): { rules: string[]; rationale: string } => {
  const etf = input.kind === 'ETF';
  const rules = [etf ? 'kind:broad-etf' : 'kind:single-stock'];
  const withClauses: string[] = [];
  const vol = volBand(input.annualisedVolPct);
  if (vol !== null && input.annualisedVolPct !== null) {
    rules.push(`vol:${vol}`);
    withClauses.push(`${vol} volatility (${Math.round(input.annualisedVolPct)}%)`);
  }
  if (input.beta !== null) {
    const band = betaBand(input.beta);
    rules.push(`beta:${band.id}`);
    withClauses.push(`a beta of ${input.beta.toFixed(2)} (${band.text})`);
  }
  let rationale = etf ? 'Broad-market ETF' : 'Single stock';
  if (withClauses.length > 0) rationale += ` with ${withClauses.join(' and ')}`;
  if (input.rangePosition !== null) {
    const band = rangeBand(input.rangePosition);
    rules.push(`range:${band.id}`);
    rationale += ` trading in the ${band.text} of its 52-week range`;
  }
  return { rules, rationale: `${rationale}.` };
};
