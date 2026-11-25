// Proves the digest relevance filter and the category rules: obvious finance headlines stay, obvious noise goes, official institutions are
// only stripped of housekeeping, every kept card gets exactly one category, and the per-source cap and status counts work after filtering.
// Real fixtures are the saved feeds in tests/fixtures; the headline lists below are hand-written (a few are copied from live BBC / CNBC feeds).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDigest, MAX_PER_SOURCE } from '../functions/_lib/digest';
import { CATEGORIES, categorize, CATEGORY_TERMS, SOURCE_HINT } from '../functions/_lib/categories';
import { feedProvider, parseFeed } from '../functions/_lib/providers/rss';
import { FINANCE_STRONG, INSTITUTION_DENY, isRelevant, NOISE_TERMS, RELEVANCE_MIN, relevanceScore } from '../functions/_lib/relevance';
import bbcRaw from './fixtures/bbc-business.xml?raw';
import bisRaw from './fixtures/bis-pressrels-rdf.xml?raw';
import boeRaw from './fixtures/boe-news.xml?raw';
import cnbcRaw from './fixtures/cnbc-finance.xml?raw';
import ecbRaw from './fixtures/ecb-press.xml?raw';
import fedRaw from './fixtures/fed-press-all.xml?raw';
import ecoscopeRaw from './fixtures/oecd-ecoscope-feed.xml?raw';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const t = (title: string, summary = '') => ({ title, summary });

const RELEVANT = [
  'US stocks fall further as fears over AI intensify',
  'Fed officials expect more rate hikes, worry about AI impact on inflation, minutes show',
  'Oil prices jump as OPEC cuts output',
  'Bitcoin tops $120,000 as ETF inflows surge',
  'Euro-area GDP growth slows, unemployment steady',
  'Apple beats earnings estimates and raises guidance',
  'Bond yields climb as the ECB signals fewer rate cuts',
  'US announces new tariffs on host of countries including China',
  'Nvidia value climbs by almost $1tn and tech stocks rally after Jensen Huang returns',
  'Berkshire Hathaway raised its stake in Delta in the third quarter',
];
const IRRELEVANT = [
  'Manchester United win again in the Premier League',
  'Celebrity couple announce wedding date',
  'Ten recipes for a cosy autumn dinner',
  'BBC secret filming shows dog breeder selling sick puppies for £2k each',
  'World Cup drove profits surge, says Marston\'s',
  'How a sex scandal at Nvidia is putting pressure on the White House',
  'Weather warning issued as heatwave hits the south',
  'Trump praises ‘great relationship’ with Putin after meeting, as Ukraine war takes center stage',
  'Why tiny cars are taking off across Europe',
  'Royal family shares new photo ahead of the holidays',
];

describe('relevance (news sources)', () => {
  it('keeps obvious finance headlines', () => {
    for (const title of RELEVANT) expect(isRelevant(t(title), 'news'), title).toBe(true);
  });
  it('drops obvious off-topic headlines', () => {
    for (const title of IRRELEVANT) expect(isRelevant(t(title), 'news'), title).toBe(false);
  });
  it('scores from the summary too, and noise cancels a single finance word', () => {
    expect(relevanceScore(t('Weekend reads'))).toBe(0);
    expect(isRelevant(t('Weekend reads', 'Shares in the retailer fell after weak sales and a profit warning'), 'news')).toBe(true);
    expect(relevanceScore(t('Football club shares jump'))).toBeLessThan(RELEVANCE_MIN);
  });
  it('matches whole words and respects capitals for acronyms', () => {
    expect(relevanceScore(t('Cats fed up with winter'))).toBe(0); // "fed" is not "Fed"
    expect(relevanceScore(t('Fed holds steady'))).toBeGreaterThanOrEqual(RELEVANCE_MIN);
    expect(relevanceScore(t('A stockpile of marketing material'))).toBe(0); // not "stock", not "market"
  });
  it('exposes plain, non-empty lexicons for tuning', () => {
    for (const list of [FINANCE_STRONG, NOISE_TERMS]) expect(list.length).toBeGreaterThan(20);
    expect(RELEVANCE_MIN).toBeGreaterThan(0);
  });
  it('keeps every real BBC and CNBC fixture item (all finance)', () => {
    for (const i of [...parseFeed(bbcRaw), ...parseFeed(cnbcRaw)]) expect(isRelevant(i, 'news'), i.title).toBe(true);
  });
});

