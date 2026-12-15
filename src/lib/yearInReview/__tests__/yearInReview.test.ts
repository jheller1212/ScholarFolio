import { describe, it, expect } from 'vitest';
import type { Author, Publication } from '../../../types/scholar';
import { computeYearInReview, buildCaption, availableReviewYears, academicAgeOf, findEvergreenPaper, findLoyalCoAuthor, EVERGREEN_MIN_AGE } from '../compute';
import { academicAgeLine, evergreenLine, slideCopy } from '../storyCopy';
import { buildAllStorySlides } from '../slides';
import { renderYearCardSvg, wrapText, fitHighlight, CARD_SIZES } from '../card';

const YEAR = new Date().getFullYear();

function pub(p: Partial<Publication>): Publication {
  return { title: 'T', authors: ['A Author'], venue: 'V', year: YEAR, citations: 0, url: '', ...p };
}

function author(pubs: Publication[], graph: Record<string, number> = {}): Author {
  return {
    name: 'Ada Lovelace',
    affiliation: 'Analytical Engine Institute',
    topics: [],
    hIndex: 7,
    totalCitations: 1234,
    publications: pubs,
    metrics: { citationsPerYear: graph } as Author['metrics'],
  };
}

describe('computeYearInReview', () => {
  const pubs = [
    pub({ title: 'Old paper', year: YEAR - 2, authors: ['Ada Lovelace', 'Charles Babbage'], venue: 'Journal of Engines 12 (3), 45-67, ' + (YEAR - 2), citations: 50 }),
    pub({ title: 'New paper one', year: YEAR, authors: ['Ada Lovelace', 'Charles Babbage', 'Mary Somerville'], venue: 'Journal of Engines', citations: 3 }),
    pub({ title: 'New paper two', year: YEAR, authors: ['Ada Lovelace', 'Luigi Menabrea'], venue: 'Journal of Engines 37 (3), 101952, ' + YEAR, citations: 9 }),
  ];
  const r = computeYearInReview(author(pubs, { [String(YEAR - 1)]: 100, [String(YEAR)]: 150 }), YEAR);

  it('counts this year\'s publications and finds the top venue', () => {
    expect(r.publicationsThisYear).toBe(2);
    expect(r.topVenue).toBe('Journal of Engines');
  });
  it('reads citations from the graph and computes growth', () => {
    expect(r.citationsThisYear).toBe(150);
    expect(r.citationsLastYear).toBe(100);
    expect(r.citationGrowthPct).toBe(50);
  });
  it('identifies first-time co-authors (owner excluded)', () => {
    expect(r.newCoAuthors.sort()).toEqual(['Luigi Menabrea', 'Mary Somerville']);
    expect(r.coAuthorsThisYear).toBe(3);
  });
  it('picks the most cited paper of the year', () => {
    expect(r.mostCitedThisYear?.title).toBe('New paper two');
  });
  it('marks the current year as partial and builds honest highlights', () => {
    expect(r.partial).toBe(true);
    expect(r.highlights[0]).toContain('2 new publications');
    expect(r.highlights.join(' ')).toContain('so far');
    expect(r.highlights.join(' ')).toContain('up 50%');
  });
  it('never guesses citations when the profile has no graph', () => {
    const noGraph = computeYearInReview(author(pubs), YEAR);
    expect(noGraph.citationsThisYear).toBeNull();
    expect(noGraph.citationGrowthPct).toBeNull();
    expect(noGraph.citationSeries).toEqual([]);
  });
  it('handles a year with nothing in it without nonsense', () => {
    const empty = computeYearInReview(author(pubs, { [String(YEAR)]: 0 }), YEAR - 5);
    expect(empty.publicationsThisYear).toBe(0);
    expect(empty.mostCitedThisYear).toBeNull();
    expect(empty.highlights[0]).toMatch(/No new publications/);
    expect(empty.highlights.join(' ')).not.toMatch(/NaN|undefined/);
  });
});

