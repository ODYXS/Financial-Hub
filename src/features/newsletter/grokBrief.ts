// Turns what the owner pastes from the Grok app into brief items, and holds the small pure helpers of the "Post a Grok brief" dialog.
// Pure: no DOM, no network, never throws. Accepts JSON (a bare array or { items: [...] }) or a chat answer as plain text or markdown
// (bullets, numbered lists, paragraphs, bold headings, markdown links). Everything that comes out is plain text, rendered as text nodes
// (never HTML); links are http or https only. Limits: 20 items, titles 200 characters, summaries 600, a brief title 120.
export type GrokItem = { title: string; summary?: string; url?: string };
export type ParsedBrief = { title?: string; items: GrokItem[] };
export type GrokPayload = { title: string | null; items: GrokItem[]; raw_text: string };

export const MAX_ITEMS = 20;
export const TITLE_MAX = 200;
export const SUMMARY_MAX = 600;
export const BRIEF_TITLE_MAX = 120;
export const RAW_MAX = 8000;

const URL_MAX = 2048;

// ---- cleaning ----

// control characters, soft hyphen, zero-width and bidi override characters: never kept (tab and newline are handled before this)
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

const sanitize = (s: string): string => s.replace(/\r\n?|\u2028|\u2029/g, '\n').replace(/\t/g, '    ').replace(INVISIBLE, '');

