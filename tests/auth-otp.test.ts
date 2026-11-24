// Pure rules of the one-time-code input: typing, pasting, backspace, delete, arrows and the value wire format.
import { describe, expect, it } from 'vitest';
import { backspaceAt, deleteAt, digitsOf, fromSlots, moveFocus, pasteAt, toSlots, typeAt } from '../src/features/auth/otpLogic';

const empty = ['', '', '', '', '', ''];

describe('value format', () => {
  it('round-trips holes and trims the tail', () => {
    expect(toSlots('1 3', 6)).toEqual(['1', '', '3', '', '', '']);
    expect(fromSlots(['1', '', '3', '', '', ''])).toBe('1 3');
    expect(fromSlots(empty)).toBe('');
    expect(toSlots('12ab9', 4)).toEqual(['1', '2', '', '']);
  });
  it('strips non-digits', () => {
    expect(digitsOf(' 12-34 ab')).toBe('1234');
  });
});

describe('typeAt', () => {
  it('fills a slot and moves to the next', () => {
    const e = typeAt(empty, 0, '7');
    expect(e.slots[0]).toBe('7');
    expect(e.focus).toBe(1);
  });
  it('replaces a filled slot and ignores non-digits', () => {
    expect(typeAt(['1', '', '', '', '', ''], 0, '9').slots[0]).toBe('9');
    const e = typeAt(empty, 2, 'x');
    expect(e.slots).toEqual(empty);
    expect(e.focus).toBe(2);
  });
  it('stays on the last slot', () => {
    expect(typeAt(empty, 5, '4')).toMatchObject({ focus: 5, from: 5, to: 6 });
  });
});

describe('pasteAt', () => {
  it('spreads a short paste from the focused slot and reports the range', () => {
    const e = pasteAt(empty, 2, '12 34');
    expect(e.slots).toEqual(['', '', '1', '2', '3', '4']);
    expect([e.from, e.to, e.focus]).toEqual([2, 6, 5]);
  });
  it('drops digits past the end', () => {
    expect(pasteAt(empty, 4, '123').slots).toEqual(['', '', '', '', '1', '2']);
  });
  it('fills a whole code from the first slot wherever focus was', () => {
    expect(pasteAt(empty, 3, '123456').slots.join('')).toBe('123456');
  });
});

describe('backspace, delete, arrows', () => {
  const some = ['1', '2', '', '', '', ''];
  it('backspace clears the current slot and stays', () => {
    expect(backspaceAt(some, 1)).toMatchObject({ slots: ['1', '', '', '', '', ''], focus: 1 });
  });
  it('backspace on an empty slot clears the previous and moves back', () => {
    expect(backspaceAt(some, 2)).toMatchObject({ slots: ['1', '', '', '', '', ''], focus: 1 });
    expect(backspaceAt(empty, 0).focus).toBe(0);
  });
  it('delete clears the current slot without moving', () => {
    expect(deleteAt(some, 0)).toMatchObject({ slots: ['', '2', '', '', '', ''], focus: 0 });
  });
  it('arrows stop at both ends', () => {
    expect(moveFocus(0, -1, 6)).toBe(0);
    expect(moveFocus(5, 1, 6)).toBe(5);
    expect(moveFocus(2, 1, 6)).toBe(3);
  });
  it('never mutates the input array', () => {
    const before = [...some];
    typeAt(some, 2, '9');
    backspaceAt(some, 1);
    deleteAt(some, 0);
    expect(some).toEqual(before);
  });
});
