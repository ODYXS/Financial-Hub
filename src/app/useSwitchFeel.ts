// Night / Day switch feel (ODYXS patterns/site.js): a press squeezes the thumb (.press), a slide drags it with resistance (.sliding) and on
// release it springs to the side it is nearer. design.js already wires the switch with a 1:1 slide; here capture-phase pointer handlers on
// the same element stop those kit pointer handlers (stopImmediatePropagation), so the two never fight. The kit's click and arrow keys stay.
// Under prefers-reduced-motion the handlers do nothing at all, so the kit's plain slide runs. Runs after TopBar's effect has mounted the switch.
import { useEffect } from 'react';

const RESIST = 0.45; // the thumb follows the finger at 45% of its travel

type Drag = { x: number; half: number; from: number; px: number | null };

export const useSwitchFeel = () => {
  useEffect(() => {
    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const off = new AbortController();
    document.querySelectorAll<HTMLElement>('.seg.mode').forEach((seg) => {
      const thumb = seg.querySelector<HTMLElement>('.thumb');
      if (!thumb) return;
      let drag: Drag | null = null;
      const on = (type: string, fn: (e: PointerEvent) => void) =>
        seg.addEventListener(type, (e) => { if (reduced.matches) return; e.stopImmediatePropagation(); fn(e as PointerEvent); }, { capture: true, signal: off.signal });
      const rest = () => { drag = null; seg.classList.remove('press', 'sliding'); thumb.style.transform = ''; };
      const end = (cancelled: boolean) => {
        if (!drag) return;
        const { px, half } = drag;
        const mood = cancelled || px === null ? root.dataset.mood : px > half / 2 ? 'day' : 'night';
        if (px === null || mood === root.dataset.mood) return rest(); // a plain press: the click that follows chooses
        drag = null;
        seg.classList.remove('press');
        addEventListener('rh:mood', rest, { once: true }); // let go once the mood has changed
        window.setMood(mood as 'night' | 'day');
      };
      on('pointerdown', (e) => {
        if (e.button) return;
        drag = { x: e.clientX, half: seg.offsetWidth / 2, from: root.dataset.mood === 'day' ? 1 : 0, px: null };
        seg.classList.add('press');
      });
      on('pointermove', (e) => {
        if (!drag) return;
        const dx = e.clientX - drag.x;
        if (drag.px === null) {
          if (Math.abs(dx) < 4) return;
          seg.classList.replace('press', 'sliding');
          try { seg.setPointerCapture(e.pointerId); } catch { /* the pointer is gone: the slide just ends */ }
        }
        drag.px = Math.max(0, Math.min(drag.half, drag.from * drag.half + dx * RESIST));
        thumb.style.transform = `translateX(${drag.px}px)`;
      });
      on('pointerup', () => end(false));
      on('pointercancel', () => end(true));
      seg.addEventListener('pointerleave', () => { if (drag && drag.px === null) rest(); }, { signal: off.signal }); // pressed, then left sideways
    });
    return () => off.abort();
  }, []);
};
