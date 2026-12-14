import { useState } from 'react';
import { Play, Sparkles, X } from 'lucide-react';
import { dismissReviewBanner, isReviewBannerDismissed } from '../../lib/yearInReview/autoplay';
import { firstName } from '../../lib/yearInReview/slides';

interface YearInReviewBannerProps {
  name: string;
  year: number;
  onPlay: () => void;
}

/** Highlighted call to action near the top of a profile; dismissible per session. */
export function YearInReviewBanner({ name, year, onPlay }: YearInReviewBannerProps) {
  const [dismissed, setDismissed] = useState(() => isReviewBannerDismissed());
  if (dismissed) return null;

  return (
    <section
      aria-label={`${year} in review`}
      className="relative mb-4 overflow-hidden rounded-2xl bg-gradient-to-r from-[#1f5c5c] via-[#2d7d7d] to-[#3d9494] p-4 pr-12 text-white shadow-elevated sm:p-5 sm:pr-14 dark:from-[#143f3f] dark:via-[#1f5c5c] dark:to-[#2d7d7d]"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-white/10" />
      <div aria-hidden="true" className="pointer-events-none absolute right-24 -bottom-16 h-32 w-32 rounded-full bg-[#c6ff3d]/15" />
      <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-white/15">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-serif text-lg font-bold leading-tight sm:text-xl">See {firstName(name)}&rsquo;s {year} in review</p>
            <p className="mt-0.5 text-sm text-white/80">Papers, citations and co-authors of the year as a short animated story, ready to share.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onPlay}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 self-start rounded-full bg-white px-5 py-2 text-sm font-semibold text-[#1f5c5c] shadow-sm transition-transform hover:scale-[1.03] sm:self-auto"
        >
          <Play className="h-4 w-4 fill-current" aria-hidden="true" />
          Play
        </button>
      </div>
      <button
        type="button"
        onClick={() => { dismissReviewBanner(); setDismissed(true); }}
        aria-label="Dismiss year in review banner"
        className="absolute right-2 top-2 flex h-10 w-10 items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </section>
  );
}
