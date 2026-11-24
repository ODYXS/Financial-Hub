// Curated screening universe: broad-market ETFs and a few large equities. Fixed order, no ranking.
// Every symbol answered on Yahoo's keyless chart endpoint (range=1y) on 2026-11-24; EU names use the euro-area suffixes only.
import type { Region } from '../types';

export type UniverseItem = { symbol: string; name: string; kind: 'ETF' | 'Stock'; region: Region };

export const UNIVERSE: UniverseItem[] = [
  { symbol: 'VOO', name: 'Vanguard S&P 500 ETF', kind: 'ETF', region: 'US' },
  { symbol: 'QQQ', name: 'Invesco QQQ Trust (Nasdaq-100)', kind: 'ETF', region: 'US' },
  { symbol: 'VT', name: 'Vanguard Total World Stock ETF', kind: 'ETF', region: 'US' },
  { symbol: 'MSFT', name: 'Microsoft', kind: 'Stock', region: 'US' },
  { symbol: 'AAPL', name: 'Apple', kind: 'Stock', region: 'US' },
  { symbol: 'CW8.PA', name: 'Amundi MSCI World UCITS ETF (Acc)', kind: 'ETF', region: 'EU' },
  { symbol: 'EUNL.DE', name: 'iShares Core MSCI World UCITS ETF (Acc)', kind: 'ETF', region: 'EU' },
  { symbol: 'VWCE.DE', name: 'Vanguard FTSE All-World UCITS ETF (Acc)', kind: 'ETF', region: 'EU' },
  { symbol: 'ESE.PA', name: 'BNP Paribas Easy S&P 500 UCITS ETF', kind: 'ETF', region: 'EU' },
  { symbol: 'MC.PA', name: 'LVMH Moet Hennessy Louis Vuitton', kind: 'Stock', region: 'EU' },
  { symbol: 'ASML.AS', name: 'ASML Holding', kind: 'Stock', region: 'EU' },
  { symbol: 'SAP.DE', name: 'SAP', kind: 'Stock', region: 'EU' },
];