describe('relevance (official institutions)', () => {
  it('keeps policy, markets, statistics, regulation and speeches, even with no finance word in the title', () => {
    for (const title of [
      'Federal Reserve issues FOMC statement',
      'Minutes of the Federal Open Market Committee, October 27-28, 2026',
      'Minutes of the Board\'s discount rate meetings on October 19 and October 28, 2026',
      'Bank rate increased to 4% - November 2026 Monetary Policy Summary and Minutes',
      'Christine Lagarde: Acting in time',
      'Isabel Schnabel: Made in Europe',
      'SEC Charges Indianapolis-Based Backward Hat Capital With Offering Fraud',
      'Addressing Switzerland’s housing challenges',
      'Federal Reserve Board announces approval of application by Isabella Bank Corporation',
    ]) expect(isRelevant(t(title), 'institution'), title).toBe(true);
  });
  it('drops housekeeping: appointments, passing, jobs, procurement, events, culture, technical minutes', () => {
    for (const title of [
      'Daniel E. Pinto appointed to the Bank of England’s Financial Policy Committee',
      'Statement on the passing of a former Governor',
      'Federal Reserve Board announces a job opening for a senior economist',
      'Invitation to tender: procurement of cleaning services',
      'SEC to Host Virtual National Compliance Outreach Seminar',
      'Bank of England museum exhibition opens',
      'The library reopens to the public',
      'Federal Reserve announces College Fed Challenge winners',
      'Minutes of the London FXJSC Main Committee Meeting – 24 June 2026',
      'Summary of the RTGS CHAPS Industry Forum - 13 October 2026',
      'Bank of England announces the four animals that will feature on our next series of banknotes',
    ]) expect(isRelevant(t(title), 'institution'), title).toBe(false);
  });
  it('a weak or lone common word never drops an institution item', () => {
    expect(isRelevant(t('Remarks on the euro area economy'), 'institution')).toBe(true);
    for (const re of INSTITUTION_DENY) expect(re.test('inflation outlook and rates')).toBe(false);
  });
  it('on the real fixtures drops exactly the housekeeping items', () => {
    const dropped = (raw: string) => parseFeed(raw).filter((i) => !isRelevant(i, 'institution')).map((i) => i.title);
    expect(dropped(fedRaw)).toEqual(['Federal Reserve announces College Fed Challenge winners']);
    expect(dropped(boeRaw)).toEqual(['Daniel E. Pinto appointed to the Bank of England’s Financial Policy Committee']);
    expect(dropped(bisRaw)).toEqual(['Appointments to BIS global payments standard-setting body and Consultative Council for the Americas']);
    expect(dropped(ecbRaw)).toEqual([]);
    expect(dropped(ecoscopeRaw)).toEqual([]);
  });
});

