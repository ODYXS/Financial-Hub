// Pure rules of the one-time-code input: the value is an array of single-digit slots ('' = empty); each edit returns the new slots and where focus goes.
export type OtpEdit = { slots: string[]; focus: number; from: number; to: number }; // from..to: the slots that received a digit (to is exclusive)

export const digitsOf = (text: string): string => text.replace(/\D/g, '');

// Wire format of the controlled value: one character per slot, a space for an empty slot, trailing spaces trimmed ('12' or '1 3').
export const toSlots = (value: string, length: number): string[] => Array.from({ length }, (_, i) => (/\d/.test(value[i] ?? '') ? value[i] : ''));
export const fromSlots = (slots: string[]): string => slots.map((s) => s || ' ').join('').trimEnd();

const clamp = (i: number, length: number) => Math.max(0, Math.min(length - 1, i));
const idle = (slots: string[], focus: number): OtpEdit => ({ slots, focus, from: focus, to: focus });

// Typed or autofilled digits land from slot `index` rightwards and focus moves to the next empty position; non-digits are ignored.
export const typeAt = (slots: string[], index: number, text: string): OtpEdit => {
  const digits = digitsOf(text);
  if (!digits) return idle(slots, index);
  const next = [...slots];
  let k = index;
  for (const d of digits) {
    if (k >= next.length) break;
    next[k++] = d;
  }
  return { slots: next, focus: clamp(k, next.length), from: index, to: k };
};

// A paste of a whole code fills from the first slot wherever focus was; a shorter paste spreads from the focused slot.
export const pasteAt = (slots: string[], index: number, text: string): OtpEdit => {
  const digits = digitsOf(text);
  return typeAt(slots, digits.length >= slots.length ? 0 : index, digits);
};

const without = (slots: string[], i: number) => slots.map((s, j) => (j === i ? '' : s));

// Backspace clears the current slot; on an empty slot it clears the previous one and moves back.
export const backspaceAt = (slots: string[], index: number): OtpEdit => {
  if (slots[index]) return idle(without(slots, index), index);
  return index > 0 ? idle(without(slots, index - 1), index - 1) : idle(slots, 0);
};

export const deleteAt = (slots: string[], index: number): OtpEdit => idle(without(slots, index), index);

export const moveFocus = (index: number, step: -1 | 1, length: number): number => clamp(index + step, length);
