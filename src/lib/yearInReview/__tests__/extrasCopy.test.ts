import { describe, it, expect, beforeAll } from 'vitest';
import { buildAllStorySlides, exampleReview, videoStorySlides, type StorySlide } from '../slides';
import { ARCHETYPE_COPY, archetypeReason, OPENALEX_SOURCE, QUIZ_COPY, referenceAgeLine, slideCopy, slideReceipts, streakLine, trophyItem } from '../storyCopy';
import type { YearExtras } from '../openalexExtras';
import { buildTimeline, drawStoryFrame, type FrameContext } from '../video';
import type { Archetype, ArchetypeId } from '../insights';

type Content = Exclude<StorySlide, { id: 'summary' }>;
const DEC14 = new Date(2026, 11, 14);
const r = exampleReview(2026);
const slideOf = (id: StorySlide['id']) => {
  const s = buildAllStorySlides(r).find(x => x.id === id);
  if (!s || s.id === 'summary') throw new Error(`missing ${id}`);
  return s as Content;
};
const NEW_IDS = ['book', 'timeMachine', 'streak', 'quiz', 'trophies', 'cards', 'venues', 'archetype'] as const;
/** Never rank or compare people with other people. */
const COMPARISON = /percentile|top \d+ ?%|more than (most|other)|than most|than other researchers|outperform|beat(s|ing)? (most|other)|average researcher|peers/i;
const CLICHES = /—|unlock|journey|dive in|delve|testament|tapestry|elevate|let's unwrap/i;
const EMOJI = /\p{Extended_Pictographic}/u;

