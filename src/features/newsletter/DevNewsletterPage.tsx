// Dev-only /dev/newsletter: the real views over hand-written FAKE data, with a state switcher (ready, loading, error, empty, unconfigured),
// so the page can be inspected without the API. The Grok section runs on fake in-memory briefs, with an owner toggle and a fake publish result. Tree-shaken from production; the marker below is what the build check greps for.
import { useState } from 'react';
import type { MutationResult } from '../dashboard/data/useOwnedRows';
import type { DigestCategory, DigestResponse, EarningsEvent, EarningsResponse } from '../../lib/apiTypes';
import { localToday } from '../dashboard/dashboardMath';
import { RadioGroup } from '../dashboard/RadioGroup';
import { DigestView } from './DigestView';
import { EarningsView } from './EarningsView';
import { GrokSection } from './GrokSection';
import type { GrokPayload } from './grokBrief';
import type { GrokBriefRow } from './grokData';
import type { EarningsWindow } from './newsletterMath';
import { NewsletterView } from './NewsletterView';
import type { EarningsScope } from './useEarnings';

const FAKE = 'fh-dev-fake-newsletter';

type DevState = 'ready' | 'loading' | 'error' | 'empty' | 'unconfigured';
const STATES = [
  { value: 'ready', label: 'ready' },
  { value: 'loading', label: 'loading' },
  { value: 'error', label: 'error' },
  { value: 'empty', label: 'empty' },
  { value: 'unconfigured', label: 'unconfigured' },
] as const;

const OWNER = [{ value: 'off', label: 'visitor' }, { value: 'on', label: 'owner' }] as const;
const BRIEFS = [{ value: 'some', label: 'some' }, { value: 'none', label: 'none' }] as const;
const RESULTS = [{ value: 'ok', label: 'success' }, { value: 'refused', label: 'refused' }] as const;

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const day = (n: number) => localToday(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + n));

const card = (n: number, sourceId: DigestResponse['cards'][number]['sourceId'], source: string, category: DigestCategory, title: string, summary: string, hours: number, url = 'https://example.com/story') => ({
  id: `${FAKE}-${n}`, sourceId, source, category, title, summary, url, publishedAt: ago(hours),
});

// built inside a function (not at module level) so the bundler can drop this whole file from production
const makeDigest = (): DigestResponse => ({
  asOf: ago(0),
  sources: [
    { id: 'fed', name: 'Federal Reserve', kind: 'institution', status: 'ok', count: 2 },
    { id: 'ecb', name: 'ECB', kind: 'institution', status: 'ok', count: 1 },
    { id: 'sec', name: 'SEC', kind: 'institution', status: 'error', count: 0 },
    { id: 'oecd', name: 'OECD', kind: 'institution', status: 'ok', count: 2 },
    { id: 'imf', name: 'IMF', kind: 'institution', status: 'skipped', count: 0 },
    { id: 'bbc', name: 'BBC Business', kind: 'news', status: 'ok', count: 2 },
    { id: 'grok', name: 'Grok News Advisor', kind: 'news', status: 'ok', count: 2 },
    { id: 'x', name: 'X', kind: 'news', status: 'skipped', count: 0 },
  ],
  cards: [
    card(1, 'grok', 'Grok News Advisor', 'Markets', 'Chipmakers lead a broad rally as rate-cut hopes build', 'Semiconductor shares gained while bond yields eased. Analysts flagged valuation risk after the move.', 0.4),
    card(2, 'fed', 'Federal Reserve', 'Central banks', 'Federal Reserve Board announces the results of its annual review', 'The Board published the summary of the review and the next steps for the banks involved.', 5),
    card(6, 'ecb', 'ECB', 'Central banks', 'Climate change and monetary policy', 'A speech on how climate risks can matter for price stability.', 12),
    card(7, 'bbc', 'BBC Business', 'Markets', 'Shares slip as investors weigh the latest rate signals', 'Markets in Europe closed lower after mixed economic data.', 20),
    card(3, 'oecd', 'OECD', 'Economy', 'Inflation in G20 economies slows for a third month', 'Consumer price growth eased across most member economies, led by lower energy prices.', 27),
    card(8, 'bbc', 'BBC Business', 'Companies', 'Chipmaker raises its profit outlook after record quarterly sales', 'Revenue beat forecasts and the company lifted its guidance for the year.', 30),
    card(9, 'fed', 'Federal Reserve', 'Regulation', 'Agencies extend the comment period for proposed risk management guidance', 'Comments on the proposal are now due in January.', 36),
    card(4, 'grok', 'Grok News Advisor', 'Economy', 'Euro-area retail sales edge higher in September', 'Sales volumes rose slightly month on month; the report is a first estimate and may be revised.', 49, 'javascript:alert(1)'),
    { ...card(5, 'oecd', 'OECD', 'Economy', 'A report with an unreadable date and a very-long-unbroken-token-' + 'x'.repeat(60), 'Dates that cannot be parsed read "date unknown", never "Invalid Date".', 0), publishedAt: 'not a date' },
  ],
});

