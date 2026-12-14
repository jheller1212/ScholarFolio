// Which profile (if any) a request path refers to. Kept free of Netlify/Deno
// APIs so it can be unit-tested with vitest.

export type ProfileTarget =
  | { kind: 'id'; id: string }
  | { kind: 'slug'; slug: string };

// Same shape the SPA accepts as a vanity slug (src/App.tsx); anything else can
// never be a profile, so the edge function falls through without a lookup.
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;

// App routes and static prefixes that match SLUG_RE but are not profiles. The
// SPA resolves these before the slug lookup, so a claimed slug can't shadow
// them; skipping them here saves a Supabase round-trip per crawl.
export const RESERVED_PATHS = new Set([
  'about', 'institutions', 'terms', 'privacy', 'changelog', 'trending', 'unsubscribe', 'admin',
  'scholar', 'guides', 'api', 'badge', 'assets', 'fonts', 'sitemap', 'robots',
  'favicon', 'logo', 'og-default', 'og-image', 'netlify',
]);

export function resolveProfileTarget(pathname: string, search: URLSearchParams): ProfileTarget | null {
  // Legacy query form (?user=<id>) still present in previously shared links.
  const userParam = search.get('user');
  if (pathname === '/' && userParam) return { kind: 'id', id: userParam };

  const scholarMatch = pathname.match(/^\/scholar\/([^/]+)\/?$/);
  if (scholarMatch) {
    try {
      return { kind: 'id', id: decodeURIComponent(scholarMatch[1]) };
    } catch {
      return null; // malformed percent-encoding — serve the plain shell
    }
  }

  const slug = pathname.replace(/^\//, '').replace(/\/$/, '');
  if (!SLUG_RE.test(slug) || RESERVED_PATHS.has(slug)) return null;
  return { kind: 'slug', slug };
}

// App pages the SPA routes by path (src/App.tsx PAGE_ROUTES, matched
// case-insensitively there too). 'home' is the root.
export const APP_PAGES = new Set(['about', 'institutions', 'terms', 'privacy', 'changelog', 'trending', 'unsubscribe']);

// First path segments owned by static files, functions or the app's own
// non-page routes. Netlify (or the SPA) decides what these are; the edge
// function must never answer 404 for them.
const PASSTHROUGH_SEGMENTS = new Set([...RESERVED_PATHS, 'og', 'llms']);

export type Route =
  | { kind: 'profile'; target: ProfileTarget }
  | { kind: 'page'; page: string }
  | { kind: 'other' }
  | { kind: 'unknown' };

// What a request path is, before any lookup. 'unknown' means nothing in the
// SPA can render there (it would show the homepage shell), so crawlers get a
// 404 instead of a duplicate of the homepage.
export function classifyRoute(pathname: string, search: URLSearchParams): Route {
  const target = resolveProfileTarget(pathname, search);
  if (target) return { kind: 'profile', target };

  const trimmed = pathname.replace(/^\/+/, '').replace(/\/+$/, '');
  if (trimmed === '') {
    // ?page=about on the root renders the About page in the SPA.
    const pageParam = search.get('page');
    return { kind: 'page', page: pageParam && APP_PAGES.has(pageParam) ? pageParam : 'home' };
  }
  const lower = trimmed.toLowerCase();
  if (APP_PAGES.has(lower)) return { kind: 'page', page: lower };

  const first = lower.split('/')[0];
  if (PASSTHROUGH_SEGMENTS.has(first) || first.startsWith('.')) return { kind: 'other' };
  // Anything file-shaped is left to Netlify's static handling.
  if (/\.[a-z0-9]{1,8}$/.test(lower)) return { kind: 'other' };
  return { kind: 'unknown' };
}

// ?review=YYYY on a profile link opens that year's "year in review" card; a
// crawler gets the year card as the preview. Only plausible years count.
export function reviewYearFrom(search: URLSearchParams, now: Date = new Date()): number | null {
  const raw = search.get('review');
  if (!raw || !/^\d{4}$/.test(raw)) return null;
  const year = Number(raw);
  return year >= 2000 && year <= now.getFullYear() ? year : null;
}

// Card themes the year-card image renders (src/lib/yearInReview/card.ts).
const CARD_THEMES = new Set(['dark', 'light', 'vivid', 'sport']);

export function cardThemeFrom(search: URLSearchParams): string | null {
  const theme = search.get('theme');
  return theme && CARD_THEMES.has(theme) ? theme : null;
}

// Social preview bots only read <head>, so they skip the body's extra lookups.
const PREVIEW_AGENTS = [
  'facebookexternalhit', 'twitterbot', 'linkedinbot', 'slackbot', 'whatsapp', 'telegrambot', 'discordbot',
];

// Search engines and the answer engines public/robots.txt allows both index the
// body text. Answer engines fetch without running JS, so without this they would
// see the empty SPA shell the robots policy invites them to read. Training
// crawlers (GPTBot, ClaudeBot, ...) stay out: robots.txt blocks them.
const TEXT_AGENTS = [
  'googlebot', 'bingbot', 'duckduckbot', 'applebot', 'yandex', 'baiduspider',
  'chatgpt-user', 'oai-searchbot', 'perplexity', 'claude-user', 'claude-searchbot', 'youbot',
];

const matchesAny = (userAgent: string, agents: string[]): boolean => {
  const ua = userAgent.toLowerCase();
  return agents.some((bot) => ua.includes(bot));
};

export const wantsText = (userAgent: string): boolean => matchesAny(userAgent, TEXT_AGENTS);
export const wantsHead = (userAgent: string): boolean => wantsText(userAgent) || matchesAny(userAgent, PREVIEW_AGENTS);

const ANSWER_AGENTS = ['chatgpt-user', 'oai-searchbot', 'perplexity', 'claude-user', 'claude-searchbot', 'youbot'];

// Which answer engine this is, if any. Used to measure real assistant demand.
export const answerAgent = (userAgent: string): string | null => {
  const ua = userAgent.toLowerCase();
  return ANSWER_AGENTS.find((bot) => ua.includes(bot)) ?? null;
};
