// Plain-words labels for the rule ids the server emits (functions/_lib/recommendations/rules.ts).
const LABELS: Record<string, string> = {
  'kind:broad-etf': 'Broad-market ETF',
  'kind:single-stock': 'Single stock',
  'vol:low': 'Low volatility',
  'vol:moderate': 'Moderate volatility',
  'vol:high': 'High volatility',
  'beta:low': 'Moves less than the market',
  'beta:market': 'Moves with the market',
  'beta:high': 'Moves more than the market',
  'range:lower-third': 'Lower third of 52-week range',
  'range:middle': 'Middle of 52-week range',
  'range:upper-third': 'Upper third of 52-week range',
};

// Unknown ids (a newer server) become readable words, never the raw "group:value" form.
export const ruleLabel = (id: string): string => {
  const known = LABELS[id];
  if (known) return known;
  const text = id.replace(/[:_-]+/g, ' ').trim().toLowerCase();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Other rule';
};
