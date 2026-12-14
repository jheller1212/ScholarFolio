import { Play, Sparkles } from 'lucide-react';
import { NameSearchInput } from '../NameSearchInput';
import { StoryPreview } from './StoryPreview';

interface LandingYearInReviewProps {
  year: number;
  loading: boolean;
  /** Name search; the chosen profile opens with its story playing. */
  onSearchName: (name: string) => void;
  /** Opens the example profile with its story playing. */
  onWatchExample: () => void;
}

/** Hero-level "Your year in review" block at the top of the landing page. */
export function LandingYearInReview({ year, loading, onSearchName, onWatchExample }: LandingYearInReviewProps) {
  return (
    <section
      id="year-in-review"
      aria-labelledby="landing-yir-title"
      className="animate-fade-up relative mx-auto w-full max-w-4xl scroll-mt-20 overflow-visible rounded-2xl border border-[#2d7d7d]/20 bg-gradient-to-br from-[#0f172a] via-[#1e293b] to-[#1f5c5c] p-4 text-left text-white shadow-elevated sm:p-6 dark:border-[#5bbdbd]/25"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
        <div className="absolute -left-16 -top-20 h-56 w-56 rounded-full bg-[#5eb5b5]/20 blur-2xl" />
        <div className="absolute -bottom-24 right-1/3 h-56 w-56 rounded-full bg-[#b5175e]/25 blur-2xl" />
      </div>
      <div className="relative grid grid-cols-[1fr_auto] items-start gap-x-4 gap-y-4 sm:gap-x-6">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#8fd3d3]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> New for {year}
          </p>
          <h2 id="landing-yir-title" className="mt-2 font-serif text-3xl font-bold leading-[1.05] sm:text-5xl">
            Your {year} <span className="text-[#5eb5b5]">in review</span>
          </h2>
          <p className="mt-2 max-w-md text-sm text-white/75 sm:text-base">
            Your papers, citations and co-authors of the year as a short animated story, with a card and video to post. Free, no account needed.
          </p>
        </div>
        <button
          type="button"
          onClick={onWatchExample}
          disabled={loading}
          aria-label="Watch an example year in review"
          className="w-[92px] rounded-2xl transition-transform hover:scale-[1.02] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:row-span-2 sm:w-[170px]"
        >
          <StoryPreview />
        </button>
        <div className="relative z-[6] col-span-2 max-w-md sm:col-span-1">
          <div className="text-gray-900">
            <NameSearchInput onSearch={onSearchName} isLoading={loading} />
          </div>
          <button
            type="button"
            onClick={onWatchExample}
            disabled={loading}
            className="mt-2 inline-flex min-h-[40px] items-center gap-2 rounded-full px-1 text-sm font-semibold text-[#8fd3d3] hover:text-white disabled:opacity-50"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" /> Watch an example
          </button>
        </div>
      </div>
    </section>
  );
}
