// Proves the provider parsers against saved responses. Yahoo and Frankfurter fixtures are real (2026-11-24);
// the Stooq fixture is hand-written from the documented CSV because Stooq blocks server fetches.
import { describe, expect, it } from 'vitest';
import { parseFrankfurter } from '../functions/_lib/providers/frankfurter';
import { parseStooqCsv } from '../functions/_lib/providers/stooq';
import { parseYahooChart } from '../functions/_lib/providers/yahoo';
import frankfurterRaw from './fixtures/frankfurter-latest-eur.json?raw';
import stooqRaw from './fixtures/stooq-daily-mc-fr.csv?raw';
import yahooRaw from './fixtures/yahoo-chart-mc-pa.json?raw';

describe('parseStooqCsv', () => {
  it('uses the last two closes and the region currency', () => {
    const q = parseStooqCsv('MC.PA', stooqRaw);
    expect(q).toMatchObject({ symbol: 'MC.PA', price: 381.95, currency: 'EUR', source: 'stooq', asOf: '2026-11-23T00:00:00.000Z' });
    expect(q.change).toBeCloseTo(-6.15, 6);
    expect(q.changePct).toBeCloseTo((-6.15 / 388.1) * 100, 6);
  });
  it('throws on a non-CSV page (bot challenge) or no data', () => {
    expect(() => parseStooqCsv('MC.PA', '<!DOCTYPE html><html>verify</html>')).toThrow('unexpected response');
    expect(() => parseStooqCsv('MC.PA', 'No data')).toThrow('unexpected response');
    expect(() => parseStooqCsv('MC.PA', 'Date,Open,High,Low,Close,Volume\n')).toThrow('no data');
  });
});

describe('parseFrankfurter', () => {
  it('reads base, date and rates', () => {
    expect(parseFrankfurter(JSON.parse(frankfurterRaw))).toEqual({
      base: 'EUR',
      asOf: '2026-11-23',
      source: 'frankfurter',
      rates: expect.objectContaining({ GBP: 0.83673, JPY: 174.01, KRW: 1475.51, USD: 1.0939, CHF: 0.9186, HKD: 8.5772 }),
    });
  });
  it('rejects a malformed body and non-positive rates', () => {
    expect(() => parseFrankfurter({ message: 'not found' })).toThrow();
    expect(() => parseFrankfurter({ base: 'EUR', date: '2026-11-23', rates: { USD: 0 } })).toThrow();
  });
});

describe('parseYahooChart', () => {
  it('computes change against the previous close', () => {
    const q = parseYahooChart('MC.PA', JSON.parse(yahooRaw));
    expect(q).toMatchObject({ symbol: 'MC.PA', price: 388.8, currency: 'EUR', source: 'yahoo', asOf: new Date(1795451939 * 1000).toISOString() });
    expect(q.change).toBeCloseTo(6.85, 6);
    expect(q.changePct).toBeCloseTo(1.7934, 3);
  });
  it('throws on the not-found shape', () => {
    expect(() => parseYahooChart('ZZZZ.PA', { chart: { result: null, error: { code: 'Not Found' } } })).toThrow('no data');
  });
});
