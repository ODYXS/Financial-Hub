// Index presets only NAME the index (page heading, chart label). They carry no returns: every one starts from the same neutral,
// editable 7% so nothing here looks like a historical or expected figure for that index.
import type { Frequency } from '../../lib/compound';

export const PRESETS = [
  { id: 'sp500', label: 'S&P 500' },
  { id: 'msci-world', label: 'MSCI World' },
  { id: 'euro-stoxx-50', label: 'Euro Stoxx 50' },
  { id: 'nasdaq-100', label: 'Nasdaq-100' },
  { id: 'custom', label: 'Custom' },
] as const;

export type PresetId = (typeof PRESETS)[number]['id'];

export const CUSTOM_LABEL_MAX = 40;

export type Draft = { preset: PresetId; customLabel: string; initial: string; monthly: string; years: string; annualReturnPct: string; frequency: Frequency };

export const DEFAULT_DRAFT: Draft = { preset: 'sp500', customLabel: '', initial: '1000', monthly: '200', years: '20', annualReturnPct: '7', frequency: 'monthly' };

// custom text is shown as plain text only; an empty custom name falls back to "Custom"
export const indexName = (d: Pick<Draft, 'preset' | 'customLabel'>): string =>
  d.preset === 'custom' ? d.customLabel.trim() || 'Custom' : (PRESETS.find((p) => p.id === d.preset)?.label ?? 'Custom');
