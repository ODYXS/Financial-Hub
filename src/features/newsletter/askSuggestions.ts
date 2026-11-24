// Pure helpers for the Ask AI preview: the local demo suggestions, the client-side filter and the wrap-around highlight index.
// Nothing here touches the DOM or the network, and the suggestions are questions only (no facts, no figures).
export type Suggestion = { id: string; title: string; keywords: readonly string[] };

export const SUGGESTIONS: readonly Suggestion[] = [
  { id: 'sources', title: 'Which sources feed this digest?', keywords: ['sources', 'feeds', 'grok', 'imf', 'oecd', 'rss', 'publishers'] },
  { id: 'earnings-when', title: 'When are earnings published?', keywords: ['earnings', 'dates', 'calendar', 'results', 'eps', 'quarter'] },
  { id: 'oecd', title: 'What does the OECD blog cover?', keywords: ['oecd', 'blog', 'economy', 'policy', 'research'] },
  { id: 'ai-summary', title: 'Which summaries are written by AI?', keywords: ['ai', 'grok', 'generated', 'summary', 'summaries'] },
  { id: 'refresh', title: 'How often does the digest refresh?', keywords: ['refresh', 'update', 'latest', 'new', 'schedule'] },
  { id: 'mood', title: 'What is the market mood this week?', keywords: ['mood', 'sentiment', 'week', 'markets', 'overview'] },
];

// Every word typed must appear in the title or a keyword (case-insensitive); an empty query lists everything.
export const filterSuggestions = (list: readonly Suggestion[], query: string): Suggestion[] => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((s) => {
    const hay = `${s.title} ${s.keywords.join(' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
};

// Next highlighted index, wrapping at both ends. From "nothing highlighted" (-1) down lands on the first, up on the last.
export const wrapIndex = (current: number, delta: 1 | -1, length: number): number => {
  if (length <= 0) return -1;
  if (current < 0) return delta > 0 ? 0 : length - 1;
  return (current + delta + length) % length;
};
