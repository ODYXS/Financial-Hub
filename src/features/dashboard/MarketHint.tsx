// Pieces of the market check shared by the position dialog and the watchlist form: the spinner and the helper line under a ticker field.
import type { ReactNode } from 'react';
import type { Preview } from './data/useMarketCheck';
import { previewText } from './marketCheck';

export const Spin = () => <span className="dash-spin" aria-hidden="true" />;

// what to say about the ticker being typed: nothing (null) until it is valid and looked up; a failed lookup says nothing (saving will).
// name (when known) leads the found line
export const previewHint = (preview: Preview, name?: string): { node: ReactNode; bad: boolean } => {
  if (preview === 'checking') return { node: <><Spin />Looking up the ticker</>, bad: false };
  if (preview?.kind === 'found') return { node: previewText(preview, name), bad: false };
  if (preview?.kind === 'not-found') return { node: 'Not found', bad: true };
  return { node: null, bad: false };
};
