// "Ask the AI about this risk": the daily AI check at the bottom of the Risk card. The privacy notice shows before the button, the optional
// note has a real label and a counter, the button says why it is off, and the answer is plain-text paragraphs (text nodes, never HTML)
// followed by the disclaimer and the time it was made. Hidden when nobody is signed in or sign-in is not set up.
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Pill } from '../../components/Pill';
import { paragraphs, PROVIDER_LABEL } from '../newsletter/askAi';
import { useRiskAdvice } from './data/useRiskAdvice';
import { ADVICE_DISCLAIMER, ADVICE_NOTICE, adviceBody, clockOf, NOTE_MAX, USED_MESSAGE } from './riskAdviceMath';
import type { AdviceInput } from './riskAdviceMath';

type RiskAdviceProps = { input: AdviceInput | null; blocked: string | null };

export const RiskAdvice = ({ input, blocked }: RiskAdviceProps) => {
  const uid = useId();
  const { state, ask } = useRiskAdvice();
  const [note, setNote] = useState('');
  const head = useRef<HTMLHeadingElement>(null);
  const was = useRef(state.status);
  // the button is disabled while asking, which drops focus: when the answer (or an error) arrives, bring it back to this block
  useEffect(() => {
    if (was.current === 'asking' && state.status !== 'asking' && document.activeElement === document.body) head.current?.focus();
    was.current = state.status;
  }, [state.status]);
  if (state.status === 'idle') return null;

  const asking = state.status === 'asking';
  const reason = blocked ?? (state.status === 'loading' ? 'Checking whether you already used today\'s check.' : null);
  const off = reason !== null || asking || input === null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!off && input) void ask(adviceBody(input, note));
  };
  const live = asking ? 'Thinking' : state.status === 'answered' ? 'Today\'s AI check is ready.' : state.status === 'used' ? USED_MESSAGE : '';

  return (
    <section className="risk-ai" aria-labelledby={`${uid}-h`}>
      <h3 id={`${uid}-h`} ref={head} tabIndex={-1} className="risk-ai-h">Ask the AI about this risk</h3>
      {state.status === 'answered' ? (
        <>
          <div className="risk-ai-answer">{paragraphs(state.answer).map((p, i) => <p key={i}>{p}</p>)}</div>
          <p className="risk-ai-disc">{ADVICE_DISCLAIMER}</p>
          <p className="dash-note-sm">
            Made today at {clockOf(state.madeAt)}{state.provider === 'gemini' || state.provider === 'groq' ? ` with ${PROVIDER_LABEL[state.provider]}` : ''}. Come back tomorrow for a new check.
          </p>
        </>
      ) : state.status === 'used' ? (
        <p className="risk-ai-used">{USED_MESSAGE}</p>
      ) : (
        <>
          <p className="risk-ai-notice">{ADVICE_NOTICE}</p>
          <form className="risk-ai-form" noValidate onSubmit={submit}>
            <div className="risk-ai-field">
              <label htmlFor={`${uid}-note`}>Your note or goal (optional)</label>
              <textarea id={`${uid}-note`} rows={2} value={note} maxLength={NOTE_MAX} readOnly={asking} aria-describedby={`${uid}-count`}
                placeholder="For example: I am 18, long term, I want less risk" onChange={(e) => setNote(e.target.value)} />
              <p id={`${uid}-count`} className="risk-ai-count">{note.length} / {NOTE_MAX}<span className="sr"> characters</span></p>
            </div>
            <div className="risk-ai-actions">
              <Pill variant="primary" type="submit" disabled={off} aria-describedby={reason ? `${uid}-why` : undefined}>
                {asking && <span className="dash-spin" aria-hidden="true" />}
                {asking ? 'Thinking' : 'Get today\'s AI check'}
              </Pill>
              {reason && <p id={`${uid}-why`} className="dash-note-sm">{reason}</p>}
            </div>
          </form>
          {state.status === 'error' && <p className="dash-err" role="alert">{state.message}</p>}
        </>
      )}
      <p className="sr" role="status">{live}</p>
    </section>
  );
};
