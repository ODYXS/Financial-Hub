// A location with a hash (a contents link, or /legal#cookies from another page) scrolls smoothly to its section and moves focus to the heading.
// The duration scales with the distance and the curve is the --ease token; the section's own scroll-margin-top keeps it under the fixed top bar.
// A new page first lets the route transition play; reduced motion jumps. A wheel, touch or key press cancels the glide.
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { bezier, scrollMs } from '../lib/scroll';

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const useHashScroll = () => {
  const { pathname, hash, key } = useLocation();
  const from = useRef<string | null>(null); // the pathname of the previous run
  useEffect(() => {
    const before = from.current;
    from.current = pathname;
    const target = hash.length > 1 ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
    if (!target) return;
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const [short, long] = [parseFloat(token('--dur-2')) * 1000, parseFloat(token('--dur-3')) * 1000];
    const heading = target.matches('h1,h2,h3,h4') ? target : (target.querySelector<HTMLElement>('h1,h2,h3,h4') ?? target);
    const stop = new AbortController();
    let frame = 0;
    let timer = 0;
    const go = () => {
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
      const y0 = window.scrollY;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const to = Math.max(0, Math.min(max, y0 + target.getBoundingClientRect().top - (parseFloat(getComputedStyle(target).scrollMarginTop) || 0)));
      if (calm || Math.abs(to - y0) < 2) return window.scrollTo({ top: to, behavior: 'instant' });
      const ease = bezier(token('--ease'));
      const ms = scrollMs(to - y0, short, long);
      const t0 = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / ms);
        window.scrollTo({ top: y0 + (to - y0) * ease(p), behavior: 'instant' });
        if (p < 1) frame = requestAnimationFrame(step);
      };
      for (const type of ['wheel', 'touchstart', 'keydown', 'mousedown']) addEventListener(type, () => stop.abort(), { signal: stop.signal, passive: true, once: true });
      frame = requestAnimationFrame(step);
    };
    // a new page: the route transition (view transition, --dur-2) plays first, the page is already at the top (ScrollToTop)
    const arrived = !calm && 'startViewTransition' in document && before !== null && before !== pathname;
    if (arrived) timer = window.setTimeout(go, short); else go();
    stop.signal.addEventListener('abort', () => cancelAnimationFrame(frame));
    return () => { clearTimeout(timer); stop.abort(); };
  }, [pathname, hash, key]);
};
