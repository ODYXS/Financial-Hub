// Dev-only /design route: every button variant and state, plus the gain / loss tokens. Flip Night / Day with the bar switch.
// Hover cannot be shown here: point at a button to see it.
import { GlassCard } from '../components/GlassCard';
import { Pill } from '../components/Pill';

const VARIANTS = ['secondary', 'primary', 'ghost'] as const;

export const DesignPage = () => (
  <div className="ds">
    <GlassCard eyebrow="Dev only" display={<><b>Design</b> <span className="lite">check</span></>} lede="Buttons by variant and size. Use the Night / Day switch in the bar to check both rooms." />
    {(['default', 'compact'] as const).map((size) => (
      <section key={size} className="glass-card lg" aria-labelledby={`ds-${size}`} style={{ alignItems: 'stretch', width: '100%' }}>
        <h2 id={`ds-${size}`}>Size: {size}</h2>
        {VARIANTS.map((variant) => (
          <div key={variant} className="ds-row">
            <span className="ds-label">{variant}</span>
            <Pill variant={variant} size={size}>Default</Pill>
            <Pill variant={variant} size={size} current to="/design">Current</Pill>
            <Pill variant={variant} size={size} disabled>Disabled</Pill>
            <Pill variant={variant} size={size} disabled to="/design">Disabled link</Pill>
          </div>
        ))}
      </section>
    ))}
    <section className="glass-card lg" aria-labelledby="ds-irid" style={{ alignItems: 'stretch', width: '100%' }}>
      <h2 id="ds-irid">Hero action (irid, one per page)</h2>
      <div className="ds-row">
        <Pill variant="primary" irid>Get started</Pill>
        <Pill irid>Secondary irid</Pill>
      </div>
    </section>
    <section className="glass-card lg" aria-labelledby="ds-sem" style={{ alignItems: 'stretch', width: '100%' }}>
      <h2 id="ds-sem">Gain and loss</h2>
      <div className="ds-row">
        <span className="ds-chip ds-gain">+2.41%</span>
        <span className="ds-chip ds-loss">-1.87%</span>
        <span className="ds-chip" style={{ color: 'var(--accent)' }}>Accent text</span>
      </div>
    </section>
  </div>
);
