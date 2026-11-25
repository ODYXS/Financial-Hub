// Gives every kept digest card exactly one primary category. Rule-based and deterministic: each category has a word list, the category with the
// most matching words wins (a word in the title counts double), and on a tie the source's usual category (SOURCE_HINT) wins, then the fixed order
// of CATEGORIES. The lists are plain exported constants: tune them here (see README "Newsletter data sources").
// shortcut: keyword matching cannot read context, so some cards land in a neighbouring category.
import { compileTerms, countTerms, type ItemText } from './relevance';
import type { DigestCategory } from './types';

// Fixed order: it is the tie-break order here and the order of the chips in the page.
export const CATEGORIES: DigestCategory[] = ['Markets', 'Economy', 'Central banks', 'Companies', 'Regulation'];

// Same matching rules as relevance.ts: whole words, case-insensitive, a trailing * accepts any ending.
export const CATEGORY_TERMS: Record<DigestCategory, string[]> = {
  Markets: [
    'market', 'markets', 'stock', 'stocks', 'shares', 'equity', 'equities', 'bond', 'bonds', 'yield*', 'index', 'indices', 'wall street', 'nasdaq', 'nikkei', 'ftse', 'brent', 'wti',
    'commodity', 'commodities', 'oil', 'crude', 'gold', 'copper', 'forex', 'currency', 'currencies', 'dollar', 'sterling', 'yen', 'crypto*', 'bitcoin', 'ethereum', 'stablecoin*',
    'etf*', 'ipo', 'rally', 'sell-off', 'selloff', 'bull market', 'bear market', 'volatility', 'trader*', 'trading', 'valuation*', 'hedge fund*', 'bubble', 'boom', 'crash',
  ],
  Economy: [
    'inflation', 'deflation', 'gdp', 'jobs', 'unemployment', 'payroll*', 'wages', 'trade', 'tariff*', 'growth', 'budget*', 'tax', 'taxes', 'economy', 'economies', 'economic*', 'economist*',
    'recession', 'fiscal', 'deficit', 'debt', 'public finances', 'productivity', 'housing', 'consumer*', 'energy bills', 'energy prices', 'gas prices', 'cost of living', 'price cap',
  ],
  'Central banks': [
    'central bank*', 'monetary', 'interest rate*', 'rate cut*', 'rate hike*', 'rate rise*', 'rates', 'open market committee', 'fomc', 'ecb', 'boe', 'bis', 'fed', 'governor',
    'financial stability', 'quantitative', 'lagarde', 'powell', 'warsh', 'bailey', 'digital euro', 'cbdc',
  ],
  Companies: [
    'earnings', 'profit*', 'revenue*', 'sales', 'guidance', 'quarterly', 'merger*', 'acqui*', 'takeover*', 'buyout*', 'layoffs', 'job cuts', 'ceo', 'chief executive', 'stake',
    'startup*', 'collapse*', 'jobs at risk', 'bankruptcy', 'dividend*', 'buyback*', 'nvidia', 'apple', 'microsoft', 'amazon', 'alphabet', 'google', 'meta', 'openai', 'tesla',
    'samsung', 'toyota', 'boeing', 'walmart', 'costco', 'jpmorgan', 'goldman sachs', 'morgan stanley', 'citigroup', 'wells fargo', 'bank of america', 'hsbc', 'barclays', 'ubs',
    'mizuho', 'blackrock', 'berkshire hathaway',
  ],
  Regulation: [
    'sec', 'securities and exchange', 'enforcement', 'enforcement action*', 'charge*', 'fraud', 'regulat*', 'supervis*', 'supervisory', 'compliance', 'sanction*', 'antitrust', 'investigation*', 'probe',
    'disclosure*', 'comment period', 'proposal*', 'proposed', 'rule', 'rules', 'rulemaking', 'basel', 'capital requirements', 'stress test*', 'penalty', 'penalties', 'fined', 'lawsuit*',
    'settle*', 'approval*', 'exemptive', 'guidance', 'resolution', 'consultation',
  ],
};
// Case-sensitive words per category (acronyms that are ordinary words in lower case).
export const CATEGORY_ACRONYMS: Partial<Record<DigestCategory, string[]>> = {
  'Central banks': ['Fed', 'ECB', 'BoE', 'BIS'],
  Regulation: ['SEC', 'CFTC', 'FDIC'],
  Economy: ['GDP', 'CPI', 'OECD', 'IMF'],
  Markets: ['S&P', 'Dow', 'CAC', 'DAX', 'NYSE', 'ETF*', 'IPO'],
};
// Where a card goes when the words do not decide: the source's usual subject. Sources not listed (Grok, X, a new feed) fall back to Markets.
export const SOURCE_HINT: Record<string, DigestCategory> = {
  fed: 'Central banks', ecb: 'Central banks', boe: 'Central banks', bis: 'Central banks', sec: 'Regulation', oecd: 'Economy', imf: 'Economy', bbc: 'Markets', cnbc: 'Markets',
};

const LISTS = CATEGORIES.map((c) => ({ c, words: compileTerms(CATEGORY_TERMS[c]), acro: compileTerms(CATEGORY_ACRONYMS[c] ?? [], '') }));
const hits = (l: (typeof LISTS)[number], text: string): number => countTerms(l.words, text) + countTerms(l.acro, text);

export const categorize = ({ title, summary }: ItemText, sourceId: string): DigestCategory => {
  const scores = LISTS.map((l) => ({ c: l.c, n: 2 * hits(l, title) + hits(l, summary) }));
  const top = Math.max(...scores.map((s) => s.n));
  const tied = scores.filter((s) => s.n === top).map((s) => s.c);
  const hint = SOURCE_HINT[sourceId] ?? 'Markets';
  return tied.includes(hint) ? hint : (tied[0] ?? hint);
};
