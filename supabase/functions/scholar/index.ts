import { createClient } from "npm:@supabase/supabase-js@2.39.3";
import { DOMParser } from "npm:linkedom@0.16.8";
import { hasMoreArticles, isAcceptableRefresh, isLikelyTruncated, SERP_MAX_PAGES, SERP_PAGE_SIZE } from "./pagination.ts";
import { applyProfilePreview, extractSearchCandidates, nameMatchesQuery, PREVIEW_PROFILE_LIMIT, type SerpScholarSearchResponse } from "./searchCandidates.ts";
import { mayBeUserToken, slimOpenAlexResponse } from "./openalexSlim.ts";

const ALLOWED_ORIGINS = [
  'https://scholarfolio.org',
  'https://www.scholarfolio.org',
  'https://scholarfolio.netlify.app',
];

function isAllowedOrigin(origin: string): boolean {
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  // Allow Netlify deploy previews and branch deploys (e.g. deploy-preview-161--scholarfolio.netlify.app)
  if (/^https:\/\/[a-z0-9-]+--scholarfolio\.netlify\.app$/.test(origin)) return true;
  return false;
}

function getCorsHeaders(req: Request) {
  const origin = req.headers.get('Origin') || '';
  const allowedOrigin = isAllowedOrigin(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    // Retry-After is not CORS-safelisted; without this the browser can't read it.
    "Access-Control-Expose-Headers": "Retry-After, X-Cache, X-OA-Cache",
  };
}

// In-flight request coalescing to prevent duplicate API calls
const inflightRequests = new Map<string, Promise<any>>();

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

// How long a claimed profile's refresh attempt holds off the next one.
const REFRESH_LEASE_MS = 12 * 60 * 60 * 1000;

// --- Rate limit constants ---
const RATE_LIMIT_MAX_PROFILE = 10;  // max profile fetches per IP per hour
const RATE_LIMIT_MAX_SEARCH = 20;   // max name searches per IP per hour
const ANON_DAILY_LIMIT = 5;         // max profile fetches per IP per day (anonymous)

function getRequestIp(req: Request): string {
  // Use last entry in x-forwarded-for chain (harder to spoof)
  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const parts = xff.split(',').map(s => s.trim()).filter(Boolean);
    return parts[parts.length - 1] || 'unknown';
  }
  return req.headers.get('x-real-ip') || 'unknown';
}

// 14 days: GS headline numbers move slowly, and every refetch is a paid SerpAPI call.
const CACHE_DURATION = 1209600; // 14 days in seconds
const SERPAPI_KEY = Deno.env.get('SERPAPI_KEY') ?? '';

/**
 * Second line of defence for logs and responses: strips any api_key query value
 * (Deno's fetch failure messages embed the full request URL) and the literal
 * SerpAPI key, wherever a string came from.
 */
function redactSecrets(text: string): string {
  let out = text.replace(/api_key=[^&\s'"]*/gi, 'api_key=[redacted]');
  if (SERPAPI_KEY) out = out.split(SERPAPI_KEY).join('[redacted]');
  return out;
}

/**
 * Classified upstream failure. The handler maps it to an HTTP status + machine
 * code so the client can show an actionable message instead of a bare 500:
 *   NOT_FOUND       404  no such Scholar profile
 *   PRIVATE         404  profile exists but is not public
 *   UPSTREAM_QUOTA  503  SerpAPI 429 / "run out of searches" (Retry-After set)
 *   CAPTCHA         503  Google 403 / "unusual traffic" on the scrape fallback
 *   NETWORK         503  SerpAPI or Google unreachable
 *   UNAVAILABLE     503  anything else upstream (5xx, unparseable page, bad key)
 * `fallback` says whether scraping may still succeed; `upstreamStatus` is the
 * provider's HTTP status, for logs only.
 */
type FetchErrorCode = 'NOT_FOUND' | 'PRIVATE' | 'UPSTREAM_QUOTA' | 'CAPTCHA' | 'NETWORK' | 'UNAVAILABLE';
class FetchError extends Error {
  code: FetchErrorCode;
  httpStatus: number;
  fallback: boolean;
  upstreamStatus?: number;
  retryAfterSeconds?: number;
  constructor(message: string, code: FetchErrorCode, opts: { fallback?: boolean; upstreamStatus?: number; retryAfterSeconds?: number } = {}) {
    super(message);
    this.code = code;
    this.httpStatus = code === 'NOT_FOUND' || code === 'PRIVATE' ? 404 : 503;
    this.fallback = opts.fallback ?? false;
    this.upstreamStatus = opts.upstreamStatus;
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}

const MSG_UNAVAILABLE = 'Unable to fetch profile data. The service is temporarily unavailable. Please try again later or contact the site administrator.';
const MSG_QUOTA = 'Our Google Scholar data provider has reached its request limit for now. Cached profiles still load; please try this one again in about an hour.';
const MSG_CAPTCHA = 'Google Scholar is blocking automated access right now. Please try again in a few minutes.';
const MSG_NOT_FOUND = 'Google Scholar profile not found. Check the profile URL or ID and try again.';
const MSG_PRIVATE = 'This Google Scholar profile is not public, so its data cannot be loaded.';

/** SerpAPI quota exhaustion ("Your account has run out of searches") or throttling, by status or message. */
function isSerpQuotaMessage(text: string): boolean {
  return /run out of searches|rate ?limit|too many requests/i.test(text);
}

/**
 * Every SerpAPI call goes through here. A failed fetch rejects with a generic
 * error so the original message (which contains the keyed URL) never reaches a
 * response or an error-log row. Logs only the redacted message server-side.
 */
async function serpFetch(url: URL, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url.toString(), init);
  } catch (e) {
    console.error('[SerpAPI] fetch failed:', redactSecrets(e instanceof Error ? e.message : String(e)));
    throw new FetchError('SerpAPI request failed', 'NETWORK', { fallback: true });
  }
}

// --- OpenAlex proxy config ---
// OpenAlex made API keys mandatory on 2026-02-13 and now throttles keyless/anonymous
// traffic. We inject a server-side key so every visitor shares one authenticated,
// rate-stable pool instead of the best-effort anonymous tier.
const OPENALEX_BASE = 'https://api.openalex.org';
// 'autocomplete' backs the name-search suggestions ("Did you mean", typeahead):
// it is prefix-based, so it rescues misspelt names that /authors?search misses.
const OA_ALLOWED_ENDPOINTS = new Set([
  'authors', 'works', 'institutions', 'sources', 'venues',
  'concepts', 'topics', 'funders', 'publishers', 'autocomplete',
]);
const OA_CACHE_TTL_SECONDS = 259200; // 3 days

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
);

// Resolve the OpenAlex API key. Prefers a platform env secret (OPENALEX_API_KEY);
// falls back to the RLS-locked `app_config` table (service-role only) so the key
// can be set/rotated via SQL without a redeploy. Cached per warm instance.
let _oaKeyCache: string | null = null;
async function getOpenAlexKey(): Promise<string> {
  const envKey = Deno.env.get('OPENALEX_API_KEY');
  if (envKey) return envKey;
  if (_oaKeyCache !== null) return _oaKeyCache;
  try {
    const { data } = await supabase
      .from('app_config')
      .select('value')
      .eq('key', 'openalex_api_key')
      .maybeSingle();
    _oaKeyCache = data?.value ?? '';
  } catch {
    _oaKeyCache = '';
  }
  return _oaKeyCache;
}

// --- SerpAPI fetch (primary) ---
/** The first-page request for a profile. A name-search preview makes this
 *  exact call, so its response can be reused as the profile's first page. */
function serpFirstPageUrl(authorId: string): URL {
  const serpUrl = new URL('https://serpapi.com/search.json');
  serpUrl.searchParams.set('api_key', SERPAPI_KEY);
  serpUrl.searchParams.set('engine', 'google_scholar_author');
  serpUrl.searchParams.set('author_id', authorId);
  serpUrl.searchParams.set('sort', 'pubdate');
  serpUrl.searchParams.set('num', '100');
  serpUrl.searchParams.set('start', '0');
  return serpUrl;
}

// deno-lint-ignore no-explicit-any
async function fetchViaSerpAPI(authorId: string, prefetchedFirstPage?: any) {
  console.log(`[SerpAPI] Fetching profile for author ID: ${authorId}${prefetchedFirstPage ? ' (first page from search preview)' : ''}`);

  if (!SERPAPI_KEY) {
    throw new FetchError("SERPAPI_KEY not configured", 'UNAVAILABLE', { fallback: true });
  }

  // First request — get author profile + first page of articles
  const authorData = prefetchedFirstPage ?? await fetchSerpFirstPage(authorId);
  return buildSerpProfile(authorId, authorData);
}

