// The Grok brief parser (JSON, markdown chat answers, bullets, numbered lists, paragraphs, garbage), its limits and plain-text guarantees,
// the dialog helpers (counter, preview, publish payload), the pure data helpers (owner check, row cleaning, fixed error texts) and the SQL
// migration (RLS on, owner policy, grants).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildPayload, cleanItems, counterText, isOverLimit, itemsLabel, MAX_ITEMS, parseGrokText, previewOf, RAW_MAX, SUMMARY_MAX, TITLE_MAX } from '../src/features/newsletter/grokBrief';
import { cleanBriefs, dbErrorText, isOwner } from '../src/features/newsletter/grokData';

const titles = (t: string) => parseGrokText(t).items.map((i) => i.title);

const LONG_ANSWER = `Here is your market brief for today:

**Top Market News Today**

1. **Fed holds rates steady**: The Federal Reserve left its policy rate unchanged and signalled patience on cuts. [Source](https://example.com/fed)

2. **Chipmakers rally on strong guidance**
   Semiconductor shares jumped after a large supplier raised its outlook.
   - Analysts flagged valuation risk
   - Volumes were above average
   Read more: https://example.com/chips.

3. **Oil falls for a third day** - Crude slipped as inventories rose. (Source: https://example.com/oil)

4. **Euro area inflation cools**
   The first estimate came in at 2.1 percent. Services prices stayed firm and the figure may be revised.
   [Details](https://example.com/hicp)

*This is not financial advice. Always do your own research.*`;

describe('parseGrokText: JSON', () => {
  it('reads a bare array with title/headline, summary/text/body, url/link', () => {
    const r = parseGrokText('[{"title":"A","summary":"s","url":"https://a.test/x"},{"headline":"B","text":"t","link":"http://b.test"},{"title":"C","body":"b"}]');
    expect(r.items).toEqual([
      { title: 'A', summary: 's', url: 'https://a.test/x' },
      { title: 'B', summary: 't', url: 'http://b.test/' },
      { title: 'C', summary: 'b' },
    ]);
    expect(r.title).toBeUndefined();
  });

  it('reads { title, items } and a fenced json block', () => {
    const r = parseGrokText('```json\n{"title":"Daily","items":[{"title":"One"}]}\n```');
    expect(r).toEqual({ title: 'Daily', items: [{ title: 'One' }] });
    expect(parseGrokText('{"headline":"H","items":["plain string item"]}')).toEqual({ title: 'H', items: [{ title: 'plain string item' }] });
  });

  it('drops unsafe urls, junk items and unknown shapes; valid JSON that holds nothing gives zero items', () => {
    const r = parseGrokText('[{"title":"A","url":"javascript:alert(1)"},{"url":"https://x.test"},42,null,{"title":"  "},{"title":"B","url":"data:text/html,x"}]');
    expect(r.items).toEqual([{ title: 'A' }, { title: 'B' }]);
    expect(parseGrokText('{"foo":"bar"}').items).toEqual([]);
    expect(parseGrokText('[]').items).toEqual([]);
  });

  it('falls back to text when the JSON is broken', () => {
    const r = parseGrokText('[{"title": "A", "summary": ');
    expect(r.items.length).toBe(1);
  });
});