describe('first-time co-authors', () => {
  const lq = ['M Becker', 'D De Jong', 'R Briker', 'K Mennens', 'J Heller', 'D Mahr', 'D Grewal'];
  const heller = (pubs: Publication[]): Author => ({ ...author(pubs), name: 'Jonas Heller' });
  const r = computeYearInReview(heller([
    pub({ title: 'Using customized, conversational AI agents in leadership and management research: Benefits, practical illustrations, and best practices', year: YEAR, authors: lq, venue: 'The Leadership Quarterly 37 (1), 101920, ' + YEAR, citations: 4 }),
    pub({ title: 'Introducing ResearchChatAI', year: YEAR - 1, authors: lq, venue: 'Open-Source Tool to Build Conversational Ai Agents for Management and …, ' + (YEAR - 1) }),
    pub({ title: 'Earlier journal paper', year: YEAR - 1, authors: ['J Heller', 'D Mahr'], venue: 'Journal of Service Research 28 (4), 614-633, ' + (YEAR - 1) }),
    pub({ title: 'Pension working paper', year: YEAR - 2, authors: ['J Heller', 'M van der Werf'], venue: 'Netspar, Network for Studies on Pensions, Aging and Retirement, ' + (YEAR - 2) }),
    pub({ title: 'Pension paper', year: YEAR, authors: ['J Heller', 'M van der Werf'], venue: 'Journal of Pension Economics 25 (2), 1-20, ' + YEAR }),
  ]), YEAR);

  it('ignores earlier preprints and working papers when deciding who is new', () => {
    expect(r.newCoAuthors).toEqual(expect.arrayContaining(['K Mennens', 'D Grewal', 'M Becker', 'D De Jong', 'R Briker', 'M van der Werf']));
    expect(r.newCoAuthors).not.toContain('D Mahr');
  });

  it('treats a distinctive surname seen before as the same collaborator, but not a common one', () => {
    const b = computeYearInReview(heller([
      pub({ year: YEAR - 1, authors: ['J Heller', 'EC Brüggen', 'X Wang', 'P Smith'], venue: 'Journal of Service Research 28 (4), 614-633, ' + (YEAR - 1) }),
      pub({ year: YEAR, authors: ['SG Bos', 'L Brüggen', 'Y Wang', 'Q Smith', 'J Heller'], venue: 'Journal of Marketing 90 (1), 1-20, ' + YEAR }),
    ]), YEAR);
    expect(b.newCoAuthors.sort()).toEqual(['Q Smith', 'SG Bos', 'Y Wang']);
  });

  it('lists every co-author this year once, owner excluded, with shared paper counts', () => {
    expect(r.coAuthorsThisYear).toBe(7);
    expect(r.coAuthors.map(c => c.name)).not.toContain('J Heller');
    expect(r.coAuthors.find(c => c.name === 'D Mahr')).toMatchObject({ papers: 1, firstTime: false });
    expect(r.coAuthorPapers).toHaveLength(2);
  });

  it('drops truncation markers and Unknown, and merges spelling variants', () => {
    const v = computeYearInReview(author([
      pub({ year: YEAR, authors: ['Ada Lovelace', 'Mary Somerville', '...', 'Unknown'] }),
      pub({ year: YEAR, authors: ['A Lovelace', 'M. Somerville', 'Charles Babbage'] }),
    ]), YEAR);
    expect(v.coAuthors.map(c => [c.name, c.papers])).toEqual([['Mary Somerville', 2], ['Charles Babbage', 1]]);
    expect(v.coAuthorPapers).toEqual([[0], [0, 1]]);
  });

  it('names a few co-authors and the count in the card highlights', () => {
    const line = r.highlights.find(h => h.includes('co-authors'));
    expect(line).toMatch(/^7 co-authors in \d{4}, including .+ and .+ \(6 for the first time\)$/);
  });

  it('keeps the full most-cited title in the highlights', () => {
    expect(r.highlights.join(' ')).toContain('Benefits, practical illustrations, and best practices');
  });
});

