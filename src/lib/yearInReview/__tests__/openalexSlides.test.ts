import { describe, it, expect } from 'vitest';
import {
  applyHidden,
  buildAllStorySlides,
  buildStorySlides,
  capStorySlides,
  exampleReview,
  HIDEABLE_SLIDES,
  MAX_STORY_SLIDES,
  OPENALEX_SLIDES,
  parseHidden,
  videoStorySlides,
  type StorySlide,
  type StorySlideId,
} from '../slides';
import { OPENALEX_SOURCE, referenceAgeLine, slideCopy } from '../storyCopy';
import type { YearInReview } from '../compute';
import type { YearExtras } from '../openalexExtras';

const DEC14 = new Date(2026, 11, 14);
type Content = Exclude<StorySlide, { id: 'summary' }>;

function review(over: Partial<YearInReview> = {}): YearInReview {
  return { ...exampleReview(2026), ...over };
}

/** A review short enough that nothing hits the cap, even with all three extras. */
const short = () => review({ coAuthors: [], coAuthorsThisYear: 0, coAuthorPapers: [], newCoAuthors: [], coAuthorCards: [], loyalCoAuthor: null, book: null, quiz: null, streak: 0, careerSeries: [], trophies: [], topVenues: null });

const FULL: YearExtras = {
  biggestFans: [
    { name: 'Grace Hopper', citations: 4, exampleTitle: 'Compilers' },
    { name: 'Alan Turing', citations: 2 },
    { name: 'Edsger Dijkstra', citations: 1 },
    { name: 'Ada Lovelace', citations: 3 },
  ],
  referenceAge: { median: 7.5, mean: 9.2, oldest: { title: 'On computable numbers', year: 1936 }, sampled: 42 },
  topTopics: [{ name: 'Consumer behavior', works: 3 }, { name: 'Nudges', works: 1 }, { name: 'Pricing', works: 1 }, { name: 'Retail', works: 1 }],
};

const idsOf = (slides: StorySlide[]) => slides.map(s => s.id);
const slideOf = (extras: YearExtras, id: StorySlideId) => {
  const s = buildAllStorySlides(short(), extras).find(x => x.id === id);
  if (!s || s.id === 'summary') throw new Error(`missing ${id}`);
  return s as Content;
};
const withoutExtras = (slides: StorySlide[]) => slides.filter(s => !OPENALEX_SLIDES.includes(s.id));

