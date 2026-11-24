// Ask AI answer area: three expandable cards, at most one open. Opening a starter topic asks it; a question typed in the header search
// takes the front card. Answers are plain text rendered as text nodes (never HTML), each with the AI disclaimer. State lives in useAsk.
import { Pill } from '../../components/Pill';
import { describeEntry, paragraphs } from './askAi';
import type { AskEntry } from './askAi';
import { ExpandableCard } from './ExpandableCard';

type AskPreviewProps = { entries: readonly AskEntry[]; openId: string | null; onToggle: (id: string, open: boolean) => void; onRetry: (id: string) => void };

const Answer = ({ entry, onRetry }: { entry: AskEntry; onRetry: () => void }) => {
  if (entry.status === 'ready' && entry.answer)
    return (
      <>
        <div className="nl-ask-a">{paragraphs(entry.answer).map((p, n) => <p key={n}>{p}</p>)}</div>
        <p className="dash-muted nl-xc-note">{entry.disclaimer}</p>
      </>
    );
  if (entry.status === 'error')
    return (
      <div className="nl-ask-err">
        <p className="nl-xc-note">{entry.error}</p>
        <Pill variant="ghost" size="compact" onClick={onRetry}>Try again</Pill>
      </div>
    );
  return (
    <>
      <div className="nl-xc-skel" aria-hidden="true"><i /><i /><i /></div>
      <p className="dash-muted nl-xc-note">Thinking</p>
    </>
  );
};

export const AskPreview = ({ entries, openId, onToggle, onRetry }: AskPreviewProps) => {
  const open = entries.find((e) => e.id === openId);
  const live = !open ? '' : open.status === 'ready' ? 'Answer ready.' : open.status === 'error' ? (open.error ?? '') : 'Thinking about your question.';
  return (
    <section className="nl-demo" aria-labelledby="nl-demo-title">
      <div className="nl-demo-head">
        <h3 id="nl-demo-title" className="nl-demo-h">Ask AI</h3>
        <span className="dash-badge nl-demo-badge">AI-generated, can be wrong</span>
      </div>
      <p className="dash-muted nl-demo-note">
        Open a topic, or ask your own question with the Ask AI button in the header. Your question and up to eight headlines go to Google Gemini or
        Groq to write the answer; this site stores neither. Do not enter personal or sensitive information.
      </p>
      <div className="nl-xc-row">
        {entries.map((e) => (
          <ExpandableCard key={e.id} title={e.title} description={describeEntry(e)} expanded={openId === e.id} onExpandedChange={(o) => onToggle(e.id, o)}>
            {/* the question in full: the heading is cut to one line */}
            <p className="dash-muted nl-ask-q">{e.question}</p>
            <Answer entry={e} onRetry={() => onRetry(e.id)} />
          </ExpandableCard>
        ))}
      </div>
      <div className="sr" role="status" aria-live="polite">{live}</div>
    </section>
  );
};
