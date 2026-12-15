import { describe, it, expect, beforeEach } from 'vitest';
import { buildCaption, buildToneCaption, displayTitle, MAX_TITLE_CHARS, type YearInReview } from '../compute';
import { applyHidden, buildAllStorySlides, buildStorySlides, capStorySlides, HIDEABLE_SLIDES, MAX_STORY_SLIDES, exampleReview, firstName, maskReview, parseHidden, serializeHidden, VIDEO_MAX_SLIDES, videoStorySlides, type StorySlide } from '../slides';
import { bigNumberCqw, growthLine, rateLine, slideCopy, titleCqw } from '../storyCopy';
import {
  buildTimeline,
  coAuthorCardLayout,
  countUpValue,
  easeOutCubic,
  entrance,
  pickVideoFormat,
  punchScale,
  slideAt,
  STORY_MAX_MS,
  storySlideMs,
  videoSlideMs,
  VIDEO_SUMMARY_BONUS_MS,
} from '../video';
import { clearReviewAutoplay, peekReviewAutoplay, requestReviewAutoplay, reviewYearFromSearch } from '../autoplay';
import { storySkin, suggestedTheme } from '../storyTheme';

function review(over: Partial<YearInReview> = {}): YearInReview {
  return { ...exampleReview(2026), ...over };
}

const ids = (r: YearInReview) => buildStorySlides(r).map(s => s.id);
type Content = Exclude<StorySlide, { id: 'summary' }>;
const slideOf = (r: YearInReview, id: StorySlide['id']) => buildAllStorySlides(r).find(x => x.id === id) as Content;
const DEC14 = new Date(2026, 11, 14);

