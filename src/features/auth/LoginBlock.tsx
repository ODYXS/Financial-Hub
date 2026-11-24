// Sign-in block: choose Google or an email, enter the 6 digit code, done. A glass card whose height morphs between steps while the new step slides in
// from the direction of travel (reduced motion: the height snaps and the step fades). The block only talks to `actions`, so /dev/login can fake them.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode, RefObject } from 'react';
import { Pill } from '../../components/Pill';
import { CODE_INCOMPLETE, EMAIL_LOGIN, EMAIL_MAX, MESSAGES, isCode, normalizeEmail } from './authErrors';
import type { AuthResult } from './authErrors';
import { OtpInput } from './OtpInput';
import { useAuth } from './useAuth';
import './auth.css';

export type LoginActions = {
  google: () => Promise<AuthResult>;
  sendCode: (email: string) => Promise<AuthResult>;
  verifyCode: (email: string, code: string) => Promise<AuthResult>;
};

type Step = 'choose' | 'code' | 'done';
type Busy = 'google' | 'send' | 'resend' | 'verify' | null;
type Problem = { text: string; field: boolean }; // field: the problem belongs to the email or code input (aria-invalid)

const ORDER: Step[] = ['choose', 'code', 'done'];
const RESEND_SECONDS = 30;
const DONE_MS = 1400; // how long "Signed in" shows before onDone

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Animates the host's height between the old and new content height whenever the inner content resizes.
const useMorph = (host: RefObject<HTMLDivElement | null>, inner: RefObject<HTMLDivElement | null>) => {
  useLayoutEffect(() => {
    const [h, i] = [host.current, inner.current];
    if (!h || !i) return;
    let last = i.offsetHeight;
    let anim: Animation | null = null;
    const ro = new ResizeObserver(() => {
      const to = i.offsetHeight;
      if (to === last) return;
      const from = anim ? parseFloat(getComputedStyle(h).height) : last; // an interrupted morph continues from where it is
      last = to;
      if (reduced()) return;
      anim?.cancel();
      const cs = getComputedStyle(h);
      h.style.overflow = 'hidden'; // clip only while the height is moving
      const a = h.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: parseFloat(cs.getPropertyValue('--dur-2')) * 1000 || 400,
        easing: cs.getPropertyValue('--ease') || 'ease-out',
      });
      anim = a;
      a.onfinish = () => {
        if (anim !== a) return;
        h.style.overflow = '';
        anim = null;
      };
    });
    ro.observe(i);
    return () => {
      ro.disconnect();
      anim?.cancel();
      h.style.overflow = '';
    };
  }, [host, inner]);
};

const GoogleMark = () => (
  <svg className="auth-g" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
  </svg>
);

const Spinner = () => <span className="auth-spin" aria-hidden="true" />;

type BlockProps = {
  actions: LoginActions;
  configured?: boolean; // false: "not set up yet", every action disabled
  autoFocus?: boolean; // focus the email field on mount (inside a dialog)
  bare?: boolean; // no card of its own and no first-step title: a Dialog already provides both
  as?: 'h1' | 'h2';
  emailLogin?: boolean; // show the email-code option (default: the EMAIL_LOGIN switch)
  onDone?: () => void;
};

