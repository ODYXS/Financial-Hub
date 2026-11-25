// Select: a button that shows the chosen value, and a listbox that grows out of it as one glass body. While it opens the body stretches from
// the button over the list (the neck), then the part under the button draws away and the options arrive one after another. It runs on the Web
// Animations API, so closing plays the same animations backwards and an open or close interrupted halfway continues from where it is.
// Keyboard: Enter / Space / arrows open; arrows, Home, End and typing move; Enter selects; Escape and Tab close. Reduced motion: no animation.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import './Select.css';

// group: options that follow each other with the same group sit under one heading (the list stays flat for options with no group)
export type SelectOption<T extends string = string> = { value: T; label: string; disabled?: boolean; group?: string };

type SelectProps<T extends string> = {
  label: string; // shown above the button and names both the button and the list
  options: readonly SelectOption<T>[];
  value: T | '';
  onValueChange: (value: T) => void;
  placeholder?: string; // shown while no option matches value
  describedBy?: string;
};

const OPT_H = 40; // keep in step with .sel-opt min-height; only used to guess whether the list fits below
const ROOM = 32; // spare pixels the list wants below the button (gap, padding, a margin to the screen edge)
const STAGGER = 35; // ms between two options
const STAGGER_FROM = 140; // ms before the first option arrives
const STAGGER_CAP = 8; // a long list stops adding delay after this many options
const CLOSE_SPEED = 1.6; // closing plays faster than opening
const TYPE_RESET = 700; // ms of typing pause that starts a new typeahead word

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const ms = (name: string) => parseFloat(token(name)) * (token(name).endsWith('ms') ? 1 : 1000);
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const Select = <T extends string>({ label, options, value, onValueChange, placeholder = 'Select', describedBy }: SelectProps<T>) => {
  const uid = useId();
  const [labelId, listId] = [`${uid}-lab`, `${uid}-list`];
  const optId = (i: number) => `${uid}-o${i}`;
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const anims = useRef<Animation[]>([]);
  const opening = useRef(false); // direction of the running animations
  const typed = useRef({ text: '', at: 0 });
  const [open, setOpen] = useState(false); // what the user asked for
  const [shown, setShown] = useState(false); // the popup is on screen (stays true while a close plays)
  const [up, setUp] = useState(false);
  const [active, setActive] = useState(-1);

  const selected = options.findIndex((o) => o.value === value);
  // option indexes in runs of the same group; a group run is wrapped under its heading when rendered
  const runs = options.reduce<number[][]>((acc, o, i) => {
    const prev = acc[acc.length - 1];
    if (prev && options[prev[0]].group === o.group) prev.push(i);
    else acc.push([i]);
    return acc;
  }, []);
  const usable = (i: number) => i >= 0 && i < options.length && !options[i].disabled;
  const firstFrom = (from: number, step: 1 | -1) => {
    for (let i = from; i >= 0 && i < options.length; i += step) if (usable(i)) return i;
    return -1;
  };

  const openList = () => {
    if (open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const [below, need] = [innerHeight - r.bottom, Math.min(options.length * OPT_H, 288, innerHeight / 2) + ROOM];
    setUp(below < need && r.top > below);
    setActive(usable(selected) ? selected : firstFrom(0, 1));
    setShown(true);
    setOpen(true);
  };

  const closeList = () => {
    setOpen(false);
    if (!anims.current.length) setShown(false); // nothing is playing (reduced motion), so nothing to wait for
  };

  const choose = (i: number) => {
    if (!usable(i)) return;
    onValueChange(options[i].value);
    closeList();
    btn.current?.focus();
  };

  // build the animations once per opening; a later open or close only changes their direction and keeps their current time
  useLayoutEffect(() => {
    const [b, l, p, o] = [btn.current, list.current, body.current, pop.current];
    if (!shown || !b || !l || !p || !o) return;
    if (!anims.current.length) {
      if (!open || reduced()) return;
      const [h, total, listH, gap, r] = [b.offsetHeight, o.offsetHeight, l.offsetHeight, parseFloat(token('--sp-2')), parseFloat(token('--r-lg'))];
      const easing = token('--ease');
      const px = (n: number) => `${n}px`;
      const rest = up ? 0 : h + gap; // where the list body ends up
      anims.current = [
        p.animate(
          [
            { top: px(up ? total - h : 0), height: px(h), borderRadius: px(h / 2), opacity: 0 },
            { top: px(0), height: px(total), borderRadius: px(r), opacity: 1, offset: 0.45 },
            { top: px(rest), height: px(listH), borderRadius: px(r), opacity: 1 },
          ],
          { duration: ms('--dur-3'), easing, fill: 'both' },
        ),
        ...[...l.querySelectorAll('.sel-opt')].map((li, i) =>
          li.animate([{ opacity: 0, transform: `translateY(${up ? 8 : -8}px)` }, { opacity: 1, transform: 'none' }], {
            duration: ms('--dur-2'),
            delay: STAGGER_FROM + Math.min(i, STAGGER_CAP) * STAGGER,
            easing,
            fill: 'both',
          }),
        ),
      ];
      anims.current[0].onfinish = () => {
        if (opening.current) return;
        anims.current.forEach((a) => a.cancel());
        anims.current = [];
        setShown(false);
      };
    }
    opening.current = open;
    anims.current.forEach((a) => {
      a.updatePlaybackRate(open ? 1 : -CLOSE_SPEED);
      a.play();
    });
  }, [open, shown, up]);

  useEffect(() => () => anims.current.forEach((a) => a.cancel()), []);

  // a press outside closes (the list keeps no focus of its own, so there is no blur to listen to)
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && closeList();
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  });

  useEffect(() => {
    if (open && active >= 0) document.getElementById(optId(active))?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const typeahead = (key: string) => {
    const t = typed.current;
    const now = performance.now();
    t.text = now - t.at > TYPE_RESET ? key : t.text + key;
    t.at = now;
    const word = t.text.toLowerCase();
    const same = [...word].every((c) => c === word[0]); // "ss" cycles through the s options
    const start = same ? active + 1 : Math.max(active, 0);
    const hit = options.map((_, n) => (start + n) % options.length).find((i) => usable(i) && options[i].label.toLowerCase().startsWith(same ? word[0] : word));
    if (hit !== undefined) setActive(hit);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    const { key } = e;
    if (!open) {
      if (key === 'Enter' || key === ' ' || key === 'ArrowDown' || key === 'ArrowUp') {
        e.preventDefault();
        openList();
      }
      return;
    }
    if (key === 'Tab') return closeList(); // focus moves on by itself
    if (key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // a select inside a dialog must not close the dialog too
      closeList();
      btn.current?.focus();
    } else if (key === 'Enter' || key === ' ') {
      e.preventDefault();
      choose(active);
    } else if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Home' || key === 'End') {
      e.preventDefault();
      const step = key === 'ArrowDown' || key === 'Home' ? 1 : -1;
      const next = key === 'Home' ? firstFrom(0, 1) : key === 'End' ? firstFrom(options.length - 1, -1) : firstFrom(active + step, step);
      if (next >= 0) setActive(next);
    } else if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      typeahead(key);
    }
  };

  const onClick = (e: MouseEvent) => {
    if (e.detail === 0) return; // a keyboard click: the key handler already acted
    if (open) closeList();
    else openList();
  };

  return (
    <div className="sel" ref={root}>
      <span id={labelId} className="sel-lab">{label}</span>
      <div className="sel-anchor" data-open={open || undefined}>
        <button ref={btn} type="button" className="sel-btn" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={listId}
          aria-labelledby={labelId} aria-describedby={describedBy} aria-activedescendant={open && active >= 0 ? optId(active) : undefined}
          onClick={onClick} onKeyDown={onKeyDown}>
          <span className={selected >= 0 ? 'sel-val' : 'sel-val sel-ph'}>{selected >= 0 ? options[selected].label : placeholder}</span>
          <svg className="sel-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
        {shown && (
          <div ref={pop} className={up ? 'sel-pop up' : 'sel-pop'} data-open={open} aria-hidden={!open || undefined}>
            <div ref={body} className="sel-body lg" aria-hidden="true" />
            <ul ref={list} id={listId} className="sel-list" role="listbox" aria-labelledby={labelId} onMouseDown={(e) => e.preventDefault()}>
              {runs.map((run) => {
                const items = run.map((i) => (
                  <li key={options[i].value} id={optId(i)} className="sel-opt" role="option" aria-selected={i === selected} aria-disabled={options[i].disabled || undefined}
                    data-active={i === active || undefined} onPointerMove={() => usable(i) && i !== active && setActive(i)} onClick={() => choose(i)}>
                    <span>{options[i].label}</span>
                    {i === selected && <svg className="sel-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>}
                  </li>
                ));
                const group = options[run[0]].group;
                if (!group) return items;
                return (
                  <li key={`g${run[0]}`} role="presentation" className="sel-grp">
                    <span id={`${uid}-g${run[0]}`} className="sel-grp-h">{group}</span>
                    <ul role="group" aria-labelledby={`${uid}-g${run[0]}`}>{items}</ul>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};
