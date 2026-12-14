// Builds the per-profile <head> tags crawlers see. Pure string work so it can
// be unit-tested with vitest.
import type { ScholarData } from './supabase.ts';

const SITE = 'https://scholarfolio.org';
const DEFAULT_TITLE = 'ScholarFolio — Academic Research Profiles';
const DEFAULT_DESCRIPTION =
  'Explore research profiles, citation metrics, and co-author networks for academics worldwide.';
export const DEFAULT_IMAGE = `${SITE}/og-default.png`;

export interface HeadInput {
  data: ScholarData;
  authorId: string;
  claimedSlug: string | null;
  // Shown when the profile isn't cached yet (claimed display name / slug).
  fallbackName?: string | null;
  // ScholarFolio URLs of confirmed co-authors (schema.org colleague).
  colleagues?: string[];
  // Shared with ?review=YYYY: preview the year card instead of the profile card.
  review?: { year: number; theme?: string | null } | null;
}

export function escapeAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function canonicalUrl(authorId: string, claimedSlug: string | null): string {
  // Claimed profiles' canonical is their vanity slug (also what the sitemap
  // lists); unclaimed profiles canonicalize to /scholar/<id>.
  return claimedSlug ? `${SITE}/${claimedSlug}` : `${SITE}/scholar/${encodeURIComponent(authorId)}`;
}

