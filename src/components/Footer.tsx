// Site footer, full-bleed on the page's bottom edge. One grid of card blocks (the page cards' glass): brand, Explore, Legal, then the disclaimer and copyright / hosting.
// "Cookie preferences" reopens the consent panel. Styles: theme/footer.css.
import { Link } from 'react-router-dom';
import { openConsentPreferences } from '../features/cookies/consentStore';
import '../theme/footer.css';
import { Disclaimer } from './Disclaimer';
import { Logo, Wordmark } from './Logo';

const EXPLORE = [
  ['/', 'Discover'],
  ['/dashboard', 'Dashboard'],
  ['/savings', 'Savings'],
  ['/newsletter', 'Newsletter'],
] as const;

export const Footer = () => (
  <footer className="foot">
    <div className="foot-in">
      <div className="glass-card lg foot-card foot-brand">
        <Link to="/" viewTransition className="foot-name" aria-label="ODYXS, home"><Logo /><Wordmark /></Link>
        <p>Portfolio tracking, savings and market news in one place.</p>
      </div>
      <nav className="glass-card lg foot-card" aria-labelledby="foot-explore">
        <h2 id="foot-explore">Explore</h2>
        <ul className="foot-cols">{EXPLORE.map(([to, label]) => <li key={to}><Link to={to} viewTransition>{label}</Link></li>)}</ul>
      </nav>
      <nav className="glass-card lg foot-card" aria-labelledby="foot-legal">
        <h2 id="foot-legal">Legal</h2>
        <ul className="foot-row">
          <li><Link to="/legal" viewTransition>Legal notice</Link></li>
          <li><button type="button" onClick={openConsentPreferences}>Cookie preferences</button></li>
        </ul>
      </nav>
      <Disclaimer />
      <p className="glass-card lg foot-card foot-base">
        <span>&copy; {new Date().getFullYear()} ODYXS</span>
        <span>Hosted on Cloudflare</span>
      </p>
    </div>
  </footer>
);
