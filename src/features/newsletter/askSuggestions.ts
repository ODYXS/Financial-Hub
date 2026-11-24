// Pure helpers for Ask AI: the suggested questions, the client-side filter and the wrap-around highlight index.
// Nothing here touches the DOM or the network. Suggestions are general questions only (no facts, no figures), the kind a model can
// answer from general knowledge plus the digest headlines; questions about this site itself would get invented answers.
export type Suggestion = { id: string; title: string; keywords: readonly string[] };

export const SUGGESTIONS: readonly Suggestion[] = [
  { id: 'mood', title: 'What is the market mood in these headlines?', keywords: ['mood', 'sentiment', 'week', 'markets', 'overview', 'headlines', 'news'] },
  { id: 'earnings', title: 'Why do earnings reports move share prices?', keywords: ['earnings', 'results', 'eps', 'quarter', 'calendar', 'dates', 'stocks'] },
  { id: 'oecd', title: 'What does the OECD do?', keywords: ['oecd', 'economy', 'policy', 'research', 'imf'] },
  { id: 'inflation', title: 'What is inflation and why does it matter?', keywords: ['inflation', 'prices', 'cpi', 'cost of living'] },
  { id: 'rates', title: 'How do interest rates affect stocks and bonds?', keywords: ['rates', 'interest', 'central bank', 'fed', 'ecb', 'bonds'] },
  { id: 'etf', title: 'What is an ETF?', keywords: ['etf', 'fund', 'index', 'diversification'] },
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
