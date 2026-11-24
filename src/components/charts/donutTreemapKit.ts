// Small shared pieces for DonutChart and Treemap: reduced motion, a CSS time token in ms, easing curves for per-frame drawing, and
// a value that is controlled when the prop is given and kept inside otherwise.
import { useCallback, useRef, useState } from 'react';

export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// '--dur-3' (.7s) to 700; the fallback when the token is missing
export const tokenMs = (name: string, fallback: number): number => {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const n = parseFloat(raw);
  return Number.isFinite(n) ? (raw.endsWith('ms') ? n : n * 1000) : fallback;
};

export const tokenEase = (name: string, fallback: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

// ease-out with a small overshoot, the per-frame stand-in for --soft-spring (same family as the token)
export const springOut = (t: number): number => {
  const x = clamp01(t) - 1;
  return 1 + 2.4 * x * x * x + 1.4 * x * x;
};

export const easeOutCubic = (t: number): number => 1 - (1 - clamp01(t)) ** 3;

// controlled when `value` is not undefined; onChange fires either way
export const useControllable = <T,>(value: T | undefined, initial: T, onChange?: (next: T) => void): [T, (next: T) => void] => {
  const [inner, setInner] = useState(initial);
  const current = value === undefined ? inner : value;
  const latest = useRef({ value: current, onChange, controlled: value !== undefined });
  latest.current = { value: current, onChange, controlled: value !== undefined };
  const set = useCallback((next: T) => {
    if (!latest.current.controlled) setInner(next);
    latest.current.onChange?.(next);
  }, []);
  return [current, set];
};
