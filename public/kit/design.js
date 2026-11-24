// Revision Hub design: the small script that goes with design.css. Inline it at the end of <head>.
// 1. Night / Day: one choice, `data-mood` on <html>, remembered; with none saved it follows the system.
// 2. The glass lens: a faint wave that bends what lies behind the glass (30% of the glass; the blur is the other 70%).
//    Only Chromium applies an SVG filter to the live backdrop; elsewhere the glass is frost and edge light alone.
// 3. The Night / Day switch wires itself: every `.seg.mode` (a thumb and two radio buttons) works, and mountMood(host) builds one.
(() => {
  const root = document.documentElement, KEY = 'site-mood';
  root.classList.add('rh');
  const saved = () => { try { const v = localStorage.getItem(KEY); return v === 'night' || v === 'day' ? v : null; } catch (e) { return null; } };
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const set = (m, keep) => { root.dataset.mood = m; if (keep) try { localStorage.setItem(KEY, m); } catch (e) {} dispatchEvent(new Event('rh:mood')); };
  set(saved() || (dark.matches ? 'night' : 'day'));
  window.setMood = m => set(m, true);   // page code may call setMood('night') / setMood('day'): every switch follows

  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  // wires one switch: it marks itself from the mood and listens for changes, clicks, the arrow keys and a slide of the thumb
  const wire = seg => {
    const btns = [...seg.querySelectorAll('button[data-mood]')], thumb = seg.querySelector('.thumb');
    const mood = () => root.dataset.mood;
    const sync = () => {
      seg.classList.toggle('is-day', mood() === 'day');
      btns.forEach(b => b.setAttribute('aria-checked', b.dataset.mood === mood() ? 'true' : 'false'));
    };
    // the thumb can be slid: the mood follows it as it crosses the middle
    let drag = null, slid = false;
    seg.addEventListener('pointerdown', e => { if (!e.button) drag = { x: e.clientX, half: seg.offsetWidth / 2, from: mood() === 'day' ? 1 : 0, moved: false }; });
    seg.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (!drag.moved) { if (Math.abs(dx) < 4) return; drag.moved = true; seg.classList.add('sliding'); try { seg.setPointerCapture(e.pointerId); } catch (_) {} }
      const t = Math.max(0, Math.min(1, drag.from + dx / drag.half));
      thumb.style.transform = `translateX(${t * 100}%)`;
      const m = t > 0.5 ? 'day' : 'night'; if (m !== mood()) window.setMood(m);
    });
    const end = () => { if (!drag) return; slid = drag.moved; drag = null; seg.classList.remove('sliding'); thumb.style.transform = ''; };
    seg.addEventListener('pointerup', end); seg.addEventListener('pointercancel', end);
    seg.addEventListener('click', e => {
      if (slid) { slid = false; return; }   // the slide already chose
      const b = e.target.closest('button[data-mood]'); if (b) window.setMood(b.dataset.mood);
    });
    seg.addEventListener('keydown', e => {
      const m = e.key === 'ArrowLeft' ? 'night' : e.key === 'ArrowRight' ? 'day' : null;
      if (!m) return;
      e.preventDefault(); window.setMood(m); seg.querySelector(`[data-mood=${m}]`).focus();
    });
    addEventListener('rh:mood', sync); sync();
  };
  // builds a switch into `host` (same markup as the hand-written one) and wires it
  window.mountMood = host => {
    const seg = document.createElement('div');
    seg.className = 'seg mode'; seg.setAttribute('role', 'radiogroup'); seg.setAttribute('aria-label', 'Theme');
    seg.innerHTML = '<span class="thumb" aria-hidden="true"></span>'
      + `<button type="button" role="radio" data-mood="night" aria-label="Night">${MOON}<span class="seg-t">Night</span></button>`
      + `<button type="button" role="radio" data-mood="day" aria-label="Day">${SUN}<span class="seg-t">Day</span></button>`;
    host.append(seg); wire(seg);
    return seg;
  };
  const auto = () => document.querySelectorAll('.seg.mode[role="radiogroup"]').forEach(wire);
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', auto) : auto();

  if (navigator.userAgentData && navigator.userAgentData.brands.some(b => /Chromium/.test(b.brand))) {
    const lens = () => {
      document.body.insertAdjacentHTML('afterbegin', '<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><filter id="lgf" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">'
        + '<feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="3" result="n"/><feGaussianBlur in="n" stdDeviation="3" result="nb"/>'
        + '<feDisplacementMap in="SourceGraphic" in2="nb" scale="9" xChannelSelector="R" yChannelSelector="G"/></filter></svg>');
      root.classList.add('refract');
    };
    document.body ? lens() : document.addEventListener('DOMContentLoaded', lens);
  }
})();
