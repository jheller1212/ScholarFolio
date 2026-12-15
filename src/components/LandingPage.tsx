import React, { useState, useEffect, useRef } from 'react';
import { CheckCircle, BarChart, BookOpen, ArrowRight, Menu, X, ExternalLink, Link, Globe, Gauge, TrendingUp, Unlock, Gift } from 'lucide-react';
import { SearchBar } from './SearchBar';
import { ScholarSearchModal } from './ScholarSearchModal';
import { NameSearchInput } from './NameSearchInput';
import { ThemeToggle } from './ThemeToggle';
import { openAuthDialog } from '../lib/openAuth';
import { useAuth } from '../contexts/AuthContext';
import { MONTHLY_FREE_LOOKUPS } from '../lib/constants';
import { Logo } from './Logo';
import { LandingSeoSections } from './LandingSeoSections';
import { ExamplePortfolioCard } from './ExamplePortfolioCard';
import { LandingYearInReview } from './yearInReview/LandingYearInReview';
import { requestReviewAutoplay } from '../lib/yearInReview/autoplay';
import { isCampaignActive } from '../lib/yearInReview/campaign';
import { YearInReviewCampaign } from './yearInReview/YearInReviewCampaign';

interface LandingPageProps {
  /** bypassCredits: the example portfolio is a demo and never spends a lookup. */
  onSearch: (url: string, bypassCredits?: boolean) => void;
  loading: boolean;
  error?: string | null;
  onNavigate?: (page: 'home' | 'about' | 'terms' | 'privacy' | 'changelog') => void;
  authControls?: React.ReactNode;
}

function useScrollReveal() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            // Stagger children
            const children = entry.target.querySelectorAll('.scroll-reveal');
            children.forEach((child, i) => {
              setTimeout(() => {
                child.classList.add('revealed');
              }, i * 80);
            });
            // Also reveal the container itself
            entry.target.classList.add('revealed');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return ref;
}

const EXAMPLE_PROFILE_URL = 'https://scholar.google.com/citations?user=NOSPtp8AAAAJ';

/** Why an account is worth it, with the button right there. Hidden when signed in. */
function AccountPitch() {
  const { user } = useAuth();
  if (user) return null;
  return (
    <div className="animate-fade-up animate-delay-350 mt-6 mx-auto max-w-xl rounded-xl border border-[#2d7d7d]/25 bg-white/70 dark:bg-slate-800/60 px-4 py-3 text-left flex flex-col sm:flex-row sm:items-center gap-3">
      <p className="text-sm text-[#334155] dark:text-gray-300 flex-1">
        <span className="font-semibold text-[#1e293b] dark:text-gray-100">Free account:</span> {MONTHLY_FREE_LOOKUPS} fresh lookups a month, your own link at scholarfolio.org/your-name, and you can correct your data.
      </p>
      <button
        type="button"
        onClick={() => openAuthDialog({ signUp: true, context: 'landing' })}
        className="shrink-0 inline-flex items-center justify-center rounded-lg bg-[#2d7d7d] hover:bg-[#1f5c5c] px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white transition-colors"
      >
        Create free account
      </button>
    </div>
  );
}

