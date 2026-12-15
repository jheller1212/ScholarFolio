import { describe, it, expect } from 'vitest';
import {
  BOOK_PAIR_TEMPLATE,
  BOOK_TEMPLATES,
  buildQuiz,
  careerSeries,
  coAuthorCards,
  countVenues,
  MAX_CAREER_YEARS,
  publicationStreak,
  researcherArchetype,
  seededShuffle,
  stableHash,
  titleKeywords,
  topVenues,
  trophyCase,
  yearAsBook,
} from '../insights';
import { computeYearInReview } from '../compute';
import { exampleReview } from '../slides';
import type { Author, Publication } from '../../../types/scholar';

const Y = 2026;
const OWNER = 'Ada Lovelace';

function pub(p: Partial<Publication>): Publication {
  return { title: 'T', authors: [OWNER], venue: 'V', year: Y, citations: 0, url: '', ...p };
}

describe('coAuthorCards', () => {
  it('merges name variants and sums joint papers, citations and the first year together', () => {
    const cards = coAuthorCards([
      pub({ year: 2019, authors: [OWNER, 'M. Okafor'], citations: 40 }),
      pub({ year: 2022, authors: [OWNER, 'Maria Okafor', 'Charles Babbage'], citations: 10 }),
      pub({ year: Y, authors: [OWNER, 'Charles Babbage'], citations: 3 }),
      pub({ year: Y + 1, authors: [OWNER, 'Charles Babbage'], citations: 99 }),
    ], OWNER, Y);
    expect(cards).toEqual([
      { name: 'Maria Okafor', papers: 2, citations: 50, since: 2019 },
      { name: 'Charles Babbage', papers: 2, citations: 13, since: 2022 },
    ]);
  });

  it('breaks ties by joint citations, then name, and never lists the owner', () => {
    const cards = coAuthorCards([
      pub({ authors: [OWNER, 'Zed Zulu'], citations: 5 }),
      pub({ authors: ['A. Lovelace', 'Bea Bravo'], citations: 5 }),
      pub({ authors: [OWNER, 'Cy Charlie'], citations: 9 }),
    ], OWNER, Y);
    expect(cards.map(c => c.name)).toEqual(['Cy Charlie', 'Bea Bravo', 'Zed Zulu']);
  });

  it('is empty without co-authors and keeps an unknown first year as null', () => {
    expect(coAuthorCards([], OWNER, Y)).toEqual([]);
    expect(coAuthorCards([pub({ authors: [OWNER, '...'] })], OWNER, Y)).toEqual([]);
    expect(coAuthorCards([pub({ year: 0, authors: [OWNER, 'Bea Bravo'] })], OWNER, Y)[0].since).toBeNull();
  });
});