async function fetchSerpFirstPage(authorId: string) {
  const serpResponse = await serpFetch(serpFirstPageUrl(authorId));
  if (!serpResponse.ok) {
    const status = serpResponse.status;
    const errText = await serpResponse.text().catch(() => '');
    console.error("[SerpAPI] HTTP error:", status, redactSecrets(errText));
    if (status === 429 || isSerpQuotaMessage(errText)) {
      throw new FetchError(MSG_QUOTA, 'UPSTREAM_QUOTA', { fallback: true, upstreamStatus: status, retryAfterSeconds: 3600 });
    }
    // 5xx: SerpAPI is down, scraping may work. 400/401/403 (bad params, bad
    // key): nothing scraping fixes, surface as unavailable without scraping.
    throw new FetchError(`SerpAPI error: ${status}`, 'UNAVAILABLE', { fallback: status >= 500, upstreamStatus: status });
  }
  return await serpResponse.json();
}

// deno-lint-ignore no-explicit-any
async function buildSerpProfile(authorId: string, authorData: any) {
  // SerpAPI also reports quota exhaustion as a 200 with an error field.
  if (typeof authorData.error === 'string' && isSerpQuotaMessage(authorData.error)) {
    console.error("[SerpAPI] quota error:", authorData.error);
    throw new FetchError(MSG_QUOTA, 'UPSTREAM_QUOTA', { fallback: true, retryAfterSeconds: 3600 });
  }

  if (!authorData.author) {
    // SerpAPI answered, Scholar has no such profile: not a reason to scrape.
    throw new FetchError(MSG_NOT_FOUND, 'NOT_FOUND');
  }

  if (!authorData.articles) {
    throw new FetchError("Failed to fetch publications", 'UNAVAILABLE', { fallback: true });
  }

  // Collect all articles across pages. The full list is needed on first paint
  // (the client derives publication count, career span, h-index etc. from it),
  // so we page to the end, but never request a page that cannot exist.
  let allArticles = [...(authorData.articles || [])];
  let morePages = hasMoreArticles(authorData);
  let publicationsComplete = !morePages;

  for (let page = 1; page < SERP_MAX_PAGES && morePages; page++) {
    const nextUrl = new URL('https://serpapi.com/search.json');
    nextUrl.searchParams.set('api_key', SERPAPI_KEY);
    nextUrl.searchParams.set('engine', 'google_scholar_author');
    nextUrl.searchParams.set('author_id', authorId);
    nextUrl.searchParams.set('sort', 'pubdate');
    nextUrl.searchParams.set('num', String(SERP_PAGE_SIZE));
    nextUrl.searchParams.set('start', String(allArticles.length));

    let nextResponse: Response;
    try {
      nextResponse = await serpFetch(nextUrl);
    } catch {
      console.warn(`[SerpAPI] Pagination page ${page + 1} failed (network), stopping`);
      break;
    }
    if (!nextResponse.ok) {
      console.warn(`[SerpAPI] Pagination page ${page + 1} failed (HTTP ${nextResponse.status}), stopping`);
      break;
    }

    const nextData = await nextResponse.json();
    const nextArticles = nextData.articles || [];
    allArticles = allArticles.concat(nextArticles);
    console.log(`[SerpAPI] Page ${page + 1}: fetched ${nextArticles.length} articles (total: ${allArticles.length})`);

    morePages = hasMoreArticles(nextData);
    // Reaching the safety cap is deliberate, not a failure: mark it complete so
    // the cache serves it instead of refetching 10 pages on every view.
    if (!morePages || page === SERP_MAX_PAGES - 1) publicationsComplete = true;
  }

  console.log(`[SerpAPI] Total articles fetched: ${allArticles.length}`);

  const publications = allArticles
    .filter(article => {
      const year = parseInt(article.year);
      const hasValidYear = !isNaN(year) && year > 0;
      const hasCitations = (parseInt(article.cited_by?.value) || 0) > 0;
      // Keep if valid year, or if no year but has citations; skip if no year and no citations
      return hasValidYear || hasCitations;
    })
    .map(article => {
      const year = parseInt(article.year);
      return {
        title: article.title || "",
        authors: (article.authors || "").split(", "),
        venue: article.publication || "",
        year: (!isNaN(year) && year > 0) ? year : 0,
        citations: parseInt(article.cited_by?.value) || 0,
        url: article.link || ""
      };
    });

  const topics = (authorData.author?.interests || []).map((interest: any) => ({
    name: typeof interest === 'string' ? interest : (interest.title || ''),
    url: typeof interest === 'string'
      ? `https://scholar.google.com/citations?view_op=search_authors&mauthors=${encodeURIComponent(interest)}`
      : (interest.link || ''),
    paperCount: 0
  }));

  // Extract actual citations-per-year from SerpAPI's cited_by.graph
  // The graph lives under author.cited_by.graph (NOT top-level cited_by_graph).
  // Each entry has { year: number, citations: number|string }.
  const citationsPerYear: Record<string, number> = {};
  const graph = authorData.cited_by?.graph || authorData.cited_by_graph || [];
  for (const entry of graph) {
    if (entry.year != null && entry.citations != null) {
      citationsPerYear[String(entry.year)] = parseInt(String(entry.citations)) || 0;
    }
  }
  console.log(`[SerpAPI] cited_by.graph: ${graph.length} entries, citationsPerYear keys: ${Object.keys(citationsPerYear).length}`);

  return {
    name: authorData.author?.name || "",
    affiliation: authorData.author?.affiliations || "",
    imageUrl: authorData.author?.thumbnail || "",
    topics,
    publications,
    citationsPerYear,
    publicationsComplete
  };
}

// --- Direct Google Scholar scraping (fallback) ---

/** Parse publications from a Google Scholar profile HTML document */
function parsePublicationsFromHtml(doc: any): any[] {
  const publications: any[] = [];
  const rows = doc.querySelectorAll('#gsc_a_b .gsc_a_tr');

  for (const row of Array.from(rows)) {
    const titleEl = (row as any).querySelector('.gsc_a_t a');
    const title = titleEl?.textContent?.trim();
    const url = titleEl?.getAttribute('href') || '';

    const authorVenueEls = (row as any).querySelectorAll('.gsc_a_t .gs_gray');
    const authors = (authorVenueEls[0]?.textContent || "").split(',').map((a: string) => a.trim()).filter(Boolean);
    const venue = authorVenueEls[1]?.textContent?.trim() || '';

    const yearEl = (row as any).querySelector('.gsc_a_y span');
    const citationsEl = (row as any).querySelector('.gsc_a_c a');

    const yearText = yearEl?.textContent?.trim() || '';
    const citationsText = citationsEl?.textContent?.trim() || '0';

    const year = parseInt(yearText);
    const citations = parseInt(citationsText.replace('*', '')) || 0;
    // Skip if no title, or if no valid year and no citations
    if (!title || (isNaN(year) && citations === 0)) continue;

    publications.push({
      title,
      authors: authors.length > 0 ? authors : ['Unknown'],
      venue,
      year: (!isNaN(year) && year > 0) ? year : 0,
      citations,
      url: url.startsWith('http') ? url : `https://scholar.google.com${url}`
    });
  }

  return publications;
}

const SCRAPER_HEADERS = {
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.5',
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Cache-Control': 'no-cache'
};

