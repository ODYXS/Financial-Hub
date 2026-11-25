// Pure grouping of the positions table: lots of one ticker (and currency) fold into one line. Money of the group is the SUM of its lots'
// valuations (the same valuePosition the summary uses), never a second formula, so a group always equals its lots and the totals.
import type { Quote } from '../../lib/apiTypes';
import type { PortfolioRow, Region, Valuation } from '../../lib/portfolio';

export type PositionGroup = {
  key: string; // ticker + currency: one ticker is never mixed across currencies
  ticker: string;
  region: Region;
  currency: string; // of the lots, not the display currency
  name?: string;
  lots: PortfolioRow[]; // in list order
  quantity: number;
  buyCost: number; // sum of quantity x buy price, in the lots' currency
  avgBuyPrice: number; // buyCost / quantity, in the lots' currency
  earliestBuyDate: string; // YYYY-MM-DD
  quote?: Quote; // one live price per ticker
  valuation: Valuation; // display currency; stale when its lots are (they share quote, currency and rate), never a partial sum
};

const sumValuations = (vs: Valuation[]): Valuation => {
  const stale = vs.find((v) => v.stale);
  if (stale) return stale;
  const sum = { marketValue: 0, cost: 0, gain: 0, dayChange: 0 };
  for (const v of vs) {
    if (v.stale) continue; // narrows the type; the check above already returned
    sum.marketValue += v.marketValue;
    sum.cost += v.cost;
    sum.gain += v.gain;
    sum.dayChange += v.dayChange;
  }
  return { stale: false, ...sum, gainPct: sum.cost > 0 ? (sum.gain / sum.cost) * 100 : null };
};

// one group per ticker + currency, in the order each first appears; names are keyed by upper-case ticker
export const groupPositions = (rows: PortfolioRow[], quotes: Record<string, Quote>, names: Record<string, string> = {}): PositionGroup[] => {
  const byKey = new Map<string, PortfolioRow[]>();
  for (const row of rows) {
    const key = `${row.position.ticker}|${row.position.currency}`;
    const list = byKey.get(key);
    if (list) list.push(row);
    else byKey.set(key, [row]);
  }
  return [...byKey].map(([key, lots]) => {
    const first = lots[0].position;
    const quantity = lots.reduce((s, r) => s + r.position.quantity, 0);
    const buyCost = lots.reduce((s, r) => s + r.position.quantity * r.position.buy_price, 0);
    return {
      key,
      ticker: first.ticker,
      region: first.region,
      currency: first.currency,
      name: names[first.ticker.toUpperCase()],
      lots,
      quantity,
      buyCost,
      avgBuyPrice: quantity > 0 ? buyCost / quantity : 0,
      earliestBuyDate: lots.reduce((d, r) => (r.position.buy_date < d ? r.position.buy_date : d), first.buy_date),
      quote: quotes[first.ticker],
      valuation: lots.length === 1 ? lots[0].valuation : sumValuations(lots.map((r) => r.valuation)),
    };
  });
};

// "12 Mar 2025" from YYYY-MM-DD, read as a calendar date; anything else is shown as it came (own month list: ICU spells September "Sept")
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const formatBuyDate = (s: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m && +m[2] >= 1 && +m[2] <= 12 ? `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}` : s;
};
