import { describe, it, expect } from 'vitest';
import type { Author, Publication } from '../../../types/scholar';
import { computeYearInReview, buildCaption, availableReviewYears } from '../compute';
import { renderYearCardSvg, wrapText, CARD_SIZES } from '../card';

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
    pub({ title: 'Old paper', year: YEAR - 2, authors: ['Ada Lovelace', 'Charles Babbage'], citations: 50 }),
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

describe('wrapText', () => {
  it('wraps and truncates with an ellipsis', () => {
    expect(wrapText('one two three four five', 9, 2)).toEqual(['one two', 'three…']);
  });
});