async function fetchViaDirectScraping(authorId: string) {
  console.log(`[Scraper] Falling back to direct scraping for author ID: ${authorId}`);

  const scholarUrl = `https://scholar.google.com/citations?user=${authorId}&hl=en&sortby=pubdate&pagesize=100`;

  let response: Response;
  try {
    response = await fetch(scholarUrl, {
      headers: SCRAPER_HEADERS,
      signal: AbortSignal.timeout(15000)
    });
  } catch (e) {
    throw new FetchError(`Google Scholar unreachable: ${e instanceof Error ? e.message : String(e)}`, 'NETWORK');
  }

  if (!response.ok) {
    const status = response.status;
    // Google answers automated traffic it dislikes with 403 (or 429), not a page.
    if (status === 403 || status === 429) {
      throw new FetchError(MSG_CAPTCHA, 'CAPTCHA', { upstreamStatus: status, retryAfterSeconds: 900 });
    }
    if (status === 404) throw new FetchError(MSG_NOT_FOUND, 'NOT_FOUND', { upstreamStatus: status });
    throw new FetchError(`Google Scholar returned HTTP ${status}`, 'UNAVAILABLE', { upstreamStatus: status });
  }

  const html = await response.text();

  if (html.includes('unusual traffic') || html.includes('please show you') || html.includes('automated access')) {
    throw new FetchError(MSG_CAPTCHA, 'CAPTCHA', { retryAfterSeconds: 900 });
  }

  if (!html.includes('gsc_prf_in')) {
    // A 200 without the profile header is what Scholar serves for a private
    // (not "make my profile public") profile.
    throw new FetchError(MSG_PRIVATE, 'PRIVATE');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  // Parse author name
  const nameEl = doc.querySelector('#gsc_prf_in');
  const name = nameEl?.textContent?.trim() || "";

  // Parse affiliation
  const affiliationEl = doc.querySelector('.gsc_prf_il');
  const affiliation = affiliationEl?.textContent?.trim() || "";

  // Parse profile image (Scholar uses srcset instead of src)
  const imageEl = doc.querySelector('#gsc_prf_pup-img');
  const srcset = imageEl?.getAttribute('srcset') || '';
  const imageUrl = srcset.split(/\s+/)[0] || imageEl?.getAttribute('src') || "";

  // Parse topics/interests
  const topicEls = doc.querySelectorAll('#gsc_prf_int a');
  const topics = Array.from(topicEls).map(el => ({
    name: (el as any).textContent?.trim() || "",
    url: `https://scholar.google.com${(el as any).getAttribute('href') || ''}`,
    paperCount: 0
  }));

  // Parse first page of publications
  let publications = parsePublicationsFromHtml(doc);
  console.log(`[Scraper] Page 1: ${publications.length} publications`);

  // Paginate to get remaining publications (max 5 extra pages to limit CAPTCHA risk)
  const MAX_SCRAPE_PAGES = 5;
  let cstart = publications.length;

  for (let page = 1; page < MAX_SCRAPE_PAGES && publications.length >= cstart; page++) {
    if (publications.length < 100 * page) break; // Last page had fewer than 100

    const nextUrl = `https://scholar.google.com/citations?user=${authorId}&hl=en&sortby=pubdate&pagesize=100&cstart=${cstart}`;
    try {
      const nextResponse = await fetch(nextUrl, {
        headers: SCRAPER_HEADERS,
        signal: AbortSignal.timeout(15000)
      });

      if (!nextResponse.ok) break;
      const nextHtml = await nextResponse.text();
      if (nextHtml.includes('unusual traffic') || nextHtml.includes('please show you')) break;

      const nextDoc = parser.parseFromString(nextHtml, 'text/html');
      const nextPubs = parsePublicationsFromHtml(nextDoc);

      if (nextPubs.length === 0) break;

      publications = publications.concat(nextPubs);
      cstart += nextPubs.length;
      console.log(`[Scraper] Page ${page + 1}: ${nextPubs.length} publications (total: ${publications.length})`);

      if (nextPubs.length < 100) break;
    } catch (e) {
      console.warn(`[Scraper] Pagination page ${page + 1} failed: ${e.message}`);
      break;
    }
  }

  if (publications.length === 0 && !name) {
    throw new FetchError("Failed to parse any data from Scholar profile", 'UNAVAILABLE');
  }

  // Parse citations-per-year graph from the profile page.
  // The main chart lives in #gsc_rsb_cit; the modal uses .gsc_md_hist_b.
  const citationsPerYear: Record<string, number> = {};
  let yearEls = doc.querySelectorAll('#gsc_rsb_cit .gsc_g_t');
  let barEls = doc.querySelectorAll('#gsc_rsb_cit .gsc_g_al');
  if (!yearEls.length || yearEls.length !== barEls.length) {
    yearEls = doc.querySelectorAll('.gsc_md_hist_b .gsc_g_t');
    barEls = doc.querySelectorAll('.gsc_md_hist_b .gsc_g_al');
  }
  if (yearEls.length > 0 && yearEls.length === barEls.length) {
    for (let i = 0; i < yearEls.length; i++) {
      const year = yearEls[i]?.textContent?.trim();
      const citations = parseInt(barEls[i]?.textContent?.trim() || '0') || 0;
      if (year) {
        citationsPerYear[year] = citations;
      }
    }
  }

  // Parse h-index and i10-index from stats table (6 cells: citations/h/i10 × all/recent)
  const statCells = doc.querySelectorAll('#gsc_rsb_st .gsc_rsb_std');
  const scrapedHIndex = statCells.length >= 4 ? parseInt(statCells[2]?.textContent?.trim() || '0') || 0 : 0;
  const scrapedI10Index = statCells.length >= 6 ? parseInt(statCells[4]?.textContent?.trim() || '0') || 0 : 0;

  return { name, affiliation, imageUrl, topics, publications, citationsPerYear, scrapedHIndex, scrapedI10Index };
}

async function cacheProfile(normalizedUrl: string, data: unknown): Promise<boolean> {
  const expiresAt = new Date();
  expiresAt.setSeconds(expiresAt.getSeconds() + CACHE_DURATION);

  const { error: upsertError } = await supabase
    .from('scholar_cache')
    .upsert({
      url: normalizedUrl,
      data,
      expires_at: expiresAt.toISOString(),
      // Reset on every refresh so the profile can show when its data was fetched.
      created_at: new Date().toISOString()
    });

  if (upsertError) {
    console.error("Cache update error:", upsertError);
    return false;
  }
  console.log("Successfully cached data for:", normalizedUrl);
  return true;
}

// Refreshes an expired claimed profile without ever making its cached copy worse.
async function refreshClaimedProfile(authorId: string, normalizedUrl: string, current: unknown, req: Request, userId: string | null) {
  const { data: claim } = await supabase
    .from('claimed_profiles')
    .select('author_id')
    .eq('author_id', authorId)
    .maybeSingle();
  if (!claim) return;

  // Atomic lease: across isolates only one insert of this key can succeed, and a
  // failed or rejected attempt can't retry (and pay) until it lapses. It is its own
  // row because the profile's expires_at also drives its "data as of" date and
  // snapshot-metrics' freshness check. Any insert error means no refresh: fail closed.
  const leaseKey = `refresh-lease:${authorId}`;
  await supabase.from('scholar_cache').delete().eq('url', leaseKey).lte('expires_at', new Date().toISOString());
  const { error: leaseError } = await supabase.from('scholar_cache').insert({
    url: leaseKey,
    data: {},
    expires_at: new Date(Date.now() + REFRESH_LEASE_MS).toISOString(),
  });
  if (leaseError) return;

  let pending = inflightRequests.get(authorId);
  if (!pending) {
    pending = fetchScholarProfile(authorId).finally(() => {
      inflightRequests.delete(authorId);
    });
    inflightRequests.set(authorId, pending);
  }
  const fresh = await pending;
  logRequest(req, authorId, fresh._source === 'scraper' ? 'scraper' : 'serpapi', userId);
  if (isAcceptableRefresh(fresh, current)) {
    await cacheProfile(normalizedUrl, fresh);
  } else {
    console.warn("Refresh rejected, keeping cached copy:", authorId);
  }
}

// --- Main fetch with fallback ---
// deno-lint-ignore no-explicit-any
async function fetchScholarProfile(authorId: string, prefetchedFirstPage?: any) {
  if (!authorId || typeof authorId !== 'string' || authorId.length < 12) {
    throw new Error("Invalid author ID format");
  }

  let rawData: { name: string; affiliation: string; imageUrl: string; topics: any[]; publications: any[]; citationsPerYear?: Record<string, number>; scrapedHIndex?: number; scrapedI10Index?: number; publicationsComplete?: boolean };
  let source = 'serpapi';

  try {
    rawData = await fetchViaSerpAPI(authorId, prefetchedFirstPage);
    console.log(`[Fetch] Successfully fetched via SerpAPI (${rawData.publications.length} publications)`);
  } catch (serpErr) {
    const serpError = serpErr instanceof FetchError
      ? serpErr
      : new FetchError(redactSecrets(serpErr instanceof Error ? serpErr.message : String(serpErr)), 'UNAVAILABLE', { fallback: true });
    console.warn(`[Fetch] SerpAPI failed (${serpError.code}, upstream=${serpError.upstreamStatus}): ${redactSecrets(serpError.message)}`);

    // A profile SerpAPI could not find will not appear by scraping either, and
    // the user needs to hear "wrong URL", not "service unavailable".
    if (serpError.code === 'NOT_FOUND') throw serpError;

    // Scraping risks Google blocking the server IP, so only fall back when
    // SerpAPI itself is unavailable: network failure, 429/quota, 5xx or
    // missing key. 400/401/403 from SerpAPI are not something scraping fixes.
    if (!serpError.fallback) throw serpError;

    console.log("[Fetch] Attempting direct scraping fallback...");
    try {
      rawData = await fetchViaDirectScraping(authorId);
      source = 'scraper';
      console.log(`[Fetch] Successfully fetched via scraping (${rawData.publications.length} publications)`);
    } catch (scrapeErr) {
      const scrapeError = scrapeErr instanceof FetchError
        ? scrapeErr
        : new FetchError(scrapeErr instanceof Error ? scrapeErr.message : String(scrapeErr), 'UNAVAILABLE');
      console.error(`[Fetch] Scraping fallback also failed (${scrapeError.code}, upstream=${scrapeError.upstreamStatus}):`, scrapeError.message);
      // Scholar itself told us the profile is missing or private: definitive.
      if (scrapeError.code === 'NOT_FOUND' || scrapeError.code === 'PRIVATE') throw scrapeError;
      // Both providers down. The quota is the root cause (scraping is only the
      // stopgap), then a Google block, then whatever is left: never a bare 500.
      if (serpError.code === 'UPSTREAM_QUOTA') throw serpError;
      if (scrapeError.code === 'CAPTCHA') throw scrapeError;
      throw new FetchError(MSG_UNAVAILABLE, 'UNAVAILABLE', { upstreamStatus: scrapeError.upstreamStatus ?? serpError.upstreamStatus });
    }
  }

  // Build unified response from either source
  const { name, affiliation, imageUrl, topics, publications } = rawData;

  // Merge near-duplicate author names (case, middle names, initials)
  mergeAuthorNames(publications);

  const totalCitations = publications.reduce((sum, pub) => sum + pub.citations, 0);
  const citations = publications.map(p => p.citations);
  const calculated = calculateIndices(citations);
  // Prefer Google's own h-index/i10 from the stats table when scraped
  const hIndex = rawData.scrapedHIndex || calculated.hIndex;
  const gIndex = calculated.gIndex;
  const i10Index = rawData.scrapedI10Index || calculated.i10Index;

  // Use actual citations-per-year graph from SerpAPI cited_by_graph or scraped
  // from the profile page. These match the Google Scholar bar chart exactly.
  // Never fall back to publication-year sums — that's a different metric entirely.
  const citationsPerYear: Record<string, number> = rawData.citationsPerYear && Object.keys(rawData.citationsPerYear).length > 0
    ? rawData.citationsPerYear
    : {};
  const citationGraphSource = Object.keys(citationsPerYear).length > 0
    ? (source === 'serpapi' ? 'cited_by_graph' : 'scraped_chart')
    : 'none';
  console.log(`[Metrics] Citation graph: ${citationGraphSource} (${Object.keys(citationsPerYear).length} years)`);

  const metrics = {
    hIndex,
    gIndex,
    i10Index,
    totalPublications: publications.length,
    publicationsPerYear: (publications.length / Math.max(1, Object.keys(citationsPerYear).length)).toFixed(1),
    citationsPerYear,
    citationGraphSource,
    // SerpAPI returns the cited_by graph with the profile, so an empty graph from
    // it means the scholar has no citations yet, not that the graph is missing.
    // Lets the cache treat such rows as fresh instead of refetching (and charging)
    // on every view. A scraped profile may have lost the chart, so it stays unset.
    ...(source === 'serpapi' ? { citationGraphChecked: true } : {}),
    avgCitationsPerYear: Math.round(totalCitations / Math.max(1, Object.keys(citationsPerYear).length)),
    avgCitationsPerPaper: Math.round(totalCitations / Math.max(1, publications.length)),
    collaborationScore: calculateCollaborationScore(publications),
    soloAuthorScore: calculateSoloAuthorScore(publications, name),
    averageAuthors: calculateAverageAuthors(publications),
    totalCoAuthors: calculateTotalCoAuthors(publications, name),
    topCoAuthor: findTopCoAuthor(publications, name)
  };

  return {
    name,
    affiliation,
    imageUrl,
    topics,
    hIndex,
    metrics,
    totalCitations,
    publications,
    _source: source,
    // Lets the cache tell a genuinely 100-publication profile from a truncated one.
    ...(rawData.publicationsComplete ? { _publicationsComplete: true } : {})
  };
}

/** Merge near-duplicate author names across publications (case, middle names, initials, prefix variations). */
function mergeAuthorNames(publications: any[]) {
  const lastNamePrefixes = ['van ', 'von ', 'de ', 'del ', 'della ', 'di ', 'da ', 'dos ', 'das ', 'du ', 'den ', 'der ', 'la ', 'le ', 'el ', 'al-'];

  function extractLast(fullName: string): string {
    const parts = fullName.trim().split(' ');
    if (parts.length <= 1) return parts[0] || '';
    for (let i = 1; i < parts.length - 1; i++) {
      if (lastNamePrefixes.includes(parts[i].toLowerCase() + ' ')) return parts.slice(i).join(' ');
    }
    return parts[parts.length - 1];
  }

  /** Strip common surname prefixes for fuzzy matching: "de Ruyter" → "Ruyter" */
  function stripPrefix(lastName: string): string {
    let s = lastName;
    let changed = true;
    while (changed) {
      changed = false;
      const lower = s.toLowerCase();
      for (const prefix of lastNamePrefixes) {
        const p = prefix.trim();
        if (lower.startsWith(p + ' ')) {
          s = s.substring(p.length).trim();
          changed = true;
          break;
        }
        if (p.endsWith('-') && lower.startsWith(p)) {
          s = s.substring(p.length);
          changed = true;
          break;
        }
      }
    }
    return s;
  }

  function fuzzyKey(name: string): string {
    const trimmed = name.trim();
    if (!trimmed) return '';
    const lastName = extractLast(trimmed);
    const baseLast = stripPrefix(lastName).toLowerCase().replace(/[.,]/g, '');
    const firstInitial = trimmed.split(/\s+/)[0]?.[0]?.toLowerCase() || '';
    return `${baseLast}|${firstInitial}`;
  }

  const nameFreq = new Map<string, number>();
  for (const pub of publications) {
    for (const a of (pub.authors || [])) {
      if (a && a.trim()) nameFreq.set(a, (nameFreq.get(a) || 0) + 1);
    }
  }

  const groups = new Map<string, string[]>();
  for (const name of nameFreq.keys()) {
    const key = fuzzyKey(name);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(name);
  }

  const replacements = new Map<string, string>();
  for (const variants of groups.values()) {
    if (variants.length <= 1) continue;
    const baseLastNames = new Set(variants.map(v => stripPrefix(extractLast(v)).toLowerCase().replace(/[.,]/g, '')));
    if (baseLastNames.size > 1) continue;
    const canonical = variants.sort((a, b) => {
      const lenDiff = b.length - a.length;
      return lenDiff !== 0 ? lenDiff : (nameFreq.get(b) || 0) - (nameFreq.get(a) || 0);
    })[0];
    for (const v of variants) {
      if (v !== canonical) replacements.set(v, canonical);
    }
  }

  if (replacements.size > 0) {
    for (const pub of publications) {
      if (pub.authors) {
        pub.authors = pub.authors.map((a: string) => replacements.get(a) || a);
      }
    }
  }
}

function calculateIndices(citations) {
  if (!Array.isArray(citations) || citations.length === 0) {
    return { hIndex: 0, gIndex: 0, i10Index: 0 };
  }

  const sorted = [...citations].sort((a, b) => b - a);

  let hIndex = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i] >= i + 1) hIndex = i + 1;
    else break;
  }

  let gIndex = 0;
  const cumSum = sorted.reduce((acc, curr, i) => {
    acc[i] = (acc[i - 1] || 0) + curr;
    return acc;
  }, []);

  for (let i = 0; i < cumSum.length; i++) {
    if (cumSum[i] >= Math.pow(i + 1, 2)) gIndex = i + 1;
    else break;
  }

  const i10Index = sorted.filter(c => c >= 10).length;

  return { hIndex, gIndex, i10Index };
}

