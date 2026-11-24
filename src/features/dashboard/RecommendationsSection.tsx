// Recommendations: a rule-based screen from /api/recommendations as cards (price, volatility meter, 52-week range bar, rationale, rule chips,
// up to two news links). Descriptive only: every card says it is not financial advice. Loading, error and empty states are plain.
import { useState } from 'react';
import { Pill } from '../../components/Pill';
import type { Recommendation } from '../../lib/apiTypes';
import { rangeMarker, safeHttpUrl, safeMoney } from './dashboardMath';
import { useCurrency } from './data/CurrencyContext';
import { RadioGroup } from './RadioGroup';
import { ruleLabel } from './ruleLabel';
import { useRecommendations } from './useRecommendations';
import type { RecRegion } from './useRecommendations';

const REGIONS = [
  { value: 'all', label: 'All' },
  { value: 'US', label: 'US' },
  { value: 'EU', label: 'EU' },
] as const;

const VOLATILITY = { low: { text: 'Low volatility', level: 1 }, moderate: { text: 'Moderate volatility', level: 2 }, high: { text: 'High volatility', level: 3 } } as const;

const RecCard = ({ rec }: { rec: Recommendation }) => {
  const { convert, format } = useCurrency();
  // display currency when a rate exists, the item's own currency otherwise
  const money = (n: number | null) => {
    if (n === null) return '—';
    const converted = convert(n, rec.currency);
    return converted === null ? safeMoney(format, n, rec.currency) : safeMoney(format, converted);
  };
  const vol = rec.volatility ? VOLATILITY[rec.volatility] : null;
  const marker = rangeMarker(rec.rangePosition);
  const hasRange = rec.week52Low !== null && rec.week52High !== null;
  const facts = [rec.beta !== null && `Beta ${rec.beta.toFixed(2)}`, rec.annualisedVolPct !== null && `${rec.annualisedVolPct.toFixed(1)}% a year`].filter(Boolean);
  const news = rec.news.slice(0, 2).flatMap((n) => {
    const href = safeHttpUrl(n.url);
    return href ? [{ ...n, href }] : [];
  });

  return (
    <li className="dash-rec">
      <div className="dash-rec-head">
        <div className="dash-rec-name">
          <b>{rec.symbol}</b>
          <span className="dash-muted">{rec.name}</span>
        </div>
        <span className="dash-badges"><span className="dash-badge">{rec.kind}</span><span className="dash-badge">{rec.region}</span></span>
      </div>
      <p className="dash-rec-price">{money(rec.price)}</p>

      <div className="dash-vol">
        <span className="dash-meter" aria-hidden="true">{[1, 2, 3].map((n) => <i key={n} className={vol && n <= vol.level ? 'on' : ''} />)}</span>
        <span>{vol ? vol.text : 'Volatility not available'}</span>
        {facts.length > 0 && <span className="dash-muted">{facts.join(' · ')}</span>}
      </div>

      <div className="dash-range">
        <span className="dash-k">52-week range</span>
        {hasRange ? (
          <>
            <div className="dash-track" role="img" aria-label={`52-week range from ${money(rec.week52Low)} to ${money(rec.week52High)}${marker === null ? '' : `, price at ${Math.round(marker)}% of the range`}`}>
              {marker !== null && <i className="dash-marker" style={{ left: `${marker}%` }} />}
            </div>
            <div className="dash-range-ends" aria-hidden="true"><span>{money(rec.week52Low)}</span><span>{money(rec.week52High)}</span></div>
          </>
        ) : (
          <span className="dash-muted">Not available</span>
        )}
      </div>

      <p className="dash-rationale">{rec.rationale}</p>
      {rec.rules.length > 0 && <ul className="dash-chips" aria-label="Rules matched">{rec.rules.map((r) => <li key={r} className="dash-chip" title={r}>{ruleLabel(r)}</li>)}</ul>}
      {news.length > 0 && (
        <ul className="dash-news" aria-label={`News about ${rec.symbol}`}>
          {news.map((n) => (
            <li key={n.href}>
              <a href={n.href} target="_blank" rel="noopener noreferrer">{n.headline}<span className="sr"> (opens in a new tab)</span></a>
              <span className="dash-muted">{n.source}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="dash-disc">Informational only. Not financial advice.</p>
    </li>
  );
};

export const RecommendationsSection = () => {
  const [region, setRegion] = useState<RecRegion>('all');
  const { status, data, retry } = useRecommendations(region);
  const asOf = data && Number.isFinite(Date.parse(data.asOf)) ? new Date(data.asOf).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : null;

  return (
    <section className="glass-card lg dash-card" aria-labelledby="recs-title">
      <h2 id="recs-title" className="dash-h">Recommendations</h2>
      <p className="dash-muted">A rule-based screen of well-known stocks and funds. It describes facts about each one and does not rank or advise.</p>
      <RadioGroup label="Region" value={region} options={REGIONS} onChange={setRegion} />

      {status === 'loading' && (
        <ul className="dash-recs" role="status" aria-busy="true" aria-label="Loading recommendations">
          {[0, 1, 2].map((n) => <li key={n} className="dash-rec dash-skel" aria-hidden="true"><i /><i /><i /></li>)}
        </ul>
      )}
      {status === 'error' && (
        <div className="dash-empty">
          <p role="alert">Recommendations are unavailable right now.</p>
          <Pill variant="ghost" size="compact" onClick={retry}>Try again</Pill>
        </div>
      )}
      {status === 'ready' && data && data.items.length === 0 && <p className="dash-empty-line">No recommendations for this region right now.</p>}
      {status === 'ready' && data && data.items.length > 0 && (
        <>
          <ul className="dash-recs">{data.items.map((rec) => <RecCard key={rec.symbol} rec={rec} />)}</ul>
          {asOf && <p className="dash-muted dash-asof">As of {asOf}</p>}
        </>
      )}
    </section>
  );
};