describe('OpenAlex slides: inclusion', () => {
  it('without extras the slide list is exactly what it was', () => {
    for (const r of [review(), short(), review({ firsts: ['first-paper'] })]) {
      const base = buildAllStorySlides(r);
      expect(buildAllStorySlides(r, null)).toEqual(base);
      expect(buildAllStorySlides(r, { biggestFans: [], referenceAge: null, topTopics: [] })).toEqual(base);
      expect(idsOf(base).some(id => OPENALEX_SLIDES.includes(id))).toBe(false);
    }
  });

  it('adds all three when their data is present, in their places', () => {
    const list = idsOf(buildAllStorySlides(review(), FULL));
    expect(list).toEqual([
      'intro', 'published', 'book', 'topics', 'total', 'academicAge', 'timeMachine', 'streak', 'citations', 'quiz', 'mostCited', 'fans', 'evergreen',
      'trophies', 'coauthors', 'network', 'cards', 'loyal', 'venues', 'references', 'archetype', 'career', 'summary',
    ]);
    expect(withoutExtras(buildAllStorySlides(review(), FULL))).toEqual(buildAllStorySlides(review()));
  });

  it('fans: only fans with at least two citations, at most three, most citations first', () => {
    const fans = slideOf(FULL, 'fans');
    expect(fans).toMatchObject({ fans: [{ name: 'Grace Hopper', citations: 4 }, { name: 'Ada Lovelace', citations: 3 }, { name: 'Alan Turing', citations: 2 }] });
    const single = { ...FULL, biggestFans: [{ name: 'Edsger Dijkstra', citations: 1 }] };
    expect(idsOf(buildAllStorySlides(short(), single))).not.toContain('fans');
    expect(idsOf(buildAllStorySlides(short(), { ...FULL, biggestFans: [{ name: 'X', citations: 2 }] }))).toContain('fans');
    expect(idsOf(buildAllStorySlides(short(), { ...FULL, biggestFans: [{ name: '  ', citations: 9 }] }))).not.toContain('fans');
  });

  it('references: needs ten dated references; median rounded', () => {
    const at = (sampled: number) => idsOf(buildAllStorySlides(short(), { ...FULL, referenceAge: { median: 6, mean: 6, sampled } }));
    expect(at(9)).not.toContain('references');
    expect(at(10)).toContain('references');
    expect(idsOf(buildAllStorySlides(short(), { ...FULL, referenceAge: null }))).not.toContain('references');
    expect(slideOf(FULL, 'references')).toMatchObject({ median: 8, sampled: 42, oldest: { title: 'On computable numbers', year: 1936 } });
  });

  it('topics: needs one topic; at most three', () => {
    expect(slideOf(FULL, 'topics')).toMatchObject({ topics: [{ name: 'Consumer behavior', works: 3 }, { name: 'Nudges', works: 1 }, { name: 'Pricing', works: 1 }] });
    expect(idsOf(buildAllStorySlides(short(), { ...FULL, topTopics: [] }))).not.toContain('topics');
    expect(idsOf(buildAllStorySlides(short(), { ...FULL, topTopics: [{ name: 'Solo', works: 1 }] }))).toContain('topics');
  });

  it('survives malformed data by leaving the slide out', () => {
    const junk = { biggestFans: [null, { name: 3, citations: 'many' }, { name: 'NaN', citations: Number.NaN }], referenceAge: { median: Infinity, sampled: 50 }, topTopics: 'nope' } as unknown as YearExtras;
    expect(buildAllStorySlides(short(), junk)).toEqual(buildAllStorySlides(short()));
    expect(buildAllStorySlides(short(), 'garbage' as unknown as YearExtras)).toEqual(buildAllStorySlides(short()));
  });

  it('every extra can be hidden, and ?hide= keeps the choice', () => {
    const hideable = HIDEABLE_SLIDES.map(h => h.id);
    for (const id of OPENALEX_SLIDES) {
      expect(hideable).toContain(id);
      expect(idsOf(buildStorySlides(short(), [], FULL))).toContain(id);
      expect(idsOf(buildStorySlides(short(), [id], FULL))).not.toContain(id);
    }
    expect(parseHidden('?hide=fans,topics,references')).toEqual(['fans', 'topics', 'references']);
  });
});

describe('OpenAlex slides: the cap never pushes out a regular slide', () => {
  it('extras go first when the story is over its cap', () => {
    const full = review();
    expect(buildStorySlides(full, [], FULL)).toEqual(buildStorySlides(full));
    const milestone = review({ firsts: ['first-paper'] });
    expect(buildStorySlides(milestone, [], FULL)).toEqual(buildStorySlides(milestone));
  });

  it('with or without extras, the regular slides shown are the same for any hidden set', () => {
    const hiddenSets: StorySlideId[][] = [[], ['citations'], ['citations', 'network'], ['coauthors', 'cards', 'venues', 'trophies'], ['quiz', 'book', 'archetype', 'career', 'mostCited', 'published']];
    for (const r of [review(), short(), review({ firsts: ['first-paper'] })]) {
      for (const hidden of hiddenSets) {
        const without = buildStorySlides(r, hidden);
        const withExtras = buildStorySlides(r, hidden, FULL);
        expect(withoutExtras(withExtras)).toEqual(without);
        expect(withExtras.length).toBeLessThanOrEqual(MAX_STORY_SLIDES);
        expect(withExtras[withExtras.length - 1].id).toBe('summary');
      }
    }
  });

  it('extras fill free room in shorter stories', () => {
    const list = idsOf(buildStorySlides(short(), [], FULL));
    for (const id of OPENALEX_SLIDES) expect(list).toContain(id);
    // Hiding regular slides in a full story makes room; fans are the last extra to go.
    const room = idsOf(buildStorySlides(review(), ['citations', 'network', 'cards', 'venues', 'trophies'], FULL));
    expect(room).toContain('fans');
    expect(room).not.toContain('topics');
    expect(room).not.toContain('references');
  });
});

