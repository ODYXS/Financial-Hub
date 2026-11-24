// Preview area for the future "Ask AI" feature: three expandable cards with placeholder details only. Clearly labelled as not connected;
// there is no data, no request and no invented figure here, just the layout the real answers will use.
import { useState } from 'react';
import { ExpandableCard } from './ExpandableCard';

const CARDS = [
  { title: 'Market mood this week', description: 'A short read of the week' },
  { title: 'What the OECD blog covers', description: 'Topics and recent themes' },
  { title: 'Earnings to watch', description: 'Companies reporting soon' },
] as const;

export const AskPreview = () => {
  const [openTitle, setOpenTitle] = useState<string | null>(null); // accordion: at most one card open
  return (
    <section className="nl-demo" aria-labelledby="nl-demo-title">
      <div className="nl-demo-head">
        <h3 id="nl-demo-title" className="nl-demo-h">Ask AI preview</h3>
        <span className="dash-badge nl-demo-badge">Preview, not connected yet</span>
      </div>
      <p className="dash-muted nl-demo-note">A first look at how answers will be laid out. Try the Ask AI button in the header. Nothing you type is sent anywhere.</p>
      <div className="nl-xc-row">
        {CARDS.map((c) => (
          <ExpandableCard key={c.title} title={c.title} description={c.description} expanded={openTitle === c.title} onExpandedChange={(o) => setOpenTitle(o ? c.title : null)}>
            <div className="nl-xc-skel" aria-hidden="true"><i /><i /><i /></div>
            <p className="dash-muted nl-xc-note">Details will appear here once Ask AI is connected.</p>
          </ExpandableCard>
        ))}
      </div>
    </section>
  );
};