describe('researcherArchetype', () => {
  const venues = (n: number) => Array.from({ length: n }, (_, i) => `Journal ${String.fromCharCode(65 + i)}`);

  it('returns null without papers and the Craftsperson when nothing else stands out', () => {
    expect(researcherArchetype([], OWNER, Y)).toBeNull();
    expect(researcherArchetype([pub({ year: Y + 1 })], OWNER, Y)).toBeNull();
    expect(researcherArchetype([pub({ authors: [OWNER, 'Bea Bravo'] })], OWNER, Y)).toEqual({ id: 'craftsperson', n: 1, of: 0 });
  });

  it('Team Player: many distinct co-authors', () => {
    const pubs = venues(5).map((v, i) => pub({ venue: v, authors: [OWNER, ...[0, 1, 2, 3].map(j => `Person ${String.fromCharCode(65 + i)}${String.fromCharCode(65 + j)}`)] }));
    expect(researcherArchetype(pubs, OWNER, Y)).toEqual({ id: 'team-player', n: 20, of: 5 });
  });

  it('Lone Scholar: many solo papers', () => {
    const pubs = venues(5).map((v, i) => pub({ venue: v, authors: i < 3 ? [OWNER] : [OWNER, 'Bea Bravo'] }));
    expect(researcherArchetype(pubs, OWNER, Y)).toEqual({ id: 'lone-scholar', n: 3, of: 5 });
  });

  it('Venue Loyalist: concentrated venues', () => {
    const pubs = ['Journal of Engines', 'Journal of Engines 3 (2), 1-9, 2026', 'Journal of Engines', 'Journal of Engines', 'Other Review'].map(v => pub({ venue: v, authors: [OWNER, 'Bea Bravo'] }));
    expect(researcherArchetype(pubs, OWNER, Y)).toEqual({ id: 'venue-loyalist', n: 4, of: 5, venue: 'Journal of Engines' });
  });

  it('Explorer: many distinct venues', () => {
    const pubs = venues(10).map(v => pub({ venue: v, authors: [OWNER, 'Bea Bravo'] }));
    expect(researcherArchetype(pubs, OWNER, Y)).toEqual({ id: 'explorer', n: 10, of: 10 });
  });

  it('Slow Burner: older papers hold most citations and the yearly count is at its high', () => {
    const pubs = [
      pub({ year: 2010, venue: 'A', citations: 100, authors: [OWNER, 'Bea Bravo'] }),
      pub({ year: 2012, venue: 'B', citations: 50, authors: [OWNER, 'Bea Bravo'] }),
      pub({ year: Y, venue: 'C', citations: 5, authors: [OWNER, 'Bea Bravo'] }),
    ];
    expect(researcherArchetype(pubs, OWNER, Y, { [Y - 3]: 10, [Y - 1]: 30, [Y]: 40 })).toEqual({ id: 'slow-burner', n: 97, of: 0 });
    // A falling yearly count is not a slow burn.
    expect(researcherArchetype(pubs, OWNER, Y, { [Y - 3]: 90, [Y - 1]: 30, [Y]: 40 })?.id).toBe('craftsperson');
  });

  it('Sprinter: recent papers took off fast', () => {
    const pubs = [
      pub({ year: Y - 10, venue: 'A', citations: 10, authors: [OWNER, 'Bea Bravo'] }),
      pub({ year: Y - 2, venue: 'B', citations: 20, authors: [OWNER, 'Bea Bravo'] }),
      pub({ year: Y - 1, venue: 'C', citations: 20, authors: [OWNER, 'Bea Bravo'] }),
      pub({ year: Y, venue: 'D', citations: 10, authors: [OWNER, 'Bea Bravo'] }),
    ];
    expect(researcherArchetype(pubs, OWNER, Y)).toEqual({ id: 'sprinter', n: 83, of: 3 });
  });

  it('Steady Hand: consistent output', () => {
    const pubs = venues(6).map((v, i) => pub({ year: Y - 5 + i, venue: v, authors: [OWNER, 'Bea Bravo'] }));
    expect(researcherArchetype(pubs, OWNER, Y)).toEqual({ id: 'steady-hand', n: 6, of: 6, since: Y - 5 });
  });

  it('picks the type furthest past its threshold', () => {
    const pubs = venues(6).map((v, i) => pub({ year: Y - 5 + i, venue: v, authors: [OWNER] }));
    expect(researcherArchetype(pubs, OWNER, Y)?.id).toBe('lone-scholar');
  });
});

describe('publicationStreak', () => {
  it('counts consecutive years ending at the review year', () => {
    const pubs = [Y, Y, Y - 1, Y - 2, Y - 4].map(year => pub({ year }));
    expect(publicationStreak(pubs, Y)).toBe(3);
    expect(publicationStreak(pubs, Y - 1)).toBe(2);
    expect(publicationStreak(pubs, Y - 3)).toBe(0);
    expect(publicationStreak([], Y)).toBe(0);
  });
});

describe('trophyCase', () => {
  const base = { pubs: [] as Publication[], year: Y, totalCitations: 0, graph: {} as Record<string, number>, firsts: [] as never[], partial: true };

  it('spots a citation milestone crossed this year from the graph', () => {
    expect(trophyCase({ ...base, totalCitations: 1100, graph: { [Y]: 200 } })).toEqual([{ kind: 'citations', threshold: 1000, thisYear: true }]);
    // A past review year: later citations are taken off first.
    expect(trophyCase({ ...base, year: Y - 1, totalCitations: 1400, graph: { [Y - 1]: 200, [Y]: 300 } })).toEqual([{ kind: 'citations', threshold: 1000, thisYear: true }]);
  });

  it('falls back to the career milestone, last, when it was not crossed this year', () => {
    expect(trophyCase({ ...base, totalCitations: 1284, graph: { [Y]: 196 } })).toEqual([{ kind: 'citations', threshold: 1000, thisYear: false }]);
    expect(trophyCase({ ...base, totalCitations: 1234 })).toEqual([{ kind: 'citations', threshold: 1000, thisYear: false }]);
    expect(trophyCase({ ...base, totalCitations: 1234, partial: false })).toEqual([]);
    expect(trophyCase({ ...base, totalCitations: 50 })).toEqual([]);
  });

  it('adds paper-count milestones, ranked journals, extra firsts and a well-cited paper, four at most', () => {
    const pubs = [
      ...Array.from({ length: 9 }, (_, i) => pub({ year: 2015 + i, title: `Old ${i}`, citations: i === 0 ? 312 : 1 })),
      pub({ title: 'New one', venue: 'Journal of Marketing Research 60 (2), 1-20, 2026' }),
      pub({ title: 'New two', venue: 'Local Bulletin' }),
    ];
    const t = trophyCase({ ...base, pubs, totalCitations: 1100, graph: { [Y]: 200 }, firsts: ['first-paper', 'first-citations'] });
    expect(t).toEqual([
      { kind: 'citations', threshold: 1000, thisYear: true },
      { kind: 'papers', threshold: 10 },
      { kind: 'ranked', venue: 'Journal of Marketing Research' },
      { kind: 'first', milestone: 'first-citations' },
    ]);
    expect(trophyCase({ ...base, pubs })).toContainEqual({ kind: 'paper', threshold: 250, title: 'Old 0' });
  });

  it('is empty for an empty profile', () => {
    expect(trophyCase(base)).toEqual([]);
  });
});

