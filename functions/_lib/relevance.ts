// Keeps the newsletter on topic. Rule-based and deterministic: no AI, no network. Every digest card is scored from its title and summary
// against a finance lexicon (points up) and a noise lexicon (points down). THE KNOBS ARE THE EXPORTED CONSTANTS BELOW: add or remove a word,
// or move RELEVANCE_MIN, and the digest changes (tests/functions-relevance.test.ts shows the effect on real feeds).
// shortcut: keyword matching cannot read context, so it will misjudge some headlines; tune the lists when it does.
import type { DigestSourceKind } from './types';

// A news card (BBC, CNBC) is kept when its score reaches this: one STRONG word, or two WEAK ones. Raise it to be stricter.
export const RELEVANCE_MIN = 2;
export const STRONG_POINTS = 2;
export const WEAK_POINTS = 1;
export const NOISE_PENALTY = 3; // one noise word cancels one strong word and a half: "World Cup profits" is dropped

// Words are matched whole and case-insensitively. A trailing * accepts any ending ("invest*" = invest, investor, investments).
// STRONG: unmistakably about markets, the economy, money or finance.
export const FINANCE_STRONG: string[] = [
  'market', 'markets', 'stock', 'stocks', 'equity', 'equities', 'bond', 'bonds', 'yield*', 'index', 'indices', 'wall street', 'stock exchange',
  'commodity', 'commodities', 'crude', 'oil prices', 'gas prices', 'forex', 'currency', 'currencies', 'inflation', 'deflation', 'recession', 'unemployment',
  'payroll*', 'jobs report', 'interest rate*', 'rate cut*', 'rate hike*', 'rate rise*', 'monetary', 'central bank*', 'tariff*', 'earnings', 'merger*',
  'takeover*', 'buyout*', 'bankruptcy', 'crypto*', 'bitcoin', 'ethereum', 'stablecoin*', 'investor*', 'invest*', 'private equity', 'venture capital', 'valuation*',
  'sell-off', 'selloff', 'rally', 'bull market', 'bear market', 'dividend*', 'buyback*', 'mortgage*', 'fiscal', 'economy', 'economies', 'economic*', 'economist*',
  'hedge fund*', 'securities', 'credit rating*', 'credit score*', 'trade war*', 'trade deal*', 'trade tension*', 'trade talks', 'bank of england', 'world bank',
  'financial', 'finance', 'finances', 'treasury', 'treasuries', 'stake', 'brent', 'nasdaq', 'federal reserve', 'nikkei', 'ftse', 'wti',
];
// WEAK: often finance, but also everyday words; two of them together count as one strong word. Company names are weak on purpose.
export const FINANCE_WEAK: string[] = [
  'shares', 'profit*', 'revenue*', 'sales', 'results', 'guidance', 'trade', 'trading', 'bank', 'banks', 'banking', 'debt', 'deficit', 'budget', 'tax', 'taxes',
  'growth', 'jobs', 'rates', 'interest', 'fund', 'funds', 'regulator*', 'fraud', 'sanctions', 'price', 'prices', 'costs', 'energy bills', 'price cap', 'inflationary',
  'company', 'companies', 'business', 'firm', 'ceo', 'chief executive', 'layoffs', 'job cuts', 'startup*', 'cash crunch', 'analyst*', 'forecast*', 'outlook',
  'china', 'chips', 'semiconductor*', 'boom', 'crash', 'bubble', 'collapse*', 'transactions', 'payments', 'lender*', 'credit', 'loans', 'billion', 'trillion', 'tesla',
  'nvidia', 'apple', 'microsoft', 'amazon', 'alphabet', 'google', 'meta', 'openai', 'samsung', 'toyota', 'boeing', 'walmart', 'costco', 'jpmorgan', 'goldman sachs',
  'morgan stanley', 'citigroup', 'wells fargo', 'bank of america', 'hsbc', 'barclays', 'ubs', 'mizuho', 'blackrock', 'berkshire hathaway', 'opec',
];
// Matched case-sensitively, strong. Capitals keep "fed up" and "the sec" out while "Fed" and "SEC" count.
export const FINANCE_ACRONYMS: string[] = [
  'Fed', 'FOMC', 'ECB', 'BoE', 'SEC', 'IMF', 'OECD', 'BIS', 'GDP', 'CPI', 'PPI', 'IPO', 'ETF*', 'S&P', 'Dow', 'CAC', 'DAX', 'NYSE', 'OPEC', 'WTO', 'CFTC', 'FDIC',
];
// NOISE: clearly not about money. Avoid words that are also company names (Royal Mail, Manchester United) or common in finance (storm, travel).
export const NOISE_TERMS: string[] = [
  'sport*', 'football*', 'footballer*', 'soccer', 'world cup', 'tennis', 'golf', 'golfer*', 'cricket', 'rugby', 'olympic*', 'premier league', 'formula 1', 'marathon',
  'athlete*', 'celebrity', 'celebrities', 'actor', 'actress', 'film', 'films', 'movie*', 'cinema', 'box office', 'oscars', 'bafta*', 'grammy*', 'music', 'album', 'singer',
  'concert*', 'tv show', 'tv series', 'television', 'reality tv', 'royal family', 'royals', 'king charles', 'prince william', 'princess', 'recipe*', 'baking', 'cooking',
  'horoscope*', 'fashion', 'lifestyle', 'dating', 'wedding*', 'puppy', 'puppies', 'dog', 'dogs', 'kitten*', 'pet owners', 'sex scandal', 'murder*', 'stabbing', 'kidnap*',
  'rape', 'serial killer', 'weather warning*', 'heatwave', 'met office', 'travel tips', 'travel guide', 'holiday destination*', 'life admin', 'washing machine',
];
// Official institutions (Fed, ECB, BoE, BIS, SEC, OECD) are kept by default: policy, markets, statistics, regulation and speeches all matter.
// Only these housekeeping titles are dropped (staff moves, events, jobs, procurement, culture, minutes of technical committees). One match is enough, so
// every pattern is a specific phrase, never a single common word.
export const INSTITUTION_DENY: RegExp[] = [
  /\b(?:appointed|appoints|appointments?|steps? down|retires?|retirement|farewell)\b/i,
  /\b(?:passing of|in memoriam|obituary|condolences?)\b/i,
  /\b(?:procurement|tender notice|request for proposals?|job (?:ad|opening|vacanc)\w*|vacanc(?:y|ies)|recruitment|graduate programme|internships?|apprentice\w*)\b/i,
  /\b(?:museum|library|exhibition|art collection|gallery|banknote imagery|next series of banknotes|animals)\b/i,
  /\b(?:college fed challenge|fed challenge|essay competition|scholarships?|students?)\b/i,
  /\b(?:webinar|seminar|workshop|save the date|call for papers|open day|to host)\b/i,
  /\bcv and questionnaire\b/i,
  /^minutes of the (?!.*(?:monetary policy committee|federal open market|discount rate))/i, // technical committee minutes; policy minutes stay
  /^(?:summary|minutes) of the .*\b(?:forum|group|sub-?committee)\b/i,
];

