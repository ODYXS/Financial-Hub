// Auth state for the app: Supabase session, a status for guards, and Google / email-code sign-in and sign-out. Never logs sessions, tokens, codes or emails.
import { createContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { fail, isCode, normalizeEmail, resultOf } from './authErrors';
import type { AuthResult } from './authErrors';
import type { AuthStatus } from './authView';

export type AuthValue = {
  session: Session | null;
  user: User | null;
  status: AuthStatus;
  signInWithGoogle: () => Promise<AuthResult>;
  sendEmailCode: (email: string) => Promise<AuthResult>;
  verifyEmailCode: (email: string, token: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
};

export const AuthContext = createContext<AuthValue | null>(null);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);

  useEffect(() => {
    if (!supabase) return;
    // fires INITIAL_SESSION first, then every sign-in / sign-out / refresh
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo<AuthValue>(() => ({
    session,
    user: session?.user ?? null,
    status: !supabase ? 'unconfigured' : !ready ? 'loading' : session ? 'signed-in' : 'signed-out',
    // origin only: no user data in the redirect URL
    signInWithGoogle: async () => {
      if (!supabase) return fail('unconfigured');
      try {
        const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}/dashboard` } });
        return resultOf(error, 'send');
      } catch (err) {
        return resultOf(err, 'send');
      }
    },
    // the address is checked here before any request; the result carries a fixed message, never the upstream error text
    sendEmailCode: async (raw) => {
      const email = normalizeEmail(raw);
      if (!supabase) return fail('unconfigured');
      if (!email) return fail('invalid-email');
      try {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
        return resultOf(error, 'send');
      } catch (err) {
        return resultOf(err, 'send');
      }
    },
    // the code goes straight to Supabase and is not stored; the session then arrives through onAuthStateChange
    verifyEmailCode: async (raw, token) => {
      const email = normalizeEmail(raw);
      if (!supabase) return fail('unconfigured');
      if (!email) return fail('invalid-email');
      if (!isCode(token)) return fail('invalid-code');
      try {
        const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
        return resultOf(error, 'verify');
      } catch (err) {
        return resultOf(err, 'verify');
      }
    },
    signOut: async () => {
      await supabase?.auth.signOut();
    },
  }), [session, ready]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
