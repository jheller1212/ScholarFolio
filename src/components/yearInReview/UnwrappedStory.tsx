import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, LayoutTemplate, ListOrdered, X } from 'lucide-react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { prefersReducedMotion } from '../../lib/motion';
import { trackEvent } from '../../lib/analytics';
import { applyHidden, buildAllStorySlides, capStorySlides, maskReview, type StorySlideId } from '../../lib/yearInReview/slides';
import { slideReceipts, type Receipts } from '../../lib/yearInReview/storyCopy';
import { skinVars, storySkin } from '../../lib/yearInReview/storyTheme';
import { StoryBackdrop, StoryChrome, StorySlideView } from './StorySlideView';
import { StorySummary } from './StorySummary';
import type { CardTheme } from '../../lib/yearInReview/card';
import type { YearInReview } from '../../lib/yearInReview/compute';
import type { YearExtras } from '../../lib/yearInReview/openalexExtras';

interface UnwrappedStoryProps {
  review: YearInReview;
  /** Canonical public profile URL (vanity slug when claimed). */
  profileUrl: string;
  /** e.g. "Data: Google Scholar, 14 Dec 2026". */
  sourceLabel: string;
  theme: CardTheme;
  onThemeChange: (theme: CardTheme) => void;
  onClose: () => void;
  /** Opens the static card editor (YearInReviewModal). */
  onSkipToCard: () => void;
  /** Slides the researcher left out (also dropped from the card and video). */
  hidden?: StorySlideId[];
  onHiddenChange?: (hidden: StorySlideId[]) => void;
  /** True when the signed-in viewer owns this profile; false/null: a visitor. */
  isOwner?: boolean | null;
  /** Visitors: start the "unwrap your own year" flow. */
  onUnwrapOwn?: () => void;
  /**
   * Optional OpenAlex extras (biggest fans, reference age, topics). Read once,
   * when the story opens: data that arrives later never adds or removes slides
   * mid-story; it is used the next time the story opens.
   */
  extras?: YearExtras | null;
  /** Test hook: force the reduced-motion path. */
  reducedMotion?: boolean;
}

const EMPTY: StorySlideId[] = [];
const SWIPE_PX = 50;

/**
 * The "unwrapped" year: full-screen story slides with segmented progress
 * bars, ending on the shareable card. The visitor sets the pace, like a
 * Strava or Spotify recap: tap or click to continue, tap the left third to go
 * back, swipe, or use the arrow keys. Nothing advances on its own; the timed
 * version lives in the downloadable video. With reduced motion the numbers
 * appear at once.
 */
