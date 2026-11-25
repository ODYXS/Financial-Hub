// Dev-only fake for the daily AI risk check on /dev/dashboard: answers POST /api/risk-advice in memory (no Supabase, no AI, nothing saved
// beyond this page) so every state of the block can be seen. A select picks how the fake server answers. Tree-shaken from production
// (App.tsx mounts it only under import.meta.env.DEV); the marker below is what the build check greps for.
import { useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Select } from '../../components/Select';
import { AdviceSourceContext } from './data/useRiskAdvice';
import type { AdviceSource } from './data/useRiskAdvice';
import type { SavedAdvice } from './riskAdviceMath';

const FAKE = 'fh-dev-fake-risk-advice-4c1d';

const ANSWER = [
  'Most of the risk here comes from concentration: one holding makes up a large share of the portfolio, so its moves drive most of the result. The region and currency factors add to it, because nearly everything sits in one market and one currency.',
  'General options people look into: spreading the money across more holdings, broad index funds that hold hundreds of companies, holdings in other regions or currencies, and position sizing rules such as a cap on any single holding. The list "Ways to reduce this risk" above shows examples from our curated screen.',
].join('\n');

const MODES = [
  { value: 'answer', label: 'Answers after 1.5 s' },
  { value: 'slow', label: 'Answers after 8 s' },
  { value: 'saved', label: 'Already answered today (saved)' },
  { value: 'used', label: '429 already used' },
  { value: 'limited', label: '429 too many tries' },
  { value: 'signin', label: '401 sign in' },
  { value: 'busy', label: '502 AI busy' },
  { value: 'setup', label: '503 not set up' },
];

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('aborted', 'AbortError'));
    });
  });

export const DevRiskAdvice = ({ children }: { children: ReactNode }) => {
  const [mode, setMode] = useState('answer');
  const saved = useRef<SavedAdvice | null>(null);

  // a new object per mode: the block starts over (reads "today" again) whenever the mode changes
  const source = useMemo<AdviceSource>(() => {
    saved.current = mode === 'saved' ? { answer: ANSWER, provider: 'gemini', createdAt: new Date(Date.now() - 3_600_000).toISOString() } : null;
    return {
      account: `${FAKE}-${mode}`,
      readToday: async (_day, signal) => {
        await wait(300, signal);
        return saved.current;
      },
      token: async () => `${FAKE}-token`,
      send: async (_body, _token, signal) => {
        await wait(mode === 'slow' ? 8000 : 1500, signal);
        if (mode === 'used') return reply(429, { error: 'used', used: true });
        if (mode === 'limited') return reply(429, { error: 'too many requests' });
        if (mode === 'signin') return reply(401, { error: 'sign in' });
        if (mode === 'busy') return reply(502, { error: 'busy', tried: ['gemini: HTTP 503'] });
        if (mode === 'setup') return reply(503, { error: 'not set up' });
        saved.current = { answer: ANSWER, provider: 'gemini', createdAt: new Date().toISOString() };
        return reply(200, { answer: ANSWER, provider: 'gemini', runOn: 'today', disclaimer: 'AI-generated. Informational only. Not financial advice.' });
      },
    };
  }, [mode]);

  return (
    <AdviceSourceContext.Provider value={source}>
      {/* above the next dev block, so the open list is not painted under it */}
      <div className="dash" style={{ position: 'relative', zIndex: 3 }}>
        <section className="glass-card lg dash-card" aria-label="Dev daily AI check">
          <p className="dash-k">Dev fake for the daily AI check (in memory, no AI call)</p>
          <Select label="AI check answer" value={mode} options={MODES} onValueChange={setMode} />
        </section>
      </div>
      {children}
    </AdviceSourceContext.Provider>
  );
};