describe('buildCaption', () => {
  const r = computeYearInReview(author([
    pub({ title: 'A very long title that goes on and on about computational engines and their applications', year: YEAR, citations: 12 }),
  ], { [String(YEAR)]: 40 }), YEAR);
  it('stays under 280 characters for X', () => {
    const text = buildCaption(r, { profileUrl: 'https://scholarfolio.org/ada-lovelace', platform: 'x' });
    expect(text.length).toBeLessThanOrEqual(280);
    expect(text).toContain('scholarfolio.org/ada-lovelace');
  });
  it('mentions the most cited paper on LinkedIn', () => {
    const text = buildCaption(r, { profileUrl: 'https://scholarfolio.org/ada-lovelace', platform: 'linkedin' });
    expect(text).toContain('Most cited this year');
    expect(text).toContain('#YearInReview');
  });
});

describe('availableReviewYears', () => {
  it('lists recent years with activity, newest first, defaulting to the current year', () => {
    expect(availableReviewYears(author([pub({ year: YEAR - 1 })], { [String(YEAR)]: 2 }))).toEqual([YEAR, YEAR - 1]);
    expect(availableReviewYears(author([]))).toEqual([YEAR]);
  });
});

describe('renderYearCardSvg', () => {
  const base = author([pub({ title: 'Paper', year: YEAR, citations: 5 })], { [String(YEAR)]: 20, [String(YEAR - 1)]: 10 });
  const r = computeYearInReview({ ...base, name: 'Ada <with> "quotes" & Lovelace' }, YEAR);
  it.each(['square', 'landscape', 'story'] as const)('renders a %s card with escaped text and the right size', (format) => {
    const svg = renderYearCardSvg(r, { format, sourceLabel: 'Data: Google Scholar', urlLabel: 'scholarfolio.org/ada' });
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain(`width="${CARD_SIZES[format].width}"`);
    expect(svg).toContain('&lt;with&gt;');
    expect(svg).toContain('&quot;quotes&quot;');
    expect(svg).toContain(`${YEAR} in review`);
    expect(svg).not.toContain('<with>');
    expect(svg).toContain('Citations per year');
  });
  it('embeds font css when given', () => {
    const svg = renderYearCardSvg(r, { format: 'square', sourceLabel: 's', urlLabel: 'u', fontCss: '@font-face{font-family:X}' });
    expect(svg).toContain('<style>@font-face{font-family:X}</style>');
  });
});

describe('card highlights with a long title', () => {
  const title = 'Using customized, conversational AI agents in leadership and management research: Benefits, practical illustrations, and best practices';
  it('fits the whole title by stepping the font down instead of cutting it', () => {
    const line = `Most cited ${YEAR} paper: "${title}" (12 citations)`;
    const fit = fitHighlight(line, 860, 26, 400);
    expect(fit).not.toBeNull();
    expect(fit?.lines.join(' ')).toBe(line);
    expect(fit?.lines.join(' ')).not.toContain('…');
    expect(fit?.size).toBeLessThan(26);
    const long = `Most cited ${YEAR} paper: "${'Word '.repeat(50).trim()}" (3 citations)`;
    expect(fitHighlight(long, 860, 26, 400)?.lines.join(' ')).toBe(long);
  });
  it.each(['square', 'landscape', 'story'] as const)('shows the title unclipped on the %s story-theme card', format => {
    const r = computeYearInReview(author([pub({ title, year: YEAR, citations: 12, authors: ['Ada Lovelace', 'Mary Somerville'] })], { [String(YEAR)]: 20 }), YEAR);
    const svg = renderYearCardSvg(r, { format, sourceLabel: 's', urlLabel: 'u' });
    if (format === 'story') {
      const text = [...svg.matchAll(/>([^<]*)<\/text>/g)].map(m => m[1]).join(' ');
      expect(text).toContain('best practices');
    }
    expect(svg).not.toMatch(/conversational AI agents[^<]*…/);
  });
});

describe('wrapText', () => {
  it('wraps and truncates with an ellipsis', () => {
    expect(wrapText('one two three four five', 9, 2)).toEqual(['one two', 'three…']);
  });
});

