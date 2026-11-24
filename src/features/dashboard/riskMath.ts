// Pure maths of the Risk check: a rule-based, deterministic reading of the portfolio the page already holds (priced rows, the evolution series).
// No network, no DOM, no model, no advice: six factors, each with a status, a rule text and the real numbers behind it, combined into a 0..100 score.
// Every threshold and weight is in RISK_RULES below: that one object is what to edit to tune the check.
import type { PortfolioPoint } from '../../lib/portfolioSeries';
import type { PortfolioRow, Region } from '../../lib/portfolio';
import { pricedHoldings, REGION_LABEL } from './holdingsMath';
import type { Holding } from './holdingsMath';

export type RiskStatus = 'ok' | 'watch' | 'alert' | 'unknown'; // unknown: no data, neutral, left out of the score
export type RiskLevel = 'low' | 'moderate' | 'elevated' | 'high' | 'unknown';
export type FactorId = 'concentration' | 'diversification' | 'region' | 'currency' | 'volatility' | 'drawdown';
export type Kind = 'ETF' | 'Stock';

export type Factor = {
  id: FactorId;
  title: string;
  value: string; // the headline figure in words
  status: RiskStatus;
  statusLabel: string; // the status as text, so colour is never the only signal
  rule: string; // the threshold, as shown to the user
  numbers: Record<string, number>; // the real figures behind the value
  tag?: string; // concentration: the biggest ticker; region: its code; currency: the display currency
  clause: string | null; // a fragment for the summary sentence, only when the factor is triggered
  weight: number;
  risk: number | null; // 0 (nothing) to 1 (worst); null when unknown
};

export type Coverage = {
  holdings: number; // distinct priced tickers the check is based on
  stale: number; // positions left out for lack of a live price (same count as the stats band)
  classified: number; // holdings found in the curated list (ETF or stock)
  unclassified: number; // holdings not in the curated list: never guessed
  historyPoints: number; // price days behind volatility and drawdown (0 when none)
  historyUsed: boolean;
};

export type PortfolioRiskResult = { score: number | null; level: RiskLevel; factors: Factor[]; summary: string; coverage: Coverage };

// Tunable rules. Percent thresholds are inclusive from below: a value AT `watch` is watch, AT `alert` is alert.
// weight: share of the score (the weights of the factors with data are re-scaled to 100, so a missing factor never counts as zero risk).
// Each factor maps its figure to a risk 0..1 along a line through (0, 0), (watch, riskAtWatch), (alert, riskAtAlert), (max, 1).
export const RISK_RULES = {
  concentration: { weight: 35, watch: 25, alert: 40, max: 100 }, // % of value in the largest holding; under 3 holdings is always an alert
  volatility: { weight: 25, watch: 15, alert: 25, max: 60 }, // annualised % of the daily returns, purchases excluded
  drawdown: { weight: 15, watch: 10, alert: 20, max: 50 }, // largest peak-to-trough fall, %, same returns
  region: { weight: 10, watch: 85, alert: 95, max: 100, floor: 50 }, // % of value in the biggest region (two regions: 50% is the least possible)
  currency: { weight: 5, watch: 60, alert: 90, max: 100 }, // % of value not in the display currency
  diversification: { weight: 10, alertBelow: 3, watchBelow: 5, minFundSharePct: 20, minClassifiedShare: 0.5 }, // holdings count; broad-fund share of classified value
  riskAtWatch: 0.25,
  riskAtAlert: 0.55,
  bands: { moderate: 25, elevated: 50, high: 75 }, // score from each value up is that level
  minHistoryPoints: 30, // fewer price days than this and volatility and drawdown say "Not enough history"
  periodsPerYear: { daily: 252, weekly: 52 },
  weeklyGapDays: 5, // median gap between points at or above this: weekly closes (the 5Y range)
} as const;

const STATUS_LABEL: Record<RiskStatus, string> = { ok: 'Fine', watch: 'Watch', alert: 'Alert', unknown: 'No data' };
const FACTOR_WEIGHT_ORDER: FactorId[] = ['concentration', 'diversification', 'region', 'currency', 'volatility', 'drawdown'];

type Line = { watch: number; alert: number; max: number; floor?: number };

export const statusOf = (v: number, { watch, alert }: Line): RiskStatus => (v >= alert ? 'alert' : v >= watch ? 'watch' : 'ok');

