// Display-currency preference. Signed in: user_settings row (RLS-scoped). Mirrored to localStorage 'fh-currency' (the fallback) only once the visitor
// has allowed preference storage in the cookie consent; declining or revoking removes it (consentStore). Reads are always allowed.
import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_CURRENCY, isCurrencyCode } from '../../../lib/currency';
import type { CurrencyCode } from '../../../lib/currency';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../auth/useAuth';
import { canStorePreferences, CURRENCY_KEY as KEY, getConsent, useConsent } from '../../cookies/consentStore';

const readLocal = (): CurrencyCode => {
  try {
    const v = localStorage.getItem(KEY);
    return isCurrencyCode(v) ? v : DEFAULT_CURRENCY;
  } catch {
    return DEFAULT_CURRENCY;
  }
};

const writeLocal = (c: CurrencyCode) => {
  if (!canStorePreferences(getConsent())) return;
  try {
    localStorage.setItem(KEY, c);
  } catch {
    // storage blocked or full: the preference just will not persist locally
  }
};

export const useSettings = () => {
  const { status, user } = useAuth();
  const userId = status === 'signed-in' ? user?.id : undefined;
  const [currency, setCurrencyState] = useState<CurrencyCode>(readLocal);
  const touched = useRef(false); // a choice made before the remote read returns must win
  const allowed = canStorePreferences(useConsent().consent);
  useEffect(() => { if (allowed) writeLocal(currency); }, [allowed]); // consent granted after a choice was made: keep it from now on

  useEffect(() => {
    if (!supabase || !userId) return;
    let cancelled = false;
    void supabase
      .from('user_settings')
      .select('currency')
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled || touched.current || !isCurrencyCode(data?.currency)) return;
        setCurrencyState(data.currency);
        writeLocal(data.currency);
      }, () => undefined); // offline: keep the local value
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const setCurrency = useCallback(
    (next: CurrencyCode) => {
      if (!isCurrencyCode(next)) return;
      touched.current = true;
      setCurrencyState(next);
      writeLocal(next);
      // user_id comes from the column default; the local mirror already holds the choice if this fails
      if (supabase && userId) void supabase.from('user_settings').upsert({ currency: next, updated_at: new Date().toISOString() }).then(() => undefined, () => undefined);
    },
    [userId],
  );

  return { currency, setCurrency };
};
