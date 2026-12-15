import { useState, useCallback, useRef, useEffect, lazy, Suspense } from 'react';
import { Linkedin, Github, ExternalLink } from 'lucide-react';
import { ThemeToggle } from './components/ThemeToggle';
import { AuthHeaderControls } from './components/AuthHeaderControls';
import { LandingPage } from './components/LandingPage';
import { ApiError } from './utils/api';
import { ProfileLoadError } from './components/ProfileLoadError';
import { nameQueryForFailedLookup } from './lib/profileErrors';
import { ProfileView } from './components/ProfileView';
import { NotFoundPage } from './components/NotFoundPage';
import { publicationKey } from './components/PublicationsList';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CreditPacks } from './components/CreditPacks';
import { SignUpWall, type SignUpWallOutcome } from './components/SignUpWall';
import { ProfileSkeleton } from './components/ProfileSkeleton';
import { PasswordResetModal } from './components/PasswordResetModal';
import { OrcidNoticeBanner } from './components/OrcidNoticeBanner';
import { readOrcidReturn, type OrcidNotice } from './lib/orcidReturn';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { supabase } from './lib/supabase';
import { ADMIN_EMAIL, ANON_FREE_LOOKUPS, MONTHLY_FREE_LOOKUPS } from './lib/constants';
import type { Author } from './types/scholar';
import { scholarService } from './services/scholar';
import { openAlexService, fetchOpenAlexProfile, resolveOpenAlexFallback, canonicalOpenAlexId, OPENALEX_ID_PREFIX } from './services/openalex';
import { fetchProfileOverrides, applyProfileOverrides } from './services/corrections';
import { fetchFieldNormalizedMetrics } from './services/openalex/field-metrics';
import { enrichWithSemanticScholar } from './services/semanticscholar';
import { logCaughtError, logError } from './lib/errorLogger';
import { captureAttribution, trackEvent } from './lib/analytics';
import { installPageViewTracking } from './lib/pageViews';
import { captureProfileEntry } from './lib/entryAttribution';
import { savePendingAuthIntent, clearPendingAuthIntent } from './lib/pendingAuthIntent';
import { useResumeAfterAuth } from './hooks/useResumeAfterAuth';
import { requestClaim } from './lib/claimRequest';

const SOCIAL_LINKS = {
  linkedin: 'https://www.linkedin.com/in/hellerjonas/',
  github: 'https://github.com/JonasHeller1212/ResearchFolio'
};

type Page = 'home' | 'about' | 'institutions' | 'terms' | 'privacy' | 'admin' | 'changelog' | 'trending' | 'unsubscribe' | 'notfound';