// piecewise linear risk of a figure, clamped to 0..1
export const riskOf = (v: number, { watch, alert, max, floor = 0 }: Line): number => {
  const pts: [number, number][] = [[floor, 0], [watch, RISK_RULES.riskAtWatch], [alert, RISK_RULES.riskAtAlert], [max, 1]];
  if (v <= pts[0][0]) return 0;
  for (let i = 1; i < pts.length; i += 1) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    if (v <= x1) return y0 + ((v - x0) / (x1 - x0)) * (y1 - y0);
  }
  return 1;
};

export const levelOf = (score: number): Exclude<RiskLevel, 'unknown'> => {
  const { moderate, elevated, high } = RISK_RULES.bands;
  return score >= high ? 'high' : score >= elevated ? 'elevated' : score >= moderate ? 'moderate' : 'low';
};

const pct = (n: number) => `${n.toFixed(1)}%`;
const whole = (n: number) => `${Math.round(n)}%`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// ---- history: daily returns without purchases, volatility and drawdown ----

// r = (V_t - V_(t-1) - (I_t - I_(t-1))) / V_(t-1): growth of what was already held, so buying more is never counted as a gain
export const dailyReturns = (points: PortfolioPoint[]): number[] => {
  const out: number[] = [];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    if (!(prev.value > 0)) continue;
    out.push((points[i].value - prev.value - (points[i].invested - prev.invested)) / prev.value);
  }
  return out;
};

const periodsPerYear = (points: PortfolioPoint[]): number => {
  const gaps = points.slice(1).map((p, i) => (Date.parse(p.t) - Date.parse(points[i].t)) / 86_400_000).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)] ?? 1;
  return median >= RISK_RULES.weeklyGapDays ? RISK_RULES.periodsPerYear.weekly : RISK_RULES.periodsPerYear.daily;
};

// annualised sample standard deviation of the returns, in percent
export const annualisedVolatility = (returns: number[], perYear: number): number => {
  const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (returns.length - 1);
  return Math.sqrt(variance) * Math.sqrt(perYear) * 100;
};

// largest fall of the growth index built from the returns (purchases excluded), in percent
export const maxDrawdown = (returns: number[]): number => {
  let index = 1;
  let peak = 1;
  let worst = 0;
  for (const r of returns) {
    index *= 1 + r;
    peak = Math.max(peak, index);
    worst = Math.max(worst, (peak - index) / peak);
  }
  return worst * 100;
};

// ---- factors ----

const concentration = (holdings: Holding[], total: number): Factor => {
  const { weight, ...line } = RISK_RULES.concentration;
  const weights = holdings.map((h) => (h.value / total) * 100);
  const top = weights[0];
  const top3 = weights.slice(0, 3).reduce((s, w) => s + w, 0);
  const n = holdings.length;
  const hhi = weights.reduce((s, w) => s + (w / 100) ** 2, 0);
  const normHhi = n > 1 ? (hhi - 1 / n) / (1 - 1 / n) : 1; // 0 = perfectly even, 1 = everything in one holding
  const status = statusOf(top, line); // under 3 holdings the largest is at least 50%, so it is an alert without a special case
  return {
    id: 'concentration',
    title: 'Concentration',
    value: `${holdings[0].ticker} is ${pct(top)}`,
    status,
    statusLabel: STATUS_LABEL[status],
    rule: `Watch from ${line.watch}% of value in one holding, alert from ${line.alert}%. Fewer than 3 holdings is always an alert. Top 3 hold ${whole(top3)}.`,
    numbers: { top, top3, hhi, normHhi, holdings: n },
    tag: holdings[0].ticker,
    clause: status === 'ok' ? null : `${holdings[0].ticker} is ${whole(top)} of its value`,
    weight,
    risk: riskOf(top, line),
  };
};

