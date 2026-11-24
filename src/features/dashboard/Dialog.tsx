// Dialog on the kit's .share-ov / .share-box, rendered in a portal: focus moves in, Tab stays inside, Escape and a click on the scrim close it,
// and focus goes back to the button that opened it (or to <main> if that button is gone, e.g. after a delete).
// onEscape, when given, answers Escape instead of onClose (a step inside the dialog that Escape steps back from).
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

type DialogProps = { titleId: string; title: string; opener: HTMLElement | null; busy?: boolean; onClose: () => void; onEscape?: () => void; children: ReactNode };

const FOCUSABLE = 'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)';

export const Dialog = ({ titleId, title, opener, busy = false, onClose, onEscape, children }: DialogProps) => {
  const box = useRef<HTMLDivElement>(null);
  // the key handler reads the latest props without being re-attached on every render
  const latest = useRef({ busy, onClose, onEscape });
  latest.current = { busy, onClose, onEscape };

  useEffect(() => {
    const el = box.current;
    (el?.querySelector<HTMLElement>('[data-autofocus]') ?? el?.querySelector<HTMLElement>(FOCUSABLE))?.focus();
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!latest.current.busy) (latest.current.onEscape ?? latest.current.onClose)();
        return;
      }
      if (e.key !== 'Tab' || !el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) return;
      const [first, last] = [items[0], items[items.length - 1]];
      if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keys);
    return () => {
      document.removeEventListener('keydown', keys);
      (opener?.isConnected ? opener : document.getElementById('main'))?.focus();
    };
  }, [opener]);

  return createPortal(
    <div className="share-ov dash-ov" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="share-box" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={box}>
        <div className="share-head">
          <b id={titleId}>{title}</b>
          <button className="share-x" type="button" aria-label="Close" disabled={busy} onClick={onClose}>&times;</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
};
