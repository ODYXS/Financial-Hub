// One-time-code input: one single-digit slot per character, one focus ring that glides between slots, digits that rise in, a wave on paste and a
// sideways nudge on error. The value is a digit string (a space marks an empty slot, see otpLogic). Reduced motion: no glide, rise, wave or nudge.
import { useEffect, useId, useLayoutEffect, useReducer, useRef, useState } from 'react';
import type { ChangeEvent, ClipboardEvent, CSSProperties, FocusEvent, KeyboardEvent } from 'react';
import { backspaceAt, deleteAt, digitsOf, fromSlots, moveFocus, pasteAt, toSlots, typeAt } from './otpLogic';
import type { OtpEdit } from './otpLogic';
import './auth.css';

type OtpInputProps = {
  label: string;
  value: string;
  onChange: (code: string) => void; // the whole code so far
  length?: number;
  description?: string;
  error?: string;
  autoFocus?: boolean;
  disabled?: boolean;
};

export const OtpInput = ({ label, value, onChange, length = 6, description, error, autoFocus = false, disabled = false }: OtpInputProps) => {
  const [labelId, descId, errId] = [useId(), useId(), useId()];
  const slots = toSlots(value, length);
  const [active, setActive] = useState<number | null>(null); // the focused slot; null while focus is outside
  const [ringAt, setRingAt] = useState(0); // the ring stays where it was left while hidden
  // slots filled by one paste or autofill: their digits rise one after another (d = place in the wave; a new stamp restarts the animation)
  const waves = useRef<Record<number, { stamp: number; d: number }>>({});
  const stamp = useRef(0);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const row = useRef<HTMLDivElement>(null);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const firstEmpty = slots.indexOf('');
  const tabStop = active ?? (firstEmpty === -1 ? length - 1 : firstEmpty); // only one slot is a tab stop: Tab leaves the code, arrows move inside

  const focusAt = (i: number) => refs.current[i]?.focus();
  const apply = (edit: OtpEdit, spread = false) => {
    onChange(fromSlots(edit.slots));
    stamp.current += 1;
    for (let k = edit.from; k < edit.to; k++) {
      if (spread && edit.to - edit.from > 1) waves.current[k] = { stamp: stamp.current, d: k - edit.from };
      else delete waves.current[k];
    }
    redraw();
    focusAt(edit.focus);
  };

  useEffect(() => {
    if (autoFocus && !disabled) focusAt(tabStop);
    // mount only: later renders must not pull focus back
  }, []);

  // the ring is placed from the focused slot's box, and again when the row resizes (slots shrink on narrow screens)
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const place = () => {
      const slot = refs.current[ringAt]?.parentElement;
      if (!slot) return;
      el.style.setProperty('--rx', `${slot.offsetLeft}px`);
      el.style.setProperty('--rw', `${slot.offsetWidth}px`);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ringAt, length]);

  // a new error nudges the row once
  useEffect(() => {
    const el = row.current;
    if (!error || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const cs = getComputedStyle(el);
    const move = (n: number) => `translateX(calc(var(--sp-1) * ${n}))`;
    const a = el.animate([{ transform: 'none' }, { transform: move(-2) }, { transform: move(2) }, { transform: move(-1) }, { transform: move(1) }, { transform: 'none' }], {
      duration: parseFloat(cs.getPropertyValue('--dur-2')) * 1000 || 400,
      easing: cs.getPropertyValue('--ease') || 'ease-out',
    });
    return () => a.cancel();
  }, [error]);

  const keyDown = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // paste, select all and the browser's own shortcuts stay
    const { key } = e;
    if (/^\d$/.test(key)) apply(typeAt(slots, i, key));
    else if (key === 'Backspace') apply(backspaceAt(slots, i));
    else if (key === 'Delete') apply(deleteAt(slots, i));
    else if (key === 'ArrowLeft' || key === 'ArrowRight') focusAt(moveFocus(i, key === 'ArrowLeft' ? -1 : 1, length));
    else if (key === 'Home') focusAt(0);
    else if (key === 'End') focusAt(length - 1);
    else if (key.length !== 1) return; // Tab, Enter, Escape and the like keep their meaning
    e.preventDefault(); // a letter or symbol never enters a slot
  };

  // what the keyboard handler does not see: mobile keyboards ("Unidentified" keys), autofill of a whole code, cut
  // shortcut: Android Backspace on an empty slot fires no event, so it cannot step back there
  const input = (i: number) => (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (!raw) return apply(deleteAt(slots, i));
    let digits = digitsOf(raw);
    if (slots[i] && digits.length === 2) digits = digits.replace(slots[i], '') || slots[i]; // one new digit typed next to the old one
    if (digits) apply(typeAt(slots, i, digits), true);
  };

  const paste = (i: number) => (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    apply(pasteAt(slots, i, e.clipboardData.getData('text')), true);
  };

  const focus = (i: number) => () => { setActive(i); setRingAt(i); };
  const blur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setActive(null);
  };

  const described = [description && descId, error && errId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="otp">
      <span id={labelId} className="otp-label">{label}</span>
      {description && <p id={descId} className="otp-desc">{description}</p>}
      <div ref={row} className="otp-row" role="group" aria-labelledby={labelId} aria-describedby={described} onBlur={blur}>
        <span className="otp-ring" data-on={active === null ? undefined : ''} aria-hidden="true" />
        {slots.map((c, i) => {
          const w = waves.current[i];
          return (
            <span key={i} className="otp-slot">
              <input
                ref={(el) => { refs.current[i] = el; }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={i === 0 ? 'one-time-code' : 'off'}
                autoCapitalize="off"
                spellCheck={false}
                aria-label={`${label}, digit ${i + 1} of ${length}`}
                aria-invalid={error ? true : undefined}
                aria-describedby={described}
                tabIndex={i === tabStop ? 0 : -1}
                disabled={disabled}
                value={c}
                onKeyDown={keyDown(i)}
                onChange={input(i)}
                onPaste={paste(i)}
                onFocus={focus(i)}
              />
              {c && <span key={`${c}:${w?.stamp ?? 0}`} className="otp-ch" style={w ? ({ '--i': w.d } as CSSProperties) : undefined} aria-hidden="true">{c}</span>}
            </span>
          );
        })}
      </div>
      {error && <p id={errId} role="alert" className="auth-err">{error}</p>}
    </div>
  );
};