describe('caption layout', () => {
  const r = computeYearInReview(author([
    pub({ title: 'Paper one', year: YEAR, authors: ['Ada Lovelace', 'Charles Babbage'], citations: 4 }),
    pub({ title: 'Paper two', year: YEAR, authors: ['Ada Lovelace', 'Mary Somerville'], citations: 9 }),
  ], { [String(YEAR)]: 40 }), YEAR);

  it('puts each fact on its own line with blank lines between blocks on LinkedIn', () => {
    const text = buildCaption(r, { profileUrl: 'https://scholarfolio.org/ada', platform: 'linkedin', tone: 'grateful' });
    expect(text).toMatch(new RegExp(`^My ${YEAR} in research:\\n\\n`));
    expect(text).toContain('▪️ 2 new papers\n▪️ 40 citations');
    expect(text).toContain('\n\nSee mine and make yours (free, no account): https://scholarfolio.org/ada\n\n#YearInReview #AcademicLife');
  });

  it('keeps X and Bluesky within their limits, still with line breaks', () => {
    for (const platform of ['x', 'bluesky'] as const) {
      const text = buildCaption(r, { profileUrl: 'https://scholarfolio.org/ada?review=2026&utm_source=x&utm_medium=social&utm_campaign=yir2026&ref=yir', platform, tone: 'milestone' });
      expect(text.length).toBeLessThanOrEqual(platform === 'x' ? 280 : 300);
      expect(text).toContain('\n\n');
    }
  });
});

