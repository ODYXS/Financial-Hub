// Shared by the expandable card and the expanding search: measure the real box, flip the state, then animate the real width and height
// from where the box is right now to where the new state puts it (no scale, so text never stretches). Timing comes from the CSS
// custom properties --morph-dur / --morph-ease on the element, so the tokens stay the single source.
export type Size = { width: number; height: number };

export const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const measure = (el: Element): Size => {
  const r = el.getBoundingClientRect();
  return { width: r.width, height: r.height };
};

// "0.7s" or "700ms" to milliseconds
export const cssMs = (el: Element, name: string, fallback: number): number => {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  const n = parseFloat(v);
  return Number.isFinite(n) ? (v.endsWith('ms') ? n : n * 1000) : fallback;
};

// null means "no motion": reduced motion, no Web Animations, or nothing to move; the caller then lets the CSS end state stand.
export const morph = (el: HTMLElement, from: Size, to: Size, delayMs = 0): Animation | null => {
  if (reducedMotion() || typeof el.animate !== 'function') return null;
  if (Math.abs(from.width - to.width) < 0.5 && Math.abs(from.height - to.height) < 0.5) return null;
  const px = (s: Size) => ({ width: `${s.width}px`, height: `${s.height}px` });
  return el.animate([px(from), px(to)], {
    duration: cssMs(el, '--morph-dur', 700),
    delay: delayMs,
    easing: getComputedStyle(el).getPropertyValue('--morph-ease').trim() || 'ease',
    fill: 'backwards', // holds the start size through a close's lead-in, while the details fade out
  });
};