export const LoginBlock = ({ actions, configured = true, autoFocus = false, bare = false, as: Heading = 'h1', emailLogin = EMAIL_LOGIN, onDone }: BlockProps) => {
  const [step, setStep] = useState<Step>('choose');
  const [dir, setDir] = useState<'fwd' | 'back' | null>(null); // null on the first render: nothing slides in
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState(''); // the normalised address the code went to
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [until, setUntil] = useState(0); // when "Resend code" unlocks (ms timestamp)
  const [now, setNow] = useState(0);
  const [say, setSay] = useState(''); // text for the hidden status region
  const [focusKey, setFocusKey] = useState(0);
  const [titleId, emailId, errId] = [useId(), useId(), useId()];
  const host = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  const stepEl = useRef<HTMLDivElement>(null);
  const request = useRef(0); // a result that arrives after the user moved on is dropped
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useMorph(host, inner);

  const left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (until <= Date.now()) return;
    const id = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= until) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [until]);

  useEffect(() => {
    if (step !== 'done') return;
    const id = setTimeout(() => doneRef.current?.(), DONE_MS);
    return () => clearTimeout(id);
  }, [step]);

  // reduced motion: the new step fades in (no slide, no blur). Played here because theme/shell.css switches CSS animations off for that setting
  useEffect(() => {
    if (dir && reduced()) stepEl.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: parseFloat(getComputedStyle(stepEl.current).getPropertyValue('--dur-2')) * 1000 || 400 });
  }, [step, dir]);

  // after a step change or a failed attempt the keyboard goes to the field that needs it (never on the first render)
  useEffect(() => {
    if (focusKey === 0 || !card.current) return;
    const target = step === 'code' ? '.otp-slot input' : step === 'choose' ? 'input[type="email"]' : null;
    if (target) card.current.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
  }, [step, focusKey]);

  const refocus = () => setFocusKey((k) => k + 1);
  const go = (next: Step, announcement: string) => {
    setDir(ORDER.indexOf(next) > ORDER.indexOf(step) ? 'fwd' : 'back');
    setStep(next);
    setProblem(null);
    setSay(announcement);
    refocus();
  };
  const fail = (text: string, field: boolean) => {
    setBusy(null);
    setProblem({ text, field });
    refocus(); // the button that was pressed is disabled by now
  };
  const startCountdown = () => {
    const t = Date.now();
    setNow(t);
    setUntil(t + RESEND_SECONDS * 1000);
  };

  const off = !configured;
  const locked = busy !== null || off;

  const chooseGoogle = async () => {
    if (locked) return;
    const id = ++request.current;
    setBusy('google');
    setProblem(null);
    setSay('Opening Google');
    const r = await actions.google();
    if (id !== request.current) return;
    if (!r.ok) fail(r.message, false); // on success the page is leaving for Google: stay busy
  };

  const sendEmail = async (e: FormEvent) => {
    e.preventDefault();
    if (locked) return;
    const address = normalizeEmail(email);
    if (!address) { setProblem({ text: MESSAGES['invalid-email'], field: true }); return; }
    const id = ++request.current;
    setBusy('send');
    setProblem(null);
    setSay('Sending your code');
    const r = await actions.sendCode(address);
    if (id !== request.current) return;
    if (!r.ok) { fail(r.message, false); return; }
    setBusy(null);
    setSentTo(address);
    setCode('');
    startCountdown();
    go('code', `Code sent. Enter the 6 digit code we sent to ${address}.`);
  };

  const verify = async (token: string) => {
    if (locked) return;
    if (!isCode(token)) { setProblem({ text: CODE_INCOMPLETE, field: true }); return; }
    const id = ++request.current;
    setBusy('verify');
    setProblem(null);
    setSay('Checking your code');
    const r = await actions.verifyCode(sentTo, token);
    if (id !== request.current) return;
    if (r.ok) { setBusy(null); go('done', 'Signed in.'); return; }
    setCode('');
    fail(r.message, true);
  };

  const resend = async () => {
    if (locked || left > 0) return;
    const id = ++request.current;
    setBusy('resend');
    setProblem(null);
    setSay('Sending a new code');
    const r = await actions.sendCode(sentTo);
    if (id !== request.current) return;
    if (!r.ok) { fail(r.message, false); return; }
    setBusy(null);
    setCode('');
    startCountdown();
    setSay('New code sent.');
    refocus();
  };

  const changeEmail = () => {
    request.current += 1; // drop anything still in flight
    setBusy(null);
    setCode('');
    go('choose', 'Back to the email step.');
  };

  const changeCode = (next: string) => {
    if (busy === 'verify') return;
    setCode(next);
    if (problem) setProblem(null);
    if (isCode(next)) void verify(next); // the 6th digit verifies on its own
  };

  const alertText = problem && <p id={errId} role="alert" className="auth-err">{problem.text}</p>;
  const emailBad = problem?.field === true && step === 'choose';

  let body: ReactNode;
  if (step === 'choose') {
    body = (
      <>
        <div className="auth-head">
          {!bare && <Heading id={titleId} className="auth-title">Sign in to ODYXS</Heading>}
          <p className="auth-copy">{emailLogin ? 'Use your Google account, or get a one-time code by email. No password to keep.' : 'Use your Google account. No password to keep.'}</p>
        </div>
        <Pill variant={emailLogin ? undefined : 'primary'} className="auth-wide" disabled={locked} onClick={() => void chooseGoogle()}>
          {busy === 'google' ? <Spinner /> : <GoogleMark />}
          Continue with Google
        </Pill>
        {emailLogin && <p className="auth-or" aria-hidden="true">or</p>}
        {emailLogin && <form className="auth-form" onSubmit={(e) => void sendEmail(e)} noValidate>
          <div className={`auth-field${emailBad ? ' err' : ''}`}>
            <label htmlFor={emailId}>Email</label>
            <input
              id={emailId}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={EMAIL_MAX}
              placeholder="you@example.com"
              value={email}
              disabled={off}
              readOnly={busy === 'send'}
              data-autofocus={autoFocus && !off ? '' : undefined}
              aria-invalid={emailBad ? true : undefined}
              aria-describedby={problem ? errId : undefined}
              onChange={(e) => { setEmail(e.target.value); if (problem) setProblem(null); }}
            />
          </div>
          <Pill variant="primary" type="submit" className="auth-wide" disabled={locked}>
            {busy === 'send' && <Spinner />}
            Continue
          </Pill>
        </form>}
        {off ? <p className="auth-note" role="status">Sign-in is not set up yet. Check back soon.</p> : alertText}
      </>
    );
  } else if (step === 'code') {
    body = (
      <form className="auth-form" onSubmit={(e) => { e.preventDefault(); void verify(code); }} noValidate>
        <div className="auth-head">
          <Heading id={titleId} className="auth-title">Check your email</Heading>
          <p className="auth-copy">Enter the 6 digit code we sent to <b className="auth-addr">{sentTo}</b></p>
        </div>
        <OtpInput
          label="Verification code"
          description="It can take a minute to arrive. Check your spam folder."
          value={code}
          onChange={changeCode}
          error={problem?.field ? problem.text : undefined}
          autoFocus
        />
        {problem && !problem.field && alertText}
        <Pill variant="primary" type="submit" className="auth-wide" disabled={locked}>
          {busy === 'verify' && <Spinner />}
          Verify
        </Pill>
        <div className="auth-links">
          <Pill variant="ghost" disabled={locked || left > 0} onClick={() => void resend()}>
            {busy === 'resend' && <Spinner />}
            {left > 0 ? `Resend in ${left}s` : 'Resend code'}
          </Pill>
          <Pill variant="ghost" disabled={busy === 'verify'} onClick={changeEmail}>Use a different email</Pill>
        </div>
      </form>
    );
  } else {
    body = (
      <div className="auth-head auth-done">
        <svg className="auth-check" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
        <Heading id={titleId} className="auth-title">Signed in</Heading>
        <p className="auth-copy">Welcome to ODYXS.</p>
      </div>
    );
  }

  return (
    <section ref={card} className={bare ? 'auth-card bare' : 'glass-card lg auth-card'} aria-labelledby={bare && step === 'choose' ? undefined : titleId} aria-busy={busy !== null || undefined}>
      <p className="sr" role="status" aria-live="polite">{say}</p>
      <div ref={host} className="auth-morph">
        <div ref={inner}>
          <div key={step} ref={stepEl} className="auth-step" data-dir={dir ?? undefined}>{body}</div>
        </div>
      </div>
    </section>
  );
};

// The block wired to the real auth context. With no Supabase (status 'unconfigured') it says "not set up yet" and disables every action.
export const ConnectedLogin = (props: Pick<BlockProps, 'autoFocus' | 'bare' | 'as' | 'onDone'>) => {
  const { status, signInWithGoogle, sendEmailCode, verifyEmailCode } = useAuth();
  const actions: LoginActions = { google: signInWithGoogle, sendCode: sendEmailCode, verifyCode: verifyEmailCode };
  return <LoginBlock {...props} actions={actions} configured={status !== 'unconfigured'} />;
};
