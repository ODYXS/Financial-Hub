// "/" (public): what ODYXS is, three entry cards, a few honest facts, and who is behind it.
// Text of the identity block lives in profile.ts. Styles: theme/discover.css.
import { Link } from 'react-router-dom';
import { GlassCard } from '../../components/GlassCard';
import { Pill } from '../../components/Pill';
import '../../theme/discover.css';
import { IdentityCard } from './IdentityCard';
import { Icon } from './icons';
import type { IconName } from './icons';

type Entry = { icon: IconName; title: string; copy: string; to: string; cta: string };

const ENTRIES: Entry[] = [
  { icon: 'dashboard', title: 'Dashboard', copy: 'Your portfolio and watchlist with live prices, shown in the currency you choose. Sign in to save them.', to: '/dashboard', cta: 'Open the dashboard' },
  { icon: 'savings', title: 'Savings', copy: 'An ETF compound growth calculator. Change any figure and see the projection at once. No sign-in needed.', to: '/savings', cta: 'Open the calculator' },
  { icon: 'newsletter', title: 'Newsletter', copy: 'A market digest of recent headlines and an earnings calendar for the week ahead.', to: '/newsletter', cta: 'Read the newsletter' },
];

const FACTS = ['Free to use', 'Public tools need no account', 'Informational only. Not financial advice.'];

export const DiscoverPage = () => (
  <div className="dc">
    <GlassCard
      eyebrow="ODYXS"
      display={<><b>Track, save</b> <span className="lite">and <em>understand.</em></span></>}
      lede="ODYXS brings personal finance, portfolio tracking, ETF compound savings and market news together in one plain place. Sign in to keep a portfolio and watchlist, or use the savings calculator and the newsletter without an account."
    >
      <div className="dc-actions">
        <Pill to="/dashboard" irid>Open the dashboard</Pill>
        <Pill to="/savings">Try the savings calculator</Pill>
      </div>
    </GlassCard>

    <section className="dc-overview" aria-labelledby="dc-overview-title">
      <h2 id="dc-overview-title" className="dc-h">What you can do here</h2>
      <div className="dc-grid">
        {ENTRIES.map(({ icon, title, copy, to, cta }) => (
          <article key={to} className="glass-card lg dc-card">
            <span className="dc-ico"><Icon name={icon} /></span>
            <h3>{title}</h3>
            <p>{copy}</p>
            <Link to={to} viewTransition className="dc-go" aria-label={cta}>
              <Icon name="arrowUp" />
            </Link>
          </article>
        ))}
      </div>
      <ul className="dc-facts" aria-label="Good to know">
        {FACTS.map((fact) => <li key={fact}>{fact}</li>)}
      </ul>
    </section>

    <IdentityCard />
  </div>
);
