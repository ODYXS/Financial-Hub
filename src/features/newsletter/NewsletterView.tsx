// The newsletter screen shell: header card plus the Digest and Earnings tabs. The panels come in as nodes, so the real page and the
// dev page share this frame and only the selected tab's content (and its fetch) is mounted.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { GlassCard } from '../../components/GlassCard';
import '../../theme/dashboard.css';
import '../../theme/newsletter.css';
import { Tabs } from './Tabs';

type TabId = 'digest' | 'earnings';

export const NewsletterView = ({ digest, earnings }: { digest: ReactNode; earnings: ReactNode }) => {
  const [tab, setTab] = useState<TabId>('digest');
  return (
    <div className="dash nl">
      <GlassCard
        eyebrow="Stay informed"
        display={<><b>The</b> <span className="lite">newsletter</span></>}
        lede="Market headlines from several sources, and the earnings dates coming up."
      />
      <Tabs
        label="Newsletter sections"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'digest', label: 'Digest', content: digest },
          { id: 'earnings', label: 'Earnings', content: earnings },
        ]}
      />
    </div>
  );
};