function calculateCollaborationScore(publications) {
  if (!publications || publications.length === 0) return 0;
  const multiAuthorPubs = publications.filter(pub => pub.authors && pub.authors.length > 1);
  return Math.round((multiAuthorPubs.length / publications.length) * 100);
}

function calculateSoloAuthorScore(publications, authorName) {
  if (!publications || publications.length === 0 || !authorName) return 0;
  const soloAuthorPubs = publications.filter(pub =>
    pub.authors && pub.authors.length === 1 &&
    pub.authors[0].toLowerCase().includes(authorName.toLowerCase())
  );
  return Math.round((soloAuthorPubs.length / publications.length) * 100);
}

function calculateAverageAuthors(publications) {
  if (!publications || publications.length === 0) return 0;
  const totalAuthors = publications.reduce((sum, pub) => sum + (pub.authors?.length || 0), 0);
  return parseFloat((totalAuthors / publications.length).toFixed(1));
}

function calculateTotalCoAuthors(publications, authorName) {
  if (!publications || publications.length === 0 || !authorName) return 0;
  const coAuthors = new Set();
  const authorNameLower = authorName.toLowerCase();
  publications.forEach(pub => {
    if (pub.authors) {
      pub.authors.forEach(author => {
        if (!author.toLowerCase().includes(authorNameLower)) {
          coAuthors.add(author);
        }
      });
    }
  });
  return coAuthors.size;
}

