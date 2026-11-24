// Pure placement of a popover panel next to its trigger, in viewport coordinates: below by default, flipped above when it does not fit,
// then held inside the viewport padding. The caller adds the scroll offset if it positions in page space.
export type Box = { left: number; top: number; width: number; height: number };
export type Size = { width: number; height: number };
export type Placement = { left: number; top: number; side: 'bottom' | 'top'; originX: number };

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), Math.max(lo, hi));

export const placePopover = (trigger: Box, panel: Size, view: Size, offset = 6, pad = 10): Placement => {
  const below = view.height - (trigger.top + trigger.height) - offset - pad;
  const above = trigger.top - offset - pad;
  const side = below >= panel.height || below >= above ? 'bottom' : 'top';
  const top = side === 'bottom' ? trigger.top + trigger.height + offset : trigger.top - offset - panel.height;
  const left = clamp(trigger.left, pad, view.width - pad - panel.width);
  return {
    left,
    top: clamp(top, pad, view.height - pad - panel.height),
    side,
    originX: trigger.left + trigger.width / 2 - left, // the panel grows from the trigger's centre
  };
};
