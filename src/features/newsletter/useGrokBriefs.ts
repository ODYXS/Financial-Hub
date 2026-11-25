// The Grok briefs: reads the latest six (anon works when signed out) and publishes or deletes one for the owner. In memory only; a publish
// or delete refetches. No client (Supabase not set up) or a failed read leaves the list empty: visitors see nothing, `failed` tells the owner.
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import type { MutationResult } from '../dashboard/data/useOwnedRows';
import { cleanBriefs, dbErrorText, LATEST_COUNT, OFFLINE } from './grokData';
import type { GrokBriefRow } from './grokData';
import type { GrokPayload } from './grokBrief';

const TABLE = 'grok_briefs';

export const useGrokBriefs = () => {
  const [briefs, setBriefs] = useState<GrokBriefRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void supabase
      .from(TABLE)
      .select('id,created_at,title,items')
      .order('created_at', { ascending: false })
      .limit(LATEST_COUNT)
      .then(({ data, error }) => {
        if (cancelled) return;
        setFailed(!!error);
        if (!error) setBriefs(cleanBriefs(data));
      }, () => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [round]);

  const refetch = useCallback(() => setRound((n) => n + 1), []);

  const publish = useCallback(async (payload: GrokPayload): Promise<MutationResult> => {
    if (!supabase) return { ok: false, message: 'Sign-in is not set up, so nothing can be published.' };
    try {
      const { error } = await supabase.from(TABLE).insert(payload);
      if (error) return { ok: false, message: dbErrorText(error, 'publish') };
      refetch();
      return { ok: true };
    } catch {
      return { ok: false, message: OFFLINE };
    }
  }, [refetch]);

  // a delete the policy refuses removes no row and raises no error, so an empty result means refused
  const remove = useCallback(async (id: string): Promise<MutationResult> => {
    if (!supabase) return { ok: false, message: 'Sign-in is not set up, so nothing can be deleted.' };
    try {
      const { data, error } = await supabase.from(TABLE).delete().eq('id', id).select('id');
      if (error || !data || data.length === 0) return { ok: false, message: dbErrorText(error ?? { code: '42501' }, 'delete') };
      refetch();
      return { ok: true };
    } catch {
      return { ok: false, message: OFFLINE };
    }
  }, [refetch]);

  return { briefs, failed, publish, remove };
};
