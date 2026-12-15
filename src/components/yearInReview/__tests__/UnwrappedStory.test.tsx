import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { UnwrappedStory } from '../UnwrappedStory';
import { exampleReview } from '../../../lib/yearInReview/slides';
import { storySlideMs } from '../../../lib/yearInReview/video';
import { buildStorySlides } from '../../../lib/yearInReview/slides';

vi.mock('../../../lib/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../../../lib/yearInReview/export', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../lib/yearInReview/export')>()),
  embeddedFontCss: () => Promise.resolve(''),
}));

const review = exampleReview(2026);
const STORY_SLIDE_MS = storySlideMs(buildStorySlides(review).length);

function renderStory(props: Partial<Parameters<typeof UnwrappedStory>[0]> = {}) {
  const onClose = vi.fn();
  const onSkipToCard = vi.fn();
  const utils = render(
    <UnwrappedStory
      review={review}
      profileUrl="https://scholarfolio.org/a-researcher"
      sourceLabel="Data: Google Scholar, 14 Dec 2026"
      theme="dark"
      onThemeChange={vi.fn()}
      onClose={onClose}
      onSkipToCard={onSkipToCard}
      reducedMotion={false}
      {...props}
    />
  );
  return { ...utils, onClose, onSkipToCard };
}

const currentSlide = () => screen.getByTestId('story-frame').getAttribute('data-slide');

describe('UnwrappedStory', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('is a modal dialog that starts on the intro slide', () => {
    renderStory();
    expect(screen.getByRole('dialog', { name: /2026 in research/ })).toHaveAttribute('aria-modal', 'true');
    expect(currentSlide()).toBe('intro');
  });

  it('never advances on its own: the visitor sets the pace', () => {
    renderStory();
    act(() => { vi.advanceTimersByTime(STORY_SLIDE_MS * 5); });
    expect(currentSlide()).toBe('intro');
    expect(screen.getByText('Tap to start')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
  });

  it('taps forward on the right, back on the left third', () => {
    renderStory();
    const tap = (x: number) => {
      const zone = screen.getByTestId('story-tap-zone');
      fireEvent.pointerDown(zone, { button: 0, clientX: x, clientY: 300 });
      fireEvent.pointerUp(zone, { button: 0, clientX: x, clientY: 300 });
    };
    tap(300);
    expect(currentSlide()).toBe('published');
    expect(screen.getByText('Tap for more')).toBeInTheDocument();
    tap(300);
    expect(currentSlide()).toBe('academicAge');
  });

  it('goes forward and back with the arrow keys and stays on the first slide', () => {
    renderStory();
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(currentSlide()).toBe('academicAge');
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(currentSlide()).toBe('published');
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(currentSlide()).toBe('intro');
  });

  it('stops on the summary slide with the share options', () => {
    renderStory();
    for (let i = 0; i < 12; i++) fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(currentSlide()).toBe('summary');
    expect(screen.getByRole('heading', { name: "That's a wrap on 2026." })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download image/ })).toBeInTheDocument();
    // Desktop (no share sheet): the primary button opens the platform picker.
    fireEvent.click(screen.getByRole('button', { name: /Share your year/ }));
    expect(screen.getByRole('radiogroup', { name: 'Caption tone' })).toBeInTheDocument();
    expect(screen.getByText(/Tag your co-authors/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Replay/ })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'Card theme' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Replay/ }));
    expect(currentSlide()).toBe('intro');
  });

  it('offers "Unwrap your own year" to visitors and lets the owner hide slides', () => {
    const onUnwrapOwn = vi.fn();
    const onHiddenChange = vi.fn();
    renderStory({ isOwner: false, onUnwrapOwn, onHiddenChange, hidden: ['citations'] });
    for (let i = 0; i < 12; i++) fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(currentSlide()).toBe('summary');
    expect(screen.getByText('Slide 10 of 10')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Unwrap your own year/ }));
    expect(onUnwrapOwn).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Career papers' }));
    expect(onHiddenChange).toHaveBeenCalledWith(['citations', 'total']);
  });

  it('closes on Escape and offers the static card', () => {
    const { onClose, onSkipToCard } = renderStory();
    fireEvent.click(screen.getByRole('button', { name: /Skip to card/ }));
    expect(onSkipToCard).toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('reduced motion: no auto-advance, numbers shown at once, taps still advance', () => {
    renderStory({ reducedMotion: true });
    act(() => { vi.advanceTimersByTime(STORY_SLIDE_MS * 3); });
    expect(currentSlide()).toBe('intro');
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();

    const zone = screen.getByTestId('story-tap-zone');
    fireEvent.pointerDown(zone, { button: 0, clientX: 300, clientY: 300 });
    fireEvent.pointerUp(zone, { button: 0, clientX: 300, clientY: 300 });
    expect(currentSlide()).toBe('published');
    // Final value immediately, no count-up from zero.
    expect(screen.getByText(String(review.publicationsThisYear))).toBeInTheDocument();
    expect(document.querySelector('.story-pop')).toBeNull();
  });
});
