// Accessible tablist in the dock capsule with one liquid selection pill (components/LiquidTabs.tsx): roving tabindex, arrow keys / Home / End
// move and select, each tab owns a labelled panel. Only the selected panel's content is mounted, so a hidden tab never fetches.
import type { ReactNode } from 'react';
import { LiquidTabs } from '../../components/LiquidTabs';

export type TabDef<T extends string> = { id: T; label: string; content: ReactNode };

type TabsProps<T extends string> = { label: string; tabs: readonly TabDef<T>[]; value: T; onChange: (id: T) => void };

export const Tabs = <T extends string>({ label, tabs, value, onChange }: TabsProps<T>) => (
  <>
    <LiquidTabs
      kind="tab"
      label={label}
      className="nl-tabs"
      items={tabs.map((t) => ({ value: t.id, label: t.label, id: `nl-tab-${t.id}`, controls: `nl-panel-${t.id}` }))}
      value={value}
      onChange={onChange}
    />
    {tabs.map((t) => (
      <div key={t.id} role="tabpanel" id={`nl-panel-${t.id}`} aria-labelledby={`nl-tab-${t.id}`} hidden={t.id !== value} className="nl-panel">
        {t.id === value && t.content}
      </div>
    ))}
  </>
);