const diversification = (holdings: Holding[], total: number, kinds: Record<string, Kind>): Factor => {
  const rule = RISK_RULES.diversification;
  const n = holdings.length;
  const classified = holdings.filter((h) => kinds[h.ticker.toUpperCase()]);
  const classifiedValue = classified.reduce((s, h) => s + h.value, 0);
  const fundValue = classified.filter((h) => kinds[h.ticker.toUpperCase()] === 'ETF').reduce((s, h) => s + h.value, 0);
  // judged only when most of the value is in the curated list; the rest is "unclassified", never guessed
  const judged = classifiedValue / total >= rule.minClassifiedShare;
  const fundShare = judged ? (fundValue / classifiedValue) * 100 : null;
  const countStatus: RiskStatus = n < rule.alertBelow ? 'alert' : n < rule.watchBelow ? 'watch' : 'ok';
  const kindStatus: RiskStatus = fundShare !== null && fundShare < rule.minFundSharePct ? 'watch' : 'ok';
  const status: RiskStatus = countStatus === 'alert' ? 'alert' : countStatus === 'watch' || kindStatus === 'watch' ? 'watch' : 'ok';
  const kindText = fundShare === null ? '' : `, ${whole(fundShare)} in broad funds`;
  return {
    id: 'diversification',
    title: 'Diversification',
    value: `${plural(n, 'holding', 'holdings')}${kindText}`,
    status,
    statusLabel: STATUS_LABEL[status],
    rule: `Alert below ${rule.alertBelow} holdings, watch below ${rule.watchBelow}. Also watch when under ${rule.minFundSharePct}% of the value we can classify is in broad funds (ETFs of our curated list).`,
    numbers: { holdings: n, classified: classified.length, unclassified: n - classified.length, ...(fundShare === null ? {} : { fundSharePct: fundShare }) },
    clause: status === 'ok' ? null : countStatus !== 'ok' ? `it holds only ${plural(n, 'holding', 'holdings')}` : `only ${whole(fundShare ?? 0)} of it is in broad funds`,
    weight: rule.weight,
    risk: status === 'alert' ? 1 : status === 'watch' ? 0.5 : 0,
  };
};

const region = (holdings: Holding[], total: number): Factor => {
  const { weight, ...line } = RISK_RULES.region;
  const byRegion = new Map<Region, number>();
  holdings.forEach((h) => byRegion.set(h.region, (byRegion.get(h.region) ?? 0) + h.value));
  const [topRegion, topValue] = [...byRegion.entries()].sort((a, b) => b[1] - a[1])[0];
  const share = (topValue / total) * 100;
  const status = statusOf(share, line);
  return {
    id: 'region',
    title: 'Region',
    value: `${pct(share)} ${REGION_LABEL[topRegion]}`,
    status,
    statusLabel: STATUS_LABEL[status],
    rule: `Watch from ${line.watch}% of value in one region, alert from ${line.alert}%.`,
    numbers: { share, regions: byRegion.size },
    tag: topRegion,
    clause: status === 'ok' ? null : `${whole(share)} of it sits in ${topRegion === 'US' ? 'the US' : REGION_LABEL[topRegion]}`,
    weight,
    risk: riskOf(share, line),
  };
};

const currency = (rows: PortfolioRow[], total: number, displayCurrency: string): Factor => {
  const { weight, ...line } = RISK_RULES.currency;
  let foreign = 0;
  for (const { position: p, valuation: v } of rows) if (!v.stale && v.marketValue > 0 && p.currency.toUpperCase() !== displayCurrency.toUpperCase()) foreign += v.marketValue;
  const share = (foreign / total) * 100;
  const status = statusOf(share, line);
  return {
    id: 'currency',
    title: 'Currency',
    value: `${pct(share)} not in ${displayCurrency}`,
    status,
    statusLabel: STATUS_LABEL[status],
    rule: `Watch from ${line.watch}% of value outside ${displayCurrency}, alert from ${line.alert}%.`,
    numbers: { share },
    tag: displayCurrency,
    clause: status === 'ok' ? null : `${whole(share)} of it is not in ${displayCurrency}`,
    weight,
    risk: riskOf(share, line),
  };
};

export type RiskHistory = { points: PortfolioPoint[]; status: 'loading' | 'ready' | 'error' };

const fromHistory = (id: 'volatility' | 'drawdown', history: RiskHistory | undefined, enough: boolean, figure: number | null): Factor => {
  const isVol = id === 'volatility';
  const { weight, ...line } = RISK_RULES[id];
  const rule = isVol
    ? `Watch from ${line.watch}% a year, alert from ${line.alert}%. Daily moves of the value you already held, annualised.`
    : `Watch from ${line.watch}% down from a peak, alert from ${line.alert}%. Largest fall in the range shown.`;
  const base = { id, title: isVol ? 'Volatility' : 'Largest drop', rule, weight } as const;
  if (figure === null || !enough) {
    const value = history?.status === 'loading' ? 'Loading price history' : history?.status === 'error' ? 'Needs price history: not available right now' : 'Not enough history';
    return { ...base, value, status: 'unknown', statusLabel: STATUS_LABEL.unknown, numbers: {}, clause: null, risk: null };
  }
  const status = statusOf(figure, line);
  return {
    ...base,
    value: isVol ? `${pct(figure)} a year` : `${pct(figure)} down`,
    status,
    statusLabel: STATUS_LABEL[status],
    numbers: { [isVol ? 'volatilityPct' : 'drawdownPct']: figure },
    clause: status === 'ok' ? null : isVol ? `it moved ${whole(figure)} a year` : `it fell ${whole(figure)} from its peak in the range shown`,
    risk: riskOf(figure, line),
  };
};

