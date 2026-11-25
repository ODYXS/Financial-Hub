// Dev-only /dev/newsletter: the real views over hand-written FAKE data, with a state switcher (ready, loading, error, empty, unconfigured),
// so the page can be inspected without the API. Tree-shaken from production; the marker below is what the build check greps for.
import { useState } from 'react';
import type { DigestCategory, DigestResponse, EarningsEvent, EarningsResponse } from '../../lib/apiTypes';
import { localToday } from '../dashboard/dashboardMath';
import { RadioGroup } from '../dashboard/RadioGroup';
import { DigestView } from './DigestView';
import { EarningsView } from './EarningsView';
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

const makeEvents = (): EarningsEvent[] => [
  { symbol: 'NVDA', date: day(1), epsEstimate: 0.89, hour: 'amc' },
  { symbol: 'AAPL', date: day(1), epsEstimate: 1.62, hour: 'bmo' },
  { symbol: 'MSFT', date: day(3), epsEstimate: null, hour: 'dmh' },
  { symbol: 'ZZZZ', date: day(3), epsEstimate: -0.14, hour: '<b>late</b>' },
  { symbol: 'KO', date: day(8), epsEstimate: 0.77 },
];

// ZZZZ has no name on purpose: the row shows the ticker alone
const NAMES = { NVDA: 'NVIDIA Corporation', AAPL: 'Apple Inc.', MSFT: 'Microsoft Corporation', KO: 'The Coca-Cola Company' };
const SECTORS = { NVDA: 'Technology', AAPL: 'Technology', MSFT: 'Technology', KO: 'Consumer Defensive' };

export const DevNewsletterPage = () => {
  const [DIGEST] = useState(makeDigest);
  const [EVENTS] = useState(makeEvents);
  const [state, setState] = useState<DevState>('ready');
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
      </div>
      <NewsletterView
        digest={<DigestView status={status} data={digest} onRetry={() => setState('ready')} onRefresh={() => setState('ready')} />}
        earnings={
          <EarningsView status={status} data={earnings} scope={scope} onScope={setScope} canFilterMine signedIn win={win} onWin={setWin} mine={new Set(['AAPL', 'NVDA'])} hasEu onRetry={() => setState('ready')} names={NAMES} sectors={SECTORS} />
        }
      />
    </>
  );
};
