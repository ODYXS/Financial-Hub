// The PEA fund list for the savings calculator: ONE place to maintain it. To add or change a fund, edit PEA_FUNDS below and nothing else.
// symbol: Yahoo ticker (priced live through /api/quotes). name: short display name. index: the index it follows. replication: Swap, Physical,
// or null when not known. ter: yearly fee in percent, or null when not known (never guess one). verified: true only when "Eligible PEA: Oui" was
// seen on the fund's profile page (justETF, checked 2026-11-25); false means PEA is in the fund name and the user should confirm with their broker.
// refPrice: the offline fallback in EUR, taken from /api/quotes on REF_DATE. The tier (Low, Mid, High) always follows the LIVE price when there is one.
import type { Quote } from '../../lib/apiTypes';

export type Replication = 'Swap' | 'Physical';

export type PeaFund = { symbol: string; name: string; index: string; replication: Replication | null; ter: number | null; verified: boolean; refPrice: number };

export const REF_DATE = '2026-11-25';
export const REF_DATE_TEXT = '25 Nov 2026'; // REF_DATE as shown to users

export const PEA_FUNDS: readonly PeaFund[] = [
  { symbol: 'CW8.PA', name: 'Amundi MSCI World Swap', index: 'MSCI World', replication: 'Swap', ter: 0.38, verified: true, refPrice: 665 },
  { symbol: 'PSP5.PA', name: 'Amundi PEA S&P 500', index: 'S&P 500', replication: 'Swap', ter: 0.12, verified: true, refPrice: 56 },
  { symbol: 'PE500.PA', name: 'Amundi PEA S&P 500 Screened', index: 'S&P 500 Screened', replication: null, ter: null, verified: false, refPrice: 52 },
  { symbol: 'PUST.PA', name: 'Amundi PEA Nasdaq-100', index: 'Nasdaq-100', replication: 'Swap', ter: 0.3, verified: false, refPrice: 92 },
  { symbol: 'CAC.PA', name: 'Amundi CAC 40 (Dist)', index: 'CAC 40', replication: 'Physical', ter: 0.25, verified: true, refPrice: 81 },
  { symbol: 'ESE.PA', name: 'BNP Paribas Easy S&P 500', index: 'S&P 500', replication: 'Swap', ter: 0.14, verified: true, refPrice: 32 },
  { symbol: 'PAEEM.PA', name: 'Amundi PEA Emergent ESG Transition', index: 'MSCI Emerging', replication: null, ter: null, verified: false, refPrice: 31 },
];

export const PEA_SYMBOLS: readonly string[] = PEA_FUNDS.map((f) => f.symbol);

export type Tier = 'low' | 'mid' | 'high';

export const TIER_LABELS: Record<Tier, string> = { low: 'Low price (under 50 EUR)', mid: 'Mid price (50 to 200 EUR)', high: 'High price (over 200 EUR)' };

export const tierOf = (price: number): Tier => (price < 50 ? 'low' : price <= 200 ? 'mid' : 'high');

export const tickerOf = (symbol: string): string => symbol.replace(/\.PA$/, '');

export type PricedFund = PeaFund & { price: number; live: boolean; asOf: string | null };

// live EUR quotes win; a fund without a usable quote keeps its dated reference price. quotes null = the call failed.
export const priceFunds = (quotes: readonly Quote[] | null): PricedFund[] =>
  PEA_FUNDS.map((f) => {
    const q = quotes?.find((x) => x.symbol.toUpperCase() === f.symbol && x.currency === 'EUR' && Number.isFinite(x.price) && x.price > 0);
    return q ? { ...f, price: q.price, live: true, asOf: q.asOf } : { ...f, price: f.refPrice, live: false, asOf: null };
  });

// funds sorted into tiers (low to high), each tier ordered by price
export const groupByTier = (funds: readonly PricedFund[]): { tier: Tier; funds: PricedFund[] }[] =>
  (['low', 'mid', 'high'] as const)
    .map((tier) => ({ tier, funds: funds.filter((f) => tierOf(f.price) === tier).sort((a, b) => a.price - b.price) }))
    .filter((g) => g.funds.length > 0);