// markdown emphasis, code ticks, a heading or quote marker: the words stay, the marks go
const unmark = (s: string): string =>
  s
    .replace(/([*_~`])\1{2,}/g, '$1$1') // a long run of marks would make the patterns below slow
    .replace(/(\*\*|__|~~)(?=\S)(.+?)\1/g, '$2')
    .replace(/\*(?=\S)([^*\n]*?\S)\*/g, '$1')
    .replace(/(^|[^\p{L}\p{N}])_(?=\S)([^_\n]*?\S)_(?=[^\p{L}\p{N}]|$)/gu, '$1$2')
    .replace(/`([^`\n]*)`/g, '$1')
    .replace(/\*\*|~~/g, '')
    .replace(/^\s*#{1,6}\s+/, '')
    .replace(/^\s*>\s?/, '');

const oneLine = (s: string): string => unmark(s).replace(/\s+/g, ' ').trim();

// cut at n units without leaving half of a surrogate pair
const cutAt = (s: string, n: number): string => (/[\uD800-\uDBFF]/.test(s.charAt(n - 1)) ? s.slice(0, n - 1) : s.slice(0, n));

const clip = (s: string, max: number): string => {
  if (s.length <= max) return s;
  const head = cutAt(s, max - 1);
  const space = head.lastIndexOf(' ');
  return `${(space > max * 0.6 ? head.slice(0, space) : head).replace(/[\s,;:.\-]+$/, '')}…`;
};

const hasWords = (s: string): boolean => /[\p{L}\p{N}]/u.test(s);

// ---- links ----

const MD_LINK = /\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)\n]*["'])?\s*\)/g;
const BARE_URL = /https?:\/\/[^\s<>"'\])]+/gi;
const SOLO_LINK = /^\W*(?:(?:sources?|links?|read more|more|via)\s*:?\s*)?\[[^\]\n]*\]\([^)\n]*\)\W*$/i;
const GENERIC_TEXT = /^(?:sources?|links?|read more|more|here|details|full story|article)$/i;
const LABEL_TAIL = /(^|\s)[(\[]?(?:sources?|links?|read more|more|via|see|full story|details)\s*:?\s*[.,;]?\s*[)\]]?\s*[.,;]?$/i;

const asUrl = (raw: string): string | undefined => {
  if (raw.length > URL_MAX) return undefined;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined;
  } catch {
    return undefined;
  }
};

// Pulls the links out of one line into `found`. A markdown link keeps its text (dropped when the line is only a link, such as "[Source](...)"),
// a bare URL is removed, and a "Source:" label left dangling by that removal goes with it.
const takeLinks = (line: string, found: string[], dropText: boolean): string => {
  let removed = false;
  const out = line
    .replace(MD_LINK, (_m, text: string, href: string) => {
      const u = asUrl(href);
      if (u) found.push(u);
      if (!dropText && !GENERIC_TEXT.test(text.trim())) return text;
      removed = true; // a link that only says "Source" or "Read more" adds nothing once it is a button
      return '';
    })
    .replace(BARE_URL, (m) => {
      const cut = m.replace(/[.,;:!?]+$/, '');
      const u = asUrl(cut);
      if (!u) return m;
      found.push(u);
      removed = true;
      return m.slice(cut.length);
    })
    .replace(/\(\s*\)|\[\s*\]/g, '');
  return removed ? out.replace(LABEL_TAIL, '') : out;
};

// ---- one item from its lines ----

const BOLD_LEAD = /^(\*\*|__)(.+?)\1\s*([:\-–—]?)\s*(.*)$/;

// a title past 200 characters ends at its last sentence or word; the rest moves to the summary
const splitLong = (text: string): [string, string] => {
  if (text.length <= TITLE_MAX) return [text, ''];
  const head = cutAt(text, TITLE_MAX - 1);
  const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (stop >= 40) return [text.slice(0, stop + 1), text.slice(stop + 2).trim()];
  const space = head.lastIndexOf(' ');
  const at = space > 40 ? space : head.length;
  return [`${head.slice(0, at).replace(/[\s,;:.\-]+$/, '')}…`, text.slice(at).trim()];
};

// the first line is the title, the others its summary; a "**Title**: text" lead splits at the bold part
const makeItem = (lines: string[], seedUrl?: string): GrokItem | null => {
  const urls = seedUrl ? [seedUrl] : [];
  let title = '';
  const rest: string[] = [];
  for (const raw of lines) {
    const line = takeLinks(raw, urls, title !== '' && SOLO_LINK.test(raw));
    if (title === '') {
      const m = BOLD_LEAD.exec(line.trim());
      if (m && (m[3] || /[:\-–—]$/.test(m[2]) || m[4] === '')) {
        title = oneLine(m[2]);
        const tail = oneLine(m[4]);
        if (tail) rest.push(tail);
        continue;
      }
    }
    const text = oneLine(line);
    if (!text) continue;
    if (title === '') title = text;
    else rest.push(text);
  }
  title = title.replace(/^(?:\d{1,2}[.)]|[-•])(?:\s+|$)/, '').replace(/\s*:$/, '');
  if (!hasWords(title)) return null;
  const [head, overflow] = splitLong(title);
  const summary = clip([overflow, ...rest].filter(Boolean).join(' '), SUMMARY_MAX);
  const url = urls[0];
  return { title: head, ...(summary ? { summary } : {}), ...(url ? { url } : {}) };
};

// ---- text structure ----

const BULLET = /^(\s*)(?:[-*+•·▪‣◦–]|\d{1,2}[.)])\s+(.*)$/;
const HEADING = /^\s{0,3}#{1,6}\s+\S/;
const BOLD_ONLY = /^\s*(\*\*|__)[^*_\n]+\1\s*:?\s*$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const FENCE = /^\s*(```|~~~)/;

const isHeading = (l: string): boolean => HEADING.test(l) || BOLD_ONLY.test(l);
const endsColon = (l: string): boolean => /:\s*$/.test(l);
const indentOf = (l: string): number => l.length - l.trimStart().length;
// a nested bullet inside an item reads as a sentence of its own
const sentence = (s: string): string => (/[.!?;:]$/.test(s) ? s : `${s}.`);

const briefTitle = (line: string): string | undefined => {
  const t = clip(oneLine(line).replace(/\s*:$/, ''), BRIEF_TITLE_MAX);
  return hasWords(t) ? t : undefined;
};

// bullets and numbered lists: each top-level bullet starts an item; indented lines and nested bullets continue it; text before the first
// bullet is dropped unless it is a heading or ends with a colon (then it titles the brief); text after the list is dropped
const parseList = (lines: string[]): ParsedBrief => {
  const base = Math.min(...lines.flatMap((l) => { const m = BULLET.exec(l); return m ? [m[1].length] : []; }));
  const items: string[][] = [];
  let cur: string[] | null = null;
  let title: string | undefined;
  let headed = false;
  let afterBlank = false;
  for (const line of lines) {
    if (!line.trim()) { afterBlank = true; continue; }
    const m = BULLET.exec(line);
    if (m && m[1].length <= base + 1) {
      cur = [m[2]];
      items.push(cur);
      afterBlank = false;
      continue;
    }
    if (items.length === 0) {
      // a heading beats an intro line that only ends with a colon
      if (isHeading(line) ? !headed : title === undefined && endsColon(line)) { title = briefTitle(line); headed = isHeading(line); }
      continue;
    }
    if (isHeading(line) && indentOf(line) <= base) { cur = null; afterBlank = false; continue; } // a section heading between lists
    if (!cur || (afterBlank && indentOf(line) <= base)) { cur = null; afterBlank = false; continue; }
    afterBlank = false;
    cur.push(m ? sentence(m[2]) : line);
  }
  return { title, items: items.flatMap((l) => makeItem(l) ?? []) };
};

// paragraphs split by blank lines: the first line of a block is the title, the rest its summary. A heading on a line of its own
// takes the next block as its summary; a leading heading or colon line over several blocks titles the brief.
const parseBlocks = (lines: string[]): ParsedBrief => {
  let blocks: string[][] = [];
  let cur: string[] = [];
  for (const l of lines) {
    if (HEADING.test(l) && cur.length) { blocks.push(cur); cur = []; } // a "#" heading always opens a new block
    if (l.trim()) cur.push(l);
    else if (cur.length) { blocks.push(cur); cur = []; }
  }
  if (cur.length) blocks.push(cur);
  const alone = (b?: string[]): boolean => !!b && b.length === 1 && isHeading(b[0]);
  let title: string | undefined;
  const first = blocks[0];
  if (blocks.length > 1 && first.length === 1 && (endsColon(first[0]) || isHeading(first[0]))) {
    const headings = blocks.filter(alone).length;
    if (!isHeading(first[0]) || headings === 1 || alone(blocks[1])) {
      title = briefTitle(first[0]);
      blocks = blocks.slice(1);
    }
  }
  const items: string[][] = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    const head = BULLET.exec(b[0]);
    const lines2 = [head ? head[2] : b[0], ...b.slice(1).map((l) => { const m = BULLET.exec(l); return m ? sentence(m[2]) : l; })];
    if (alone(b) && blocks[i + 1] && !alone(blocks[i + 1])) { items.push([...lines2, ...blocks[i + 1]]); i += 1; }
    else items.push(lines2);
  }
  return { title, items: items.flatMap((l) => makeItem(l) ?? []) };
};

const parseText = (text: string): ParsedBrief => {
  const lines = text
    .split('\n')
    .filter((l) => !FENCE.test(l))
    .map((l) => (RULE.test(l) ? '' : l.replace(/\s+$/, '')));
  const bullets = lines.filter((l) => BULLET.test(l)).length;
  return bullets >= 2 ? parseList(lines) : parseBlocks(lines);
};

// ---- JSON ----

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const pick = (o: Record<string, unknown>, keys: string[]): string | undefined => {
  for (const k of keys) { const v = o[k]; if (typeof v === 'string' && v.trim()) return v; }
  return undefined;
};

const itemFromJson = (v: unknown): GrokItem | null => {
  if (typeof v === 'string') return makeItem(v.split('\n'));
  if (!isObj(v)) return null;
  const url = pick(v, ['url', 'link']);
  return makeItem([pick(v, ['title', 'headline']) ?? '', ...(pick(v, ['summary', 'text', 'body']) ?? '').split('\n')], url ? asUrl(url) : undefined);
};

// null when the value is not JSON this parser reads
const fromJson = (v: unknown): ParsedBrief | null => {
  const list = Array.isArray(v) ? v : isObj(v) && Array.isArray(v.items) ? v.items : null;
  if (!list) return isObj(v) ? { items: [] } : null;
  const t = isObj(v) ? pick(v, ['title', 'headline']) : undefined;
  return { title: t ? briefTitle(t) : undefined, items: list.slice(0, MAX_ITEMS * 2).flatMap((x) => itemFromJson(x) ?? []) };
};

// ---- entry points ----

// Never throws. Empty or unreadable input gives zero items.
export const cleanItems = (raw: unknown): GrokItem[] => (Array.isArray(raw) ? raw : []).slice(0, MAX_ITEMS * 2).flatMap((x) => itemFromJson(x) ?? []).slice(0, MAX_ITEMS);

export const parseGrokText = (input: string): ParsedBrief => {
  try {
    const text = sanitize(typeof input === 'string' ? input : '').slice(0, RAW_MAX).trim();
    if (!text) return { items: [] };
    const unfenced = /^```(?:json)?[ \t]*\n([\s\S]*?)\n?```$/i.exec(text)?.[1] ?? text;
    if (/^[[{]/.test(unfenced.trim())) {
      try {
        const json = fromJson(JSON.parse(unfenced));
        if (json) return { ...(json.title ? { title: json.title } : {}), items: json.items.slice(0, MAX_ITEMS) };
      } catch { /* not JSON: read it as text */ }
    }
    const { title, items } = parseText(text);
    return { ...(title ? { title } : {}), items: items.slice(0, MAX_ITEMS) };
  } catch {
    return { items: [] };
  }
};

// ---- dialog helpers ----

export const counterText = (length: number): string => `${length.toLocaleString('en-GB')} / ${RAW_MAX.toLocaleString('en-GB')}`;
export const isOverLimit = (text: string): boolean => text.length > RAW_MAX;

export const itemsLabel = (count: number): string => (count === 0 ? 'No items found' : count === 1 ? '1 item' : `${count} items`);

export type BriefPreview = { title: string | null; items: GrokItem[]; count: number; label: string };

// exactly what visitors will see: the typed title wins over a title found in the text
export const previewOf = (text: string, titleInput: string): BriefPreview => {
  const parsed = parseGrokText(text);
  const typed = briefTitle(sanitize(titleInput));
  return { title: typed ?? parsed.title ?? null, items: parsed.items, count: parsed.items.length, label: itemsLabel(parsed.items.length) };
};

export type PayloadResult = { ok: true; payload: GrokPayload } | { ok: false; message: string };

export const buildPayload = (text: string, titleInput: string): PayloadResult => {
  if (!text.trim()) return { ok: false, message: "Paste your Grok bot's output first." };
  if (isOverLimit(text)) return { ok: false, message: `That is too long: ${RAW_MAX.toLocaleString('en-GB')} characters at most.` };
  const p = previewOf(text, titleInput);
  if (p.count === 0) return { ok: false, message: 'No items found. Paste a list, paragraphs or JSON from your bot.' };
  return { ok: true, payload: { title: p.title, items: p.items, raw_text: text.replace(INVISIBLE, '').trim().slice(0, RAW_MAX) } };
};