describe('categories', () => {
  it('has the fixed list in order, a word list for each, and a hint for each default source', () => {
    expect(CATEGORIES).toEqual(['Markets', 'Economy', 'Central banks', 'Companies', 'Regulation']);
    for (const c of CATEGORIES) expect(CATEGORY_TERMS[c].length).toBeGreaterThan(5);
    for (const id of ['fed', 'ecb', 'boe', 'bis', 'sec', 'oecd', 'bbc', 'cnbc']) expect(CATEGORIES).toContain(SOURCE_HINT[id]);
  });
  it('picks the category with the most matching words', () => {
    const cases: [string, string, string][] = [
      ['US stocks fall further as fears over AI intensify', 'bbc', 'Markets'],
      ['Bitcoin tops $120,000 as ETF inflows surge', 'cnbc', 'Markets'],
      ['Euro-area GDP growth slows, unemployment steady', 'bbc', 'Economy'],
      ['US announces new tariffs on host of countries including China', 'bbc', 'Economy'],
      ['Fed officials expect more rate hikes, worry about AI impact on inflation, minutes show', 'cnbc', 'Central banks'],
      ['Apple beats earnings estimates and raises guidance', 'cnbc', 'Companies'],
      ['Nvidia to buy chip startup in $5bn takeover', 'bbc', 'Companies'],
      ['SEC Charges Indianapolis-Based Backward Hat Capital With Offering Fraud', 'sec', 'Regulation'],
    ];
    for (const [title, id, want] of cases) expect(categorize(t(title), id), title).toBe(want);
  });
  it('breaks ties with the source hint, and defaults unknown sources to Markets', () => {
    expect(categorize(t('Isabel Schnabel: Made in Europe'), 'ecb')).toBe('Central banks');
    expect(categorize(t('Strengthening the capacity of public administration'), 'oecd')).toBe('Economy');
    expect(categorize(t('SEC announces a new handbook'), 'sec')).toBe('Regulation');
    expect(categorize(t('Nothing to match here'), 'grok')).toBe('Markets');
    expect(categorize(t('Nothing to match here'), 'brand-new-feed')).toBe('Markets');
  });
  it('a word in the title outweighs one in the summary', () => {
    expect(categorize(t('Interest rate decision due', 'Shares moved little'), 'bbc')).toBe('Central banks');
  });
  it('gives every real fixture item one category from the list', () => {
    const feeds: [string, string][] = [['fed', fedRaw], ['ecb', ecbRaw], ['boe', boeRaw], ['bis', bisRaw], ['oecd', ecoscopeRaw], ['bbc', bbcRaw], ['cnbc', cnbcRaw]];
    for (const [id, raw] of feeds) for (const i of parseFeed(raw)) expect(CATEGORIES).toContain(categorize(i, id));
    expect(categorize(parseFeed(bisRaw)[0]!, 'bis')).toBe('Regulation'); // Basel Committee: supervision
    expect(categorize(parseFeed(ecbRaw)[1]!, 'ecb')).toBe('Central banks'); // a speech on monetary policy
    expect(categorize(parseFeed(ecoscopeRaw)[0]!, 'oecd')).toBe('Economy');
  });
});

const rss = (items: string[]) => `<?xml version="1.0"?><rss version="2.0"><channel><title>c</title>${items.join('')}</channel></rss>`;
const item = (title: string, n: number) => `<item><title>${title}</title><link>https://example.com/${n}</link><pubDate>${new Date(Date.UTC(2026, 10, 25, 0, n)).toUTCString()}</pubDate></item>`;
const serve = (id: string) => feedProvider(id, id.toUpperCase(), 'https://feed.test/' + id, 'news');

describe('digest after filtering', () => {
  it('reads 25 items, filters, keeps at most 8 newest, newest first overall, with a category on each card', async () => {
    const good = Array.from({ length: 14 }, (_, i) => item(`Stocks and bond yields move, story ${i}`, i));
    const bad = Array.from({ length: 11 }, (_, i) => item(`Football club signs a new striker ${i}`, 20 + i)); // newer than the good ones
    vi.stubGlobal('fetch', async () => new Response(rss([...good, ...bad])));
    const p = serve('bbc');
    const raw = await p.fetchCards();
    expect(raw).toHaveLength(14); // 25 read, 11 filtered
    const d = await buildDigest([p]);
    expect(MAX_PER_SOURCE).toBe(8);
    expect(d.cards).toHaveLength(8);
    expect(d.cards.map((c) => c.url.split('/').pop())).toEqual(['13', '12', '11', '10', '9', '8', '7', '6']);
    expect(d.cards.every((c) => CATEGORIES.includes(c.category))).toBe(true);
    expect(d.sources).toEqual([{ id: 'bbc', name: 'BBC', kind: 'news', status: 'ok', count: 8 }]);
  });
  it('a source whose items were all filtered is ok with count 0, and that is not a total failure', async () => {
    vi.stubGlobal('fetch', async () => new Response(rss([item('Football club signs a new striker', 1), item('Celebrity wedding photos', 2)])));
    const d = await buildDigest([serve('cnbc')]);
    expect(d.cards).toEqual([]);
    expect(d.sources).toEqual([{ id: 'cnbc', name: 'CNBC', kind: 'news', status: 'ok', count: 0 }]);
  });
  it('does not filter a feed with filter off (an X bridge), but still categorises', async () => {
    const { fetchFeedCards } = await import('../functions/_lib/providers/rss');
    vi.stubGlobal('fetch', async () => new Response(rss([item('Football club signs a new striker', 1)])));
    const cards = await fetchFeedCards('https://feed.test/x', 'x', 'X', 'news', false);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.category).toBe('Markets');
  });
});