const plain = (s: string): string => s.replace(/[‘’]/g, "'");
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Whole word (or phrase) match; a trailing * lets the word run on. Compiled once, here, from the lists above.
export const compileTerms = (terms: string[], flags = 'i'): RegExp[] =>
  terms.map((t) => new RegExp(`(?<![\\w&])${escape(t.replace(/\*$/, '')).replace(/ /g, '\\s+')}${t.endsWith('*') ? '\\w*' : ''}(?![\\w&])`, flags));

// How many different terms of the list occur in the text.
export const countTerms = (res: RegExp[], text: string): number => res.filter((re) => re.test(plain(text))).length;

const STRONG = compileTerms(FINANCE_STRONG);
const WEAK = compileTerms(FINANCE_WEAK);
const ACRONYMS = compileTerms(FINANCE_ACRONYMS, '');
const NOISE = compileTerms(NOISE_TERMS);

export type ItemText = { title: string; summary: string };

// Points for one item: finance words up, noise words down. 0 means nothing matched.
export const relevanceScore = ({ title, summary }: ItemText): number => {
  const text = `${title} ${summary}`;
  return STRONG_POINTS * (countTerms(STRONG, text) + countTerms(ACRONYMS, text)) + WEAK_POINTS * countTerms(WEAK, text) - NOISE_PENALTY * countTerms(NOISE, text);
};

// Institutions: kept unless the title is housekeeping. Everything else: kept when the score reaches RELEVANCE_MIN.
export const isRelevant = (item: ItemText, kind: DigestSourceKind): boolean =>
  kind === 'institution' ? !INSTITUTION_DENY.some((re) => re.test(plain(item.title))) : relevanceScore(item) >= RELEVANCE_MIN;