// fake Grok briefs, newest first; a function so the whole file can be dropped from production
const makeBriefs = (): GrokBriefRow[] => [
  { id: `${FAKE}-b1`, created_at: ago(3), title: 'Daily markets desk: what moved today', items: [
    { title: 'Chipmakers lead a broad rally', summary: 'Semiconductor shares gained while bond yields eased. Valuation risk was flagged after the move.', url: 'https://example.com/chips' },
    { title: 'Oil slips as stockpiles build', summary: 'Crude fell for a second session on a larger than expected inventory build.' },
    { title: 'Euro area inflation cools to 2.1 percent', summary: 'A first estimate, which may be revised. Services prices stayed firm.', url: 'https://example.com/euro-inflation' },
    { title: 'A very-long-unbroken-token-' + 'x'.repeat(70), summary: 'Long words wrap instead of pushing the page sideways.', url: 'javascript:alert(1)' },
    { title: 'Bank earnings start next week' },
  ] },
  { id: `${FAKE}-b2`, created_at: ago(30), title: 'Yesterday: rates and the dollar', items: [
    { title: 'Dollar steadies after jobs data', summary: 'The index finished flat as traders waited for the next policy meeting.' },
    { title: 'Gold hits a one month high', summary: 'Safe-haven demand lifted prices.', url: 'https://example.com/gold' },
  ] },
  { id: `${FAKE}-b3`, created_at: ago(24 * 6), title: null, items: [{ title: 'Quiet session in Asia', summary: 'Most indices ended within half a percent.' }] },
  { id: `${FAKE}-b4`, created_at: ago(24 * 40), title: 'Earlier in the autumn: bonds', items: [
    { title: 'Ten year yields touch a six month low', summary: 'Rate-cut hopes pulled yields down across the curve.' },
    { title: 'Corporate bond issuance picks up', summary: 'Several large issuers came to the market this week.' },
  ] },
];

// every state of a row: reported and beat, reported and missed, in line, a loss expected, no estimate, each timing value and no timing
const makeEvents = (): EarningsEvent[] => [
  { symbol: 'NVDA', date: day(0), epsEstimate: 0.89, hour: 'amc', quarter: 3, year: 2026, epsActual: 0.96, revenueEstimate: 32_000_000_000, revenueActual: 35_100_000_000 },
  { symbol: 'AAPL', date: day(0), epsEstimate: 1.62, hour: 'bmo', quarter: 4, year: 2026, epsActual: 1.55, revenueEstimate: 124_500_000_000, revenueActual: 123_900_000_000 },
  { symbol: 'KO', date: day(0), epsEstimate: 0.77, hour: 'bmo', quarter: 3, year: 2026, epsActual: 0.78, revenueEstimate: 11_900_000_000, revenueActual: 11_920_000_000 },
  { symbol: 'MSFT', date: day(1), epsEstimate: null, hour: 'dmh', quarter: 2, year: 2026 },
  { symbol: 'ZZZZ', date: day(1), epsEstimate: -0.35 },
  { symbol: 'TSLA', date: day(1), epsEstimate: 1.93, hour: 'amc', quarter: 3, year: 2026, revenueEstimate: 25_400_000_000 },
  { symbol: 'SMLC', date: day(1), epsEstimate: null, quarter: 3, year: 2026, revenueEstimate: 41_200_000 },
  { symbol: 'NOEST', date: day(3), epsEstimate: null },
  { symbol: 'WMT', date: day(3), epsEstimate: 0.6, hour: 'bmo', quarter: 3, year: 2026, revenueEstimate: 170_000_000_000 },
  // a Chinese company reporting in yuan (Kanzhun-like): the amounts carry CNY, not a dollar sign
  { symbol: 'KZ', date: day(0), epsEstimate: 2.4, hour: 'bmo', quarter: 3, year: 2026, epsActual: 2.1, revenueEstimate: 2_529_260_099, revenueActual: 2_380_000_000 },
  { symbol: 'LOSS', date: day(8), epsEstimate: -0.14, hour: 'amc', quarter: 3, year: 2026, epsActual: -0.05 },
];

