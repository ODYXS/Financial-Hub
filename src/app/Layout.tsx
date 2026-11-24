// Page frame: skip link, top bar, the routed page and the footer and the cookie consent, over the fluted room (wide screens) or a plain glow (phones).
import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Footer } from '../components/Footer';
import { TopBar } from '../components/TopBar';
import { AuthControl } from '../features/auth/AuthControl';
import { CookieConsent } from '../features/cookies/CookieConsent';
import { useHashScroll } from './useHashScroll';
import { useSwitchFeel } from './useSwitchFeel';

export const Layout = () => {
  useSwitchFeel();
  useHashScroll();
  // after two frames the Night / Day thumb may animate (theme/shell.css places it without a transition until then)
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add('ready')));
    return () => cancelAnimationFrame(id);
  }, []);

  // the fluted room is for wide screens only; the accent comes from the page's --accent token, so Night and Day follow
  useEffect(() => {
    const wide = matchMedia('(min-width: 900px)');
    let room: ReturnType<typeof window.mountFlute> | null = null;
    const sync = () => {
      if (wide.matches && !room) room = window.mountFlute({ clear: (w) => Math.min(1120, w - 32) / 2 });
      else if (!wide.matches && room) { room.destroy(); room = null; }
    };
    sync();
    wide.addEventListener('change', sync);
    return () => { wide.removeEventListener('change', sync); room?.destroy(); };
  }, []);

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <TopBar signIn={<AuthControl />} />
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
};