describe('buildStorySlides', () => {
  it('includes every slide when all data is present, intro first and summary last', () => {
    expect(buildAllStorySlides(review()).map(s => s.id)).toEqual([
      'intro', 'published', 'book', 'total', 'academicAge', 'timeMachine', 'streak', 'citations', 'quiz', 'mostCited', 'evergreen',
      'trophies', 'coauthors', 'network', 'cards', 'loyal', 'venues', 'archetype', 'career', 'summary',
    ]);
  });

  it('caps the story at sixteen slides, dropping the weakest first', () => {
    expect(MAX_STORY_SLIDES).toBe(16);
    expect(ids(review())).toEqual(['intro', 'published', 'book', 'academicAge', 'streak', 'citations', 'quiz', 'mostCited', 'trophies', 'coauthors', 'network', 'cards', 'venues', 'archetype', 'career', 'summary']);
    expect(ids(review())).toHaveLength(MAX_STORY_SLIDES);
    expect(ids(review({ firsts: ['first-paper'] }))).toEqual(['intro', 'milestone', 'published', 'book', 'academicAge', 'streak', 'citations', 'quiz', 'mostCited', 'trophies', 'coauthors', 'cards', 'venues', 'archetype', 'career', 'summary']);
  });

  it('lets a dropped slide back in when another is hidden', () => {
    expect(buildStorySlides(review(), ['citations', 'network']).map(s => s.id)).toEqual(['intro', 'published', 'book', 'academicAge', 'timeMachine', 'streak', 'quiz', 'mostCited', 'evergreen', 'trophies', 'coauthors', 'cards', 'venues', 'archetype', 'career', 'summary']);
  });

  it('puts the quiz right before the most-cited reveal', () => {
    const list = ids(review());
    expect(list.indexOf('quiz') + 1).toBe(list.indexOf('mostCited'));
  });

  it('lets every new slide be hidden', () => {
    const hideable = HIDEABLE_SLIDES.map(h => h.id);
    for (const id of ['book', 'timeMachine', 'streak', 'quiz', 'trophies', 'cards', 'venues', 'archetype'] as const) {
      expect(hideable).toContain(id);
      expect(buildAllStorySlides(review()).map(s => s.id)).toContain(id);
      expect(buildStorySlides(review(), [id]).map(s => s.id)).not.toContain(id);
    }
    expect(parseHidden('?hide=quiz,cards,bogus')).toEqual(['quiz', 'cards']);
  });

  it('leaves short stories alone and always keeps the summary last', () => {
    const short = buildAllStorySlides(review({ coAuthors: [], coAuthorsThisYear: 0, coAuthorPapers: [], newCoAuthors: [], coAuthorCards: [], book: null, quiz: null, streak: 0, careerSeries: [] }));
    expect(short.length).toBeLessThanOrEqual(MAX_STORY_SLIDES);
    expect(capStorySlides(short)).toBe(short);
    const many = Array.from({ length: 24 }, () => ({ id: 'intro' as const, name: 'X', year: 2026 }));
    const capped = capStorySlides([...many, { id: 'summary', year: 2026 }]);
    expect(capped).toHaveLength(MAX_STORY_SLIDES);
    expect(capped[capped.length - 1].id).toBe('summary');
  });

  it('skips slides whose data is missing or zero instead of showing 0', () => {
    const empty = review({
      publicationsThisYear: 0,
      topVenue: null,
      totalPublications: 0,
      firstPublicationYear: null,
      citationsThisYear: null,
      citationsLastYear: null,
      citationGrowthPct: null,
      citationSeries: [],
      mostCitedThisYear: null,
      newCoAuthors: [],
      coAuthorsThisYear: 0,
      coAuthors: [],
      coAuthorPapers: [],
      totalCitations: 0,
      hIndex: 0,
      academicAge: null,
      evergreenPaper: null,
      loyalCoAuthor: null,
      coAuthorCards: [],
      archetype: null,
      streak: 0,
      trophies: [],
      topVenues: null,
      careerSeries: [],
      quiz: null,
      book: null,
    });
    expect(ids(empty)).toEqual(['intro', 'summary']);
    expect(ids(review({ streak: 2 }))).not.toContain('streak');
    expect(ids(review({ coAuthorCards: review().coAuthorCards.slice(0, 1) }))).not.toContain('cards');
  });

  it('skips the citations slide for zero citations and the paper slide for an uncited paper', () => {
    const base = exampleReview(2026).mostCitedThisYear;
    const r = review({ citationsThisYear: 0, mostCitedThisYear: base ? { ...base, citations: 0 } : null });
    expect(ids(r)).not.toContain('citations');
    expect(ids(r)).not.toContain('mostCited');
  });

  it('lists every co-author this year, first-timers marked, not only the new ones', () => {
    const slide = slideOf(review(), 'coauthors');
    expect(slide).toMatchObject({ count: 7, newCount: 3, more: 0 });
    if (slide.id !== 'coauthors') throw new Error('expected the co-author slide');
    expect(slide.people.map(p => p.name)).toEqual(['M. Okafor', 'J. de Vries', 'K. Brandt', 'L. Jansen', 'P. Moreau', 'R. Silva', 'S. Tanaka']);
    expect(slide.people.filter(p => p.firstTime).map(p => p.name)).toEqual(['M. Okafor', 'L. Jansen', 'S. Tanaka']);
  });

  it('shows the top 30 co-authors and "+N more" beyond that', () => {
    const many = Array.from({ length: 41 }, (_, i) => ({ name: `Person ${String(i).padStart(2, '0')}`, papers: 41 - i, firstTime: i % 5 === 0 }));
    const slide = slideOf(review({ coAuthors: many, coAuthorsThisYear: 41, newCoAuthors: many.filter(m => m.firstTime).map(m => m.name), coAuthorPapers: [many.map((_, i) => i)] }), 'coauthors');
    if (slide.id !== 'coauthors') throw new Error('expected the co-author slide');
    expect(slide.people).toHaveLength(30);
    expect(slide.people[0].name).toBe('Person 00');
    expect(slide.more).toBe(11);
    expect(slideCopy(slide, DEC14).sentence).toContain('and 11 more');
  });

  it('adds the network slide only with two or more co-authors', () => {
    expect(ids(review())).toContain('network');
    const one = review({ coAuthors: [{ name: 'M. Okafor', papers: 1, firstTime: true }], coAuthorsThisYear: 1, newCoAuthors: ['M. Okafor'], coAuthorPapers: [[0]] });
    expect(ids(one)).toContain('coauthors');
    expect(ids(one)).not.toContain('network');
  });

  it('shows a long most-cited title in full and steps its font down', () => {
    const title = 'Using customized, conversational AI agents in leadership and management research: Benefits, practical illustrations, and best practices';
    const base = exampleReview(2026).mostCitedThisYear;
    const r = review({ mostCitedThisYear: base ? { ...base, title } : null });
    const c = slideCopy(slideOf(r, 'mostCited'), DEC14);
    expect(c.title).toBe(title);
    expect(titleCqw(title)).toBeLessThan(titleCqw('A short title'));
    const t250 = `${'Word '.repeat(50)}`.trim();
    expect(t250.length).toBeGreaterThanOrEqual(249);
    expect(slideCopy(slideOf(review({ mostCitedThisYear: base ? { ...base, title: t250 } : null }), 'mostCited'), DEC14).title).toBe(t250);
    expect(titleCqw(t250)).toBeLessThanOrEqual(4.6);
  });

  it('truncates only extreme titles (over 300 characters), at a word, with an ellipsis', () => {
    const t = 'Long '.repeat(80).trim();
    const shown = displayTitle(t);
    expect(shown.length).toBeLessThanOrEqual(MAX_TITLE_CHARS);
    expect(shown.endsWith('…')).toBe(true);
    expect(shown).not.toMatch(/Lon…$/);
    expect(displayTitle('x'.repeat(300))).toBe('x'.repeat(300));
  });

  it('adds one milestone badge right after the intro', () => {
    const slides = buildStorySlides(review({ firsts: ['first-paper', 'first-citations'] }));
    expect(slides.map(x => x.id).slice(0, 3)).toEqual(['intro', 'milestone', 'published']);
    expect(slides.filter(x => x.id === 'milestone')).toHaveLength(1);
  });
});