describe('parseGrokText: chat answers', () => {
  it('splits a long Grok style answer with bold headings, links, nested bullets and a trailing note', () => {
    const r = parseGrokText(LONG_ANSWER);
    expect(r.title).toBe('Top Market News Today');
    expect(r.items.map((i) => i.title)).toEqual(['Fed holds rates steady', 'Chipmakers rally on strong guidance', 'Oil falls for a third day', 'Euro area inflation cools']);
    expect(r.items[0]).toEqual({ title: 'Fed holds rates steady', summary: 'The Federal Reserve left its policy rate unchanged and signalled patience on cuts.', url: 'https://example.com/fed' });
    expect(r.items[1].summary).toBe('Semiconductor shares jumped after a large supplier raised its outlook. Analysts flagged valuation risk. Volumes were above average.');
    expect(r.items[1].url).toBe('https://example.com/chips');
    expect(r.items[2]).toEqual({ title: 'Oil falls for a third day', summary: 'Crude slipped as inventories rose.', url: 'https://example.com/oil' });
    expect(r.items[3].url).toBe('https://example.com/hicp');
    expect(r.items[3].summary).toBe('The first estimate came in at 2.1 percent. Services prices stayed firm and the figure may be revised.');
    // the trailing disclaimer and the intro line are not items, and no markdown marks survive
    expect(JSON.stringify(r)).not.toMatch(/financial advice|\*\*|\]\(/);
  });

  it('reads a numbered list with markdown links and "1)" markers', () => {
    const r = parseGrokText('1. [Fed holds rates](https://a.test/1)\n2. [ECB cuts](https://b.test/2) by a quarter point\n3) Plain item without link');
    expect(r.items).toEqual([
      { title: 'Fed holds rates', url: 'https://a.test/1' },
      { title: 'ECB cuts by a quarter point', url: 'https://b.test/2' },
      { title: 'Plain item without link' },
    ]);
  });

  it('reads dash, star and bullet-character lists', () => {
    expect(titles('- one\n- two\n- three')).toEqual(['one', 'two', 'three']);
    expect(titles('* alpha\n* beta')).toEqual(['alpha', 'beta']);
    expect(titles('• first\n• second')).toEqual(['first', 'second']);
  });

  it('takes a heading or a colon line before a list as the brief title', () => {
    expect(parseGrokText('## Morning wrap\n- A\n- B')).toEqual({ title: 'Morning wrap', items: [{ title: 'A' }, { title: 'B' }] });
    expect(parseGrokText('Top stories today:\n- A\n- B').title).toBe('Top stories today');
    expect(parseGrokText('Sure! Here you go.\n- A\n- B').title).toBeUndefined();
  });

  it('reads paragraphs: first line is the title, the rest the summary', () => {
    const r = parseGrokText('Fed holds rates\nThe Fed left rates unchanged\nand said it will wait.\n\nNvidia beats\nStrong data centre sales.');
    expect(r.items).toEqual([
      { title: 'Fed holds rates', summary: 'The Fed left rates unchanged and said it will wait.' },
      { title: 'Nvidia beats', summary: 'Strong data centre sales.' },
    ]);
  });

  it('joins a heading on its own line with the paragraph after it', () => {
    const r = parseGrokText('## Fed holds rates\n\nThe Fed left rates unchanged.\n\n## Nvidia beats\n\nStrong sales.');
    expect(r.title).toBeUndefined();
    expect(r.items).toEqual([{ title: 'Fed holds rates', summary: 'The Fed left rates unchanged.' }, { title: 'Nvidia beats', summary: 'Strong sales.' }]);
    const t = parseGrokText('# Daily brief\n\n**Fed holds**\nUnchanged.\n\n**Oil falls**\nThird day.');
    expect(t.title).toBe('Daily brief');
    expect(t.items.map((i) => i.title)).toEqual(['Fed holds', 'Oil falls']);
  });

  it('starts a new item at each "#" heading even without blank lines', () => {
    const r = parseGrokText('### 1. Fed holds rates\nThe Fed left rates unchanged.\n### 2. Oil falls\nCrude down.');
    expect(r.items).toEqual([{ title: 'Fed holds rates', summary: 'The Fed left rates unchanged.' }, { title: 'Oil falls', summary: 'Crude down.' }]);
  });

  it('reads bold section headings over bullets', () => {
    const r = parseGrokText('**Markets**\n- Stocks rally (Reuters)\n- Oil drops\n\n**Crypto**\n- Bitcoin tops 100k [CoinDesk](https://coindesk.com/x)\n\nNot advice.');
    expect(r.items.map((i) => i.title)).toEqual(['Stocks rally (Reuters)', 'Oil drops', 'Bitcoin tops 100k CoinDesk']);
    expect(r.items[2].url).toBe('https://coindesk.com/x');
  });

  it('keeps a leading emoji of a bot answer as plain text', () => {
    const r = parseGrokText('Daily brief\n\n\u{1F525} **Nvidia** surges 5%\nStrong demand. https://n.test/r');
    expect(r.items[1]).toEqual({ title: '\u{1F525} Nvidia surges 5%', summary: 'Strong demand.', url: 'https://n.test/r' });
  });

  it('drops a link-only line, a dangling "Source:" label and empty brackets', () => {
    const r = parseGrokText('Fed holds rates\nUnchanged for now. Source: https://example.com/fed\n[Source](https://example.com/other)');
    expect(r.items).toEqual([{ title: 'Fed holds rates', summary: 'Unchanged for now.', url: 'https://example.com/fed' }]);
  });

  it('keeps a bare URL (with trailing punctuation) as the link and out of the text', () => {
    const r = parseGrokText('Oil falls\nSee https://example.com/oil, for more.');
    expect(r.items[0].url).toBe('https://example.com/oil');
    expect(r.items[0].summary).not.toContain('http');
  });

  it('anything it cannot split becomes one item', () => {
    expect(parseGrokText('Just one thought about the markets today').items).toEqual([{ title: 'Just one thought about the markets today' }]);
    expect(parseGrokText('line one\nline two\nline three').items).toEqual([{ title: 'line one', summary: 'line two line three' }]);
  });

  it('strips markdown emphasis, code ticks and heading marks', () => {
    const r = parseGrokText('**Bold** title with _italic_ and `code` and ~~gone~~ and *star*\nA __strong__ summary');
    expect(r.items[0].title).toBe('Bold title with italic and code and gone and star');
    expect(r.items[0].summary).toBe('A strong summary');
  });

  it('keeps underscores inside words and URLs', () => {
    const r = parseGrokText('snake_case_name rises\nhttps://example.com/a_b_c');
    expect(r.items[0].title).toBe('snake_case_name rises');
    expect(r.items[0].url).toBe('https://example.com/a_b_c');
  });
});