// ---- summary ----

const LEAD: Record<FactorId, string> = {
  concentration: 'is concentrated',
  diversification: 'is thinly spread',
  region: 'sits mostly in one region',
  currency: 'is exposed to exchange rates',
  volatility: 'is volatile',
  drawdown: 'has had a large drop',
};

// one sentence from the triggered factors only: alerts first, then by weight, at most three clauses
export const riskSummary = (factors: Factor[], coverage: Coverage, level: RiskLevel): string => {
  if (level === 'unknown') return coverage.stale > 0 ? 'No position has a live price yet, so there is nothing to check.' : 'Add a position to see your risk check.';
  const hit = factors
    .filter((f) => f.clause !== null)
    .sort((a, b) => Number(b.status === 'alert') - Number(a.status === 'alert') || b.weight - a.weight);
  if (hit.length === 0) {
    const top = factors.find((f) => f.id === 'concentration');
    const vol = factors.find((f) => f.id === 'volatility')?.numbers.volatilityPct;
    return `No risk flag is raised: your largest holding is ${whole(top?.numbers.top ?? 0)} of its value${vol === undefined ? '' : `, and it moved ${whole(vol)} a year`}.`;
  }
  const clauses = hit.slice(0, 3).map((f) => f.clause as string);
  const list = clauses.length === 1 ? clauses[0] : `${clauses.slice(0, -1).join(', ')}, and ${clauses[clauses.length - 1]}`;
  return `Your portfolio ${LEAD[hit[0].id]}: ${list}.`;
};

// ---- the whole check ----

export type PortfolioRiskInput = {
  rows: PortfolioRow[]; // from summarise(): stale rows are counted and left out, as in the stats band and the donut
  displayCurrency: string;
  history?: RiskHistory; // the evolution series, when the page has it
  kinds?: Record<string, Kind>; // curated list membership by upper-case symbol; anything missing is unclassified
};

export const portfolioRisk = ({ rows, displayCurrency, history, kinds = {} }: PortfolioRiskInput): PortfolioRiskResult => {
  const holdings = pricedHoldings(rows);
  const total = holdings.reduce((s, h) => s + h.value, 0);
  const stale = rows.filter((r) => r.valuation.stale).length;
  const points = history?.points ?? [];
  const returns = dailyReturns(points);
  const enough = history !== undefined && history.status !== 'error' && points.length >= RISK_RULES.minHistoryPoints && returns.length + 1 >= RISK_RULES.minHistoryPoints;
  const vol = enough ? annualisedVolatility(returns, periodsPerYear(points)) : null;
  const drop = enough ? maxDrawdown(returns) : null;
  const classified = holdings.filter((h) => kinds[h.ticker.toUpperCase()]).length;
  const coverage: Coverage = { holdings: holdings.length, stale, classified, unclassified: holdings.length - classified, historyPoints: enough ? points.length : 0, historyUsed: enough };

  if (holdings.length === 0 || !(total > 0)) return { score: null, level: 'unknown', factors: [], summary: riskSummary([], coverage, 'unknown'), coverage };

  const byId: Record<FactorId, Factor> = {
    concentration: concentration(holdings, total),
    diversification: diversification(holdings, total, kinds),
    region: region(holdings, total),
    currency: currency(rows, total, displayCurrency),
    volatility: fromHistory('volatility', history, enough, vol),
    drawdown: fromHistory('drawdown', history, enough, drop),
  };
  const factors = FACTOR_WEIGHT_ORDER.map((id) => byId[id]);
  const known = factors.filter((f) => f.risk !== null);
  const weight = known.reduce((s, f) => s + f.weight, 0);
  const score = Math.round((known.reduce((s, f) => s + f.weight * (f.risk ?? 0), 0) / weight) * 100);
  const level = levelOf(score);
  return { score, level, factors, summary: riskSummary(factors, coverage, level), coverage };
};
