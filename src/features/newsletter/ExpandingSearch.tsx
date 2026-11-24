// "Ask AI" control: an icon button that grows into a search field (real measured width, see morph.ts), with a suggestion listbox that
// unfolds beneath it. Suggestions are local and filtered in the browser. Enter, the send button or a suggestion hands the question to
// onAsk (the page sends it to /api/ask and shows the answer in the Ask AI cards), then the field closes. Typing alone sends nothing.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent } from 'react';
import { filterSuggestions, SUGGESTIONS, wrapIndex } from './askSuggestions';
import type { Suggestion } from './askSuggestions';
import { measure, morph } from './morph';
import './ExpandingSearch.css';

export const SHORT_NOTE = 'Type at least 3 characters.';

// onAsk returns false when the question cannot be sent (too short), so the field stays open with a hint.
type ExpandingSearchProps = { onAsk: (question: string) => boolean; suggestions?: readonly Suggestion[]; className?: string };

const SendIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>;

const Icon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="12.5" r="6" /><path d="M15 17l5 5" /><path d="M19 2l.9 2.1L22 5l-2.1.9L19 8l-.9-2.1L16 5l2.1-.9z" /></svg>
);

export const ExpandingSearch = ({ onAsk, suggestions = SUGGESTIONS, className }: ExpandingSearchProps) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const [short, setShort] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const send = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const run = useRef<Animation | null>(null);
  const fromWidth = useRef<number | null>(null);
  const refocus = useRef(false);
  const lastActive = useRef(-1);

  const matches = useMemo(() => filterSuggestions(suggestions, query), [suggestions, query]);
  const showList = open && matches.length > 0;

  const flip = (next: boolean, focusTrigger = false) => {
    if (next === open || !box.current) return;
    fromWidth.current = measure(box.current).width; // the width it has reached right now, so an interrupted morph reverses from there
    refocus.current = focusTrigger;
    if (next) { setQuery(''); setActive(-1); setShort(false); }
    setOpen(next);
  };

  // inert swaps which control is reachable; the width then morphs from the measured start to the CSS end state
  useLayoutEffect(() => {
    const b = box.current, t = trigger.current, i = input.current, s = send.current;
    if (!b || !t || !i || !s) return;
    t.inert = open;
    i.inert = !open;
    s.inert = !open;
    if (open) i.focus({ preventScroll: true });
    else if (refocus.current) t.focus({ preventScroll: true });
    refocus.current = false;
    const start = fromWidth.current;
    fromWidth.current = null;
    if (start === null) return;
    run.current?.cancel();
    const end = measure(b);
    const a = morph(b, { width: start, height: end.height }, end);
    run.current = a;
    if (a) a.onfinish = () => { if (run.current === a) run.current = null; };
  }, [open]);

  // the highlight pill travels to the active option; it appears in place the first time (no slide from the top)
  useLayoutEffect(() => {
    const ul = scroller.current, p = pill.current;
    const opt = ul?.querySelectorAll<HTMLElement>('[role="option"]')[active];
    if (!ul || !p) return;
    if (!opt || !showList) { lastActive.current = -1; return; }
    if (lastActive.current < 0) { p.style.transition = 'none'; }
    ul.style.setProperty('--hl-y', `${opt.offsetTop}px`);
    ul.style.setProperty('--hl-h', `${opt.offsetHeight}px`);
    if (lastActive.current < 0) { void p.offsetHeight; p.style.transition = ''; }
    lastActive.current = active;
    opt.scrollIntoView({ block: 'nearest' });
  }, [active, showList, matches]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) flip(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  });

  const submit = (text: string) => {
    if (onAsk(text)) flip(false, true);
    else setShort(true);
  };
  const pick = (s: Suggestion) => submit(s.title);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!matches.length) return;
      setActive(wrapIndex(active, e.key === 'ArrowDown' ? 1 : -1, matches.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (showList && matches[active]) pick(matches[active]);
      else if (query.trim()) submit(query);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      flip(false, true);
    }
  };

  const onChange = (e: ChangeEvent<HTMLInputElement>) => { setQuery(e.target.value); setActive(-1); setShort(false); };
  const note = short ? SHORT_NOTE : 'No suggestions match. Press Enter to ask.';
  const status = !open ? '' : short ? SHORT_NOTE : matches.length ? `${matches.length} suggestion${matches.length === 1 ? '' : 's'}. Use the up and down arrow keys to browse, or press Enter to ask.` : note;

  return (
    <div
      ref={root} className={`xs${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
      onBlur={(e) => { if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) flip(false); }}
    >
      <div ref={box} className="xs-box lg">
        <button ref={trigger} type="button" className="xs-trigger" aria-label="Ask AI" aria-expanded={open} aria-controls={`${id}-l`} onClick={() => flip(true)}>
          <Icon />
        </button>
        <input
          ref={input} className="xs-input" role="combobox" aria-label="Ask AI" aria-expanded={showList} aria-controls={`${id}-l`} aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${id}-o${active}` : undefined}
          type="text" autoComplete="off" spellCheck={false} maxLength={500} placeholder="Ask about markets" value={query} onChange={onChange} onKeyDown={onKeyDown}
        />
        <button ref={send} type="button" className="xs-send" aria-label="Send question" onClick={() => submit(query)}>
          <SendIcon />
        </button>
      </div>
      <div className="xs-pop">
        <div className="xs-pop-in">
          <div ref={scroller} className="xs-scroll" tabIndex={-1} hidden={!showList}>
            <span ref={pill} className="xs-hl" aria-hidden="true" data-on={active >= 0 ? '' : undefined} />
            <ul id={`${id}-l`} className="xs-list" role="listbox" aria-label="Suggestions">
              {matches.map((s, n) => (
                <li
                  key={s.id} id={`${id}-o${n}`} role="option" aria-selected={n === active} className="xs-opt"
                  onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)} onPointerMove={(e) => { if (e.pointerType === 'mouse' && n !== active) setActive(n); }}
                >
                  {s.title}
                </li>
              ))}
            </ul>
          </div>
          {open && (short || matches.length === 0) && <p className="xs-note" aria-hidden="true">{note}</p>}
        </div>
      </div>
      <div className="sr" role="status" aria-live="polite">{status}</div>
    </div>
  );
};