describe('topVenues', () => {
  it('uses this year when a venue repeats, merging volume suffixes', () => {
    const pubs = [
      pub({ venue: 'Journal of Consumer Research 50 (1), 1-20, 2026' }),
      pub({ venue: 'Journal of Consumer Research' }),
      pub({ venue: 'Journal of Marketing' }),
    ];
    expect(topVenues(pubs, Y)).toEqual({ scope: 'year', venues: [{ name: 'Journal of Consumer Research', papers: 2 }, { name: 'Journal of Marketing', papers: 1 }] });
  });

  it('falls back to the career list, and to nothing when no venue repeats', () => {
    const pubs = [pub({ venue: 'A Review' }), pub({ venue: 'B Letters' }), pub({ year: 2020, venue: 'A Review' })];
    expect(topVenues(pubs, Y)?.scope).toBe('career');
    expect(topVenues(pubs, Y)?.venues[0]).toEqual({ name: 'A Review', papers: 2 });
    expect(topVenues([pub({ venue: 'A Review' }), pub({ venue: 'B Letters' })], Y)).toBeNull();
    expect(topVenues([], Y)).toBeNull();
    expect(countVenues([pub({ venue: '' })])).toEqual([]);
  });
});

describe('careerSeries', () => {
  it('lists papers and citations per year since the first paper', () => {
    const pubs = [pub({ year: Y - 4 }), pub({ year: Y - 4 }), pub({ year: Y })];
    expect(careerSeries(pubs, { [Y - 1]: 7, [Y]: 9 }, Y)).toEqual([
      { year: Y - 4, papers: 2, citations: 0 },
      { year: Y - 3, papers: 0, citations: 0 },
      { year: Y - 2, papers: 0, citations: 0 },
      { year: Y - 1, papers: 0, citations: 7 },
      { year: Y, papers: 1, citations: 9 },
    ]);
  });

  it('skips careers under three years, caps long ones and can start from the graph', () => {
    expect(careerSeries([pub({ year: Y - 1 })], {}, Y)).toEqual([]);
    expect(careerSeries([], {}, Y)).toEqual([]);
    const long = careerSeries([pub({ year: 1980 })], {}, Y);
    expect(long).toHaveLength(MAX_CAREER_YEARS);
    expect(long[long.length - 1].year).toBe(Y);
    expect(careerSeries([], { [Y - 3]: 4 }, Y)[0]).toEqual({ year: Y - 3, papers: 0, citations: 4 });
  });
});

describe('buildQuiz', () => {
  const pubs = [
    pub({ title: 'Alpha', citations: 3 }),
    pub({ title: 'Bravo', citations: 23 }),
    pub({ title: 'Charlie', citations: 11 }),
    pub({ title: 'Delta', citations: 1 }),
    pub({ title: 'Old', year: Y - 1, citations: 500 }),
  ];

  it('offers the three most cited papers of the year, shuffled deterministically', () => {
    const q = buildQuiz(pubs, Y);
    expect(q).not.toBeNull();
    if (!q) return;
    expect(q.options.map(o => o.title).sort()).toEqual(['Alpha', 'Bravo', 'Charlie']);
    expect(q.options[q.answer].title).toBe('Bravo');
    expect(buildQuiz([...pubs].reverse(), Y)).toEqual(q);
  });

  it('works with two papers and skips ties, uncited years and single papers', () => {
    expect(buildQuiz([pub({ title: 'A', citations: 2 }), pub({ title: 'B', citations: 1 })], Y)?.options).toHaveLength(2);
    expect(buildQuiz([pub({ title: 'A', citations: 2 }), pub({ title: 'B', citations: 2 })], Y)).toBeNull();
    expect(buildQuiz([pub({ title: 'A' }), pub({ title: 'B' })], Y)).toBeNull();
    expect(buildQuiz([pub({ title: 'A', citations: 5 })], Y)).toBeNull();
    expect(buildQuiz([], Y)).toBeNull();
  });

  it('shuffles without losing items', () => {
    const items = [1, 2, 3, 4, 5];
    expect(seededShuffle(items, 'x').sort()).toEqual(items);
    expect(seededShuffle(items, 'x')).toEqual(seededShuffle(items, 'x'));
    expect(stableHash('abc')).toBe(stableHash('abc'));
  });
});

