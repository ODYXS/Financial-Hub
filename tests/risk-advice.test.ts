// Proves the browser side of the daily AI risk check: the payload holds only derived figures (no quantity, price, amount, date or account
// detail), weights are whole percents of at most 8 holdings, the note is cleaned and capped, the Paris day, the button's reasons, and the
// fixed messages and response check, and the 0006 migration (row level security, own-row policies, grants).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { PortfolioRow, Region } from '../src/lib/portfolio';
import { adviceBlockedReason, adviceBody, adviceErrorMessage, adviceInput, cleanNote, clockOf, dayIn, HOLDINGS_MAX, isUsedBody, NOTE_MAX, parseAdviceResponse } from '../src/features/dashboard/riskAdviceMath';
import { portfolioRisk } from '../src/features/dashboard/riskMath';

const row = (ticker: string, value: number, region: Region = 'US', currency = 'USD', quantity = 137): PortfolioRow => ({
  position: { id: `id-${ticker}-secret`, ticker, region, currency, quantity, buy_price: 4321.57, buy_date: '2023-04-05', created_at: '2024-01-02T00:00:00Z' },
  valuation: { stale: false, marketValue: value, cost: 777.77, gain: value - 777.77, gainPct: 12.34, dayChange: 55.55 },
});
const riskOf = (rows: PortfolioRow[]) => portfolioRisk({ rows, displayCurrency: 'EUR' });

describe('advice payload', () => {
  it('sends only derived figures: no quantity, price, amount, date, id or account detail', () => {
    const rows = [row('SPCX', 98765.43), row('AAPL', 8000), row('MC.PA', 3234.57, 'EU', 'EUR')];
    const input = adviceInput(riskOf(rows), rows, '1y');
    const body = adviceBody(input!, 'my note');
    const parsed = JSON.parse(body);
    expect(Object.keys(parsed).sort()).toEqual(['factors', 'holdings', 'level', 'note', 'range', 'score']);
    for (const f of parsed.factors) expect(Object.keys(f).sort()).toEqual(['id', 'rule', 'status', 'value']);
    for (const h of parsed.holdings) expect(Object.keys(h).sort()).toEqual(['ticker', 'weight']);
    for (const leak of ['98765', '8000', '3234', '4321', '777', '55.55', '12.34', '137', '2023-04-05', 'secret', 'quantity', 'buy_', 'cost', 'gain', 'email', 'user']) {
      expect(body).not.toContain(leak);
    }
  });

  it('rounds weights to whole percents, keeps the largest first and caps the list at 8', () => {
    const rows = Array.from({ length: 11 }, (_, i) => row(`t${i}`, 100 - i * 5));
    const input = adviceInput(riskOf(rows), rows, '3m')!;
    expect(HOLDINGS_MAX).toBe(8);
    expect(input.holdings).toHaveLength(8);
    expect(input.holdings[0]).toEqual({ ticker: 'T0', weight: Math.round((100 / 825) * 100) });
    for (const h of input.holdings) expect(Number.isInteger(h.weight)).toBe(true);
    expect(input.range).toBe('3m');
    expect(input.factors.map((f) => f.id)).toEqual(['concentration', 'diversification', 'region', 'currency', 'volatility', 'drawdown']);
  });

  it('is null while there is no risk score (no position priced)', () => {
    const stale: PortfolioRow = { ...row('AAPL', 1), valuation: { stale: true, reason: 'no-quote' } };
    expect(adviceInput(riskOf([stale]), [stale], '1y')).toBeNull();
    expect(adviceInput(riskOf([]), [], '1y')).toBeNull();
  });

  it('strips control characters from the note, caps it at 300 and leaves an empty note out', () => {
    expect(NOTE_MAX).toBe(300);
    expect(cleanNote(' I am 18,\nlong\u0000term\u2028 ')).toBe('I am 18, long term');
    expect(cleanNote('x'.repeat(400))).toHaveLength(300);
    const rows = [row('AAPL', 10), row('MSFT', 10), row('VT', 10)];
    const input = adviceInput(riskOf(rows), rows, '1y')!;
    expect(JSON.parse(adviceBody(input, '  \n ')).note).toBeUndefined();
    expect(new TextEncoder().encode(adviceBody(input, 'é'.repeat(300))).length).toBeLessThan(4096);
  });
});