// Content pages are code-split: a profile visitor never downloads the admin
// dashboard or the legal pages.
const AboutPage = lazy(() => import('./components/AboutPage').then(m => ({ default: m.AboutPage })));
const InstitutionsPage = lazy(() => import('./components/InstitutionsPage').then(m => ({ default: m.InstitutionsPage })));
const AdminDashboard = lazy(() => import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const TermsPage = lazy(() => import('./components/TermsPage').then(m => ({ default: m.TermsPage })));
const PrivacyPage = lazy(() => import('./components/PrivacyPage').then(m => ({ default: m.PrivacyPage })));
const ChangelogPage = lazy(() => import('./components/ChangelogPage').then(m => ({ default: m.ChangelogPage })));
const TrendingPage = lazy(() => import('./components/TrendingPage').then(m => ({ default: m.TrendingPage })));
const UnsubscribePage = lazy(() => import('./components/UnsubscribePage').then(m => ({ default: m.UnsubscribePage })));

const PAGE_ROUTES: Page[] = ['about', 'institutions', 'terms', 'privacy', 'changelog', 'trending', 'unsubscribe'];
const VANITY_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

function PageFallback() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center" role="status" aria-label="Loading page">
      <div className="w-8 h-8 border-2 border-[#2d7d7d] border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

function SocialLinks() {
  return (
    <div className="flex items-center gap-2">
      <ThemeToggle />
      <a
        href={SOCIAL_LINKS.linkedin}
        target="_blank"
        rel="noopener noreferrer"
        className="text-gray-400 hover:text-[#2d7d7d] transition-colors"
        title="LinkedIn Profile"
      >
        <Linkedin className="h-4 w-4" />
      </a>
      <a
        href={SOCIAL_LINKS.github}
        target="_blank"
        rel="noopener noreferrer"
        className="text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
        title="GitHub"
      >
        <Github className="h-4 w-4" />
      </a>
    </div>
  );
}

function Footer({ onNavigate, onSupport }: { onNavigate: (page: Page) => void; onSupport?: () => void }) {
  return (
    <footer className="bg-[#1e293b] text-white py-10 px-6">
      <div className="max-w-5xl mx-auto text-center">
        <p className="text-sm text-white/80 mb-4">
          ScholarFolio — Free and open source, built for researchers.
        </p>
        <div className="flex flex-wrap justify-center gap-6 mb-4">
          <a
            href={SOCIAL_LINKS.github}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-[#3d9494] hover:text-white transition-colors inline-flex items-center gap-1"
          >
            GitHub <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="/about"
            onClick={(e) => { e.preventDefault(); onNavigate('about'); }}
            className="text-sm text-[#3d9494] hover:text-white transition-colors"
          >
            About
          </a>
          <a
            href="/institutions"
            onClick={(e) => { e.preventDefault(); onNavigate('institutions'); }}
            className="text-sm text-[#3d9494] hover:text-white transition-colors"
          >
            For institutions
          </a>
          <a
            href="/terms"
            onClick={(e) => { e.preventDefault(); onNavigate('terms'); }}
            className="text-sm text-[#3d9494] hover:text-white transition-colors"
          >
            Terms
          </a>
          <a
            href="/privacy"
            onClick={(e) => { e.preventDefault(); onNavigate('privacy'); }}
            className="text-sm text-[#3d9494] hover:text-white transition-colors"
          >
            Privacy
          </a>
          <a
            href="/changelog"
            onClick={(e) => { e.preventDefault(); onNavigate('changelog'); }}
            className="text-sm text-[#3d9494] hover:text-white transition-colors"
          >
            Changelog
          </a>
          <a
            href="mailto:info@scholarfolio.org"
            className="text-sm text-[#3d9494] hover:text-white transition-colors"
          >
            Contact
          </a>
          <a
            href={SOCIAL_LINKS.linkedin}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-[#3d9494] hover:text-white transition-colors inline-flex items-center gap-1"
          >
            LinkedIn <ExternalLink className="h-3 w-3" />
          </a>
          {onSupport && (
            <button
              onClick={onSupport}
              className="text-sm text-[#3d9494] hover:text-white transition-colors"
            >
              Support ScholarFolio
            </button>
          )}
        </div>
        <p className="text-xs text-white/40">
          &copy; 2025 Jonas Heller. Open source. Made with intent.
        </p>
      </div>
    </footer>
  );
}


function AppContent() {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<Author | null>(null);
  const [profileUrl, setProfileUrl] = useState<string | null>(null);
  // The resolved id of the open profile: a Scholar id or "openalex:<id>".
  const [profileId, setProfileId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showError, setShowError] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  // The last lookup attempted, so a failure can offer "retry this profile".
  const [lastLookup, setLastLookup] = useState<{ url: string; bypassCredits: boolean; cacheOnly: boolean; nameFallback?: string } | null>(null);
  const [showCreditPacks, setShowCreditPacks] = useState(false);
  const [showSignUpWall, setShowSignUpWall] = useState(false);
  const [page, setPage] = useState<Page>('home');
  const [orcidNotice, setOrcidNotice] = useState<OrcidNotice | null>(null);
  const requestInProgressRef = useRef(false);
  const handleSearchRef = useRef<((url: string, bypassCredits?: boolean, cacheOnly?: boolean, nameFallback?: string) => void) | null>(null);
  const { user, credits, loading: authLoading, refreshCredits, showWelcome, dismissWelcome, showPasswordReset, dismissPasswordReset, updatePassword } = useAuth();
  const isAdmin = user?.email === ADMIN_EMAIL;

  /**
   * Resolve a vanity slug (e.g. /jonas-heller) to a profile. A slug nobody has
   * claimed is a genuine 404, not a silent landing page.
   */
  const loadVanitySlug = useCallback((pathSlug: string) => {
    supabase
      .from('claimed_profiles')
      .select('author_id, display_name')
      .eq('slug', pathSlug)
      .maybeSingle()
      .then(({ data: claim, error: claimError }) => {
        if (claim?.author_id && handleSearchRef.current) {
          const scholarUrl = `https://scholar.google.com/citations?user=${encodeURIComponent(claim.author_id)}`;
          // A claimed vanity URL is someone's public link to themselves, so it
          // must not dead-end when Scholar is unreachable and nothing is
          // cached. Pass a name so the fetch can fall back to OpenAlex: the
          // stored display name, else the slug itself (slugs are name-derived).
          const nameFallback = claim.display_name?.trim() || pathSlug.replace(/-/g, ' ');
          handleSearchRef.current(scholarUrl, true, true, nameFallback);
        } else if (!claimError) {
          setPage('notfound');
        } else {
          logCaughtError(claimError, 'navigation', 'App', 'load-vanity-slug', { pathSlug });
        }
      })
      .then(undefined, (err: unknown) => logCaughtError(err, 'navigation', 'App', 'load-vanity-slug', { pathSlug }));
  }, []);

  // Capture referrer + UTM on first load
  useEffect(() => { captureAttribution(); installPageViewTracking(); }, []);

  // Handle shareable profile URL (?user=AUTHOR_ID) or vanity slug path (e.g. /jonas-heller)
  const [initialUrlHandled, setInitialUrlHandled] = useState(false);
  useEffect(() => {
    if (initialUrlHandled) return;
    setInitialUrlHandled(true);
    const params = new URLSearchParams(window.location.search);
    if (params.get('page') === 'admin') {
      setPage('admin');
      return;
    }
    // Deep-linkable content pages, reachable at both /privacy and ?page=privacy
    // so they're crawlable/indexable (and can't be shadowed by a vanity slug,
    // which is why this runs before the slug lookup below).
    const pageParam = params.get('page');
    const pathName = window.location.pathname.replace(/^\//, '').replace(/\/$/, '').toLowerCase();
    const routed = (pageParam && (PAGE_ROUTES as string[]).includes(pageParam))
      ? pageParam
      : ((PAGE_ROUTES as string[]).includes(pathName) ? pathName : null);
    if (routed) {
      setPage(routed as Page);
      return;
    }
    // ORCID OAuth return: validate state (CSRF protection), explain link results
    const orcid = readOrcidReturn(params, sessionStorage.getItem('orcid_oauth_state'));
    if (orcid.consumedParams.length > 0) {
      sessionStorage.removeItem('orcid_oauth_state');
      const url = new URL(window.location.href);
      orcid.consumedParams.forEach((k) => url.searchParams.delete(k));
      window.history.replaceState({}, '', url.pathname + url.search);
      setOrcidNotice(orcid.notice);
      // A sign-in with a forged state put someone else's session here. A link
      // never changes the session (and its cookie already proved this browser).
      if (orcid.stateMismatch && !params.has('orcid_linked')) {
        console.error('ORCID OAuth state mismatch — signing out');
        supabase.auth.signOut();
      }
      // Pick up the newly linked iD in the session's copy of the user.
      if (orcid.linked) supabase.auth.refreshSession();
    }
    const userParam = params.get('user');
    // OpenAlex fallback profile (?user=openalex:A...) — must be checked before the
    // generic Scholar handler, which would otherwise wrap it in a scholar.google URL.
    if (userParam && userParam.startsWith(OPENALEX_ID_PREFIX) && handleSearchRef.current) {
      handleSearchRef.current(userParam, true);
      return;
    }
    if (userParam && userParam.length >= 12 && handleSearchRef.current) {
      const scholarUrl = `https://scholar.google.com/citations?user=${encodeURIComponent(userParam)}`;
      handleSearchRef.current(scholarUrl, true);
      return;
    }

    // Real profile path (/scholar/<id>), the canonical shareable form.
    // Checked before the vanity-slug lookup; a slug can never contain "/".
    const scholarPathMatch = window.location.pathname.match(/^\/scholar\/([^/]+)\/?$/);
    if (scholarPathMatch && handleSearchRef.current) {
      let pathId: string;
      try {
        pathId = decodeURIComponent(scholarPathMatch[1]);
      } catch {
        return; // malformed percent-encoding in a mangled link — treat as not found
      }
      if (pathId.startsWith(OPENALEX_ID_PREFIX)) {
        handleSearchRef.current(pathId, true);
      } else {
        const scholarUrl = `https://scholar.google.com/citations?user=${encodeURIComponent(pathId)}`;
        handleSearchRef.current(scholarUrl, true);
      }
      return;
    }

    // Check for vanity slug in the path (e.g. /jonas-heller)
    const pathSlug = window.location.pathname.replace(/^\//, '').replace(/\/$/, '');
    if (pathSlug && VANITY_SLUG_RE.test(pathSlug)) {
      loadVanitySlug(pathSlug);
    } else if (pathSlug) {
      // Not a route, not a profile path, not a possible slug: a dead link.
      setPage('notfound');
    }
  }, [initialUrlHandled, loadVanitySlug]);

  // Unique document titles per content page (Google renders JS, so these
  // count for indexing). ProfileView owns the title while a profile is shown.
  useEffect(() => {
    const DEFAULT_TITLE = 'ScholarFolio — Your research, at a glance';
    const PAGE_TITLES: Partial<Record<Page, string>> = {
      about: 'About & Funding — ScholarFolio',
      institutions: 'For Institutions — ScholarFolio',
      trending: 'Trending Researchers — ScholarFolio',
      changelog: 'Changelog — ScholarFolio',
      privacy: 'Privacy Policy — ScholarFolio',
      terms: 'Terms of Use — ScholarFolio',
      unsubscribe: 'Email Preferences — ScholarFolio',
      admin: 'Admin — ScholarFolio',
      notfound: 'Page not found — ScholarFolio',
    };
    if (page === 'home') {
      if (!data) document.title = DEFAULT_TITLE;
    } else {
      document.title = PAGE_TITLES[page] ?? DEFAULT_TITLE;
    }
  }, [page, data]);

  // Keep the page in sync with browser back/forward: content-page routes,
  // profile paths (/scholar/<id>, vanity slugs) and the landing page, so Back
  // from a profile returns to where the visitor came from instead of leaving
  // the site.
  useEffect(() => {
    const onPop = () => {
      const path = window.location.pathname;
      const p = path.replace(/^\//, '').replace(/\/$/, '').toLowerCase();
      if ((PAGE_ROUTES as string[]).includes(p)) {
        setPage(p as Page);
        return;
      }
      setPage('home');
      const scholarMatch = path.match(/^\/scholar\/([^/]+)\/?$/);
      if (scholarMatch && handleSearchRef.current) {
        let id = '';
        try { id = decodeURIComponent(scholarMatch[1]); } catch { /* mangled link */ }
        if (id) {
          handleSearchRef.current(
            id.startsWith(OPENALEX_ID_PREFIX) ? id : `https://scholar.google.com/citations?user=${encodeURIComponent(id)}`,
            true
          );
          return;
        }
      }
      if (p && VANITY_SLUG_RE.test(p)) {
        loadVanitySlug(p);
        return;
      }
      // Landing page (or an unknown path): drop the profile that was on screen.
      setData(null);
      setProfileUrl(null);
      setProfileId(null);
      setError(null);
      setShowError(false);
      requestInProgressRef.current = false;
      setLoading(false);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [loadVanitySlug]);

  // A non-admin who lands on ?page=admin goes home. Done in an effect (never
  // during render) and only once the session is known, so an admin's own
  // deep link isn't bounced while auth is still loading.
  useEffect(() => {
    if (page === 'admin' && !authLoading && !isAdmin) {
      setPage('home');
      if (window.location.pathname !== '/') window.history.replaceState({}, '', '/');
    }
  }, [page, authLoading, isAdmin]);

  // Handle payment success redirect
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('payment') === 'success') {
      refreshCredits();
      // Clean up URL
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [refreshCredits]);


  /** Re-key S2 enrichment results to PublicationsList normalization and update state */
  const applyS2Data = (s2Result: Awaited<ReturnType<typeof enrichWithSemanticScholar>>, pubs: Array<{ title: string }>) => {
    const s2Data: Record<string, { influentialCitationCount: number; tldr?: string; s2CitationCount?: number }> = {};
    for (const pub of pubs) {
      const pubKey = publicationKey(pub.title);
      const s2Normalized = pub.title.toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
      const paper = s2Result.papers.get(s2Normalized);
      if (paper) {
        s2Data[pubKey] = {
          influentialCitationCount: paper.influentialCitationCount,
          tldr: paper.tldr?.text,
          s2CitationCount: paper.citationCount,
        };
      }
    }
    setData(prev => prev ? { ...prev, s2Data, s2Stats: s2Result.stats } : prev);
  };

  const handleSearch = useCallback(async (url: string, bypassCredits = false, cacheOnly = false, nameFallback?: string) => {
    // Prevent multiple concurrent requests using ref to avoid stale closure
    if (requestInProgressRef.current) {
      return;
    }

    // OpenAlex fallback profile (sourced from open data when Scholar is unavailable).
    // Free to view — it never hits SerpAPI/credits — so skip the usage gates entirely.
    const isOpenAlex = url.startsWith(OPENALEX_ID_PREFIX);

    // Credit/usage checks (skip for direct profile links, vanity URLs, OpenAlex fallbacks)
    if (!bypassCredits && !isOpenAlex) {
      if (!user) {
        // Anonymous user — check local free limit
        if (getAnonSearches() >= ANON_FREE_LIMIT) {
          trackEvent('signup_wall_shown', { searches_used: getAnonSearches() });
          // Remember the profile so sign-up resumes it instead of dropping it.
          savePendingAuthIntent({ url, nameFallback });
          setShowSignUpWall(true);
          return;
        }
      } else if (credits !== null && credits <= 0) {
        trackEvent('credit_wall_shown', { user_id: user.id });
        setShowCreditPacks(true);
        return;
      }
    }

    // Only user-initiated lookups are metered, so !bypassCredits means "searched here".
    captureProfileEntry(!bypassCredits);

    try {
      requestInProgressRef.current = true;
      setLoading(true);
      setError(null);
      setShowError(false);
      setErrorCode(null);
      setData(null);
      setLastLookup({ url, bypassCredits, cacheOnly, nameFallback });
      // A lookup from the 404 page (or any content page) shows its result on the profile route.
      setPage(p => (p === 'notfound' ? 'home' : p));

      let profileData: Awaited<ReturnType<typeof scholarService.fetchProfile>>;
      let userId: string | null;
      if (isOpenAlex) {
        // Keep the "openalex:<id>" token for sharing + analytics — the canonical
        // one, so a correction applies whichever of a person's records was opened.
        userId = await canonicalOpenAlexId(url);
        profileData = await fetchOpenAlexProfile(url);
      } else {
        const validated = scholarService.validateProfileUrl(url);
        if (!validated.isValid) {
          // Shown inline under the search box; there is no profile to retry.
          setError('Invalid Google Scholar URL format. Please enter a valid profile URL.');
          return;
        }
        userId = validated.userId;
        try {
          profileData = await scholarService.fetchProfile(url, cacheOnly ? { cacheOnly: true } : undefined);
        } catch (err) {
          // Scholar is unreachable (403/SerpAPI miss) and nothing usable is
          // cached. With a name to go on, serve the OpenAlex profile instead of
          // an error — the same open-data fallback the search flow already uses.
          const fallback = nameFallback ? await resolveOpenAlexFallback(nameFallback) : null;
          if (!fallback) throw err;
          logCaughtError(err, 'profile', 'App', 'openalex-fallback-used', { url, nameFallback });
          userId = fallback.id;
          profileData = fallback.profile;
        }
      }
      if (!profileData) {
        setError('Unable to fetch profile data. Please try again later or contact the site administrator.');
        setErrorCode('NO_DATA');
        setShowError(true);
        return;
      }

      // Preserve the source-derived identity for the OpenAlex metric lookups
      // below. A display correction (name/affiliation) must not change which
      // OpenAlex author the field-normalized metrics are computed against —
      // corrections are display-only, metrics stay purely source-derived.
      const sourceName = profileData.name;
      const sourceAffiliation = profileData.affiliation;

      // Apply any verified corrections (wrong affiliation, stale title, etc.) on
      // top of the source-derived profile. No-op for profiles without overrides.
      try {
        const overrides = await fetchProfileOverrides(userId ?? url);
        if (overrides.length > 0) {
          profileData = applyProfileOverrides(profileData, overrides);
        }
      } catch {
        // Corrections are best-effort — never block a profile from rendering.
      }

      // Track usage (skip for direct profile links and OpenAlex fallbacks).
      // Cache hits are free for everyone: only a fresh upstream fetch counts.
      if (!bypassCredits && !isOpenAlex) {
        if (!user) {
          if (profileData.cacheStatus !== 'hit') incrementAnonSearches();
        } else {
          refreshCredits();
        }
      }

      // Ensure metrics exists with default values even if undefined
      const sanitizedData = {
        ...profileData,
        metrics: profileData.metrics ?? { citationsPerYear: {} }
      };

      setProfileUrl(url);
      setProfileId(userId);
      // Mark field-normalized metrics as loading so the metrics tab can show a
      // skeleton for that section while the (async) OpenAlex fetch runs.
      setData({ ...sanitizedData, fieldMetricsLoading: true });
      trackEvent('search', { author_id: userId, cache: profileData.cacheStatus, bypass: bypassCredits });

      // Fetch Open Access stats from OpenAlex (non-blocking). Pass the real
      // publication titles so OA stats exclude works misattributed to a
      // same-named author by OpenAlex disambiguation.
      openAlexService.fetchOpenAccessStats(sourceName, sourceAffiliation, sanitizedData.publications.map(p => p.title))
        .then(oaStats => {
          if (oaStats) {
            setData(prev => prev ? { ...prev, openAccess: oaStats } : prev);

            // Enrich with Semantic Scholar data using DOIs from OpenAlex
            // Re-key doiMap from OA normalization (alphanumeric) to S2 normalization (keeps spaces)
            let doiMap: Map<string, string> | undefined;
            if (oaStats.doiMap) {
              doiMap = new Map<string, string>();
              for (const pub of sanitizedData.publications) {
                // OpenAlex keys are ASCII-only; a non-Latin title has no usable key.
                const oaKey = pub.title.toLowerCase().replace(/[^a-z0-9]/g, '');
                const s2Key = pub.title.toLowerCase().replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
                const doi = oaKey ? oaStats.doiMap[oaKey] : undefined;
                if (doi) doiMap.set(s2Key, doi);
              }
            }
            enrichWithSemanticScholar(sanitizedData.publications, doiMap)
              .then(s2Result => {
                applyS2Data(s2Result, sanitizedData.publications);
              })
              .catch((err) => {
                logCaughtError(err, 's2', 'App', 'enrich-with-dois', { pubCount: sanitizedData.publications.length });
              });
          } else {
            setData(prev => prev ? { ...prev, openAccessFailed: true } : prev);
            // Not an error — many authors simply aren't well-represented in OpenAlex.
            // The profile still renders; track it as a signal, not a failure.
            trackEvent('oa_stats_missing', { author: sanitizedData.name });
            // Still try S2 without DOI map (title search only, capped at 10)
            enrichWithSemanticScholar(sanitizedData.publications)
              .then(s2Result => {
                applyS2Data(s2Result, sanitizedData.publications);
              })
              .catch((err) => {
                logCaughtError(err, 's2', 'App', 'enrich-no-dois', { pubCount: sanitizedData.publications.length });
              });
          }
        })
        .catch((err) => {
          setData(prev => prev ? { ...prev, openAccessFailed: true } : prev);
          logCaughtError(err, 'openalex', 'App', 'fetch-oa-stats', { name: sanitizedData.name });
        });

      // Fetch field-normalized metrics from OpenAlex + iCite (non-blocking)
      fetchFieldNormalizedMetrics(sourceName, sourceAffiliation)
        .then(fieldMetrics => {
          if (fieldMetrics) {
            setData(prev => prev ? { ...prev, fieldMetrics } : prev);
          }
        })
        .catch((err) => logCaughtError(err, 'openalex', 'App', 'fetch-field-metrics', { name: sanitizedData.name }))
        .finally(() => setData(prev => prev ? { ...prev, fieldMetricsLoading: false } : prev));

      // Update browser URL with shareable link (preserve vanity URL if loaded via slug).
      // A profile opened from the landing page (or from another profile) is a
      // new history entry, so Back returns there; a deep link that already
      // points at this profile is left alone.
      const pathSlug = window.location.pathname.replace(/^\//, '').replace(/\/$/, '');
      const isVanityUrl = pathSlug && VANITY_SLUG_RE.test(pathSlug);
      if (!isVanityUrl && userId) {
        const target = `/scholar/${encodeURIComponent(userId)}`;
        if (window.location.pathname !== target) {
          // ?user=<id> deep links are rewritten in place (there is no earlier
          // page of ours to go back to); everything else gets a new entry.
          if (window.location.search) window.history.replaceState({}, '', target);
          else window.history.pushState({}, '', target);
        }
      }
    } catch (err) {
      let errorMessage: string;

      if (err instanceof ApiError) {
        errorMessage = err.message;
        setErrorCode(err.code);
        if (err.code !== 'CREDITS_EXHAUSTED') {
          logCaughtError(err, 'profile', 'App', 'fetch-profile', { url, code: err.code });
        }
      } else if (err instanceof Error) {
        errorMessage = err.message;
        logCaughtError(err, 'profile', 'App', 'fetch-profile', { url });
      } else {
        errorMessage = 'An unexpected error occurred';
        logError({ category: 'profile', message: errorMessage, component: 'App', action: 'fetch-profile', context: { url } });
      }

      setShowError(true);
      setError(errorMessage);
      setData(null);
    } finally {
      requestInProgressRef.current = false;
      setLoading(false);
    }
  }, [user, credits, refreshCredits]);

  // Keep ref in sync for URL-based loading
  handleSearchRef.current = handleSearch;

  useResumeAfterAuth(user, (intent) => {
    setShowSignUpWall(false);
    if (intent.claimAuthorId) {
      // Claiming starts from a profile the visitor was already viewing, so
      // reopening it is free; skip the reload if it is still on screen.
      requestClaim(intent.claimAuthorId);
      if (profileUrl !== intent.url || !data) handleSearchRef.current?.(intent.url, true);
      return;
    }
    handleSearchRef.current?.(intent.url, false, false, intent.nameFallback);
  });

  const handleSignUpWallClose = useCallback((outcome: SignUpWallOutcome) => {
    setShowSignUpWall(false);
    if (outcome === 'dismissed') clearPendingAuthIntent();
  }, []);

  const handleReset = useCallback(() => {
    setData(null);
    setProfileUrl(null);
    setProfileId(null);
    setError(null);
    setLoading(false);
    requestInProgressRef.current = false;
    setShowError(false);
    setPage('home');
    if (window.location.pathname !== '/' || window.location.search) window.history.pushState({}, '', '/');
  }, []);

  const handleNavigate = useCallback((newPage: Page) => {
    setPage(newPage);
    window.scrollTo(0, 0);
    // Reflect the page in the URL so content pages are shareable + deep-linkable.
    const PATH_PAGES: Page[] = ['about', 'institutions', 'terms', 'privacy', 'changelog', 'trending'];
    const path = newPage === 'home' ? '/' : (PATH_PAGES.includes(newPage) ? `/${newPage}` : window.location.pathname);
    if (path !== window.location.pathname) {
      window.history.pushState({}, '', path);
    }
  }, []);

  const authControls = (
    <AuthHeaderControls
      onBuyCredits={() => setShowCreditPacks(true)}
      onAdmin={() => handleNavigate('admin')}
      anonSearchesUsed={getAnonSearches()}
      anonFreeLimit={ANON_FREE_LIMIT}
    />
  );

  const renderPage = () => {
    if (page === 'notfound') {
      return <div className="page-enter"><NotFoundPage onHome={handleReset} onSearch={handleSearch} authControls={authControls} /></div>;
    }
    if (page === 'admin') {
      if (!isAdmin) return null; // redirected by the effect above
      return <div className="page-enter"><AdminDashboard onBack={() => handleNavigate('home')} /></div>;
    }
    if (page === 'trending') return <div className="page-enter"><TrendingPage onBack={() => handleNavigate('home')} /></div>;
    if (page === 'about') return <div className="page-enter"><AboutPage onBack={() => handleNavigate('home')} socialLinks={<SocialLinks />} authControls={authControls} onNavigateInstitutions={() => handleNavigate('institutions')} /></div>;
    if (page === 'institutions') return <div className="page-enter"><InstitutionsPage onBack={() => handleNavigate('home')} onNavigateAbout={() => handleNavigate('about')} socialLinks={<SocialLinks />} authControls={authControls} /></div>;
    if (page === 'terms') return <div className="page-enter"><TermsPage onBack={() => handleNavigate('home')} /></div>;
    if (page === 'privacy') return <div className="page-enter"><PrivacyPage onBack={() => handleNavigate('home')} /></div>;
    if (page === 'changelog') return <div className="page-enter"><ChangelogPage onBack={() => handleNavigate('home')} /></div>;
    if (page === 'unsubscribe') return <div className="page-enter"><UnsubscribePage onBack={() => handleNavigate('home')} /></div>;

    if (loading && !data) {
      return <ProfileSkeleton />;
    }

    if (showError && error && lastLookup) {
      return (
        <div className="page-enter">
          <ProfileLoadError
            code={errorCode}
            rawMessage={error}
            nameQuery={nameQueryForFailedLookup(lastLookup.nameFallback, window.location.pathname)}
            retrying={loading}
            onRetry={() => handleSearch(lastLookup.url, lastLookup.bypassCredits, lastLookup.cacheOnly, lastLookup.nameFallback)}
            onSearch={handleSearch}
            onHome={handleReset}
            authControls={authControls}
          />
        </div>
      );
    }

    if (data && !error) {
      return (
        <div className="page-enter">
          <ProfileView
            data={data}
            profileUrl={profileUrl}
            profileId={profileId}
            loading={loading}
            error={error}
            onSearch={handleSearch}
            onReset={handleReset}
            socialLinks={<SocialLinks />}
            authControls={authControls}
            onSupport={() => setShowCreditPacks(true)}
          />
        </div>
      );
    }

    return <LandingPage onSearch={handleSearch} loading={loading} error={error} onNavigate={handleNavigate} authControls={authControls} />;
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Welcome banner for new sign-ups */}
      {showWelcome && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-[#eaf4f4] border border-[#2d7d7d]/20 text-[#1e293b] px-5 py-3 rounded-xl shadow-lg max-w-sm text-center animate-fade-up">
          <p className="text-sm font-medium mb-1">Welcome to ScholarFolio!</p>
          <p className="text-xs text-gray-600">You get <strong>{MONTHLY_FREE_LOOKUPS} fresh profile lookups every month</strong>, free. Recently viewed profiles don&apos;t count.</p>
          <button
            onClick={dismissWelcome}
            className="mt-2 text-xs text-[#2d7d7d] hover:underline font-medium"
          >
            Got it
          </button>
        </div>
      )}
      {orcidNotice && !showWelcome && <OrcidNoticeBanner notice={orcidNotice} onDismiss={() => setOrcidNotice(null)} />}
      {showPasswordReset && <PasswordResetModal onSubmit={updatePassword} onClose={dismissPasswordReset} />}
      <div className="flex-1">
        <Suspense fallback={<PageFallback />}>
          {renderPage()}
        </Suspense>
      </div>
      <Footer onNavigate={handleNavigate} onSupport={() => setShowCreditPacks(true)} />
      {showCreditPacks && (
        <CreditPacks onClose={() => setShowCreditPacks(false)} />
      )}
      {showSignUpWall && (
        <SignUpWall onClose={handleSignUpWallClose} />
      )}
    </div>
  );
}

// Anonymous usage tracking via localStorage (module-level: no component state involved)
const ANON_FREE_LIMIT = ANON_FREE_LOOKUPS;
function getAnonSearches(): number {
  try { return parseInt(localStorage.getItem('sf_searches') || '0', 10) || 0; } catch { return 0; }
}
function incrementAnonSearches(): number {
  const count = getAnonSearches() + 1;
  try { localStorage.setItem('sf_searches', String(count)); } catch { /* private mode: counting is best-effort */ }
  return count;
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
