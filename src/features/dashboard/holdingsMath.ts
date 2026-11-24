// Pure data builders for the Composition donut and the holdings treemap. Both read the same holdings: positions with a live price only
// (stale ones stay out, as in the summary), one entry per ticker, all money in the display currency.
import type { DonutDatum } from '../../components/charts/donutMath';
import type { TreemapNode } from '../../components/charts/treemapMath';
import type { PortfolioRow, Region } from '../../lib/portfolio';

export type Holding = { ticker: string; region: Region; value: number; cost: number; gain: number };

export const REGION_LABEL: Record<Region, string> = { US: 'US', EU: 'Europe' };

// priced rows merged by ticker (several lots of one stock are one holding), biggest first
export const pricedHoldings = (rows: PortfolioRow[]): Holding[] => {
  const byTicker = new Map<string, Holding>();
  for (const { position: p, valuation: v } of rows) {
    if (v.stale || !(v.marketValue > 0)) continue;
    const h = byTicker.get(p.ticker) ?? { ticker: p.ticker, region: p.region, value: 0, cost: 0, gain: 0 };
    h.value += v.marketValue;
    h.cost += v.cost;
    h.gain += v.gain;
    byTicker.set(p.ticker, h);
  }
  return [...byTicker.values()].sort((a, b) => b.value - a.value);
};

export const donutData = (holdings: Holding[]): DonutDatum[] => holdings.map((h) => ({ key: h.ticker, label: h.ticker, value: h.value }));

const gainPct = (gain: number, cost: number) => (cost > 0 ? (gain / cost) * 100 : undefined); // undefined: no shading without a cost basis

// Region > holding. A region's shading is its own total gain over its total cost, not an average of the tile percentages.
export const holdingsTree = (holdings: Holding[]): TreemapNode[] =>
  (Object.keys(REGION_LABEL) as Region[]).flatMap((region) => {
    const list = holdings.filter((h) => h.region === region);
    if (list.length === 0) return [];
    const cost = list.reduce((s, h) => s + h.cost, 0);
    const gain = list.reduce((s, h) => s + h.gain, 0);
    return [{
      id: `region:${region}`,
      label: REGION_LABEL[region],
      color: gainPct(gain, cost),
      children: list.map((h) => ({ id: `pos:${h.ticker}`, label: h.ticker, value: h.value, color: gainPct(h.gain, h.cost) })),
    }];
  });