describe('OpenAlex slides: the video is unchanged', () => {
  it('plays exactly the same slides with and without extras', () => {
    const hiddenSets: StorySlideId[][] = [[], ['citations'], ['coauthors', 'cards', 'venues', 'trophies'], ['quiz', 'book', 'archetype', 'career', 'mostCited', 'published']];
    for (const r of [review(), short(), review({ firsts: ['first-paper'] })]) {
      for (const hidden of hiddenSets) {
        const without = videoStorySlides(buildStorySlides(r, hidden));
        const withExtras = videoStorySlides(buildStorySlides(r, hidden, FULL));
        expect(withExtras).toEqual(without);
        expect(idsOf(withExtras).some(id => OPENALEX_SLIDES.includes(id))).toBe(false);
      }
    }
  });

  it('never includes an extra, even in an uncapped list', () => {
    const all = capStorySlides(applyHidden(buildAllStorySlides(short(), FULL), []));
    expect(idsOf(all)).toEqual(expect.arrayContaining(OPENALEX_SLIDES));
    expect(videoStorySlides(all)).toEqual(videoStorySlides(buildAllStorySlides(short())));
  });
});

describe('OpenAlex slides: freezing', () => {
  it('the list built at open does not change when extras arrive later', () => {
    // What UnwrappedStory does: build once from what is there at open.
    const atOpen: YearExtras | null = null;
    const opened = buildStorySlides(short(), [], atOpen);
    const arrived = FULL;
    expect(buildStorySlides(short(), [], atOpen)).toEqual(opened);
    expect(buildStorySlides(short(), [], arrived)).not.toEqual(opened);
  });
});

describe('OpenAlex slides: copy', () => {
  it('fans: warm, names with their counts, sourced', () => {
    const c = slideCopy(slideOf(FULL, 'fans'), DEC14);
    expect(c).toMatchObject({
      kicker: 'Biggest fans · 2026',
      pre: 'Your biggest fans:',
      value: null,
      sub: 'Someone has been reading your work very closely.',
      source: OPENALEX_SOURCE,
    });
    expect(c.items).toEqual([
      { label: 'Grace Hopper', detail: 'Cited you 4 times in 2026' },
      { label: 'Ada Lovelace', detail: 'Cited you 3 times in 2026' },
      { label: 'Alan Turing', detail: 'Cited you 2 times in 2026' },
    ]);
    expect(c.sentence).toContain(OPENALEX_SOURCE);
  });

  it('references: the median age, a line by age, the oldest work as a note', () => {
    const c = slideCopy(slideOf(FULL, 'references'), DEC14);
    expect(c).toMatchObject({
      kicker: 'References · 2026',
      pre: 'The papers you build on are',
      value: 8,
      post: 'years old (median).',
      sub: 'A healthy mix of classics and fresh finds.',
      note: 'Oldest work you cited: “On computable numbers” (1936).',
      source: OPENALEX_SOURCE,
    });
    const noOldest = slideCopy(slideOf({ ...FULL, referenceAge: { median: 1, mean: 1, sampled: 12 } }, 'references'), DEC14);
    expect(noOldest.post).toBe('year old (median).');
    expect(noOldest.note).toBe('Based on 12 references in your 2026 papers.');
    expect(referenceAgeLine(4)).toBe("You read the preprints so we don't have to.");
    expect(referenceAgeLine(5)).toBe('A healthy mix of classics and fresh finds.');
    expect(referenceAgeLine(15)).toBe('A healthy mix of classics and fresh finds.');
    expect(referenceAgeLine(16)).toBe('Standing on the shoulders of giants. Very old, very tall giants.');
  });

  it('topics: up to three, with paper counts', () => {
    const c = slideCopy(slideOf(FULL, 'topics'), DEC14);
    expect(c).toMatchObject({ kicker: 'Topics · 2026', pre: 'Your 2026 in topics:', source: OPENALEX_SOURCE });
    expect(c.items).toEqual([
      { label: 'Consumer behavior', detail: '3 papers' },
      { label: 'Nudges', detail: '1 paper' },
      { label: 'Pricing', detail: '1 paper' },
    ]);
  });

  it('regular slides carry no source line', () => {
    for (const s of buildAllStorySlides(review())) {
      if (s.id === 'summary') continue;
      expect(slideCopy(s, DEC14).source).toBeUndefined();
    }
  });
});
