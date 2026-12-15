import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { UnwrappedStory } from '../UnwrappedStory';
import { exampleReview } from '../../../lib/yearInReview/slides';
import { OPENALEX_SOURCE } from '../../../lib/yearInReview/storyCopy';
import type { YearInReview } from '../../../lib/yearInReview/compute';
import type { YearExtras } from '../../../lib/yearInReview/openalexExtras';

vi.mock('../../../lib/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../../../lib/yearInReview/export', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../lib/yearInReview/export')>()),
  embeddedFontCss: () => Promise.resolve(''),
}));
// No network in tests: the story never fetches, and nothing may call OpenAlex.
const fetchYearExtras = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/yearInReview/openalexExtras', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../lib/yearInReview/openalexExtras')>()),
  fetchYearExtras,
}));

const full = exampleReview(2026);
/** Short enough that the extras fit under the slide cap. */
const short: YearInReview = { ...full, coAuthors: [], coAuthorsThisYear: 0, coAuthorPapers: [], newCoAuthors: [], coAuthorCards: [], loyalCoAuthor: null, book: null, quiz: null, streak: 0, careerSeries: [], trophies: [], topVenues: null };

const EXTRAS: YearExtras = {
  biggestFans: [{ name: 'Grace Hopper', citations: 4 }, { name: 'Alan Turing', citations: 2 }],
  referenceAge: { median: 21, mean: 25, oldest: { title: 'On computable numbers', year: 1936 }, sampled: 40 },
  topTopics: [{ name: 'Consumer behavior', works: 3 }],
};

function story(review: YearInReview, extras?: YearExtras | null) {
  return (
    <UnwrappedStory
      review={review}
      profileUrl="https://scholarfolio.org/a-researcher"
      sourceLabel="Data: Google Scholar, 14 Dec 2026"
      theme="dark"
      onThemeChange={vi.fn()}
      onClose={vi.fn()}
      onSkipToCard={vi.fn()}
      reducedMotion
      {...(extras === undefined ? {} : { extras })}
    />
  );
}

const currentSlide = () => screen.getByTestId('story-frame').getAttribute('data-slide');

/** Tap through to the summary, recording each content slide's id and markup. */
function walk(): Array<{ id: string; html: string }> {
  const out: Array<{ id: string; html: string }> = [];
  for (let i = 0; i < 30 && currentSlide() !== 'summary'; i++) {
    out.push({ id: currentSlide() ?? '', html: screen.getByTestId('story-frame').innerHTML });
    fireEvent.keyDown(document, { key: 'ArrowRight' });
  }
  return out;
}

function walkWith(review: YearInReview, extras?: YearExtras | null) {
  const { unmount } = render(story(review, extras));
  const steps = walk();
  unmount();
  return steps;
}

describe('story with OpenAlex extras', () => {
  it('renders identically without extras, with null, and with empty extras', () => {
    for (const review of [full, short]) {
      const base = walkWith(review);
      expect(base.length).toBeGreaterThan(3);
      expect(walkWith(review, null)).toEqual(base);
      expect(walkWith(review, { biggestFans: [], referenceAge: null, topTopics: [] })).toEqual(base);
      expect(base.map(s => s.html).join('')).not.toContain(OPENALEX_SOURCE);
    }
    expect(fetchYearExtras).not.toHaveBeenCalled();
  });

  it('a full story keeps every regular slide and adds the extras on top', () => {
    // Slide colours follow position, so compare which slides play, not markup.
    const regular = walkWith(full).map(s => s.id);
    const withExtras = walkWith(full, EXTRAS);
    expect(withExtras.map(s => s.id).filter(id => !['fans', 'references', 'topics'].includes(id))).toEqual(regular);
    expect(withExtras.map(s => s.id)).toEqual(expect.arrayContaining(['fans', 'references', 'topics']));
  });

  it('shows the three slides, each with the OpenAlex source note, when they fit', () => {
    render(story(short, EXTRAS));
    const ids = walk().map(s => s.id);
    expect(ids).toEqual(expect.arrayContaining(['fans', 'references', 'topics']));
  });

  it('source note and copy on each OpenAlex slide', () => {
    render(story(short, EXTRAS));
    const seen: string[] = [];
    for (let i = 0; i < 30 && currentSlide() !== 'summary'; i++) {
      const id = currentSlide() ?? '';
      const source = screen.queryByTestId('story-source');
      if (id === 'fans' || id === 'references' || id === 'topics') {
        expect(source).toHaveTextContent(OPENALEX_SOURCE);
        seen.push(id);
      } else {
        expect(source).toBeNull();
      }
      if (id === 'fans') {
        expect(screen.getByText('Grace Hopper')).toBeInTheDocument();
        expect(screen.getByText('Cited you 4 times in 2026')).toBeInTheDocument();
        expect(screen.getByText('Someone has been reading your work very closely.')).toBeInTheDocument();
      }
      if (id === 'references') {
        expect(screen.getByText('Standing on the shoulders of giants. Very old, very tall giants.')).toBeInTheDocument();
        expect(screen.getByText('Oldest work you cited: “On computable numbers” (1936).')).toBeInTheDocument();
      }
      fireEvent.keyDown(document, { key: 'ArrowRight' });
    }
    expect(seen.sort()).toEqual(['fans', 'references', 'topics']);
  });

  it('freezes the slide list at open: extras arriving mid-story change nothing', () => {
    const baseline = walkWith(short, null).map(s => s.id);
    const { rerender, unmount } = render(story(short, null));
    const counter = () => screen.getByText(/^Slide \d+ of \d+$/).textContent;
    // Two slides in, the extras arrive.
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    const at = currentSlide();
    const before = counter();
    expect(before).toBe(`Slide 3 of ${baseline.length + 1}`);
    rerender(story(short, EXTRAS));
    expect(currentSlide()).toBe(at);
    expect(counter()).toBe(before);
    expect(walk().map(s => s.id)).toEqual(baseline.slice(2));
    unmount();
    // The next open uses them.
    const next = walkWith(short, EXTRAS).map(s => s.id);
    expect(next).toEqual(expect.arrayContaining(['fans', 'references', 'topics']));
    expect(next.filter(id => id !== 'fans' && id !== 'references' && id !== 'topics')).toEqual(baseline);
  });
});
