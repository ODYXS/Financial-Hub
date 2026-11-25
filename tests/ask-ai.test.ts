// Ask AI client helpers: question cleaning, the 4 KB request body with headline context, fixed error messages, the response check,
// answer paragraphs and how a question takes a card.
import { describe, expect, it } from 'vitest';
import { askBody, askErrorMessage, ASK_SLOTS, cleanQuestion, describeEntry, paragraphs, parseAskResponse, placeQuestion, STARTERS } from '../src/features/newsletter/askAi';

describe('cleanQuestion', () => {
  it('trims, strips control characters and enforces 3 to 500 characters', () => {
    expect(cleanQuestion('  What\u0000 is\n an ETF?  ')).toBe('What is an ETF?');
    expect(cleanQuestion('hi')).toBeNull();
    expect(cleanQuestion(' \u0007\u0007 ')).toBeNull();
    expect(cleanQuestion('x'.repeat(500))).toHaveLength(500);
    expect(cleanQuestion('x'.repeat(501))).toBeNull();
  });
});

describe('askBody', () => {
  it('sends the question alone when there are no headlines', () => {
    expect(JSON.parse(askBody('What is an ETF?', []))).toEqual({ question: 'What is an ETF?' });
  });

  it('sends at most eight headlines, cut to the server limits, without empty titles or sources', () => {
    const cards = Array.from({ length: 12 }, (_, i) => ({ title: `Headline ${i} ${'t'.repeat(300)}`, source: i === 1 ? '' : `Source ${'s'.repeat(100)}` }));
    const body = JSON.parse(askBody('Mood?', [{ title: '  ', source: 'X' }, ...cards])) as { context: { title: string; source?: string }[] };
    expect(body.context).toHaveLength(7); // the blank title is dropped, then the first eight inputs give seven
    expect(body.context.every((c) => c.title.length <= 200 && (c.source ?? '').length <= 60)).toBe(true);
    expect(body.context[1]).not.toHaveProperty('source');
  });

  it('drops headlines from the end until the body fits in 4 KB', () => {
    const wide = Array.from({ length: 8 }, () => ({ title: '€'.repeat(200), source: 'OECD' }));
    const body = askBody('q'.repeat(500), wide);
    expect(new TextEncoder().encode(body).length).toBeLessThanOrEqual(4096);
    const n = (JSON.parse(body) as { context: unknown[] }).context.length;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(8);
  });
});

describe('askErrorMessage and parseAskResponse', () => {
  it('maps statuses to fixed messages', () => {
    expect(askErrorMessage(429)).toBe('Slow down a little, try again in a minute.');
    expect(askErrorMessage(503)).toBe('AI answers are not set up yet.');
    expect(askErrorMessage(502)).toBe('The AI is busy. Try again in a moment.');
    for (const s of [0, 400, 403, 500]) expect(askErrorMessage(s)).toBe('The AI is unavailable right now.');
  });

  it('accepts only the documented shape', () => {
    const ok = { answer: 'An ETF is a fund.', provider: 'groq', disclaimer: 'AI-generated.' };
    expect(parseAskResponse(ok)).toEqual(ok);
    for (const bad of [null, {}, { ...ok, answer: '  ' }, { ...ok, answer: 3 }, { ...ok, provider: 'openai' }, { ...ok, disclaimer: undefined }]) expect(parseAskResponse(bad)).toBeNull();
  });
});

describe('paragraphs', () => {
  it('splits on lines and drops blank ones, keeping markup as text', () => {
    expect(paragraphs('One.\n\n  Two <b>x</b>.\r\nThree.\n')).toEqual(['One.', 'Two <b>x</b>.', 'Three.']);
  });
});

describe('placeQuestion', () => {
  it('puts a new question in front and keeps three cards', () => {
    const { entries, id } = placeQuestion(STARTERS, 'What is an ETF?', 'q1');
    expect(id).toBe('q1');
    expect(entries).toHaveLength(ASK_SLOTS);
    expect(entries.map((e) => e.id)).toEqual(['q1', 'mood', 'oecd']);
    expect(entries[0]).toMatchObject({ title: 'What is an ETF?', question: 'What is an ETF?', status: 'idle' });
  });

  it('reuses the card of a question already listed', () => {
    const first = placeQuestion(STARTERS, 'What is an ETF?', 'q1').entries;
    const again = placeQuestion(first, 'what is an etf?', 'q2');
    expect(again.id).toBe('q1');
    expect(again.entries.map((e) => e.id)).toEqual(['q1', 'mood', 'oecd']);
  });

  it('describes each state in one short line', () => {
    const base = STARTERS[0];
    expect(describeEntry(base)).toBe('Open for an AI answer');
    expect(describeEntry({ ...base, status: 'loading' })).toBe('Thinking');
    expect(describeEntry({ ...base, status: 'ready', provider: 'gemini' })).toBe('Answered by Google Gemini');
    expect(describeEntry({ ...base, status: 'error' })).toBe('No answer yet');
  });
});