export function slugToName(slug: string): string {
  return slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// Generated 1200×630 card (netlify/functions/og-image). The query string
// versions it by the headline metrics so platforms re-fetch when they change;
// the function falls back to the default card on any error. OpenAlex-only
// profiles aren't in scholar_cache under their id, and a profile with no
// cached metrics would only render an empty card (and a ?v=0-0 version that
// platforms then keep), so both get the default.
export function shareCardUrl(name: string | undefined, data: ScholarData, authorId: string): string {
  if (!name || authorId.startsWith('openalex:')) return DEFAULT_IMAGE;
  if (data.totalCitations == null && data.hIndex == null) return DEFAULT_IMAGE;
  const version = `${data.totalCitations ?? 0}-${data.hIndex ?? 0}`;
  return `${SITE}/og/${encodeURIComponent(authorId)}.png?v=${version}`;
}

// Landscape year-in-review card (netlify/functions/yir-image). Versioned by the
// year (path) and the day the cached data was fetched, so platforms re-fetch
// when the numbers change; the function falls back to the profile card.
export function yearCardUrl(authorId: string, year: number, data: ScholarData, theme?: string | null): string {
  const version = data.snapshotDate ?? `${data.totalCitations ?? 0}-${data.hIndex ?? 0}`;
  const themeParam = theme && theme !== 'dark' ? `&theme=${encodeURIComponent(theme)}` : '';
  return `${SITE}/og/yir/${year}/${encodeURIComponent(authorId)}.png?v=${encodeURIComponent(version)}${themeParam}`;
}

const fmt = (n: number): string => n.toLocaleString('en-US');

// The facts the card's highlights carry (src/lib/yearInReview/compute.ts),
// recomputed here because edge functions can't import the app's modules.
export function yearDescription(name: string, data: ScholarData, year: number, now: Date = new Date()): string {
  const sofar = year >= now.getFullYear() ? ' so far' : '';
  const pubs = (data.publications ?? []).filter((p) => Number(p.year) === year);
  const graph = data.metrics?.citationsPerYear ?? {};
  const hasGraph = Object.keys(graph).length > 0;
  const parts: string[] = [];
  parts.push(pubs.length
    ? `${fmt(pubs.length)} new ${pubs.length === 1 ? 'publication' : 'publications'}`
    : `no new publications indexed${sofar}`);
  if (hasGraph) {
    const cites = Number(graph[String(year)] ?? 0);
    const prev = Number(graph[String(year - 1)] ?? 0);
    let line = `${fmt(cites)} ${cites === 1 ? 'citation' : 'citations'} received${sofar}`;
    if (prev > 0) {
      const pct = Math.round(((cites - prev) / prev) * 100);
      line += pct >= 0 ? ` (up ${pct}% on ${year - 1})` : ` (${Math.abs(pct)}% fewer than ${year - 1})`;
    }
    parts.push(line);
  }
  const top = [...pubs].sort((a, b) => Number(b.citations ?? 0) - Number(a.citations ?? 0))[0];
  if (top?.title && Number(top.citations ?? 0) > 0) parts.push(`most cited: "${top.title}"`);
  return `${name}'s ${year} in research: ${parts.join(' · ')}. Made with ScholarFolio, free for every researcher.`;
}

export function buildDescription(name: string | undefined, data: ScholarData): string {
  if (!name) return DEFAULT_DESCRIPTION;
  const parts: string[] = [];
  if (data.affiliation) parts.push(data.affiliation);
  if (data.totalCitations != null) parts.push(`${data.totalCitations.toLocaleString('en-US')} citations`);
  if (data.hIndex != null) parts.push(`h-index ${data.hIndex}`);
  // Not cached yet (e.g. a claimed profile awaiting refresh): still say what
  // the page offers instead of a bare name.
  if (parts.length === 0) {
    return `Research profile of ${name} on ScholarFolio: publications, citation trends, h-index, co-author network and field-normalized metrics, drawn from Google Scholar and OpenAlex.`;
  }
  return `${name}: ${parts.join(' · ')}. Citation trends, co-author network, and field-normalized metrics on ScholarFolio.`;
}

export function buildHead({ data, authorId, claimedSlug, fallbackName, colleagues, review }: HeadInput): { tags: string; title: string } {
  const name = data.name || fallbackName || undefined;
  const url = canonicalUrl(authorId, claimedSlug);
  // The year card needs the cached profile (publications and citation graph).
  const year = review && data.name ? review.year : null;
  const title = year && name ? `${name}'s ${year} in research` : name ? `${name} — ScholarFolio` : DEFAULT_TITLE;
  const description = year && name ? yearDescription(name, data, year) : buildDescription(name, data);
  const image = year ? yearCardUrl(authorId, year, data, review?.theme) : shareCardUrl(name, data, authorId);
  const imageAlt = year && name ? `${name}'s ${year} in review card on ScholarFolio` : name ? `${name} on ScholarFolio` : 'ScholarFolio';
  // LinkedIn re-scrapes og:url, so the shared review link must point at itself.
  const ogUrl = year ? `${url}?review=${year}${review?.theme && review.theme !== 'dark' ? `&theme=${encodeURIComponent(review.theme)}` : ''}` : url;

  // schema.org Person — structured data for search engines. JSON.stringify
  // handles escaping; "<" is additionally escaped so cached profile text can
  // never break out of the script element.
  let jsonLd = '';
  if (name) {
    const person: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': 'Person',
      name,
      url,
      mainEntityOfPage: url,
    };
    if (data.affiliation) person.affiliation = { '@type': 'Organization', name: data.affiliation };
    const topics = (data.topics ?? []).map((t) => t.name).filter((t): t is string => !!t);
    if (topics.length) person.knowsAbout = topics;
    if (colleagues?.length) person.colleague = colleagues;
    person.sameAs = authorId.startsWith('openalex:')
      ? [`https://openalex.org/authors/${encodeURIComponent(authorId.slice('openalex:'.length))}`]
      : [`https://scholar.google.com/citations?user=${encodeURIComponent(authorId)}`];
    const payload = JSON.stringify(person).replace(/</g, '\\u003c');
    jsonLd = `\n    <script type="application/ld+json">${payload}</script>`;
  }

  const tags = `
    <meta name="description" content="${escapeAttr(description)}" />
    <link rel="canonical" href="${escapeAttr(url)}" />
    <meta property="og:title" content="${escapeAttr(title)}" />
    <meta property="og:description" content="${escapeAttr(description)}" />
    <meta property="og:image" content="${escapeAttr(image)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeAttr(imageAlt)}" />
    <meta property="og:url" content="${escapeAttr(ogUrl)}" />
    <meta property="og:type" content="profile" />
    <meta property="og:site_name" content="ScholarFolio" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:image" content="${escapeAttr(image)}" />
    <meta name="twitter:title" content="${escapeAttr(title)}" />
    <meta name="twitter:description" content="${escapeAttr(description)}" />${jsonLd}`;

  return { tags, title };
}

export function injectHead(html: string, tags: string, title: string): string {
  // Remove tags we replace: og:/twitter: metas, the static description and any
  // canonical, and swap the <title> so search engines index a unique one per
  // profile.
  const cleaned = html
    .replace(/<meta\s+property="og:[^"]*"[^>]*\/?>/gi, '')
    .replace(/<meta\s+name="twitter:[^"]*"[^>]*\/?>/gi, '')
    .replace(/<meta\s+name="description"[^>]*\/?>/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*\/?>/gi, '')
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(title)}</title>`);

  return cleaned.replace('</head>', `${tags}\n  </head>`);
}

// Shell for a URL crawlers should not index: drop any canonical (it would
// point a non-page at a real one) and say noindex in the markup as well as
// the X-Robots-Tag header, for fetchers that only read one of them.
export function markNoindex(html: string): string {
  return html
    .replace(/<link\s+rel="canonical"[^>]*\/?>/gi, '')
    .replace(/<meta\s+name="robots"[^>]*\/?>/gi, '')
    .replace('</head>', '    <meta name="robots" content="noindex" />\n  </head>');
}
