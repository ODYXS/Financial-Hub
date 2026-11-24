// Keyboard rules of the ticker combobox as a pure function (the component only applies the outcome). active -1 = no row highlighted.
//   ArrowDown / ArrowUp  open the list, or move the highlight (wrapping; from none: first / last)
//   Enter                picks the highlighted row; with none highlighted it is left alone, so the form still submits
//   Escape               closes an open list and stops there (the dialog stays); with the list closed it is left alone
//   Tab                  closes the list and lets focus move on; the typed text stays
// consume = the component must preventDefault and stop the key from reaching the dialog.
export type ComboState = { open: boolean; active: number };
export type ComboOutcome = { state: ComboState; pick: number | null; consume: boolean };

const SHUT: ComboState = { open: false, active: -1 };

export const comboKey = (s: ComboState, key: string, count: number): ComboOutcome => {
  const same: ComboOutcome = { state: s, pick: null, consume: false };
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const down = key === 'ArrowDown';
    if (count === 0) return s.open ? same : { state: { open: true, active: -1 }, pick: null, consume: true };
    const next = !s.open ? (down ? 0 : count - 1) : down ? (s.active + 1 >= count ? 0 : s.active + 1) : s.active <= 0 ? count - 1 : s.active - 1;
    return { state: { open: true, active: next }, pick: null, consume: true };
  }
  if (key === 'Enter') return s.open && s.active >= 0 && s.active < count ? { state: SHUT, pick: s.active, consume: true } : same;
  if (key === 'Escape') return s.open ? { state: SHUT, pick: null, consume: true } : same;
  if (key === 'Tab') return s.open ? { state: SHUT, pick: null, consume: false } : same;
  return same;
};
