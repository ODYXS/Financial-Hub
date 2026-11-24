// Proves the ticker rules: region by suffix, symbol validation, request limits.
import { describe, expect, it } from 'vitest';
import { currencyOf, parseSymbols, regionOf } from '../functions/_lib/symbols';

describe('regionOf', () => {
  it('maps plain and dashed tickers to US', () => {
    expect(regionOf('AAPL')).toBe('US');
    expect(regionOf('brk-b')).toBe('US');
  });
  it('maps euro-area suffixes to EU, case-insensitive', () => {
    for (const s of ['MC.PA', 'SAP.DE', 'ASML.AS', 'ENEL.MI', 'SAN.MC', 'ABI.BR', 'EDP.LS', 'NOKIA.HE', 'VOE.VI', 'CRH.IR']) expect(regionOf(s)).toBe('EU');
    expect(regionOf('mc.pa')).toBe('EU');
  });
  it('rejects other suffixes, odd shapes and bad characters', () => {
    for (const s of ['VOD.L', 'BRK.B', 'A.B.PA', '.PA', 'MC.', '', 'WAYTOOLONGSYMBOL', 'A B', '^GSPC', 'A,B']) expect(regionOf(s)).toBeNull();
  });
  it('derives currency from the region', () => {
    expect(currencyOf('US')).toBe('USD');
    expect(currencyOf('EU')).toBe('EUR');
  });
});

describe('parseSymbols', () => {
  it('uppercases and dedupes', () => {
    expect(parseSymbols('aapl, mc.pa,AAPL')).toEqual({ symbols: ['AAPL', 'MC.PA'] });
  });
  it('rejects missing, unsupported and oversized input', () => {
    expect(parseSymbols(null)).toHaveProperty('error');
    expect(parseSymbols('AAPL,VOD.L')).toHaveProperty('error');
    expect(parseSymbols(Array.from({ length: 26 }, (_, i) => `S${i}`).join(','))).toHaveProperty('error');
    expect(parseSymbols(Array.from({ length: 25 }, (_, i) => `S${i}`).join(','))).toHaveProperty('symbols');
  });
});
