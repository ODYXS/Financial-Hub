// Dev-only /dev/login: the real LoginBlock with FAKE handlers so every state can be seen without Supabase. The code 123456 verifies, any other fails.
// Tree-shaken from production; the marker below is what the build check greps for.
import { useMemo, useState } from 'react';
import { Pill } from '../../components/Pill';
import { fail, normalizeEmail } from './authErrors';
import type { AuthResult } from './authErrors';
import { LoginBlock } from './LoginBlock';
import type { LoginActions } from './LoginBlock';
import './auth.css';

const MARKER = 'fh-dev-fake-login';
const GOOD_CODE = '123456';

const MODES = [
  ['idle', 'Idle'],
  ['loading', 'Loading'],
  ['error', 'Error'],
  ['rate-limited', 'Rate limited'],
  ['not-configured', 'Not configured'],
] as const;
type Mode = (typeof MODES)[number][0];

const later = (ms: number, result: AuthResult) => new Promise<AuthResult>((resolve) => setTimeout(() => resolve(result), ms));
const never = () => new Promise<AuthResult>(() => {}); // a request that never answers: the loading state stays visible

const fakeActions = (mode: Mode): LoginActions => {
  if (mode === 'loading') return { google: never, sendCode: never, verifyCode: never };
  if (mode === 'error') return { google: () => later(500, fail('unknown')), sendCode: () => later(500, fail('network')), verifyCode: () => later(500, fail('unknown')) };
  if (mode === 'rate-limited') {
    const limited = () => later(500, fail('rate-limit'));
    return { google: limited, sendCode: limited, verifyCode: limited };
  }
  return {
    google: () => later(600, { ok: false, message: 'Google sign-in is not available in this preview.' }),
    sendCode: (email) => later(700, normalizeEmail(email) ? { ok: true } : fail('invalid-email')),
    verifyCode: (_email, code) => later(700, code === GOOD_CODE ? { ok: true } : fail('invalid-code')),
  };
};

export const DevLoginPage = () => {
  const [mode, setMode] = useState<Mode>('idle');
  const [run, setRun] = useState(0); // a new run remounts the block back on its first step
  const actions = useMemo(() => fakeActions(mode), [mode]);
  return (
    <div className="page" data-dev={MARKER}>
      <div className="auth-dev">
        <p className="auth-note">Preview with fake handlers. The code {GOOD_CODE} works, any other fails.</p>
        <div className="auth-dev-bar" role="group" aria-label="Fake state">
          {MODES.map(([m, label]) => (
            <Pill key={m} variant={mode === m ? 'primary' : 'ghost'} size="compact" aria-pressed={mode === m} onClick={() => { setMode(m); setRun((n) => n + 1); }}>{label}</Pill>
          ))}
          <Pill variant="ghost" size="compact" onClick={() => setRun((n) => n + 1)}>Restart</Pill>
        </div>
        <LoginBlock key={`${mode}-${run}`} emailLogin actions={actions} configured={mode !== 'not-configured'} onDone={() => setRun((n) => n + 1)} />
      </div>
    </div>
  );
};