function findTopCoAuthor(publications, authorName) {
  if (!publications || publications.length === 0 || !authorName) return '';
  const coAuthorCounts = new Map();
  const authorNameLower = authorName.toLowerCase();
  publications.forEach(pub => {
    if (pub.authors) {
      pub.authors.forEach(author => {
        if (!author.toLowerCase().includes(authorNameLower)) {
          coAuthorCounts.set(author, (coAuthorCounts.get(author) || 0) + 1);
        }
      });
    }
  });

  let topCoAuthor = '';
  let maxCollabs = 0;
  coAuthorCounts.forEach((count, author) => {
    if (count > maxCollabs) {
      maxCollabs = count;
      topCoAuthor = author;
    }
  });
  return topCoAuthor;
}

async function logRequest(
  req: Request,
  authorId: string,
  source: 'serpapi' | 'scraper' | 'cache',
  userId?: string | null
) {
  try {
    // Same value check_rate_limit / check_anon_daily_limit are queried with;
    // the raw multi-hop x-forwarded-for string never matched those lookups.
    const ip = getRequestIp(req);
    const origin = req.headers.get('Origin') || null;
    const userAgent = req.headers.get('User-Agent') || null;

    await supabase.from('request_logs').insert({
      author_id: authorId,
      source,
      ip,
      origin,
      user_agent: userAgent,
      user_id: userId || null,
    });
  } catch (e) {
    console.error('[logRequest] Failed to log request:', e);
  }
}

function extractScholarUserId(url) {
  try {
    const urlObj = new URL(url);
    if (!urlObj.hostname.includes('scholar.google.')) {
      throw new Error('Not a Google Scholar URL');
    }
    const userId = urlObj.searchParams.get('user');
    if (!userId || userId.length < 12) {
      throw new Error('Invalid or missing user ID in URL');
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(userId)) {
      throw new Error('User ID contains invalid characters');
    }
    return userId;
  } catch (e) {
    console.error('Error extracting user ID:', e);
    throw new Error('Invalid URL format. Please provide a valid Google Scholar profile URL.');
  }
}

// --- Author search by name via SerpAPI ---
// google_scholar_profiles engine was discontinued; use google_scholar with
// author:"name" and read the candidates off that one response. Only the top
// PREVIEW_PROFILE_LIMIT candidates get a google_scholar_author call for
// affiliation/citations (was up to 4 extra paid calls per search). The
// google_scholar_profiles engine that returned all of this in one call is
// discontinued (Scholar now requires login for profile search).
async function searchAuthorsByNameSerpAPI(query: string) {
  if (!SERPAPI_KEY) {
    throw new Error("SERPAPI_KEY not configured");
  }

  // One paid google_scholar call. "No results" comes back as an error from
  // SerpAPI; treat it as an empty page so the plain-name fallback still runs.
  const scholarSearch = async (q: string): Promise<SerpScholarSearchResponse> => {
    const serpUrl = new URL('https://serpapi.com/search.json');
    serpUrl.searchParams.set('api_key', SERPAPI_KEY);
    serpUrl.searchParams.set('engine', 'google_scholar');
    serpUrl.searchParams.set('q', q);
    serpUrl.searchParams.set('hl', 'en');
    serpUrl.searchParams.set('num', '10');
    console.log(`[Search-SerpAPI] Calling google_scholar engine for: ${q}`);
    const response = await serpFetch(serpUrl);
    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      if (response.status === 429 || isSerpQuotaMessage(errBody)) {
        throw new FetchError(MSG_QUOTA, 'UPSTREAM_QUOTA', { fallback: true, upstreamStatus: response.status, retryAfterSeconds: 3600 });
      }
      throw new Error(`SerpAPI search error: ${response.status} — ${redactSecrets(errBody)}`);
    }
    const data = await response.json();
    if (data.error) {
      if (/hasn't returned any results/i.test(String(data.error))) return {};
      if (isSerpQuotaMessage(String(data.error))) {
        throw new FetchError(MSG_QUOTA, 'UPSTREAM_QUOTA', { fallback: true, retryAfterSeconds: 3600 });
      }
      throw new Error(`SerpAPI error: ${data.error}`);
    }
    return data;
  };

  // author:"Tim Hilken" only matches papers that print the full first name, and
  // most list authors as initials ("T Hilken"), so it can miss a researcher
  // entirely. A plain name query is where Scholar shows its "User profiles for"
  // block, so it is the fallback when the first query yields no candidates.
  const data = await scholarSearch(`author:"${query}"`);
  let candidates = extractSearchCandidates(data, query);
  console.log(`[Search-SerpAPI] ${data.organic_results?.length ?? 0} organic results -> ${candidates.length} candidates`);
  if (candidates.length === 0) {
    const plain = await scholarSearch(query);
    candidates = extractSearchCandidates(plain, query);
    console.log(`[Search-SerpAPI] plain-name fallback: ${plain.profiles?.authors?.length ?? 0} profile-block authors, ${plain.organic_results?.length ?? 0} organic results -> ${candidates.length} candidates`);
  }

  // Preview only the top candidates (see PREVIEW_PROFILE_LIMIT); a failed
  // preview just leaves that candidate with its paper-based "knownFor" line.
  const previews = await Promise.all(candidates.slice(0, PREVIEW_PROFILE_LIMIT).map(async (c) => {
    try {
      // Same request as a profile's first page (pubdate, 100 per page), so
      // when the whole profile fits in it, opening this candidate next is a
      // free cache hit instead of a second paid call.
      const resp = await serpFetch(serpFirstPageUrl(c.authorId));
      if (!resp.ok) {
        console.warn(`[Search-SerpAPI] Preview fetch failed for ${c.authorId}: ${resp.status}`);
        return c;
      }
      const json = await resp.json();
      await cachePreviewAsProfile(c.authorId, json);
      return applyProfilePreview(c, json);
    } catch (e) {
      console.warn(`[Search-SerpAPI] Preview error for ${c.authorId}:`, redactSecrets(e instanceof Error ? e.message : String(e)));
      return c;
    }
  }));
  return [...previews, ...candidates.slice(PREVIEW_PROFILE_LIMIT)];
}

/** Store a search preview as the full profile when it already is one: the
 *  author has no more articles than fit in the first page and nothing fresh
 *  is cached yet. Never overwrites an existing unexpired row. Best effort. */
// deno-lint-ignore no-explicit-any
async function cachePreviewAsProfile(authorId: string, firstPage: any): Promise<void> {
  try {
    if (!firstPage?.author || !Array.isArray(firstPage.articles) || hasMoreArticles(firstPage)) return;
    const normalizedUrl = `https://scholar.google.com/citations?user=${authorId}`;
    const { data: existing } = await supabase
      .from('scholar_cache').select('expires_at').eq('url', normalizedUrl).maybeSingle();
    if (existing && new Date(existing.expires_at) > new Date()) return;
    const profile = await fetchScholarProfile(authorId, firstPage);
    await cacheProfile(normalizedUrl, profile);
    console.log(`[Search-SerpAPI] Preview cached as full profile for ${authorId}`);
  } catch (e) {
    console.warn(`[Search-SerpAPI] Could not cache preview for ${authorId}:`, redactSecrets(e instanceof Error ? e.message : String(e)));
  }
}

