import { describe, it, expect, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { UnwrappedStory } from '../UnwrappedStory';
import { exampleReview } from '../../../lib/yearInReview/slides';

vi.mock('../../../lib/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../../../lib/yearInReview/export', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../lib/yearInReview/export')>()),
  embeddedFontCss: () => Promise.resolve(''),
}));

const review = exampleReview(2026);

function renderStory() {
  const onClose = vi.fn();
  render(
    <UnwrappedStory
      review={review}
      profileUrl="https://scholarfolio.org/a-researcher"
      sourceLabel="Data: Google Scholar, 14 Dec 2026"
      theme="dark"
      onThemeChange={vi.fn()}
      onClose={onClose}
      onSkipToCard={vi.fn()}
      reducedMotion
    />
  );
  return { onClose };
}

const currentSlide = () => screen.getByTestId('story-frame').getAttribute('data-slide');

function goTo(id: string) {
  for (let i = 0; i < 20 && currentSlide() !== id; i++) fireEvent.keyDown(document, { key: 'ArrowRight' });
  expect(currentSlide()).toBe(id);
}

function tapForward() {
  const zone = screen.getByTestId('story-tap-zone');
  fireEvent.pointerDown(zone, { button: 0, clientX: 300, clientY: 300 });
  fireEvent.pointerUp(zone, { button: 0, clientX: 300, clientY: 300 });
}

describe('guess-first quiz', () => {
  it('reveals a kind line on a wrong guess without advancing; the next tap continues to the answer', () => {
    renderStory();
    goTo('quiz');
    const quiz = screen.getByTestId('story-quiz');
    const options = within(quiz).getAllByRole('button');
    expect(options).toHaveLength(3);
    const wrong = options.find(o => o.textContent !== review.mostCitedThisYear?.title);
    if (!wrong) throw new Error('expected a wrong option');
    fireEvent.pointerDown(wrong, { button: 0 });
    fireEvent.pointerUp(wrong, { button: 0 });
    fireEvent.click(wrong);
    expect(screen.getByText('Close! Your readers had other ideas.')).toBeInTheDocument();
    expect(currentSlide()).toBe('quiz');
    expect(wrong).toHaveAttribute('aria-pressed', 'true');
    // A second pick changes nothing once revealed.
    fireEvent.click(options.find(o => o.textContent === review.mostCitedThisYear?.title) as HTMLElement);
    expect(screen.queryByText('Spot on. You know your readers.')).toBeNull();
    tapForward();
    expect(currentSlide()).toBe('mostCited');
  });

  it('cheers a right guess', () => {
    renderStory();
    goTo('quiz');
    fireEvent.click(screen.getByRole('button', { name: review.mostCitedThisYear?.title }));
    expect(screen.getByText('Spot on. You know your readers.')).toBeInTheDocument();
    expect(currentSlide()).toBe('quiz');
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    expect(currentSlide()).toBe('mostCited');
  });

  it('starts fresh when the viewer comes back', () => {
    renderStory();
    goTo('quiz');
    fireEvent.click(screen.getByRole('button', { name: review.mostCitedThisYear?.title }));
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.keyDown(document, { key: 'ArrowLeft' });
    expect(currentSlide()).toBe('quiz');
    expect(screen.queryByText('Spot on. You know your readers.')).toBeNull();
  });
});

describe('receipts overlay', () => {
  it('opens the full list from "See all" without advancing, and closes with Escape', () => {
    const { onClose } = renderStory();
    expect(screen.queryByRole('button', { name: 'See all' })).toBeNull();
    goTo('coauthors');
    const seeAll = screen.getByRole('button', { name: 'See all' });
    fireEvent.pointerDown(seeAll, { button: 0 });
    fireEvent.pointerUp(seeAll, { button: 0 });
    fireEvent.click(seeAll);
    expect(currentSlide()).toBe('coauthors');
    const dialog = screen.getByRole('dialog', { name: 'All 7 co-authors in 2026' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(7);
    expect(within(dialog).getByRole('button', { name: 'Close list' })).toHaveFocus();
    // Arrow keys and taps inside the overlay do not move the story.
    fireEvent.keyDown(document, { key: 'ArrowRight' });
    fireEvent.pointerDown(dialog, { button: 0, clientX: 300, clientY: 300 });
    fireEvent.pointerUp(dialog, { button: 0, clientX: 300, clientY: 300 });
    expect(currentSlide()).toBe('coauthors');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('story-receipts')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    act(() => { /* flush the focus return */ });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the trading cards and every co-author behind them; the close button works', () => {
    renderStory();
    goTo('cards');
    expect(screen.getAllByText('J. de Vries').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'See all' }));
    const dialog = screen.getByRole('dialog', { name: 'Every co-author, all-time' });
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(review.coAuthorCards.length);
    expect(within(dialog).getByText('9 papers · 640 citations · since 2016')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close list' }));
    expect(screen.queryByTestId('story-receipts')).toBeNull();
    tapForward();
    expect(currentSlide()).toBe('venues');
    fireEvent.click(screen.getByRole('button', { name: 'See all' }));
    expect(screen.getByRole('dialog', { name: 'Every venue in 2026' })).toBeInTheDocument();
  });
});