export function UnwrappedStory({ review, profileUrl, sourceLabel, theme, onThemeChange, onClose, onSkipToCard, hidden = EMPTY, onHiddenChange, isOwner = null, onUnwrapOwn, extras = null, reducedMotion }: UnwrappedStoryProps) {
  // Frozen at open so slide indices never shift while someone is tapping through.
  const [openedExtras] = useState(extras);
  const allSlides = useMemo(() => buildAllStorySlides(review, openedExtras), [review, openedExtras]);
  const slides = useMemo(() => capStorySlides(applyHidden(allSlides, hidden)), [allSlides, hidden]);
  const shownReview = useMemo(() => maskReview(review, hidden), [review, hidden]);
  const reduced = useMemo(() => reducedMotion ?? prefersReducedMotion(), [reducedMotion]);
  // The current slide is tracked by id (ids are unique within a story), so
  // hiding or showing slides from the summary never moves the viewer.
  const [currentId, setCurrentId] = useState<StorySlideId>('intro');
  const [replayKey, setReplayKey] = useState(0);
  const [busy, setBusy] = useState(false);
  // "See all" overlay, tied to the slide it was opened on.
  const [receiptsFor, setReceiptsFor] = useState<StorySlideId | null>(null);
  const seeAllRef = useRef<HTMLButtonElement>(null);
  const receiptsOpen = receiptsFor !== null && receiptsFor === currentId;
  const closeReceipts = useCallback(() => {
    setReceiptsFor(null);
    setTimeout(() => seeAllRef.current?.focus(), 0);
  }, []);
  // Escape closes the overlay first, then the story.
  const trapRef = useFocusTrap<HTMLDivElement>(() => (receiptsOpen ? closeReceipts() : onClose()), true);
  const pointerRef = useRef<{ x: number; y: number; holdTimer: ReturnType<typeof setTimeout> | null; wasHeld: boolean } | null>(null);

  const last = slides.length - 1;
  const found = slides.findIndex(s => s.id === currentId);
  const index = found >= 0 ? found : 0;
  const slide = slides[index];
  const onSummary = slide.id === 'summary';
  const receipts = useMemo(() => slideReceipts(slide), [slide]);
  const urlLabel = profileUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');

  const go = useCallback((delta: number) => {
    setCurrentId(id => {
      const i = Math.max(0, slides.findIndex(s => s.id === id));
      const next = Math.min(last, Math.max(0, i + delta));
      if (next === i && delta < 0) setReplayKey(k => k + 1); // restart the first slide
      return slides[next].id;
    });
  }, [last, slides]);

  const replay = useCallback(() => {
    setCurrentId('intro');
    setReplayKey(k => k + 1);
    trackEvent('year_in_review_story_replay', { year: review.year });
  }, [review.year]);

  useEffect(() => {
    trackEvent('year_in_review_story_open', { year: review.year, slides: slides.length });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per open
  }, []);

  useEffect(() => {
    if (onSummary) trackEvent('year_in_review_story_complete', { year: review.year });
  }, [onSummary, review.year]);

  // Lock page scroll behind the story.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Arrow keys move between slides (Escape is handled by the focus trap).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (busy || receiptsOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [go, busy, receiptsOpen]);

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    pointerRef.current = { x: e.clientX, y: e.clientY, holdTimer: null, wasHeld: false };
  };

  const endPointer = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const p = pointerRef.current;
    pointerRef.current = null;
    if (!p) return;
    if (cancelled) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      go(dx < 0 ? 1 : -1);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    go(rect.width > 0 && x < rect.width / 3 ? -1 : 1);
  };

  const skin = storySkin(theme, index);

  return createPortal(
    <div
      ref={trapRef}
      role="dialog"
      aria-modal="true"
      aria-label={`${review.name}: ${review.year} in research`}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/90 backdrop-blur-sm"
    >
      {/* Desktop arrows outside the frame */}
      <button
        type="button"
        onClick={() => go(-1)}
        disabled={index === 0 || busy}
        aria-label="Previous slide"
        className="absolute left-4 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30 sm:flex"
      >
        <ChevronLeft className="h-6 w-6" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => go(1)}
        disabled={onSummary || busy}
        aria-label="Next slide"
        className="absolute right-4 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30 sm:flex"
      >
        <ChevronRight className="h-6 w-6" aria-hidden="true" />
      </button>

      <div
        data-testid="story-frame"
        data-slide={slide.id}
        className={`story-frame-height relative w-full select-none overflow-hidden text-[color:var(--s-text)] [container-type:inline-size] sm:w-auto sm:aspect-[9/16] sm:rounded-2xl sm:shadow-2xl`}
        style={skinVars(skin)}
      >
        <StoryBackdrop key={`bg-${index}-${replayKey}-${theme}`} skin={skin} animate={!reduced} slideIndex={index} summary={onSummary} />

        {onSummary ? (
          <StorySummary
            review={shownReview}
            slides={slides}
            allSlides={allSlides}
            hidden={hidden}
            onHiddenChange={onHiddenChange}
            isOwner={isOwner}
            onUnwrapOwn={onUnwrapOwn}
            theme={theme}
            onThemeChange={onThemeChange}
            profileUrl={profileUrl}
            urlLabel={urlLabel}
            sourceLabel={sourceLabel}
            onReplay={replay}
            onBusyChange={setBusy}
          />
        ) : (
          <>
            <div aria-live="polite" aria-atomic="true">
              <StorySlideView key={`${index}-${replayKey}`} slide={slide} skin={skin} animate={!reduced} />
            </div>
            <StoryChrome urlLabel={urlLabel} skin={skin} />
            <p aria-hidden="true" className={`pointer-events-none absolute bottom-[7.6cqw] right-[6cqw] inline-flex items-center gap-1 text-[3.4cqw] font-semibold text-[color:var(--s-muted)] ${index === 0 && !reduced ? 'animate-pulse' : ''}`}>
              {index === 0 ? 'Tap to start' : 'Tap for more'}
              <ChevronRight className="h-[4cqw] w-[4cqw]" />
            </p>
            {/* Tap zones: left third goes back, the rest forward; swipe moves. */}
            <div
              data-testid="story-tap-zone"
              className="absolute inset-x-0 bottom-0 top-[18cqw] cursor-pointer touch-pan-y"
              onPointerDown={onPointerDown}
              onPointerUp={e => endPointer(e, false)}
              onPointerCancel={e => endPointer(e, true)}
              onPointerLeave={e => { if (pointerRef.current) endPointer(e, true); }}
              onContextMenu={e => e.preventDefault()}
            />
            {receipts && receipts.items.length > 0 && (
              <button
                ref={seeAllRef}
                type="button"
                onPointerDown={e => e.stopPropagation()}
                onPointerUp={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); setReceiptsFor(slide.id); }}
                aria-haspopup="dialog"
                className="absolute bottom-[15cqw] right-[6cqw] z-20 inline-flex items-center gap-[1.4cqw] rounded-full bg-[var(--s-bg1)] px-[3cqw] py-[1.4cqw] text-[3.6cqw] font-semibold text-[color:var(--s-text)] shadow-sm ring-1 ring-[color:var(--s-track)] hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--s-accent)]"
              >
                <ListOrdered className="h-[4cqw] w-[4cqw]" aria-hidden="true" />
                See all
              </button>
            )}
            {receiptsOpen && receipts && <ReceiptsOverlay receipts={receipts} onClose={closeReceipts} />}
          </>
        )}

        {/* Progress segments and controls */}
        <div className="absolute inset-x-0 top-0 z-10 px-[4cqw] pt-[max(env(safe-area-inset-top),12px)]">
          <div className="flex gap-1" aria-hidden="true">
            {slides.map((s, i) => (
              <div key={`${s.id}-${i}`} className="h-1 flex-1 overflow-hidden rounded-full bg-[var(--s-track)]">
                {i <= index && <div className="h-full w-full bg-[var(--s-track-fill)]" />}
              </div>
            ))}
          </div>
          <p className="sr-only" aria-live="polite">Slide {index + 1} of {slides.length}</p>
          <div className="mt-2 flex items-center justify-end gap-1">
            {!onSummary && <button
              type="button"
              onClick={onSkipToCard}
              disabled={busy}
              className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold hover:bg-black/15 disabled:opacity-50"
            >
              <LayoutTemplate className="h-4 w-4" aria-hidden="true" />
              Skip to card
            </button>}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-black/15"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** The full list behind a list slide, over the slide; scrolls, closes with the button or Escape. */
