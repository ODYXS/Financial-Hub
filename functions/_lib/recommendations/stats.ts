// Numbers derived from daily closes: annualised volatility, 52-week range and where the price sits in it.

const MIN_CLOSES = 30; // fewer than ~6 weeks of closes is too thin to call a volatility

// Sample stdev of daily log returns * sqrt(252) * 100. null when there is not enough data.
export const annualisedVolPct = (closes: number[], minCloses = MIN_CLOSES): number | null => {
  if (closes.length < Math.max(minCloses, 3)) return null;
  const returns = closes.slice(1).map((c, i) => Math.log(c / closes[i]));
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, r) => a + (r - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance) * Math.sqrt(252) * 100;
};

// Uses the provider's 52-week figures when both exist, else min/max of the closes (null with none).
export const range52 = (high: number | null, low: number | null, closes: number[]): { high: number | null; low: number | null } => {
  if (high !== null && low !== null) return { high, low };
  if (closes.length === 0) return { high: null, low: null };
  return { high: Math.max(...closes), low: Math.min(...closes) };
};

// 0 = at the 52-week low, 1 = at the high; null when the range is missing or flat.
export const rangePositionOf = (price: number | null, high: number | null, low: number | null): number | null => {
  if (price === null || high === null || low === null || high <= low) return null;
  return Math.min(1, Math.max(0, (price - low) / (high - low)));
};