export function LandingPage({ onSearch, loading, error, onNavigate, authControls }: LandingPageProps) {
  const [showScholarSearch, setShowScholarSearch] = useState(false);
  const [initialSearchQuery, setInitialSearchQuery] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const featuresRef = useScrollReveal();
  const ctaRef = useScrollReveal();
  // A name search started from the year-in-review block opens the chosen
  // profile with its story playing.
  const reviewYear = new Date().getFullYear();
  // December: the page leads with the full year-in-review campaign; from
  // 1 January it falls back to the compact block and sells ScholarFolio.
  const campaign = isCampaignActive();
  const HeroTitle = campaign ? 'h2' : 'h1';
  const searchForReviewRef = useRef(false);
  const openSearch = (q: string, forReview: boolean) => {
    searchForReviewRef.current = forReview;
    setInitialSearchQuery(q);
    setShowScholarSearch(true);
  };
  const watchExampleReview = () => {
    requestReviewAutoplay(reviewYear);
    onSearch(EXAMPLE_PROFILE_URL, true);
  };

  return (
    <main className="flex-1 mesh-bg">
      {/* Navbar */}
      <nav className="border-b border-gray-200/60 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/60 backdrop-blur-lg sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            {/* Build time lives in a hover title (not invisible text) so deploys can
                still be checked without screen readers announcing a timestamp. */}
            <span title={`Build ${new Date(__BUILD_TIME__).toLocaleString()}`} className="flex">
              <Logo size={28} />
            </span>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-gray-900 dark:text-gray-100 text-sm tracking-tight">ScholarFolio</span>
              <span className="text-[11px] text-[#94a3b8] hidden sm:inline">Your research, at a glance</span>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-5">
            <a href="#year-in-review" className="nav-link inline-flex items-center gap-1 text-xs font-semibold text-[#2d7d7d] dark:text-[#5bbdbd] hover:text-[#1f5c5c] dark:hover:text-white transition-colors">
              <Gift className="h-3.5 w-3.5" aria-hidden="true" />
              {reviewYear} in review
            </a>
            <a href="#features" className="nav-link text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 transition-colors">
              What it shows
            </a>
            <button onClick={() => onNavigate?.('about')} className="nav-link text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 transition-colors">
              About
            </button>
            <a
              href="https://github.com/jheller1212/ScholarFolio"
              target="_blank"
              rel="noopener noreferrer"
              className="nav-link text-xs font-medium text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 transition-colors inline-flex items-center gap-1"
            >
              GitHub <ExternalLink className="h-3 w-3" />
            </a>
            <ThemeToggle />
            {authControls && (
              <>
                <div className="h-4 w-px bg-gray-200 dark:bg-slate-700" />
                {authControls}
              </>
            )}
          </div>
          <div className="sm:hidden flex items-center gap-1 min-w-0">
            {authControls}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-1.5 min-h-[40px] min-w-[40px] flex items-center justify-center hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="landing-mobile-menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5 text-gray-600 dark:text-gray-400" /> : <Menu className="h-5 w-5 text-gray-600 dark:text-gray-400" />}
            </button>
          </div>
        </div>
        {/* Mobile menu */}
        {mobileMenuOpen && (
          <div id="landing-mobile-menu" className="sm:hidden border-t border-gray-100 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 backdrop-blur-lg">
            <div className="px-6 py-4 space-y-3">
              <a href="#year-in-review" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-1.5 text-sm font-semibold text-[#2d7d7d] dark:text-[#5bbdbd]">
                <Gift className="h-4 w-4" aria-hidden="true" />
                {reviewYear} in review
              </a>
              <a href="#features" onClick={() => setMobileMenuOpen(false)} className="block text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100">
                What it shows
              </a>
              <button onClick={() => { onNavigate?.('about'); setMobileMenuOpen(false); }} className="block text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100">
                About
              </button>
              <a
                href="https://github.com/jheller1212/ScholarFolio"
                target="_blank"
                rel="noopener noreferrer"
                className="block text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-100"
              >
                GitHub
              </a>
              <div className="pt-1">
                <ThemeToggle />
              </div>
            </div>
          </div>
        )}
      </nav>

      {campaign && (
        <YearInReviewCampaign
          year={reviewYear}
          loading={loading}
          onSearchName={q => openSearch(q, true)}
          onWatchExample={watchExampleReview}
        />
      )}

      {/* Hero */}
      <section id="scholarfolio" className="relative pt-6 sm:pt-10 pb-10 px-4 sm:px-6 scroll-mt-14">
        {!campaign && (
          <LandingYearInReview
            year={reviewYear}
            loading={loading}
            onSearchName={q => openSearch(q, true)}
            onWatchExample={watchExampleReview}
          />
        )}
        <div className={`max-w-3xl mx-auto text-center ${campaign ? 'mt-10 sm:mt-14' : 'mt-14 sm:mt-20'}`}>
          <HeroTitle className="animate-fade-up animate-delay-150 font-serif text-5xl md:text-6xl lg:text-7xl font-bold tracking-tight text-[#1e293b] dark:text-gray-100 mb-4 leading-[1.05]">
            See your research
            <br />
            <span className="gradient-text">at a glance</span>
          </HeroTitle>

          <p className="animate-fade-up animate-delay-250 text-base md:text-lg text-[#64748b] dark:text-gray-400 max-w-xl mx-auto mb-8 leading-relaxed">
            Search your name and get a free, open-source research profile built from your Google Scholar record: citation trends, co-author network, and a narrative CV (a plain-language account of your work, in the format funders such as NWO and ERC ask for). Keep it at <span className="font-medium text-[#2d7d7d] dark:text-[#5bbdbd]">scholarfolio.org/your-name</span>.
          </p>

          {/* Search area — name search primary */}
          <div className="relative z-[5] animate-fade-up-scale animate-delay-350 w-full max-w-xl mx-auto">
            <NameSearchInput onSearch={(q) => openSearch(q, false)} isLoading={loading} />
          </div>

          <div className="animate-fade-up animate-delay-350 mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
            <button
              type="button"
              onClick={() => onSearch(EXAMPLE_PROFILE_URL, true)}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-lg border border-[#2d7d7d]/40 bg-white/70 dark:bg-slate-800/70 px-4 py-2 text-sm font-medium text-[#2d7d7d] hover:border-[#2d7d7d] hover:bg-[#eaf4f4] dark:hover:bg-[#2d7d7d]/15 disabled:opacity-50 transition-colors"
            >
              <BookOpen className="h-4 w-4" />
              See an example portfolio
            </button>
            <button
              type="button"
              onClick={() => setShowUrlInput(!showUrlInput)}
              aria-expanded={showUrlInput}
              className="inline-flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 hover:text-[#2d7d7d] transition-colors group"
            >
              <Link className="h-3.5 w-3.5" />
              <span>Or paste a Google Scholar URL, ORCID iD or OpenAlex link</span>
              <ArrowRight className="h-3.5 w-3.5 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
            </button>
          </div>

          {showUrlInput && (
            <div className="animate-fade-up w-full max-w-xl mx-auto mt-3">
              <SearchBar onSearch={onSearch} isLoading={loading} error={error} compact />
            </div>
          )}

          <AccountPitch />
          <p className="animate-fade-up animate-delay-350 mt-3 text-xs text-[#94a3b8] dark:text-gray-500">
            Free and open source, no ads. A few fresh Google Scholar lookups without an account (they cost us an API call each); cached profiles, shared links and OpenAlex profiles are unlimited. Numbers are context, not verdict.
          </p>
        </div>

        <div className="animate-fade-up animate-delay-350 mt-12">
          <ExamplePortfolioCard onOpen={() => onSearch(EXAMPLE_PROFILE_URL, true)} />
        </div>
      </section>

      {/* Features */}
      <section id="features" className="py-20 px-6" ref={featuresRef}>
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-12 scroll-reveal">
            <h2 className="font-serif text-2xl md:text-3xl font-bold text-[#1e293b] dark:text-gray-100 mb-3">
              Your research, one link away
            </h2>
            <p className="text-sm text-[#64748b] dark:text-gray-400 max-w-lg mx-auto">
              A clear, honest picture of your research — impact metrics, the p-index (where each paper ranks among papers from the same journal and year), collaboration network, and more — built from your Google Scholar profile, shareable in one click.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                icon: Link,
                title: "Your Profile, Your URL",
                description: "Claim a vanity URL like scholarfolio.org/your-name. Add it to your CV, email signature, or LinkedIn.",
                color: '#2d7d7d',
                bg: '#eaf4f4',
              },
              {
                icon: BarChart,
                title: "Impact Metrics",
                description: "h-index, g-index, i10, citation growth, Gini coefficient, and age-normalized rates — all computed automatically.",
                color: '#b08d57',
                bg: '#faf6ef',
              },
              {
                icon: Gauge,
                title: "Field-Normalized Impact & P-Index",
                description: "FWCI, Mean Journal Impact, and the p-index: each paper's citation percentile among papers from the same journal and year, so a young paper in a small field isn't judged against a decade-old classic.",
                color: '#6b5b8a',
                bg: '#f3f0f8',
              },
              {
                icon: TrendingUp,
                title: "Citation Trends",
                description: "Year-by-year citation charts, cumulative growth, publication output, and momentum analysis.",
                color: '#4a6fa5',
                bg: '#eef3fa',
              },
              {
                icon: Globe,
                title: "Co-Author World Map",
                description: "See where your collaborators are — an interactive map of co-author institutions across the globe.",
                color: '#2d7d7d',
                bg: '#eaf4f4',
              },
              {
                icon: Unlock,
                title: "Open Access Profile",
                description: "Gold, green, hybrid, and bronze OA breakdown. See how accessible your research is to the world.",
                color: '#4a8c6f',
                bg: '#eef7f2',
              },
            ].map((feature, index) => (
              <div
                key={index}
                className="scroll-reveal group relative bg-white dark:bg-slate-800 rounded-2xl p-5 border border-gray-100 dark:border-slate-700 shadow-card hover-lift"
                style={{ borderLeftWidth: '3px', borderLeftColor: feature.color }}
              >
                <div className="inline-flex items-center justify-center w-9 h-9 rounded-lg mb-2.5" style={{ backgroundColor: feature.bg }}>
                  <feature.icon className="h-4 w-4" style={{ color: feature.color }} />
                </div>
                <h3 className="text-sm font-semibold text-[#1e293b] dark:text-gray-100 mb-1.5">{feature.title}</h3>
                <p className="text-xs text-[#64748b] dark:text-gray-400 leading-relaxed">{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <LandingSeoSections />

      {/* Bottom CTA */}
      <section className="py-20 px-6" ref={ctaRef}>
        <div className="max-w-3xl mx-auto scroll-reveal">
          <div className="bg-[#1e293b] rounded-2xl p-10 md:p-12 text-center">
            <h2 className="font-serif text-2xl md:text-3xl font-bold text-white mb-3">
              Claim your profile
            </h2>
            <p className="text-sm text-white/60 mb-3 font-serif italic">
              Your research deserves its own page
            </p>
            <p className="text-sm text-white/50 mb-6 max-w-md mx-auto">
              Search your Google Scholar profile to get started. Claim your vanity URL and share your research with the world.
            </p>

            <div className="relative z-[5] max-w-xl mx-auto mb-3">
              <NameSearchInput onSearch={(q) => openSearch(q, false)} isLoading={loading} />
            </div>

            <p className="text-xs text-white/40 italic mb-5">
              Numbers here are context, not verdict. Use them to tell your story.
            </p>

            <div className="flex flex-wrap justify-center gap-6">
              {['Permanent URL', 'Verified Badge', 'Share Anywhere'].map((label) => (
                <div key={label} className="flex items-center gap-1.5 text-xs text-white/60">
                  <CheckCircle className="h-3.5 w-3.5 text-white/40" />
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <ScholarSearchModal
        isOpen={showScholarSearch}
        onClose={() => { setShowScholarSearch(false); setInitialSearchQuery(''); searchForReviewRef.current = false; }}
        onSelect={url => {
          if (searchForReviewRef.current) requestReviewAutoplay(reviewYear);
          onSearch(url);
        }}
        initialQuery={initialSearchQuery}
      />
    </main>
  );
}