describe('story copy', () => {
  it('speaks in second person with one punchline and one number per slide', () => {
    const r = review();
    expect(slideCopy(slideOf(r, 'intro'), DEC14)).toMatchObject({ pre: 'Dr. A. Researcher, your', valueText: '2026', post: 'in research is ready.' });
    expect(slideCopy(slideOf(r, 'published'), DEC14)).toMatchObject({ pre: 'Out of "under review":', value: 4, post: 'new papers.', sub: 'Every one of them survived Reviewer 2. Show-off.' });
    expect(slideCopy(slideOf(r, 'total'), DEC14)).toMatchObject({ pre: "That's", value: 38, post: 'papers since 2014.', sub: "Who's counting? Your CV is." });
    expect(slideCopy(slideOf(r, 'mostCited'), DEC14)).toMatchObject({ pre: 'Your 2026 crowd-pleaser:', valuePrefix: 'cited', value: 23, post: 'times.', sub: 'Some of them even cited the right paper.' });
    expect(slideCopy(slideOf(r, 'career'), DEC14)).toMatchObject({ pre: 'All-time:', value: 1284, stat: { value: 17, label: 'h-index' }, sub: 'Context, not verdict. Reviewer 2 may disagree.' });
    expect(slideCopy(slideOf(review({ firsts: ['first-paper'] }), 'milestone'), DEC14)).toMatchObject({ pre: 'New badge:', valueText: '1st', post: 'Your first paper.' });
  });

  it('handles singulars', () => {
    const r = review({ publicationsThisYear: 1, newCoAuthors: ['M. Okafor'], coAuthors: [{ name: 'M. Okafor', papers: 1, firstTime: true }], coAuthorsThisYear: 1, coAuthorPapers: [[0]] });
    expect(slideCopy(slideOf(r, 'published'), DEC14).post).toBe('new paper.');
    expect(slideCopy(slideOf(r, 'coauthors'), DEC14)).toMatchObject({ pre: 'You shared bylines with', value: 1, post: 'co-author this year.' });
    expect(slideCopy(slideOf(r, 'published'), DEC14).sub).toBe('It survived peer review. Reviewer 2 has been informed.');
  });

  it('says how many co-authors there were and how many were new', () => {
    expect(slideCopy(slideOf(review(), 'coauthors'), DEC14)).toMatchObject({
      pre: 'You shared bylines with', value: 7, post: 'co-authors this year.', sub: '3 of them for the first time. Welcome to the author list.',
    });
    const none = review({ newCoAuthors: [], coAuthors: exampleReview(2026).coAuthors.map(c => ({ ...c, firstTime: false })) });
    expect(slideCopy(slideOf(none, 'coauthors'), DEC14).sub).toBe('The author list, in person:');
  });

  it('describes the network without ranking anyone', () => {
    const c = slideCopy(slideOf(review(), 'network'), DEC14);
    expect(c).toMatchObject({ pre: 'Your 2026 network.', value: null });
    expect(c.network?.nodes).toHaveLength(8);
    expect(JSON.stringify(c)).not.toMatch(/rank|top \d|more than|percentile|—/i);
  });

  it('turns citations into a per-day rate, "so far" while the year runs, Christmas only once it happened', () => {
    const c = slideCopy(slideOf(review({ citationsThisYear: 919 }), 'citations'), DEC14);
    expect(c.post).toContain('so far');
    expect(c.sub).toBe("That's 2.6 a day.");
    expect(rateLine(919, 2025, false, DEC14)).toBe("That's 2.5 a day. Even on Christmas.");
    expect(rateLine(20, 2025, false, DEC14)).toBe("That's about one every 18 days.");
    expect(rateLine(100, 2025, false, DEC14)).toBe("That's about 2 a week.");
  });

  it('never shames a down year', () => {
    expect(growthLine(24, false)).toBe('Up 24% on last year.');
    expect(growthLine(-40, false)).toBe('Fewer than last year. Citations have seasons too.');
    expect(growthLine(-40, true)).toContain('so far');
    expect(growthLine(1, false)).toBe('About the same as last year.');
    expect(growthLine(null, false)).toBeNull();
  });

  it('avoids AI cliches and em dashes in every line', () => {
    const r = review({ firsts: ['first-solo'] });
    const text = buildStorySlides(r)
      .filter((x): x is Content => x.id !== 'summary')
      .map(x => JSON.stringify(slideCopy(x, DEC14)))
      .join(' ');
    expect(text).not.toMatch(/—|unlock|journey|dive in|delve|testament|elevate|let's unwrap/i);
  });

  it('sizes big numbers to fit: one digit fills the screen, long numbers shrink', () => {
    expect(bigNumberCqw('3')).toBe(92);
    expect(bigNumberCqw('919')).toBeLessThan(60);
    expect(bigNumberCqw('1,284')).toBeLessThan(bigNumberCqw('919'));
    expect(bigNumberCqw('23', 'large')).toBeLessThanOrEqual(30);
  });
});

describe('hidden slides', () => {
  it('round-trips through the URL and ignores unknown ids', () => {
    expect(parseHidden('?review=2026&hide=career,bogus,citations')).toEqual(['career', 'citations']);
    expect(serializeHidden(['career', 'citations'])).toBe('citations,career');
    expect(parseHidden('?review=2026')).toEqual([]);
  });

  it('drops hidden slides from the story but never the intro or summary', () => {
    expect(applyHidden(buildStorySlides(review()), ['citations', 'career']).map(x => x.id))
      .toEqual(['intro', 'published', 'book', 'academicAge', 'streak', 'quiz', 'mostCited', 'trophies', 'coauthors', 'network', 'cards', 'venues', 'archetype', 'summary']);
  });

  it('removes hidden facts from the card highlights and citations from its stats', () => {
    const masked = maskReview(review(), ['citations', 'mostCited']);
    expect(masked.citationsThisYear).toBeNull();
    expect(masked.citationSeries).toEqual([]);
    expect(masked.highlights.join(' ')).not.toMatch(/citations received|Most cited/);
    expect(maskReview(review(), ['published']).highlights.join(' ')).not.toMatch(/new publications|No new publications/);
  });
});

describe('caption tones', () => {
  const r = review({ firsts: ['first-solo'] });
  const url = 'https://scholarfolio.org/a-researcher?review=2026';
  it('grateful thanks people, wry is self-deprecating, milestone leads with firsts', () => {
    expect(buildToneCaption(r, { profileUrl: url, tone: 'grateful' })).toMatch(/Thank you to my co-authors/);
    expect(buildToneCaption(r, { profileUrl: url, tone: 'wry' })).toContain('Reviewer 2');
    expect(buildToneCaption(r, { profileUrl: url, tone: 'milestone' })).toContain('my first solo paper');
  });
  it('keeps hashtags to two, LinkedIn only, no emoji or hype words, X under 280', () => {
    for (const tone of ['grateful', 'wry', 'milestone'] as const) {
      const li = buildCaption(r, { profileUrl: url, platform: 'linkedin', tone });
      expect((li.match(/#/g) ?? []).length).toBeLessThanOrEqual(2);
      const bs = buildCaption(r, { profileUrl: url, platform: 'bluesky', tone });
      expect(bs).not.toContain('#');
      const x = buildCaption({ ...r, newCoAuthors: ['A very long co-author name indeed', 'Another very long co-author name'] }, { profileUrl: url, platform: 'x', tone });
      expect(x.length).toBeLessThanOrEqual(280);
      for (const t of [li, bs, x]) expect(t).not.toMatch(/—|thrilled|excited to announce|\u{1F680}|✨/iu);
    }
  });
  it('suggests a theme per platform', () => {
    expect(suggestedTheme('linkedin')).toBe('light');
    expect(suggestedTheme('bluesky')).toBe('vivid');
    expect(suggestedTheme('x')).toBeNull();
  });
});

describe('firstName', () => {
  it('skips titles and initials', () => {
    expect(firstName('Prof. Jonas Heller')).toBe('Jonas');
    expect(firstName('Dr. A. Researcher')).toBe('Dr. A. Researcher');
    expect(firstName('Ada Lovelace')).toBe('Ada');
  });
});

describe('timing: hard 30 s cap', () => {
  const maxSlides = videoStorySlides(buildStorySlides(review({ firsts: ['first-paper'] })));
  it('the video plays a fixed best subset of at most ten slides, never the quiz', () => {
    expect(VIDEO_MAX_SLIDES).toBe(10);
    expect(maxSlides).toHaveLength(10);
    expect(maxSlides.map(x => x.id)).toEqual(['intro', 'published', 'citations', 'mostCited', 'trophies', 'coauthors', 'cards', 'archetype', 'career', 'summary']);
    expect(maxSlides.map(x => x.id)).not.toContain('quiz');
    expect(videoStorySlides(maxSlides)).toEqual(maxSlides);
    // Short stories keep everything but the quiz.
    const short: StorySlide[] = [{ id: 'intro', name: 'X', year: 2026 }, { id: 'quiz', year: 2026, options: [], answer: 0 }, { id: 'summary', year: 2026 }];
    expect(videoStorySlides(short).map(x => x.id)).toEqual(['intro', 'summary']);
  });

  it('keeps the on-screen story, outro included, within 30 s', () => {
    for (let n = 1; n <= 12; n++) {
      expect(storySlideMs(n) * n).toBeLessThanOrEqual(STORY_MAX_MS);
      expect(storySlideMs(n)).toBeLessThanOrEqual(4000);
    }
    expect(storySlideMs(maxSlides.length) * maxSlides.length).toBeLessThanOrEqual(30000);
  });

  it('keeps the video within 30 s for the maximum slide set, outro held longer', () => {
    const tl = buildTimeline(maxSlides);
    expect(tl.totalMs).toBeLessThanOrEqual(30000);
    expect(tl.totalMs).toBeGreaterThanOrEqual(20000);
    const last = tl.entries[tl.entries.length - 1];
    expect(last.duration).toBe(tl.entries[0].duration + VIDEO_SUMMARY_BONUS_MS);
    expect(last.start + last.duration).toBe(tl.totalMs);
    for (let n = 1; n <= 10; n++) expect(videoSlideMs(n) * n + VIDEO_SUMMARY_BONUS_MS).toBeLessThanOrEqual(30000);
  });

  it('finds the slide on screen at a time', () => {
    const tl = buildTimeline(videoStorySlides(buildStorySlides(review())), 1000);
    expect(slideAt(tl, 0)).toEqual({ index: 0, local: 0 });
    expect(slideAt(tl, 1500)).toEqual({ index: 1, local: 500 });
    expect(slideAt(tl, 999999).index).toBe(9);
  });
});

describe('count-up and punch-in', () => {
  it('eases out and ends exactly on the target', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
    expect(countUpValue(196, 0)).toBe(0);
    expect(countUpValue(196, 600, 1200)).toBe(Math.round(196 * easeOutCubic(0.5)));
    expect(countUpValue(196, 1200, 1200)).toBe(196);
    expect(countUpValue(196, 5000)).toBe(196);
  });
  it('punches in 0.6 -> 1.05 -> 1', () => {
    expect(punchScale(0)).toBeCloseTo(0.6);
    expect(punchScale(0.55)).toBeCloseTo(1.05);
    expect(punchScale(1)).toBeCloseTo(1);
  });
  it('entrance waits for its delay', () => {
    expect(entrance(100, 300)).toBe(0);
    expect(entrance(2000, 300)).toBe(1);
  });
});

describe('pickVideoFormat', () => {
  it('prefers MP4 when supported (LinkedIn and X need it)', () => {
    expect(pickVideoFormat(t => t.startsWith('video/mp4') || t.startsWith('video/webm'))?.ext).toBe('mp4');
  });
  it('falls back to WebM', () => {
    expect(pickVideoFormat(t => t === 'video/webm;codecs=vp9')).toEqual({ mimeType: 'video/webm;codecs=vp9', ext: 'webm' });
  });
  it('returns null when nothing records, and survives throwing checks', () => {
    expect(pickVideoFormat(() => false)).toBeNull();
    expect(pickVideoFormat(() => { throw new Error('nope'); })).toBeNull();
  });
});

describe('story skins', () => {
  it('every slide gets its own colour block; vivid also changes the background', () => {
    expect(storySkin('vivid', 0).bg).not.toEqual(storySkin('vivid', 1).bg);
    expect(storySkin('dark', 0).block).not.toEqual(storySkin('dark', 1).block);
    expect(storySkin('dark', 0).bg).toEqual(storySkin('dark', 3).bg);
    expect(storySkin('sport', 2).grid).toBe(true);
  });
});

describe('autoplay hand-off', () => {
  beforeEach(() => sessionStorage.clear());
  it('reads ?review=YYYY only for plausible years', () => {
    expect(reviewYearFromSearch('?review=2026', 2026)).toBe(2026);
    expect(reviewYearFromSearch('?review=2030', 2026)).toBeNull();
    expect(reviewYearFromSearch('?review=abc', 2026)).toBeNull();
    expect(reviewYearFromSearch('', 2026)).toBeNull();
  });
  it('passes a year from the landing page to the profile, and expires', () => {
    requestReviewAutoplay(2026);
    expect(peekReviewAutoplay()).toBe(2026);
    expect(peekReviewAutoplay(Date.now() + 10 * 60 * 1000)).toBeNull();
    clearReviewAutoplay();
    expect(peekReviewAutoplay()).toBeNull();
  });
});

describe('coAuthorCardLayout (video trading cards)', () => {
  it('keeps every stat row inside the card, with padding below the last one', () => {
    for (const u of [1, 10.8]) {
      const l = coAuthorCardLayout(u);
      const lastDescent = l.statBaselines[2] + l.statSize * 0.25;
      expect(lastDescent).toBeLessThan(l.height - 2 * u);
      expect(l.statBaselines[0] - l.statSize).toBeGreaterThan(l.nameBaseline);
      expect(l.statBaselines[1]).toBeGreaterThan(l.statBaselines[0]);
      expect(l.statBaselines[2]).toBeGreaterThan(l.statBaselines[1]);
    }
  });
});