describe('academic age, evergreen paper and most loyal co-author', () => {
  it('counts whole years since the first paper, null when there is no story', () => {
    expect(academicAgeOf(2014, 2026)).toBe(12);
    expect(academicAgeOf(2025, 2026)).toBe(1);
    expect(academicAgeOf(2026, 2026)).toBeNull();
    expect(academicAgeOf(2027, 2026)).toBeNull();
    expect(academicAgeOf(null, 2026)).toBeNull();
    const r = computeYearInReview(author([pub({ year: YEAR - 9 }), pub({ year: YEAR })]), YEAR);
    expect(r.academicAge).toBe(9);
    expect(computeYearInReview(author([]), YEAR).academicAge).toBeNull();
  });

  it('gives every academic age a line, without emojis or AI phrasing', () => {
    for (const y of [1, 3, 8, 15, 19, 25, 40]) {
      expect(academicAgeLine(y)).toMatch(/^Your work/);
      expect(academicAgeLine(y)).not.toMatch(/delve|journey|testament|[\u{1F300}-\u{1FAFF}]/iu);
    }
    expect(academicAgeLine(19)).toContain('vote');
    expect(evergreenLine(25)).toContain('Older than');
    expect(evergreenLine(6)).toContain('dataset');
  });

  it('finds the most cited paper old enough to count, older wins a tie', () => {
    const pubs = [
      pub({ title: 'Older uncited', year: YEAR - 20, citations: 0 }),
      pub({ title: 'Old small', year: YEAR - 12, citations: 4 }),
      pub({ title: 'Old big', year: YEAR - 12, citations: 90 }),
      pub({ title: 'Newer huge', year: YEAR - 6, citations: 900 }),
      pub({ title: 'Too young', year: YEAR - 1, citations: 50 }),
    ];
    expect(findEvergreenPaper(pubs, YEAR)?.title).toBe('Newer huge');
    expect(computeYearInReview(author(pubs), YEAR).evergreenPaper?.title).toBe('Newer huge');
    expect(findEvergreenPaper([pub({ title: 'A', year: YEAR - 9, citations: 40 }), pub({ title: 'B', year: YEAR - 14, citations: 40 })], YEAR)?.title).toBe('B');
  });

  it('has no evergreen paper when nothing old enough is cited', () => {
    expect(findEvergreenPaper([], YEAR)).toBeNull();
    expect(findEvergreenPaper([pub({ year: YEAR - EVERGREEN_MIN_AGE + 1, citations: 10 })], YEAR)).toBeNull();
    expect(findEvergreenPaper([pub({ year: YEAR - 10, citations: 0 })], YEAR)).toBeNull();
    expect(findEvergreenPaper([pub({ year: 0, citations: 10 })], YEAR)).toBeNull();
    expect(findEvergreenPaper([pub({ year: YEAR - EVERGREEN_MIN_AGE, citations: 1 })], YEAR)?.citations).toBe(1);
  });

  it('finds the co-author on the most papers, merging spelling variants, owner excluded', () => {
    const pubs = [
      pub({ year: YEAR - 8, authors: ['Ada Lovelace', 'Charles Babbage'] }),
      pub({ year: YEAR - 5, authors: ['A Lovelace', 'C Babbage', 'Mary Somerville'] }),
      pub({ year: YEAR - 1, authors: ['Ada Lovelace', 'Charles Babbage', 'Charles Babbage'] }),
      pub({ year: YEAR, authors: ['Ada Lovelace', 'Mary Somerville'] }),
      pub({ year: YEAR + 1, authors: ['Ada Lovelace', 'Mary Somerville'] }),
    ];
    expect(findLoyalCoAuthor(pubs, 'Ada Lovelace', YEAR)).toEqual({ name: 'Charles Babbage', papers: 3, since: YEAR - 8 });
    expect(computeYearInReview(author(pubs), YEAR).loyalCoAuthor?.name).toBe('Charles Babbage');
  });

  it('has no loyal co-author for solo work, a single shared paper or an empty profile', () => {
    expect(findLoyalCoAuthor([], 'Ada Lovelace', YEAR)).toBeNull();
    expect(findLoyalCoAuthor([pub({ authors: ['Ada Lovelace'] })], 'Ada Lovelace', YEAR)).toBeNull();
    expect(findLoyalCoAuthor([pub({ authors: ['Ada Lovelace', 'Charles Babbage'] })], 'Ada Lovelace', YEAR)).toBeNull();
    expect(findLoyalCoAuthor([pub({ authors: ['Ada Lovelace', '...', 'Unknown'] }), pub({ authors: ['Ada Lovelace', '...'] })], 'Ada Lovelace', YEAR)).toBeNull();
  });

  it('breaks loyal co-author ties alphabetically', () => {
    const pubs = [
      pub({ authors: ['Ada Lovelace', 'Mary Somerville', 'Charles Babbage'] }),
      pub({ authors: ['Ada Lovelace', 'Charles Babbage', 'Mary Somerville'] }),
    ];
    expect(findLoyalCoAuthor(pubs, 'Ada Lovelace', YEAR)?.name).toBe('Charles Babbage');
  });

  it('turns the new fields into slides with data-driven copy', () => {
    const pubs = [
      pub({ title: 'Notes on the engine', year: YEAR - 22, citations: 77, venue: 'Taylor\'s Memoirs', authors: ['Ada Lovelace', 'Charles Babbage'] }),
      pub({ year: YEAR, authors: ['Ada Lovelace', 'Charles Babbage'] }),
    ];
    const slides = buildAllStorySlides(computeYearInReview(author(pubs), YEAR));
    const get = (id: string) => slides.find(s => s.id === id);
    const age = get('academicAge');
    const ever = get('evergreen');
    const loyal = get('loyal');
    if (!age || age.id !== 'academicAge' || !ever || ever.id !== 'evergreen' || !loyal || loyal.id !== 'loyal') throw new Error('missing slide');
    expect(slideCopy(age)).toMatchObject({ pre: 'Your research turns', value: 22, post: `years old in ${YEAR}.`, note: `2 papers since ${YEAR - 22}.` });
    expect(slideCopy(ever)).toMatchObject({ pre: `From ${YEAR - 22}, still cited:`, title: 'Notes on the engine', value: 77, sub: 'Older than some of the people citing it.' });
    expect(slideCopy(loyal)).toMatchObject({ pre: 'You and Charles Babbage:', value: 2, post: 'papers together.', sub: `Since ${YEAR - 22}. Through every revise-and-resubmit.` });
  });
});
