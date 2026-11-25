// Owner dialogs for the Grok section, on <Dialog>: "Post a Grok brief" (paste, optional title, live preview of exactly what visitors will see)
// and the delete confirmation. A failed save shows the fixed text it is given, never a raw database message.
import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Pill } from '../../components/Pill';
import { Dialog } from '../dashboard/Dialog';
import type { MutationResult } from '../dashboard/data/useOwnedRows';
import { GrokItems } from './GrokItems';
import { BRIEF_TITLE_MAX, buildPayload, counterText, isOverLimit, previewOf } from './grokBrief';
import type { GrokPayload } from './grokBrief';

type PostProps = { opener: HTMLElement | null; onPublish: (payload: GrokPayload) => Promise<MutationResult>; onClose: () => void; onDone: () => void };

export const GrokPostDialog = ({ opener, onPublish, onClose, onDone }: PostProps) => {
  const [text, setText] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const preview = useMemo(() => previewOf(text, titleInput), [text, titleInput]);
  const over = isOverLimit(text);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const built = buildPayload(text, titleInput);
    if (!built.ok) return setMessage(built.message);
    setMessage(null);
    setPending(true);
    const result = await onPublish(built.payload);
    if (result.ok) {
      onDone();
      return onClose();
    }
    setPending(false);
    setMessage(result.message);
  };

  return (
    <Dialog titleId="grok-title" title="Post a Grok brief" opener={opener} busy={pending} onClose={onClose}>
      <form className="dash-form" noValidate onSubmit={(e) => void submit(e)}>
        <div className="dash-field">
          <label htmlFor="grok-text">Paste your Grok bot's output</label>
          <textarea id="grok-text" data-autofocus rows={8} value={text} readOnly={pending} spellCheck={false} aria-invalid={over || undefined} aria-describedby="grok-count"
            placeholder="A list, paragraphs or JSON, as the bot wrote it" onChange={(e) => setText(e.target.value)} />
          <p id="grok-count" className={`dash-hint${over ? ' bad' : ''}`}>{counterText(text.length)}{over ? ' (too long)' : ''}</p>
        </div>
        <div className="dash-field">
          <label htmlFor="grok-title-in">Title (optional)</label>
          <input id="grok-title-in" type="text" value={titleInput} readOnly={pending} maxLength={BRIEF_TITLE_MAX} autoComplete="off" onChange={(e) => setTitleInput(e.target.value)} />
        </div>
        <div className="nl-grok-prev" role="region" aria-labelledby="grok-prev-h">
          <p id="grok-prev-h" className="nl-grok-sub">Preview <span className="nl-grok-count" role="status">{preview.label}</span></p>
          {preview.title && <p className="nl-grok-h">{preview.title}</p>}
          {preview.count === 0
            ? <p className="dash-muted nl-demo-note">{text.trim() ? 'No items found. Paste a list, paragraphs or JSON from your bot.' : 'Your items will show here.'}</p>
            : <div className="nl-grok-scroll" tabIndex={0} role="group" aria-label="Preview of the items"><GrokItems items={preview.items} /></div>}
        </div>
        {message && <p className="dash-err" role="alert">{message}</p>}
        <div className="dash-actions">
          <Pill onClick={onClose} disabled={pending}>Cancel</Pill>
          <Pill variant="primary" type="submit" disabled={pending || over || preview.count === 0}>{pending ? 'Publishing...' : 'Publish'}</Pill>
        </div>
      </form>
    </Dialog>
  );
};

type DeleteProps = { opener: HTMLElement | null; onConfirm: () => Promise<MutationResult>; onClose: () => void; onDone: () => void };

export const GrokDeleteDialog = ({ opener, onConfirm, onClose, onDone }: DeleteProps) => {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const confirm = async () => {
    if (pending) return;
    setPending(true);
    setMessage(null);
    const result = await onConfirm();
    if (result.ok) {
      onDone();
      return onClose();
    }
    setPending(false);
    setMessage(result.message);
  };

  return (
    <Dialog titleId="grok-del-title" title="Delete this Grok brief?" opener={opener} busy={pending} onClose={onClose}>
      <p>The latest brief disappears for everyone. This cannot be undone.</p>
      {message && <p className="dash-err" role="alert">{message}</p>}
      <div className="dash-actions">
        <Pill data-autofocus onClick={onClose} disabled={pending}>Cancel</Pill>
        <Pill variant="primary" onClick={() => void confirm()} disabled={pending}>{pending ? 'Deleting...' : 'Delete'}</Pill>
      </div>
    </Dialog>
  );
};
