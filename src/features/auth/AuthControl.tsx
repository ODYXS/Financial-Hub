// TopBar sign-in slot: "Sign in" (opens the sign-in block in a dialog) when signed out, initial + "Sign out" when signed in.
// The dialog closes itself a moment after the block says "Signed in"; it stays through that moment even though the session has already arrived.
import { useCallback, useId, useState } from 'react';
import { Pill } from '../../components/Pill';
import { Dialog } from '../dashboard/Dialog';
import { ConnectedLogin } from './LoginBlock';
import { useAuth } from './useAuth';

export const AuthControl = () => {
  const { status, user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const titleId = useId();
  const close = useCallback(() => setOpen(false), []);

  let control;
  if (status === 'signed-in') {
    const email = user?.email ?? '';
    control = (
      <Pill variant="ghost" size="compact" title={email ? `Signed in as ${email}` : undefined} aria-label={email ? `Sign out (${email})` : 'Sign out'} onClick={() => void signOut()}>
        <span aria-hidden="true">{(email[0] ?? '?').toUpperCase()}</span> Sign out
      </Pill>
    );
  } else {
    // enabled even when auth is not configured: the dialog then explains that sign-in is not set up yet
    control = (
      <Pill variant="ghost" size="compact" disabled={status === 'loading'} aria-haspopup="dialog" onClick={(e) => { setOpener(e.currentTarget); setOpen(true); }}>
        Sign in
      </Pill>
    );
  }
  return (
    <>
      {control}
      {open && (
        <Dialog titleId={titleId} title="Sign in to ODYXS" opener={opener} onClose={close}>
          <ConnectedLogin bare autoFocus as="h2" onDone={close} />
        </Dialog>
      )}
    </>
  );
};