// --- Author search by name via direct scraping (fallback) ---
async function searchAuthorsByNameScraping(query: string) {
  const searchUrl = `https://scholar.google.com/citations?view_op=search_authors&mauthors=${encodeURIComponent(query)}&hl=en`;

  console.log(`[Search-Scraper] Scraping author search for: ${query}`);

  const response = await fetch(searchUrl, {
    headers: {
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.5',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Cache-Control': 'no-cache'
    },
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw new Error(`Google Scholar returned HTTP ${response.status}`);
  }

  const html = await response.text();

  if (html.includes('unusual traffic') || html.includes('please show you') || html.includes('automated access')) {
    throw new Error("Rate limited by Google Scholar (CAPTCHA)");
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const profiles: any[] = [];
  const profileCards = doc.querySelectorAll('.gsc_1usr');

  for (const card of Array.from(profileCards)) {
    const nameEl = card.querySelector('.gs_ai_name a');
    const name = nameEl?.textContent?.trim() || '';
    const profileLink = nameEl?.getAttribute('href') || '';

    const authorIdMatch = profileLink.match(/user=([^&]+)/);
    const authorId = authorIdMatch ? authorIdMatch[1] : '';

    if (!name || !authorId) continue;

    const affiliation = card.querySelector('.gs_ai_aff')?.textContent?.trim() || '';
    const citedByText = card.querySelector('.gs_ai_cby')?.textContent?.trim() || '';
    const citedByMatch = citedByText.match(/(\d+)/);
    const citedBy = citedByMatch ? parseInt(citedByMatch[1]) : 0;

    const imageUrl = card.querySelector('.gs_ai_pho img')?.getAttribute('src') || '';

    const interestsEls = card.querySelectorAll('.gs_ai_one_int');
    const interests = Array.from(interestsEls).map(el => el.textContent?.trim() || '').filter(Boolean);

    profiles.push({ name, affiliation, imageUrl, authorId, citedBy, interests });
  }

  // Filter to profiles whose name actually matches the query (GS returns co-authors/related)
  const filtered = profiles.filter(p => nameMatchesQuery(p.name, query));
  console.log(`[Search-Scraper] ${profiles.length} raw results, ${filtered.length} after name filtering`);
  // If filtering removes everything, return unfiltered (user may have used a different name form)
  return (filtered.length > 0 ? filtered : profiles).slice(0, 8);
}

// --- Author search with fallback ---
async function searchAuthorsByName(query: string) {
  const errors: string[] = [];
  let quotaError: FetchError | null = null;

  // Try SerpAPI first (most reliable)
  try {
    const results = await searchAuthorsByNameSerpAPI(query);
    console.log(`[Search] SerpAPI returned ${results.length} profiles`);
    return results;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn(`[Search] SerpAPI failed: ${msg}`);
    errors.push(`SerpAPI: ${msg}`);
    if (e instanceof FetchError && e.code === 'UPSTREAM_QUOTA') quotaError = e;
  }

  // Fallback: scrape Google Scholar directly (server-side, no CORS issues)
  try {
    const results = await searchAuthorsByNameScraping(query);
    console.log(`[Search] Scraping fallback returned ${results.length} profiles`);
    return results;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn(`[Search] Scraping fallback also failed: ${msg}`);
    errors.push(`Scraping: ${msg}`);
  }

  // Quota exhaustion is the actionable cause; keep its code and Retry-After.
  if (quotaError) throw quotaError;
  throw new Error(`All search methods failed for "${query}": ${errors.join(' | ')}`);
}

// --- In-memory per-IP rate limit for the OpenAlex proxy ---
// Module-scoped (per warm instance). Combined with response caching this bounds
// credit-drain / DoS abuse of the shared server key without writing a row per call
// to request_logs (which would bloat analytics and the daily_search_stats trigger).
// A large profile view fans out ~50-60 OA calls, and the cap is this proxy's
// ONLY per-IP budget: proxy calls never write request_logs, so they do not
// count toward the hourly profile-fetch limit (which counts fresh Scholar
// fetches only, see check_rate_limit). Responses are cached and cheap, so the
// budget is generous: ~8 full profile views per minute per IP.
const OA_RL_WINDOW_MS = 60_000;
const OA_RL_MAX = 480;
const oaRateHits = new Map<string, number[]>();

function oaProxyRateLimited(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - OA_RL_WINDOW_MS;
  const hits = (oaRateHits.get(ip) || []).filter((t) => t > cutoff);
  // Opportunistic prune to keep the map from growing unbounded.
  if (oaRateHits.size > 5000) {
    for (const [k, v] of oaRateHits) {
      if (v.every((t) => t <= cutoff)) oaRateHits.delete(k);
    }
  }
  if (hits.length >= OA_RL_MAX) {
    oaRateHits.set(ip, hits);
    return true;
  }
  hits.push(now);
  oaRateHits.set(ip, hits);
  return false;
}

// --- OpenAlex proxy ---
// Accepts a relative OpenAlex path (e.g. "/authors?search=..."), validates the
// endpoint against an allowlist (prevents this from becoming an open proxy),
// injects the server-side API key, and caches responses in scholar_cache to
// conserve the daily credit budget. Never throws — returns a status/body object.
async function handleOpenAlexProxy(
  oaPath: unknown
): Promise<{ status: number; body: any; cache?: 'HIT' | 'MISS' }> {
  if (typeof oaPath !== 'string' || !oaPath.startsWith('/') || oaPath.length > 2000) {
    return { status: 400, body: { error: 'Invalid OpenAlex path' } };
  }

  const endpoint = oaPath.slice(1).split(/[/?]/)[0];
  if (!OA_ALLOWED_ENDPOINTS.has(endpoint)) {
    return { status: 400, body: { error: `OpenAlex endpoint not allowed: ${endpoint}` } };
  }

  let target: URL;
  try {
    target = new URL(OPENALEX_BASE + oaPath);
  } catch {
    return { status: 400, body: { error: 'Malformed OpenAlex path' } };
  }
  // Hard SSRF guard — the host must remain OpenAlex regardless of the input.
  if (target.hostname !== 'api.openalex.org') {
    return { status: 400, body: { error: 'Invalid OpenAlex host' } };
  }

  // Strip any client-supplied credentials; the server controls these.
  target.searchParams.delete('api_key');
  target.searchParams.delete('mailto');

  // Cache key excludes auth params so it stays stable.
  const cacheKey = `oa:${target.pathname}?${target.searchParams.toString()}`;

  try {
    const { data: cached } = await supabase
      .from('scholar_cache')
      .select('data')
      .eq('url', cacheKey)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();
    if (cached?.data) {
      return { status: 200, body: cached.data, cache: 'HIT' };
    }
  } catch (_) { /* cache miss is non-fatal */ }

  // Attach server credentials: real key if configured, else fall back to the
  // (now best-effort) polite pool so nothing hard-breaks before the key is set.
  const oaKey = await getOpenAlexKey();
  if (oaKey) {
    target.searchParams.set('api_key', oaKey);
  } else {
    target.searchParams.set('mailto', 'info@scholarfolio.org');
  }

  let resp: Response;
  try {
    resp = await fetch(target.toString(), { signal: AbortSignal.timeout(15000) });
  } catch (e) {
    // Do NOT echo the error: Deno's fetch failure message embeds the full request
    // URL, which includes the api_key. Log it server-side only, return generic text.
    console.error('[OpenAlex proxy] fetch failed:', e instanceof Error ? e.message : String(e));
    return { status: 502, body: { error: 'OpenAlex request failed' } };
  }

  if (!resp.ok) {
    return { status: resp.status, body: { error: `OpenAlex HTTP ${resp.status}` } };
  }

  let json: any;
  try {
    json = slimOpenAlexResponse(await resp.json());
  } catch {
    return { status: 502, body: { error: 'OpenAlex returned invalid JSON' } };
  }

  // Best-effort cache write — never blocks the response.
  try {
    const expiresAt = new Date(Date.now() + OA_CACHE_TTL_SECONDS * 1000).toISOString();
    await supabase.from('scholar_cache').upsert({ url: cacheKey, data: json, expires_at: expiresAt });
  } catch (_) { /* non-fatal */ }

  return { status: 200, body: json, cache: 'MISS' };
}

// --- Semantic Scholar proxy ---
// S2 enrichment used to run in the browser, which sent every visitor's IP to
// a US API (undisclosed third-party transfer). Routing it through the edge
// function means only the server's IP reaches S2. SSRF-guarded and allowlisted
// so it can't become an open proxy. GET responses are cached; POST batch is
// forwarded as-is. Never throws.
const S2_BASE = 'https://api.semanticscholar.org';
const S2_ALLOWED_PREFIXES = ['/graph/v1/paper/search', '/graph/v1/paper/batch', '/graph/v1/author/search'];
const S2_CACHE_TTL_SECONDS = 86400; // 24h

async function handleS2Proxy(
  s2Path: unknown,
  s2Body: unknown
): Promise<{ status: number; body: any }> {
  if (typeof s2Path !== 'string' || !s2Path.startsWith('/') || s2Path.length > 4000) {
    return { status: 400, body: { error: 'Invalid Semantic Scholar path' } };
  }
  const pathname = s2Path.split('?')[0];
  if (!S2_ALLOWED_PREFIXES.some((p) => pathname === p)) {
    return { status: 400, body: { error: 'Semantic Scholar endpoint not allowed' } };
  }

  let target: URL;
  try {
    target = new URL(S2_BASE + s2Path);
  } catch {
    return { status: 400, body: { error: 'Malformed Semantic Scholar path' } };
  }
  // Hard SSRF guard — the host must remain Semantic Scholar regardless of input.
  if (target.hostname !== 'api.semanticscholar.org') {
    return { status: 400, body: { error: 'Invalid Semantic Scholar host' } };
  }

  const isPost = s2Body !== undefined && s2Body !== null;
  const cacheKey = isPost ? null : `s2:${target.pathname}?${target.searchParams.toString()}`;

  if (cacheKey) {
    try {
      const { data: cached } = await supabase
        .from('scholar_cache').select('data').eq('url', cacheKey)
        .gt('expires_at', new Date().toISOString()).maybeSingle();
      if (cached?.data) return { status: 200, body: cached.data };
    } catch (_) { /* cache miss non-fatal */ }
  }

  let resp: Response;
  try {
    resp = await fetch(target.toString(), {
      method: isPost ? 'POST' : 'GET',
      headers: isPost ? { 'Content-Type': 'application/json' } : undefined,
      body: isPost ? JSON.stringify(s2Body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    console.error('[S2 proxy] fetch failed:', e instanceof Error ? e.message : String(e));
    return { status: 502, body: { error: 'Semantic Scholar request failed' } };
  }
  if (!resp.ok) {
    return { status: resp.status, body: { error: `Semantic Scholar HTTP ${resp.status}` } };
  }
  let json: any;
  try {
    json = await resp.json();
  } catch {
    return { status: 502, body: { error: 'Semantic Scholar returned invalid JSON' } };
  }
  if (cacheKey) {
    try {
      const expiresAt = new Date(Date.now() + S2_CACHE_TTL_SECONDS * 1000).toISOString();
      await supabase.from('scholar_cache').upsert({ url: cacheKey, data: json, expires_at: expiresAt });
    } catch (_) { /* non-fatal */ }
  }
  return { status: 200, body: json };
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Declared outside the try so the error handler below can read it.
  let requestData: any;
  try {
    try {
      requestData = await req.json();
    } catch (e) {
      return new Response(
        JSON.stringify({ error: "Invalid request format", details: e.message }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    const { profileUrl, action, query, cacheOnly } = requestData;
    const clientIp = getRequestIp(req);

    // --- OpenAlex proxy (server-keyed, cached, per-IP rate limited) ---
    if (action === 'openalex') {
      if (oaProxyRateLimited(clientIp)) {
        return new Response(
          JSON.stringify({ error: 'Too many requests. Please slow down.' }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      const proxied = await handleOpenAlexProxy(requestData.oaPath);
      return new Response(JSON.stringify(proxied.body), {
        status: proxied.status,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          ...(proxied.cache ? { 'X-OA-Cache': proxied.cache } : {}),
        },
      });
    }

    // --- Semantic Scholar proxy (server-side so visitor IPs never reach S2) ---
    if (action === 's2') {
      if (oaProxyRateLimited(clientIp)) {
        return new Response(
          JSON.stringify({ error: 'Too many requests. Please slow down.' }),
          { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      const proxied = await handleS2Proxy(requestData.s2Path, requestData.s2Body);
      return new Response(JSON.stringify(proxied.body), {
        status: proxied.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // --- Authenticate user via JWT ---
    // Below the proxies on purpose: they never use the user, and one profile
    // view makes dozens of proxy calls.
    const authHeader = req.headers.get('Authorization') || '';
    const jwt = authHeader.replace('Bearer ', '');
    let userId: string | null = null;

    // Anonymous visitors send the public key; only ask Auth about real user tokens
    if (mayBeUserToken(jwt)) {
      const { data: { user: authUser }, error: authError } = await supabase.auth.getUser(jwt);
      if (!authError && authUser) {
        userId = authUser.id;
      }
    }

    // --- Author search by name (no credit cost, but rate limited) ---
    if (action === 'search' && query) {
      try {
        if (typeof query !== 'string' || query.length > 200) {
          return new Response(
            JSON.stringify({ error: "Invalid search query" }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        const { data: searchAllowed, error: rlError } = await supabase.rpc('check_search_rate_limit', {
          p_ip: clientIp, p_limit: RATE_LIMIT_MAX_SEARCH
        });
        if (rlError) {
          console.error(`[Search] Rate limit RPC error:`, rlError);
          try {
            await supabase.from('edge_function_errors').insert({
              function_name: 'scholar', action: 'search_rate_limit_rpc',
              error_message: rlError.message, context: { query, ip: clientIp },
            });
          } catch (_) {}
        }
        if (searchAllowed === false) {
          console.warn(`[Search] Rate limited: ${clientIp} for query "${query}"`);
          try {
            await supabase.from('edge_function_errors').insert({
              function_name: 'scholar', action: 'search_rate_limited',
              error_message: `Rate limited: ${clientIp}`, context: { query, ip: clientIp, user_id: userId },
            });
          } catch (_) {}
          return new Response(
            JSON.stringify({ error: "Too many searches. Please try again later." }),
            { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        // Log the search request for rate limiting
        try {
          await supabase.from('request_logs').insert({
            ip: clientIp, source: 'search', user_id: userId || null,
            author_id: null, origin: req.headers.get('Origin'), user_agent: req.headers.get('User-Agent')
          });
        } catch (_) {}
        // Check search cache first (24h TTL)
        const cacheKey = `search:${query.toLowerCase().trim()}`;
        const { data: cached } = await supabase
          .from('scholar_cache')
          .select('data')
          .eq('url', cacheKey)
          .gt('expires_at', new Date().toISOString())
          .single();

        if (cached?.data) {
          console.log(`[Search] Cache hit for: ${query}`);
          return new Response(
            JSON.stringify({ profiles: cached.data, cached: true }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        console.log(`[Search] Cache miss, searching for: ${query}`);
        const results = await searchAuthorsByName(query);

        // Cache results for 24h, but empty ones for only 1h: an empty answer is
        // often a miss on our side, and a day-long cache hid it from retries.
        try {
          const ttlSeconds = results.length > 0 ? 86400 : 3600;
          const expires = new Date(Date.now() + ttlSeconds * 1000).toISOString();
          await supabase.from('scholar_cache').upsert({
            url: cacheKey,
            data: results,
            expires_at: expires,
          });
        } catch (_) {}

        return new Response(
          JSON.stringify({ profiles: results }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      } catch (searchErr) {
        const errMsg = redactSecrets(searchErr instanceof Error ? searchErr.message : String(searchErr));
        const errStack = searchErr instanceof Error && searchErr.stack ? redactSecrets(searchErr.stack) : undefined;
        console.error(`[Search] Error for query "${query}":`, errMsg, errStack);
        // Log to error_logs table for traceability
        try {
          await supabase.from('edge_function_errors').insert({
            function_name: 'scholar',
            action: 'search',
            error_message: errMsg.slice(0, 2000),
            error_stack: errStack?.slice(0, 4000),
            context: { query, ip: clientIp, user_id: userId },
          });
        } catch (_) {}
        const classified = searchErr instanceof FetchError ? searchErr : null;
        return new Response(
          JSON.stringify(classified
            ? { error: errMsg, code: classified.code, ...(classified.retryAfterSeconds ? { retryAfterSeconds: classified.retryAfterSeconds } : {}) }
            : { error: `Author search failed: ${errMsg}`, code: 'SEARCH_FAILED' }),
          {
            status: classified?.httpStatus ?? 500,
            headers: {
              ...corsHeaders,
              ...(classified?.retryAfterSeconds ? { 'Retry-After': String(classified.retryAfterSeconds) } : {}),
              "Content-Type": "application/json",
            },
          }
        );
      }
    }

    if (!profileUrl) {
      return new Response(
        JSON.stringify({ error: "Profile URL is required" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    console.log(`Processing request for URL: ${profileUrl}`);

    let authorId;
    try {
      authorId = extractScholarUserId(profileUrl);
    } catch (error) {
      return new Response(
        JSON.stringify({ error: error.message }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        }
      );
    }

    console.log(`Extracted user ID: ${authorId}`);

    const normalizedUrl = `https://scholar.google.com/citations?user=${authorId}`;

    // Check cache (for claimed profiles / cacheOnly, also serve expired cache)
    const cacheQuery = supabase
      .from('scholar_cache')
      .select('data, expires_at')
      .eq('url', normalizedUrl);

    // Only filter by expiry for normal requests, not cacheOnly
    if (!cacheOnly) {
      cacheQuery.gt('expires_at', new Date().toISOString());
    }

    const { data: cached, error: cacheError } = await cacheQuery.maybeSingle();

    if (cacheError) {
      console.error("Cache lookup error:", cacheError);
    }

    if (cached?.data) {
      // A SerpAPI-sourced row whose graph was checked and found empty (a scholar
      // with no citations yet) is complete: refetching it would charge a credit
      // and a SerpAPI call on every view for the same empty graph.
      const hasCitationGraph = (cached.data.metrics?.citationsPerYear
        && Object.keys(cached.data.metrics.citationsPerYear).length > 0)
        || cached.data.metrics?.citationGraphChecked === true;
      const pubCount = cached.data.publications?.length || 0;
      const likelyTruncated = isLikelyTruncated(cached.data);

      // For cacheOnly (claimed profile views), always serve cache if it exists
      if (cacheOnly && hasCitationGraph) {
        console.log("Cache-only hit (claimed profile) for:", normalizedUrl);
        // Claimed rows survive retention cleanup, so nothing else forces a refetch
        // once they expire: without this a vanity URL would serve frozen numbers
        // forever. The visitor gets the old copy now and is never charged. Claimed
        // only, so a cacheOnly request can't spend SerpAPI on an arbitrary profile.
        if (Date.parse(cached.expires_at) <= Date.now()) {
          const refresh = refreshClaimedProfile(authorId, normalizedUrl, cached.data, req, userId)
            .catch((err) => console.error("Background refresh failed:", authorId, err));
          if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(refresh);
        }
        logRequest(req, authorId, 'cache', userId);
        return new Response(
          JSON.stringify({ ...cached.data, cacheStatus: 'hit' }),
          {
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json',
              'X-Cache': 'HIT-STALE'
            }
          }
        );
      }

      if (hasCitationGraph && !likelyTruncated) {
        console.log("Cache hit for:", normalizedUrl);
        logRequest(req, authorId, 'cache', userId);
        return new Response(
          JSON.stringify(cached.data),
          {
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json',
              'X-Cache': 'HIT'
            }
          }
        );
      } else {
        console.log(`Cache hit but stale (citationGraph=${!!hasCitationGraph}, pubs=${pubCount}, truncated=${likelyTruncated}) — refetching:`, normalizedUrl);
      }
    }

    console.log("Cache miss, fetching fresh data");

    // --- Rate limit fresh fetches (persistent, DB-backed) ---
    // After the cache lookup: a cached profile costs nothing, so it is neither
    // counted nor limited. check_rate_limit counts request_logs rows with
    // source 'serpapi'/'scraper' only: not cache hits, not searches (own
    // limit), not the OpenAlex/S2 proxy calls a profile view fans out (own
    // in-memory budget above). Before this, a visitor's own follow-up calls
    // burned the 10/hour and blanked the metrics cards after 2-3 profiles.
    const { data: profileAllowed } = await supabase.rpc('check_rate_limit', {
      p_ip: clientIp, p_limit: RATE_LIMIT_MAX_PROFILE, p_window_seconds: 3600
    });
    if (profileAllowed === false) {
      return new Response(
        JSON.stringify({ error: "Too many requests. Please try again later." }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Tighter daily limit for anonymous users
    if (!userId) {
      const { data: anonAllowed } = await supabase.rpc('check_anon_daily_limit', {
        p_ip: clientIp, p_limit: ANON_DAILY_LIMIT
      });
      if (anonAllowed === false) {
        return new Response(
          JSON.stringify({ error: "Daily search limit reached. Sign up for more free searches." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // Coalesce with a fetch already in flight for this author BEFORE charging:
    // the request that started it paid for the single SerpAPI call, so N users
    // arriving at once must not each lose a credit for one fetch.
    let dataPromise = inflightRequests.get(authorId);
    if (dataPromise) {
      console.log("Coalescing with in-flight request for:", authorId);
    }

    // Atomically check and decrement credits for authenticated users
    let creditDeducted = false;
    if (userId && !dataPromise) {
      // Ensure credits row exists
      const { data: creditData } = await supabase
        .from('user_credits')
        .select('credits_remaining')
        .eq('user_id', userId)
        .maybeSingle();

      if (!creditData) {
        // No extras for a missing row: the monthly allowance (enforced inside
        // decrement_credits) covers new users.
        console.log(`[Credits] No credits row for user ${userId}, creating with 0 extras`);
        await supabase
          .from('user_credits')
          .insert({ user_id: userId, credits_remaining: 0, total_purchased: 0 });
      }

      // Atomic decrement — returns false if no credits available
      const { data: success, error: decrError } = await supabase.rpc('decrement_credits', { p_user_id: userId });

      if (decrError) {
        console.error("Credit decrement error:", decrError);
        try {
          await supabase.from('edge_function_errors').insert({
            function_name: 'scholar', action: 'credit_decrement',
            error_message: decrError.message, context: { user_id: userId },
          });
        } catch (_) {}
        return new Response(
          JSON.stringify({ error: "Credit check failed. Please try again." }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      } else if (success === false) {
        return new Response(
          JSON.stringify({ error: "You've used this month's free profile lookups. Cached profiles stay free, and the allowance resets on the 1st of next month." }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      } else {
        creditDeducted = true;
      }
    }

    const refund = async (why: string) => {
      if (!creditDeducted || !userId) return;
      creditDeducted = false;
      console.log(`[Credits] Refunding deducted credit after ${why} for user ${userId}`);
      await supabase.rpc('refund_credit', { p_user_id: userId });
    };

    // The credit decrement awaited above, so another request for the same
    // author may have started the fetch meanwhile: join it and give the credit back.
    if (!dataPromise) {
      dataPromise = inflightRequests.get(authorId);
      if (dataPromise) {
        console.log("Coalescing with in-flight request started meanwhile for:", authorId);
        await refund('coalesced fetch');
      }
    }
    if (!dataPromise) {
      dataPromise = fetchScholarProfile(authorId).finally(() => {
        inflightRequests.delete(authorId);
      });
      inflightRequests.set(authorId, dataPromise);
    }

    let data;
    try {
      data = await dataPromise;
    } catch (fetchError) {
      await refund('failed fetch');
      throw fetchError;
    }

    // The user paid for a cached profile (free repeat views for 14 days); if the
    // write failed they would pay again next time, so give the credit back.
    const cachedOk = await cacheProfile(normalizedUrl, data);
    if (!cachedOk) await refund('cache write failure');

    logRequest(req, authorId, data._source === 'scraper' ? 'scraper' : 'serpapi', userId);

    return new Response(
      JSON.stringify(data),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      }
    );
  } catch (error) {
    const errMsg = redactSecrets(error instanceof Error ? error.message : String(error));
    const errStack = error instanceof Error && error.stack ? redactSecrets(error.stack) : undefined;
    const classified = error instanceof FetchError ? error : null;
    // A missing/private profile is the visitor's input, not an incident.
    const userFacing = classified?.code === 'NOT_FOUND' || classified?.code === 'PRIVATE';
    console.error("Edge function error:", classified?.code ?? 'UNCLASSIFIED', errMsg, errStack);
    if (!userFacing) {
      try {
        await supabase.from('edge_function_errors').insert({
          function_name: 'scholar', action: 'profile_fetch',
          error_message: `${classified ? `[${classified.code}] ` : ''}${errMsg}`.slice(0, 2000),
          error_stack: errStack?.slice(0, 4000),
          context: {
            profileUrl: requestData?.profileUrl ?? null, query: requestData?.query ?? null,
            code: classified?.code ?? null, upstream_status: classified?.upstreamStatus ?? null,
          },
        });
      } catch (_) {}
    }
    const retryAfter = classified?.retryAfterSeconds ? { 'Retry-After': String(classified.retryAfterSeconds) } : {};
    return new Response(
      JSON.stringify(classified
        ? { error: errMsg, code: classified.code, ...(classified.retryAfterSeconds ? { retryAfterSeconds: classified.retryAfterSeconds } : {}) }
        : { error: `Unable to fetch profile data: ${errMsg}` }),
      {
        status: classified?.httpStatus ?? 500,
        headers: { ...corsHeaders, ...retryAfter, "Content-Type": "application/json" }
      }
    );
  }
});
