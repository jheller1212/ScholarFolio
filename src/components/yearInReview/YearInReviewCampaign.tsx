import { ArrowDown, Film, Gift, Link2, MousePointerClick, Play, Search, Share2, ShieldCheck } from 'lucide-react';
import { NameSearchInput } from '../NameSearchInput';
import { StoryPreview } from './StoryPreview';

interface YearInReviewCampaignProps {
  year: number;
  loading: boolean;
  /** Name search; the chosen profile opens with its story playing. */
  onSearchName: (name: string) => void;
  /** Opens the example profile with its story playing. */
  onWatchExample: () => void;
}

const IN_YOUR_STORY: Array<{ title: string; line: string }> = [
  { title: 'Your papers', line: 'Everything that made it out of "under review".' },
  { title: 'Guess your hit', line: 'Which paper did people cite most? Make a guess first.' },
  { title: 'The evergreen', line: 'An older paper that is still pulling its weight.' },
  { title: 'Co-author cards', line: 'Your collaborators as trading cards. Collect them all.' },
  { title: 'Your network', line: 'Who wrote with whom, drawn as a constellation.' },
  { title: 'Trophy case', line: 'Milestones you passed. Nobody else\'s, just yours.' },
  { title: 'Researcher type', line: 'Team Player? Slow Burner? Always a compliment.' },
  { title: 'Your year as a book', line: 'Your paper titles, turned into a book title.' },
];

const STEPS: Array<{ icon: typeof Search; title: string; line: string }> = [
  { icon: Search, title: 'Find yourself', line: 'Type your name. Google Scholar, ORCID and OpenAlex all work.' },
  { icon: MousePointerClick, title: 'Tap through your year', line: 'A short story about your research, at your own pace.' },
  { icon: Share2, title: 'Share it', line: 'Post the card or the 30-second video, or just send the link.' },
];

/**
 * The full campaign landing page for the year in review, shown at the top of
 * the site during December (see lib/yearInReview/campaign.ts). Afterwards the
 * landing page falls back to the compact LandingYearInReview block.
 */
export function YearInReviewCampaign({ year, loading, onSearchName, onWatchExample }: YearInReviewCampaignProps) {
  return (
    <section
      id="year-in-review"
      aria-labelledby="yir-campaign-title"
      className="relative scroll-mt-14 overflow-hidden bg-gradient-to-br from-[#0f172a] via-[#1e293b] to-[#1f5c5c] text-white"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#5eb5b5]/20 blur-3xl" />
        <div className="absolute -bottom-32 right-0 h-96 w-96 rounded-full bg-[#b5175e]/25 blur-3xl" />
        <div className="absolute right-1/3 top-1/3 h-56 w-56 rounded-full bg-[#f59e0b]/10 blur-3xl" />
      </div>

      {/* Hero */}
      <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-10 sm:px-6 sm:pt-16 md:grid-cols-[1fr_auto] md:pb-20">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#8fd3d3]">
            <Gift className="h-3.5 w-3.5" aria-hidden="true" /> Free · No account · {year} edition
          </p>
          <h1 id="yir-campaign-title" className="mt-4 font-serif text-5xl font-bold leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
            Your {year} in research,
            <br />
            <span className="text-[#5eb5b5]">unwrapped.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-white/80 sm:text-lg">
            Your papers, your citations, the paper that kept getting cited and everyone you wrote with, as a short story you tap through. Then post it, or just send the link to your co-authors.
          </p>
          <div className="relative z-[6] mt-7 max-w-xl text-gray-900">
            <NameSearchInput onSearch={onSearchName} isLoading={loading} />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
            <button
              type="button"
              onClick={onWatchExample}
              disabled={loading}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20 disabled:opacity-50"
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" /> Watch an example
            </button>
            <span className="text-xs text-white/60">Takes about a minute. Nothing to install.</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onWatchExample}
          disabled={loading}
          aria-label="Watch an example year in review"
          className="mx-auto w-[220px] rotate-[-3deg] rounded-[28px] shadow-2xl ring-1 ring-white/15 transition-transform hover:rotate-0 hover:scale-[1.02] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white sm:w-[260px]"
        >
          <StoryPreview />
        </button>
      </div>

      {/* What's in it */}
      <div className="relative border-t border-white/10 bg-black/15">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <h2 className="font-serif text-2xl font-bold sm:text-3xl">What is in your story</h2>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {IN_YOUR_STORY.map(item => (
              <li key={item.title} className="rounded-xl bg-white/[0.06] p-4 ring-1 ring-white/10">
                <p className="font-semibold text-[#8fd3d3]">{item.title}</p>
                <p className="mt-1 text-sm text-white/75">{item.line}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* How it works + promise */}
      <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr]">
        <div>
          <h2 className="font-serif text-2xl font-bold sm:text-3xl">Three taps, roughly</h2>
          <ol className="mt-6 space-y-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#5eb5b5]/20 text-[#8fd3d3]">
                  <step.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-semibold">{i + 1}. {step.title}</p>
                  <p className="text-sm text-white/75">{step.line}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-white/70">
            <span className="inline-flex items-center gap-1.5"><Film className="h-4 w-4" aria-hidden="true" /> 30-second video</span>
            <span className="inline-flex items-center gap-1.5"><Share2 className="h-4 w-4" aria-hidden="true" /> LinkedIn, Bluesky, X, Threads</span>
            <span className="inline-flex items-center gap-1.5"><Link2 className="h-4 w-4" aria-hidden="true" /> A link to send</span>
          </p>
        </div>
        <div className="rounded-2xl bg-white/[0.07] p-6 ring-1 ring-white/15">
          <ShieldCheck className="h-7 w-7 text-[#8fd3d3]" aria-hidden="true" />
          <h2 className="mt-3 font-serif text-2xl font-bold">It never ranks you</h2>
          <p className="mt-2 text-sm leading-relaxed text-white/80">
            No leaderboards, no percentiles, no comparing you with anyone else. Research has seasons, and a quiet year is still a year of work. This is your year, told kindly.
          </p>
        </div>
      </div>

      <div className="relative border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-10 text-center sm:px-6">
          <p className="font-serif text-2xl font-bold sm:text-3xl">Ready for your {year}?</p>
          <div className="relative z-[6] w-full max-w-xl text-left text-gray-900">
            <NameSearchInput onSearch={onSearchName} isLoading={loading} />
          </div>
          <a href="#scholarfolio" className="mt-2 inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[#8fd3d3] hover:text-white">
            Or see everything else ScholarFolio does <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
