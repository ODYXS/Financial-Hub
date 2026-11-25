// /newsletter: wires the real data hooks into the views. Public page; the user's tickers are read only when signed in (useOwnedRows
// does nothing signed out) and only while the Earnings tab is open.
import { useMemo, useState } from 'react';
import { isAuthConfigured } from '../../lib/supabase';
import { useAuth } from '../auth/useAuth';
import { useCompanyInfo } from '../dashboard/data/useNames';
import { usePositions } from '../dashboard/data/usePositions';
import { useWatchlist } from '../dashboard/data/useWatchlist';
import { DigestView } from './DigestView';
import { GrokSection } from './GrokSection';
import { isOwner } from './grokData';
import { useGrokBriefs } from './useGrokBriefs';
import { EarningsView } from './EarningsView';
import { earningsTickers, windowRange } from './newsletterMath';
import type { EarningsWindow } from './newsletterMath';
import { NewsletterView } from './NewsletterView';
import { useDigest } from './useDigest';
import { useEarnings } from './useEarnings';
import type { EarningsScope } from './useEarnings';

const MAX_SYMBOLS = 40; // keeps the request URL short; the calendar is a filter, not an export

// the owner controls need Supabase and the owner's sign-in; the database policy is the real guard
const GrokBlock = () => {
  const { status, user } = useAuth();
  const { briefs, failed, publish, remove } = useGrokBriefs();
  const owner = isAuthConfigured && status === 'signed-in' && isOwner(user?.email);
  return <GrokSection briefs={briefs} failed={failed} owner={owner} onPublish={publish} onDelete={remove} />;
};

const DigestTab = () => {
  const { status, data, refresh } = useDigest();
  return <DigestView status={status} data={data} onRetry={refresh} onRefresh={refresh} grok={<GrokBlock />} />;
};

const EarningsTab = () => {
  const { status: auth } = useAuth();
  const positions = usePositions();
  const watchlist = useWatchlist();
  const [pref, setPref] = useState<EarningsScope | null>(null); // null = not chosen yet: follow the default
  const [win, setWin] = useState<EarningsWindow>('two-weeks');

  const { us, hasEu } = useMemo(() => earningsTickers([...positions.items, ...watchlist.items].map((i) => i.ticker)), [positions.items, watchlist.items]);
  const signedIn = auth === 'signed-in';
  const canFilterMine = signedIn && us.length > 0;
  const scope: EarningsScope = canFilterMine && pref !== 'market' ? 'mine' : 'market';
  const symbols = useMemo(() => us.slice(0, MAX_SYMBOLS), [us]);
  const { from, to } = useMemo(() => windowRange(win), [win]);
  const ready = auth !== 'loading' && positions.status !== 'loading' && watchlist.status !== 'loading'; // know the tickers before the first request
  const { status, data, retry } = useEarnings({ scope, symbols, from, to, enabled: ready });
  const mine = useMemo(() => new Set(us), [us]);
  const [visible, setVisible] = useState<string[]>([]); // tickers on screen: names, sectors and countries are asked only for these
  const { names, sectors, countries, currencies, pending } = useCompanyInfo(visible);

  return (
    <EarningsView status={status} data={data} scope={scope} onScope={setPref} canFilterMine={canFilterMine} signedIn={signedIn} win={win} onWin={setWin} mine={mine} hasEu={hasEu} onRetry={retry}
      names={names} sectors={sectors} countries={countries} currencies={currencies} pending={pending} onVisible={setVisible} />
  );
};

export const NewsletterPage = () => <NewsletterView digest={<DigestTab />} earnings={<EarningsTab />} />;