describe('Paris day (browser copy)', () => {
  it('switches at midnight Paris time, across both summer-time changes', () => {
    expect(dayIn(new Date('2026-01-15T22:59:59Z'))).toBe('2026-01-15');
    expect(dayIn(new Date('2026-01-15T23:00:00Z'))).toBe('2026-01-16');
    expect(dayIn(new Date('2026-03-29T21:59:59Z'))).toBe('2026-03-29');
    expect(dayIn(new Date('2026-03-29T22:00:00Z'))).toBe('2026-03-30');
    expect(dayIn(new Date('2026-10-25T22:59:59Z'))).toBe('2026-10-25');
    expect(dayIn(new Date('2026-10-25T23:00:00Z'))).toBe('2026-10-26');
  });
});

describe('advice block texts', () => {
  it('says why the button is off', () => {
    const rows = [row('AAPL', 10)];
    const input = adviceInput(riskOf(rows), rows, '1y');
    expect(adviceBlockedReason(true, 1, input)).toMatch(/loaded/);
    expect(adviceBlockedReason(false, 0, null)).toMatch(/Add a position/);
    expect(adviceBlockedReason(false, 1, null)).toMatch(/live price/);
    expect(adviceBlockedReason(false, 1, input)).toBeNull();
  });

  it('maps statuses to fixed messages and checks the response shape', () => {
    expect(adviceErrorMessage(401)).toMatch(/Sign in/);
    expect(adviceErrorMessage(502)).toMatch(/busy.*not used/);
    expect(adviceErrorMessage(503)).toMatch(/not available/);
    expect(adviceErrorMessage(429)).toMatch(/Too many/);
    expect(adviceErrorMessage(0)).toMatch(/connection/);
    expect(isUsedBody({ error: 'x', used: true })).toBe(true);
    expect(isUsedBody({ error: 'too many requests' })).toBe(false);
    expect(parseAdviceResponse({ answer: 'A', provider: 'gemini', runOn: '2026-11-25', disclaimer: 'd' })).toEqual({ answer: 'A', provider: 'gemini', runOn: '2026-11-25' });
    for (const bad of [null, {}, { answer: ' ', provider: 'gemini', runOn: 'x' }, { answer: 'A', provider: 'openai', runOn: 'x' }, { answer: 'A', provider: 'groq' }]) expect(parseAdviceResponse(bad)).toBeNull();
    expect(clockOf('2026-11-25T13:05:00Z')).toMatch(/^\d{2}:\d{2}$/);
    expect(clockOf('nope')).toBe('');
  });
});

describe('0006_risk_ai_runs migration', () => {
  const sql = readFileSync(new URL('../supabase/migrations/0006_risk_ai_runs.sql', import.meta.url), 'utf8');
  const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').toLowerCase();

  it('creates the table with the day key, the answer cap and the user default', () => {
    expect(code).toContain('create table if not exists public.risk_ai_runs');
    expect(code).toMatch(/user_id uuid not null default auth\.uid\(\) references auth\.users on delete cascade/);
    expect(code).toContain('run_on date not null');
    expect(code).toContain('check (char_length(answer) <= 4000)');
    expect(code).toContain('primary key (user_id, run_on)');
  });

  it('turns on row level security with own-row select and insert only, no update or delete policy', () => {
    expect(code).toContain('alter table public.risk_ai_runs enable row level security');
    expect(code).toMatch(/for select to authenticated using \(auth\.uid\(\) = user_id\)/);
    expect(code).toMatch(/for insert to authenticated with check \(auth\.uid\(\) = user_id\)/);
    expect(code).not.toMatch(/for (update|delete|all)\b/);
    expect(code).not.toMatch(/create policy[^;]*\banon\b/);
  });

  it('grants select and insert to authenticated only, nothing to anon, and schedules nothing', () => {
    const grants = code.split(';').map((s) => s.trim()).filter((s) => s.startsWith('grant'));
    expect(grants).toContain('grant select, insert on table public.risk_ai_runs to authenticated');
    for (const g of grants) expect(g).not.toMatch(/\banon\b|update|delete|\ball\b|service_role/);
    expect(code).toContain('revoke all on table public.risk_ai_runs from anon, authenticated');
    expect(code).not.toContain('cron.schedule');
    expect(sql).toContain('cron.schedule'); // only in a comment, as the optional purge
  });
});