describe('yearAsBook', () => {
  const titles = [
    'Default effects in subscription markets',
    'When nudges travel: a field experiment on default effects across markets',
    'Choice architecture for sustainable diets',
    'Nudging consumers toward greener defaults',
  ];
  const pubs = titles.map(title => pub({ title }));

  it('finds the meaningful keywords, merging plurals and skipping stopwords', () => {
    const words = titleKeywords(titles);
    expect(words[0]).toEqual({ word: 'Default', titles: 3 });
    expect(words[1]).toEqual({ word: 'Markets', titles: 2 });
    expect(words.map(w => w.word.toLowerCase())).not.toContain('effects');
    expect(titleKeywords(['AI in the classroom', 'Trust in AI'])[0].word).toBe('AI');
    expect(titleKeywords(['Nudges and choice', 'A nudge for savings'])[0].word).toBe('Nudge');
  });

  it('fills a template, the same way every time', () => {
    const book = yearAsBook(pubs, Y);
    expect(book).not.toBeNull();
    if (!book) return;
    const options = [...BOOK_TEMPLATES.map(t => t('Default')), BOOK_PAIR_TEMPLATE('Default', 'Markets')];
    expect(options).toContain(book.title);
    expect(book.papers).toBe(4);
    expect(yearAsBook([...pubs].reverse(), Y)).toEqual(book);
    // The landing-page example shows exactly what this fixture computes.
    expect(exampleReview(Y).book).toEqual(book);
  });

  it('skips years with fewer than two titled papers or only filler words', () => {
    expect(yearAsBook([], Y)).toBeNull();
    expect(yearAsBook([pub({ title: 'Default effects' })], Y)).toBeNull();
    expect(yearAsBook([pub({ title: 'A study of the effects' }), pub({ title: 'New evidence' })], Y)).toBeNull();
    expect(yearAsBook([pub({ title: 'Defaults' }), pub({ title: 'Markets' }), pub({ year: Y - 1, title: 'Other' })], Y)?.papers).toBe(2);
  });
});

describe('computeYearInReview wires the extras in', () => {
  const author: Author = {
    name: OWNER,
    affiliation: '',
    topics: [],
    hIndex: 3,
    totalCitations: 120,
    publications: [
      pub({ year: Y - 2, title: 'Engines of thought', authors: [OWNER, 'Charles Babbage'], citations: 60, venue: 'Journal of Engines' }),
      pub({ year: Y - 1, title: 'Engines of song', authors: [OWNER, 'Charles Babbage'], citations: 40, venue: 'Journal of Engines' }),
      pub({ year: Y, title: 'Analytical engines', authors: [OWNER, 'Mary Somerville'], citations: 15, venue: 'Journal of Engines' }),
      pub({ year: Y, title: 'Engines and looms', authors: [OWNER], citations: 5, venue: 'Loom Letters' }),
    ],
    metrics: { citationsPerYear: { [Y - 1]: 30, [Y]: 90 } } as unknown as Author['metrics'],
  };
  const r = computeYearInReview(author, Y);

  it('fills every new field from the profile alone', () => {
    expect(r.coAuthorCards[0]).toEqual({ name: 'Charles Babbage', papers: 2, citations: 100, since: Y - 2 });
    expect(r.streak).toBe(3);
    expect(r.trophies).toContainEqual({ kind: 'citations', threshold: 100, thisYear: true });
    expect(r.topVenues?.scope).toBe('career');
    expect(r.careerSeries.map(c => c.papers)).toEqual([1, 1, 2]);
    expect(r.quiz?.options).toHaveLength(2);
    expect(r.book?.keywords).toEqual(['Engines']);
    expect(r.archetype).not.toBeNull();
  });
});