// ZZZZ has no name on purpose: the row shows the ticker alone
const NAMES = { KZ: 'Kanzhun Limited', NVDA: 'NVIDIA Corporation', AAPL: 'Apple Inc.', MSFT: 'Microsoft Corporation', KO: 'The Coca-Cola Company', TSLA: 'Tesla, Inc.', SMLC: 'Small Cap Holdings Incorporated of the Northern Territories', WMT: 'Walmart Inc.' };
const SECTORS = { KZ: 'Communication Services', NVDA: 'Technology', AAPL: 'Technology', MSFT: 'Technology', KO: 'Consumer Defensive', TSLA: 'Consumer Cyclical', WMT: 'Consumer Defensive' };
// SMLC has no sector and LOSS (no name) is in the UAE: a long country name; WMT has none on purpose
const COUNTRIES = { NVDA: 'US', AAPL: 'US', MSFT: 'US', KO: 'US', TSLA: 'US', SMLC: 'GB', LOSS: 'AE', KZ: 'CN' };
// the filing currency per ticker; ZZZZ, LOSS, SMLC and the others have none known on purpose: bare numbers, no symbol
const CURRENCIES = { NVDA: 'USD', AAPL: 'USD', KO: 'USD', TSLA: 'USD', KZ: 'CNY' };

export const DevNewsletterPage = () => {
  const [DIGEST] = useState(makeDigest);
  const [EVENTS] = useState(makeEvents);
  const [state, setState] = useState<DevState>('ready');
  const [owner, setOwner] = useState<'off' | 'on'>('off');
  const [result, setResult] = useState<'ok' | 'refused'>('ok'); // what the fake publish and delete answer
  const [grokOn, setGrokOn] = useState<'some' | 'none'>('some');
  const [briefs, setBriefs] = useState(makeBriefs);
  const wait = () => new Promise((r) => setTimeout(r, 300));
  const publish = async (p: GrokPayload): Promise<MutationResult> => {
    await wait();
    if (result === 'refused') return { ok: false, message: 'Only the site owner can publish.' };
    setBriefs((cur) => [{ id: `${FAKE}-new-${cur.length}-${Date.now()}`, created_at: new Date().toISOString(), title: p.title, items: p.items }, ...cur].slice(0, 6));
    setGrokOn('some');
    return { ok: true };
  };
  const remove = async (id: string): Promise<MutationResult> => {
    await wait();
    if (result === 'refused') return { ok: false, message: 'Only the site owner can delete.' };
    setBriefs((cur) => cur.filter((b) => b.id !== id));
    return { ok: true };
  };
  const [scope, setScope] = useState<EarningsScope>('market');
  const [win, setWin] = useState<EarningsWindow>('two-weeks');
  const status = state === 'loading' ? 'loading' : state === 'error' ? 'error' : 'ready';
  const digest: DigestResponse | null =
    state === 'empty' ? { ...DIGEST, cards: [] } : state === 'unconfigured' ? { ...DIGEST, cards: [], sources: DIGEST.sources.map((s) => ({ ...s, status: 'skipped', count: 0 })) } : DIGEST;
  const earnings: EarningsResponse = {
    status: 'ok',
    events: state === 'empty' ? [] : scope === 'mine' ? EVENTS.filter((e) => e.symbol === 'AAPL' || e.symbol === 'NVDA') : EVENTS,
    from: day(0), to: day(14), asOf: ago(0),
  };
  if (state === 'unconfigured') earnings.status = 'unconfigured';

  return (
    <>
      <div className="dash nl">
        <div className="dash-ccy"><span className="dash-k">Dev state</span><RadioGroup label="Dev state" value={state} options={STATES} layout="wrap" onChange={setState} /></div>
        <div className="dash-ccy"><span className="dash-k">Grok owner mode</span><RadioGroup label="Grok owner mode" value={owner} options={OWNER} onChange={setOwner} /></div>
        <div className="dash-ccy"><span className="dash-k">Grok briefs</span><RadioGroup label="Grok briefs" value={grokOn} options={BRIEFS} onChange={setGrokOn} /></div>
        <div className="dash-ccy"><span className="dash-k">Fake publish result</span><RadioGroup label="Fake publish result" value={result} options={RESULTS} onChange={setResult} /></div>
      </div>
      <NewsletterView
        digest={
          <DigestView status={status} data={digest} onRetry={() => setState('ready')} onRefresh={() => setState('ready')}
            grok={<GrokSection briefs={grokOn === 'none' ? [] : briefs} owner={owner === 'on'} onPublish={publish} onDelete={remove} />} />
        }
        earnings={
          <EarningsView status={status} data={earnings} scope={scope} onScope={setScope} canFilterMine signedIn win={win} onWin={setWin} mine={new Set(['AAPL', 'NVDA'])} hasEu onRetry={() => setState('ready')} names={NAMES} sectors={SECTORS} countries={COUNTRIES} currencies={CURRENCIES} />
        }
      />
    </>
  );
};
