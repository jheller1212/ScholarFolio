import { describe, it, expect, beforeEach } from 'vitest';
import type { YearInReview } from '../compute';
import { buildStorySlides, exampleReview, firstName, growthNote, slideSentence } from '../slides';
import {
  buildTimeline,
  countUpValue,
  easeOutCubic,
  entrance,
  pickVideoFormat,
  slideAt,
  videoSlideMs,
  VIDEO_MAX_SLIDE_MS,
  VIDEO_MIN_SLIDE_MS,
  VIDEO_SUMMARY_BONUS_MS,
} from '../video';
import { clearReviewAutoplay, peekReviewAutoplay, requestReviewAutoplay, reviewYearFromSearch } from '../autoplay';
import { storySkin } from '../storyTheme';

function review(over: Partial<YearInReview> = {}): YearInReview {
  return { ...exampleReview(2026), ...over };
}

const ids = (r: YearInReview) => buildStorySlides(r).map(s => s.id);

describe('buildStorySlides', () => {
  it('includes every slide when all data is present, intro first and summary last', () => {
    expect(ids(review())).toEqual(['intro', 'published', 'total', 'citations', 'mostCited', 'coauthors', 'career', 'summary']);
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
      totalCitations: 0,
      hIndex: 0,
    });
    expect(ids(empty)).toEqual(['intro', 'summary']);
  });

  it('skips the citations slide for zero citations and the paper slide for an uncited paper', () => {
    const r = review({ citationsThisYear: 0, mostCitedThisYear: { ...exampleReview(2026).mostCitedThisYear!, citations: 0 } });
    expect(ids(r)).not.toContain('citations');
    expect(ids(r)).not.toContain('mostCited');
  });

  it('falls back to all co-authors when there are no first-time ones, with no names', () => {
    const slides = buildStorySlides(review({ newCoAuthors: [], coAuthorsThisYear: 5 }));
    const co = slides.find(s => s.id === 'coauthors');
    expect(co).toMatchObject({ count: 5, firstTime: false, names: [] });
  });

  it('shows at most three first-time co-author names', () => {
    const co = buildStorySlides(review({ newCoAuthors: ['A', 'B', 'C', 'D'] })).find(s => s.id === 'coauthors');
    expect(co).toMatchObject({ count: 4, names: ['A', 'B', 'C'] });
  });

  it('writes plain sentences with singulars and "so far" for a running year', () => {
    const slides = buildStorySlides(review({ publicationsThisYear: 1 }));
    expect(slideSentence(slides[1])).toMatch(/^You published 1 new paper in 2026\./);
    expect(slideSentence(slides.find(s => s.id === 'citations')!)).toContain('so far');
  });
});

describe('growthNote', () => {
  const base = { year: 2026, partial: false, citationsLastYear: 100 };
  it('names a rise', () => expect(growthNote({ ...base, citationGrowthPct: 25 })).toBe('Up 25% on 2025'));
  it('calls small changes the same', () => expect(growthNote({ ...base, citationGrowthPct: -2 })).toBe('About the same as 2025'));
  it('states a fall as last year\'s figure, never as a loss', () => {
    const note = growthNote({ ...base, citationGrowthPct: -30 });
    expect(note).toBe('100 in 2025');
    expect(note).not.toMatch(/down|fewer|drop|less/i);
  });
  it('reminds that a running year is not over', () => {
    expect(growthNote({ ...base, partial: true, citationGrowthPct: -30 })).toContain('still running');
  });
  it('has nothing to say without data', () => {
    expect(growthNote({ year: 2026, partial: false, citationsLastYear: 0, citationGrowthPct: null })).toBeNull();
  });
});

describe('firstName', () => {
  it('skips titles and initials', () => {
    expect(firstName('Prof. Jonas Heller')).toBe('Jonas');
    expect(firstName('Dr. A. Researcher')).toBe('Dr. A. Researcher');
    expect(firstName('Ada Lovelace')).toBe('Ada');
  });
});

describe('video timeline', () => {
  it('splits about 26 seconds over the slides, within bounds', () => {
    expect(videoSlideMs(8)).toBe(3300);
    expect(videoSlideMs(2)).toBe(VIDEO_MAX_SLIDE_MS);
    expect(videoSlideMs(20)).toBe(VIDEO_MIN_SLIDE_MS);
  });

  it('keeps a full story between 20 and 30 seconds, summary held longer', () => {
    const slides = buildStorySlides(review());
    const tl = buildTimeline(slides);
    expect(tl.totalMs).toBeGreaterThanOrEqual(20000);
    expect(tl.totalMs).toBeLessThanOrEqual(30000);
    const last = tl.entries[tl.entries.length - 1];
    expect(last.duration).toBe(tl.entries[0].duration + VIDEO_SUMMARY_BONUS_MS);
    expect(last.start + last.duration).toBe(tl.totalMs);
  });

  it('finds the slide on screen at a time', () => {
    const tl = buildTimeline(buildStorySlides(review()), 1000);
    expect(slideAt(tl, 0)).toEqual({ index: 0, local: 0 });
    expect(slideAt(tl, 1500)).toEqual({ index: 1, local: 500 });
    expect(slideAt(tl, 999999).index).toBe(7);
  });
});

describe('count-up easing', () => {
  it('eases out and ends exactly on the target', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
    expect(countUpValue(196, 0)).toBe(0);
    expect(countUpValue(196, 600, 1200)).toBe(Math.round(196 * easeOutCubic(0.5)));
    expect(countUpValue(196, 1200, 1200)).toBe(196);
    expect(countUpValue(196, 5000)).toBe(196);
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
  it('vivid gives each slide its own colour block; others keep one palette', () => {
    expect(storySkin('vivid', 0).bg).not.toEqual(storySkin('vivid', 1).bg);
    expect(storySkin('vivid', 1).block).not.toBeNull();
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
