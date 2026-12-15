import { useEffect, useMemo, useState } from 'react';
import { prefersReducedMotion } from '../../lib/motion';
import { buildStorySlides, exampleReview, NON_VIDEO_SLIDES, type StorySlide } from '../../lib/yearInReview/slides';
import { skinVars, storySkin } from '../../lib/yearInReview/storyTheme';
import type { CardTheme } from '../../lib/yearInReview/card';
import { StoryBackdrop, StoryChrome, StorySlideView } from './StorySlideView';

const PREVIEW_MS = 2600;
const THEMES: CardTheme[] = ['vivid', 'dark', 'sport', 'light'];

/**
 * A small looping version of the story with the fictional example
 * researcher, for the landing page. Each loop shows the next theme. Static
 * (one slide, no motion) for visitors who prefer reduced motion.
 */
export function StoryPreview({ className = '' }: { className?: string }) {
  const slides = useMemo(
    // The quiz is interactive; the looping preview shows the rest.
    () => buildStorySlides(exampleReview()).filter((s): s is Exclude<StorySlide, { id: 'summary' }> => s.id !== 'summary' && !NON_VIDEO_SLIDES.includes(s.id)),
    []
  );
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const [step, setStep] = useState(reduced ? 1 : 0);

  useEffect(() => {
    if (reduced) return;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setStep(s => s + 1);
    }, PREVIEW_MS);
    return () => clearInterval(id);
  }, [reduced]);

  const index = step % slides.length;
  const theme = THEMES[Math.floor(step / slides.length) % THEMES.length];
  const skin = storySkin(theme, index);

  return (
    <div
      aria-hidden="true"
      className={`relative aspect-[9/16] overflow-hidden rounded-2xl text-left text-[color:var(--s-text)] shadow-elevated ring-1 ring-black/10 [container-type:inline-size] ${className}`}
      style={skinVars(skin)}
    >
      <StoryBackdrop key={`bg-${step}`} skin={skin} animate={!reduced} slideIndex={index} />
      <StorySlideView key={step} slide={slides[index]} skin={skin} animate={!reduced} />
      <StoryChrome urlLabel="scholarfolio.org/your-name" skin={skin} />
      <div className="absolute inset-x-[4cqw] top-[4cqw] flex gap-[1.5cqw]">
        {slides.map((s, i) => (
          <div key={s.id} className="h-[1.2cqw] flex-1 overflow-hidden rounded-full bg-[var(--s-track)]">
            {i < index || (i === index && reduced) ? (
              <div className="h-full w-full bg-[var(--s-track-fill)]" />
            ) : i === index ? (
              <div key={step} className="story-progress h-full w-full bg-[var(--s-track-fill)] [animation-duration:2600ms]" />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