describe('copy for the new slides', () => {
  it('book: the generated title, shown without quotes', () => {
    expect(slideCopy(slideOf('book'), DEC14)).toMatchObject({
      kicker: '2026, the book',
      pre: 'If your 2026 were a book, it would be called',
      title: "Default: The Director's Cut",
      plainTitle: true,
      value: null,
      sub: 'Coming soon to a reading list near you.',
      note: 'Based on your 4 paper titles from 2026.',
    });
  });

  it('time machine: years since the first paper, busiest year compared only with itself', () => {
    const c = slideCopy(slideOf('timeMachine'), DEC14);
    expect(c).toMatchObject({ kicker: 'Time machine', pre: '2014 to 2026, year by year:', note: 'Busiest year: 2026, with 4 papers.' });
    expect(c.career).toHaveLength(13);
    expect(c.sentence).toContain('38 papers in 13 years.');
  });

  it('streak: years in a row, with a line per length', () => {
    expect(slideCopy(slideOf('streak'), DEC14)).toMatchObject({ pre: 'Publishing streak:', value: 9, post: 'years in a row.', note: 'At least one paper every year since 2018.' });
    expect(streakLine(3)).toBe('Long enough to call it a habit. A good one.');
    expect(streakLine(5)).toBe('Not one year off. Reviewer 2 has stopped being surprised.');
    expect(streakLine(12)).toBe('Double digits. Your CV has never heard of a gap year.');
  });

  it('quiz: a question, the options and a kind line either way', () => {
    const c = slideCopy(slideOf('quiz'), DEC14);
    expect(c.pre).toBe('Which paper was your 2026 crowd-pleaser?');
    expect(c.quiz?.options).toHaveLength(3);
    expect(c.quiz?.options[c.quiz.answer]).toBe(r.mostCitedThisYear?.title);
    expect(QUIZ_COPY.wrong).toBe('Close! Your readers had other ideas.');
    expect(QUIZ_COPY.right).toBe('Spot on. You know your readers.');
  });

  it('trophies: one item per achievement', () => {
    const c = slideCopy(slideOf('trophies'), DEC14);
    expect(c.items).toEqual([
      { label: 'Ranked journal', detail: 'Journal of Consumer Research' },
      { label: 'A 250-citation paper', detail: '“Defaults, inertia and the shopping cart”' },
      { label: '1,000+ citations', detail: 'All-time, and counting' },
    ]);
    expect(trophyItem({ kind: 'citations', threshold: 5000, thisYear: true }, 2026)).toEqual({ label: '5,000 citations', detail: 'Crossed in 2026' });
    expect(trophyItem({ kind: 'papers', threshold: 25 }, 2026)).toEqual({ label: '25 papers', detail: 'Reached in 2026' });
    expect(trophyItem({ kind: 'first', milestone: 'first-solo' }, 2026)).toEqual({ label: 'First solo paper', detail: '2026' });
    expect(trophyItem({ kind: 'paper', threshold: 100, title: 'Word '.repeat(30) }, 2026).detail.length).toBeLessThanOrEqual(72);
  });

  it('venues: up to three, numbered, this year or all-time', () => {
    const c = slideCopy(slideOf('venues'), DEC14);
    expect(c).toMatchObject({ kicker: 'Venues · 2026', pre: 'Where your 2026 papers landed:', numbered: true });
    expect(c.items?.[0]).toEqual({ label: 'Journal of Consumer Research', detail: '2 papers' });
    const career = { ...slideOf('venues'), scope: 'career' } as Content;
    expect(slideCopy(career, DEC14)).toMatchObject({ kicker: 'Venues · all-time', pre: 'Your venues of choice:' });
  });

  it('cards: five trading cards with joint papers, citations and first year', () => {
    const c = slideCopy(slideOf('cards'), DEC14);
    expect(c.cards).toHaveLength(5);
    expect(c.cards?.[0]).toEqual({ name: 'J. de Vries', papers: 9, citations: 640, since: 2016 });
    expect(c.sentence).toContain('J. de Vries: 9 papers, 640 citations, since 2016.');
  });

  it('archetype: a flattering type with a reason from the researcher’s own numbers', () => {
    expect(slideCopy(slideOf('archetype'), DEC14)).toMatchObject({
      pre: 'Your researcher type:',
      title: 'The Steady Hand',
      plainTitle: true,
      note: 'Papers in 12 of 13 years, 2014 to 2026.',
    });
    const cases: Array<[Archetype, string]> = [
      [{ id: 'team-player', n: 20, of: 5 }, '20 different co-authors across 5 papers.'],
      [{ id: 'lone-scholar', n: 3, of: 5 }, '3 of your 5 papers are yours alone.'],
      [{ id: 'venue-loyalist', n: 4, of: 5, venue: 'Journal of Engines' }, '4 of your 5 papers appeared in Journal of Engines.'],
      [{ id: 'explorer', n: 10, of: 10 }, '10 different venues across 10 papers.'],
      [{ id: 'slow-burner', n: 97, of: 0 }, 'Papers at least five years old hold 97% of your citations, and your yearly count is at its high.'],
      [{ id: 'sprinter', n: 83, of: 3 }, 'Your papers from the last three years already hold 83% of your citations.'],
      [{ id: 'steady-hand', n: 6, of: 6, since: 2021 }, 'Papers in 6 of 6 years, 2021 to 2026.'],
      [{ id: 'craftsperson', n: 1, of: 0 }, '1 paper so far, each one made with care.'],
    ];
    for (const [a, line] of cases) expect(archetypeReason(a)).toBe(line);
    const ids = Object.keys(ARCHETYPE_COPY) as ArchetypeId[];
    expect(ids).toHaveLength(8);
    for (const id of ids) expect(ARCHETYPE_COPY[id].name).toMatch(/^The /);
  });

  it('never ranks anyone, and avoids cliches, em dashes and emoji', () => {
    // The OpenAlex slides, every reference-age branch included.
    const extras: YearExtras = {
      biggestFans: [{ name: 'Fan One', citations: 5 }, { name: 'Fan Two', citations: 2 }],
      referenceAge: { median: 3, mean: 4, oldest: { title: 'An old classic', year: 1950 }, sampled: 30 },
      topTopics: [{ name: 'Topic', works: 2 }],
    };
    const oaCopy = buildAllStorySlides(r, extras)
      .filter(s => s.id === 'fans' || s.id === 'references' || s.id === 'topics')
      .map(s => JSON.stringify(slideCopy(s as Content, DEC14)));
    expect(oaCopy).toHaveLength(3);
    const text = NEW_IDS.map(id => JSON.stringify(slideCopy(slideOf(id), DEC14))).join(' ')
      + Object.values(ARCHETYPE_COPY).map(a => `${a.name} ${a.line}`).join(' ')
      + JSON.stringify(QUIZ_COPY)
      + oaCopy.join(' ')
      + [0, 4, 5, 10, 15, 16, 40].map(referenceAgeLine).join(' ')
      + OPENALEX_SOURCE;
    expect(text).not.toMatch(COMPARISON);
    expect(text).not.toMatch(CLICHES);
    expect(text).not.toMatch(EMOJI);
  });
});