describe('parseGrokText: limits and safety', () => {
  it('keeps at most 20 items', () => {
    const text = Array.from({ length: 35 }, (_, n) => `- item ${n + 1}`).join('\n');
    expect(parseGrokText(text).items).toHaveLength(MAX_ITEMS);
    expect(parseGrokText(JSON.stringify(Array.from({ length: 50 }, (_, n) => ({ title: `t${n}` })))).items).toHaveLength(MAX_ITEMS);
  });

  it('cuts titles at 200 and summaries at 600, moving a long title tail into the summary', () => {
    const long = 'word '.repeat(80).trim();
    const r = parseGrokText(`- ${long}\n- ok`);
    expect(r.items[0].title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(r.items[0].summary?.length).toBeLessThanOrEqual(SUMMARY_MAX);
    const s = parseGrokText(`Title\n${'sentence here. '.repeat(100)}`);
    expect(s.items[0].summary?.length).toBeLessThanOrEqual(SUMMARY_MAX);
    expect(s.items[0].summary?.endsWith('…')).toBe(true);
    const sentence = `${'First part of the story goes on for a while and then ends here. '}${'x'.repeat(250)}`;
    expect(parseGrokText(`- ${sentence}\n- b`).items[0].title).toBe('First part of the story goes on for a while and then ends here.');
  });

  it('accepts http and https links only', () => {
    const r = parseGrokText('- [bad](javascript:alert(1))\n- [ftp](ftp://x.test/a)\n- [data](data:text/html,x)\n- [ok](https://ok.test/a)\n- [plain](http://plain.test)');
    expect(r.items.map((i) => i.url)).toEqual([undefined, undefined, undefined, 'https://ok.test/a', 'http://plain.test/']);
  });

  it('strips control characters and zero-width characters', () => {
    const r = parseGrokText('- he\u200Bllo\u0007 wor\u202Eld\uFEFF\n- se\u0000cond\u00AD');
    expect(r.items.map((i) => i.title)).toEqual(['hello world', 'second']);
  });

  it('keeps html as text (the UI renders text nodes)', () => {
    const r = parseGrokText('- <img src=x onerror=alert(1)>\n- <script>alert(1)</script>');
    expect(r.items[0].title).toBe('<img src=x onerror=alert(1)>');
  });

  it('never throws and gives zero items for empty or garbage input', () => {
    for (const t of ['', '   \n\n  ', '!!!@@@###$$$', '---', '* * *', '```\n```', '[', '{', '][', '\u200B\u200B', '#', '-', '1.', '**', '[]()', '()']) {
      expect(() => parseGrokText(t)).not.toThrow();
      expect(parseGrokText(t).items).toEqual([]);
    }
    expect(() => parseGrokText(undefined as unknown as string)).not.toThrow();
    expect(parseGrokText(null as unknown as string).items).toEqual([]);
  });

  it('stays fast on hostile input', () => {
    const start = Date.now();
    for (const t of ['*'.repeat(RAW_MAX), '_'.repeat(RAW_MAX), '**a '.repeat(2000), '['.repeat(RAW_MAX), '- '.repeat(4000), '(https://'.repeat(900), `[a](${'b'.repeat(RAW_MAX)})`]) parseGrokText(t);
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it('reads only the first 8000 characters', () => {
    const r = parseGrokText(`${'x '.repeat(5000)}\n\n- tail A\n- tail B`);
    expect(JSON.stringify(r)).not.toContain('tail B');
  });
});

describe('cleanItems', () => {
  it('re-cleans stored items and drops what is not an item', () => {
    expect(cleanItems([{ title: 'A', summary: 'b', url: 'https://a.test' }, { title: 'X', url: 'javascript:1' }, { nope: 1 }, 'str', null])).toEqual([
      { title: 'A', summary: 'b', url: 'https://a.test/' }, { title: 'X' }, { title: 'str' },
    ]);
    expect(cleanItems('nope')).toEqual([]);
  });
});

describe('dialog helpers', () => {
  it('counts characters against the limit', () => {
    expect(counterText(0)).toBe('0 / 8,000');
    expect(counterText(1234)).toBe('1,234 / 8,000');
    expect(isOverLimit('x'.repeat(RAW_MAX))).toBe(false);
    expect(isOverLimit('x'.repeat(RAW_MAX + 1))).toBe(true);
  });

  it('labels the item count', () => {
    expect([0, 1, 2].map(itemsLabel)).toEqual(['No items found', '1 item', '2 items']);
  });

  it('previews exactly what would be published, the typed title winning', () => {
    const p = previewOf('## Found title\n- A\n- B', '');
    expect(p).toMatchObject({ title: 'Found title', count: 2, label: '2 items' });
    expect(previewOf('## Found title\n- A\n- B', 'My title').title).toBe('My title');
    expect(previewOf('', '').count).toBe(0);
    expect(previewOf('- A\n- B', '   ').title).toBeNull();
  });

  it('builds the publish payload, or a fixed message', () => {
    const ok = buildPayload('Top stories:\n- A\n- B\u200B', '');
    expect(ok).toEqual({ ok: true, payload: { title: 'Top stories', items: [{ title: 'A' }, { title: 'B' }], raw_text: 'Top stories:\n- A\n- B' } });
    expect(buildPayload('- A', 'x'.repeat(300))).toMatchObject({ ok: true, payload: { title: expect.stringMatching(/^x+…$/) } });
    expect(buildPayload('   ', '')).toMatchObject({ ok: false, message: expect.stringContaining('Paste') });
    expect(buildPayload('!!!', '')).toMatchObject({ ok: false, message: expect.stringContaining('No items') });
    expect(buildPayload('x'.repeat(RAW_MAX + 1), '')).toMatchObject({ ok: false, message: expect.stringContaining('too long') });
    const payload = buildPayload('- A', 'T');
    expect(payload.ok && payload.payload.title).toBe('T');
    expect(payload.ok && payload.payload.title?.length).toBeLessThanOrEqual(120);
  });
});

describe('owner check and data helpers', () => {
  it('compares the email with the owner address, ignoring case and spaces', () => {
    expect(isOwner('zadigcolin76@gmail.com')).toBe(true);
    expect(isOwner('  ZadigColin76@Gmail.com ')).toBe(true);
    expect(isOwner('someone@else.com')).toBe(false);
    expect(isOwner('zadigcolin76@gmail.com.evil.test')).toBe(false);
    expect(isOwner('')).toBe(false);
    expect(isOwner(null)).toBe(false);
    expect(isOwner(undefined)).toBe(false);
  });

  it('cleans rows from the database and keeps six at most', () => {
    const row = (n: number) => ({ id: `id${n}`, created_at: '2026-11-25T10:00:00Z', title: n % 2 ? ' T ' : null, items: [{ title: `i${n}`, url: 'javascript:1' }] });
    const rows = cleanBriefs([...Array.from({ length: 9 }, (_, n) => row(n)), { id: 5 }, null, { id: 'x', created_at: 'd', items: [] }]);
    expect(rows).toHaveLength(6);
    expect(rows[1]).toEqual({ id: 'id1', created_at: '2026-11-25T10:00:00Z', title: 'T', items: [{ title: 'i1' }] });
    expect(rows[0].title).toBeNull();
    expect(cleanBriefs('nope')).toEqual([]);
  });

  it('turns database errors into fixed friendly text, never the raw message', () => {
    expect(dbErrorText({ code: '42501', message: 'new row violates row-level security policy for table "grok_briefs"' }, 'publish')).toBe('Only the site owner can publish.');
    expect(dbErrorText({ code: 'PGRST301', message: 'JWT expired' }, 'publish')).toBe('Only the site owner can publish.');
    expect(dbErrorText({ code: '42501' }, 'delete')).toBe('Only the site owner can delete.');
    const other = dbErrorText({ code: '23514', message: 'violates check constraint secret_name' }, 'publish');
    expect(other).toBe('Could not publish. Please try again.');
    expect(dbErrorText(new Error('boom'), 'delete')).toBe('Could not delete. Please try again.');
    expect(dbErrorText(null, 'publish')).toBe('Could not publish. Please try again.');
  });
});

describe('migration 0004', () => {
  const sql = readFileSync(new URL('../supabase/migrations/0004_grok_briefs.sql', import.meta.url), 'utf8');

  it('turns on row level security and limits writes to the owner address', () => {
    expect(sql).toMatch(/alter table public\.grok_briefs enable row level security/i);
    expect(sql).toMatch(/for select to anon, authenticated using \(true\)/i);
    for (const verb of ['insert', 'update', 'delete']) expect(sql).toMatch(new RegExp(`for ${verb} to authenticated`, 'i'));
    expect(sql.match(/auth\.jwt\(\) ->> 'email'\) = 'zadigcolin76@gmail\.com'/g)?.length).toBeGreaterThanOrEqual(4);
    expect(sql).not.toMatch(/for (insert|update|delete) to (anon|public)/i);
  });

  it('grants select to everyone and writes to signed-in users, and keeps the limits', () => {
    expect(sql).toMatch(/grant select on table public\.grok_briefs to anon, authenticated/i);
    expect(sql).toMatch(/grant insert, update, delete on table public\.grok_briefs to authenticated/i);
    expect(sql).toMatch(/char_length\(title\) <= 120/);
    expect(sql).toMatch(/between 1 and 20/);
    expect(sql).toMatch(/char_length\(raw_text\) <= 8000/);
    expect(sql).toMatch(/created_at desc/);
  });
});