function ReceiptsOverlay({ receipts, onClose }: { receipts: Receipts; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { closeRef.current?.focus(); }, []);
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-receipts-title"
      data-testid="story-receipts"
      onPointerDown={stop}
      onPointerUp={stop}
      onClick={stop}
      className="absolute inset-0 z-30 flex flex-col bg-[var(--s-bg1)] px-[6cqw] pb-[6cqw] pt-[22cqw] text-[color:var(--s-text)]"
    >
      <div className="flex items-start justify-between gap-[3cqw]">
        <h2 id="story-receipts-title" className="text-[5.6cqw] font-bold leading-tight">{receipts.title}</h2>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close list"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-black/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--s-accent)]"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <ol className="mt-[3cqw] min-h-0 flex-1 space-y-[2cqw] overflow-y-auto overscroll-contain pr-[1cqw]" tabIndex={0} aria-label={receipts.title}>
        {receipts.items.map((it, i) => (
          <li key={`${it.label}-${i}`} className="flex items-baseline gap-[2.6cqw] border-b border-[color:var(--s-track)] pb-[2cqw]">
            <span className="w-[7cqw] shrink-0 text-right text-[3.6cqw] font-bold tabular-nums text-[color:var(--s-accent)]">{i + 1}</span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-[1.6cqw]">
                <span className="truncate text-[4.4cqw] font-bold">{it.label}</span>
                {it.tag && <span className="shrink-0 rounded-full bg-[var(--s-accent)] px-[1.2cqw] py-[0.2cqw] text-[2.4cqw] font-bold uppercase leading-none tracking-[0.06em] text-[color:var(--s-bg1)]">{it.tag}</span>}
              </span>
              <span className="block text-[3.4cqw] text-[color:var(--s-muted)]">{it.detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
