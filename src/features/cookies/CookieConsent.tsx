// Cookie consent: ONE glass surface pinned to the bottom-left corner that morphs between a consent bar, a preferences panel and a small round
// reopen button. The surface grows with a slightly bouncy spring and shrinks flat; the new face rises from a short blur. Both dialogs are non-modal.
// Choices live in consentStore. Styles: theme/cookies.css. Reduced motion: no morph, the new face only fades.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Pill } from '../../components/Pill';
import '../../theme/cookies.css';
import { closeConsentPreferences, openConsentPreferences, saveConsent, useConsent } from './consentStore';

type View = 'bar' | 'panel' | 'dot';
type Shape = { w: number; h: number; r: string };
type Intent = 'save' | 'cancel' | null;

const NOTE = 'No analytics, advertising or tracking cookies are used.';
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const ms = (name: string) => parseFloat(token(name)) * 1000;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const measure = (el: HTMLElement): Shape => {
  const b = el.getBoundingClientRect();
  return { w: b.width, h: b.height, r: getComputedStyle(el).borderTopLeftRadius };
};

// the footer keeps this much room under its last row (theme/footer.css), so the surface never sits on its text: its height plus its inset
const reserve = (h: number) => document.documentElement.style.setProperty('--cc-room', `${h + parseFloat(token('--sp-4'))}px`);

// already on the Legal page the link only scrolls (no blur transition); from another page the route transition runs first
const DetailsLink = () => {
  const { pathname } = useLocation();
  return <Link to="/legal#cookies" viewTransition={pathname !== '/legal'}>What is stored</Link>;
};

type SwitchProps = { id: string; on: boolean; onToggle: () => void };
const Switch = ({ id, on, onToggle }: SwitchProps) => (
  <button type="button" role="switch" className="cc-sw" aria-checked={on} aria-labelledby={id} onClick={onToggle}><i aria-hidden="true" /></button>
);

export const CookieConsent = () => {
  const { consent, panel, opener } = useConsent();
  const view: View = panel ? 'panel' : consent ? 'dot' : 'bar';
  const [prefs, setPrefs] = useState(consent?.preferences ?? false);
  const surface = useRef<HTMLDivElement>(null);
  const shape = useRef<Shape | null>(null); // last settled size, kept by the ResizeObserver
  const intent = useRef<Intent>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const dot = useRef<HTMLButtonElement>(null);
  const customise = useRef<HTMLButtonElement>(null);
  const shown = useRef<View | null>(null); // the view last animated; also makes StrictMode's second effect run a no-op
  const switchId = useId();

  useEffect(() => { if (view === 'panel') setPrefs(consent?.preferences ?? false); }, [view, consent]);

  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      shape.current = measure(el);
      if (!el.getAnimations().length) reserve(shape.current.h); // not mid-morph: the layout effect sets the end size
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // the morph: size from the old shape to the new one on the one surface, then the new face rises
  useLayoutEffect(() => {
    const el = surface.current;
    const face = el?.firstElementChild;
    if (!el || !(face instanceof HTMLElement)) return;
    if (shown.current === view) return;
    const initial = shown.current === null;
    shown.current = view;
    const running = el.getAnimations();
    const from = running.length ? measure(el) : shape.current; // an interrupted morph continues from where it is
    running.forEach((a) => a.cancel());
    const to = measure(el);
    shape.current = to;
    reserve(to.h);
    if (initial && view === 'dot') return; // a visitor who already chose sees no flash
    if (calm()) { face.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms('--dur-1'), easing: 'linear' }); return; }
    const grow = !!from && to.w * to.h > from.w * from.h;
    if (from) {
      face.style.width = `${to.w}px`; // the new face keeps its final width while the surface is still narrower: it is clipped, not reflowed
      const a = el.animate(
        [{ width: `${from.w}px`, height: `${from.h}px`, borderRadius: from.r }, { width: `${to.w}px`, height: `${to.h}px`, borderRadius: to.r }],
        { duration: ms(grow ? '--dur-3' : '--dur-2'), easing: token(grow ? '--spring' : '--glide') },
      );
      a.onfinish = a.oncancel = () => { face.style.width = ''; };
    }
    face.animate(
      [{ opacity: 0, transform: 'translateY(10px)', filter: 'blur(6px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
      { duration: ms('--dur-2'), delay: from ? 120 : 0, easing: token('--ease'), fill: 'backwards' },
    );
  }, [view]);

  // focus: opening the panel focuses its heading; saving focuses the reopen button; closing without saving goes back to where it was opened
  useEffect(() => {
    const go = intent.current;
    intent.current = null;
    if (go === 'save') dot.current?.focus();
    else if (go === 'cancel') (opener?.isConnected ? opener : view === 'dot' ? dot.current : customise.current)?.focus();
    else if (view === 'panel') heading.current?.focus({ preventScroll: true });
  }, [view, opener]);

  const cancel = () => { intent.current = 'cancel'; closeConsentPreferences(); };
  const save = (preferences: boolean) => { intent.current = 'save'; saveConsent(preferences); };
  useEffect(() => {
    if (view !== 'panel') return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') cancel(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [view]);

  return (
    <div ref={surface} className="cc lg" data-view={view}>
      {view === 'bar' && (
        <div className="cc-face cc-bar" role="dialog" aria-modal="false" aria-label="Cookie choices">
          <p className="cc-msg">{NOTE} Remembering your currency is optional. <DetailsLink />.</p>
          <div className="cc-actions">
            {/* a plain button, not Pill: it needs a ref to get focus back when the panel closes */}
            <button ref={customise} type="button" className="pill pill-ghost" onClick={openConsentPreferences}>Customise</button>
            <Pill onClick={() => save(false)}>Reject all</Pill>
            <Pill onClick={() => save(true)}>Accept all</Pill>
          </div>
        </div>
      )}
      {view === 'panel' && (
        <div className="cc-face cc-panel" role="dialog" aria-modal="false" aria-labelledby={`${switchId}-h`}>
          <div className="cc-head">
            <h2 id={`${switchId}-h`} ref={heading} tabIndex={-1}>Cookie preferences</h2>
            <button type="button" className="share-x" aria-label="Close without saving" onClick={cancel}>&times;</button>
          </div>
          <p className="cc-msg">{NOTE} <DetailsLink />.</p>
          <div className="cc-row">
            <div>
              <b>Strictly necessary</b>
              <span>Your sign-in session, your Night or Day choice and this consent choice.</span>
            </div>
            <em>Always on</em>
          </div>
          <div className="cc-row">
            <div>
              <b id={switchId}>Preferences</b>
              <span>Remember my display currency in this browser.</span>
            </div>
            <Switch id={switchId} on={prefs} onToggle={() => setPrefs((p) => !p)} />
          </div>
          <div className="cc-actions">
            <Pill onClick={() => save(false)}>Reject all</Pill>
            <Pill onClick={() => save(true)}>Accept all</Pill>
            <Pill variant="primary" className="cc-save" onClick={() => save(prefs)}>Save choices</Pill>
          </div>
        </div>
      )}
      {view === 'dot' && (
        <button ref={dot} type="button" className="cc-face cc-dot" aria-label="Cookie preferences" aria-haspopup="dialog" onClick={openConsentPreferences}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9 4 4 0 0 1-4-4 4 4 0 0 1-5-5Z" /><circle cx="9" cy="10" r="1" /><circle cx="14" cy="15" r="1" /><circle cx="8.5" cy="15" r=".8" /></svg>
        </button>
      )}
    </div>
  );
};