describe('receipts', () => {
  it('lists everyone behind the co-author, card and venue slides', () => {
    const co = slideReceipts(slideOf('coauthors'));
    expect(co?.title).toBe('All 7 co-authors in 2026');
    expect(co?.items).toHaveLength(7);
    expect(co?.items[0]).toEqual({ label: 'M. Okafor', detail: '3 shared papers', tag: 'new' });
    const cards = slideReceipts(slideOf('cards'));
    expect(cards?.title).toBe('Every co-author, all-time');
    expect(cards?.items).toHaveLength(7);
    expect(cards?.items[0].detail).toBe('9 papers · 640 citations · since 2016');
    expect(slideReceipts(slideOf('venues'))?.items.map(i => i.label)).toEqual(['Journal of Consumer Research', 'Journal of Marketing', 'Journal of Marketing Research']);
  });

  it('has nothing for other slides', () => {
    for (const id of ['intro', 'citations', 'quiz', 'trophies', 'archetype'] as const) expect(slideReceipts(slideOf(id))).toBeNull();
  });
});

describe('video renders every slide it can play', () => {
  beforeAll(() => {
    // jsdom has no canvas: a recording stand-in that accepts every call.
    class FakePath2D { constructor(public d?: string) {} }
    (globalThis as unknown as { Path2D: typeof FakePath2D }).Path2D = FakePath2D;
  });

  function fakeContext(calls: string[]): CanvasRenderingContext2D {
    const target: Record<string, unknown> = {
      measureText: (t: string) => ({ width: t.length * 20 }),
      createLinearGradient: () => ({ addColorStop: () => undefined }),
      fillText: (t: string) => { calls.push(t); },
    };
    return new Proxy(target, {
      get: (obj, key: string) => (key in obj ? obj[key] : () => undefined),
      set: (obj, key: string, value) => { obj[key] = value; return true; },
    }) as unknown as CanvasRenderingContext2D;
  }

  it('draws the trading cards, lists and time machine without errors, and never the quiz', () => {
    const all = buildAllStorySlides(r);
    const slides = videoStorySlides([all[0], ...all.filter(s => ['timeMachine', 'quiz', 'trophies', 'cards', 'venues', 'archetype', 'book', 'streak'].includes(s.id)), all[all.length - 1]]);
    expect(slides.map(s => s.id)).not.toContain('quiz');
    expect(slides.length).toBeLessThanOrEqual(10);
    const calls: string[] = [];
    const ctx = fakeContext(calls);
    const fc: FrameContext = { slides, theme: 'dark', urlLabel: 'scholarfolio.org/x', sourceLabel: '', cardImage: null, year: 2026, today: DEC14 };
    const tl = buildTimeline(slides);
    for (const e of tl.entries) drawStoryFrame(ctx, fc, tl, e.start + e.duration - 1);
    const drawn = calls.join(' ');
    expect(drawn).toContain('J. de Vries');
    expect(drawn).toContain('Journal of Consumer Research');
    expect(drawn).toContain('The Steady Hand');
    expect(drawn).not.toContain('“The Steady Hand”');
    expect(drawn).toContain('2014');
    expect(tl.totalMs).toBeLessThanOrEqual(30000);
  });
});
