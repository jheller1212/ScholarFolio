import { computeYearInReview } from '../../../src/lib/yearInReview/compute';
import { CARD_THEMES, renderYearCardSvg, type CardTheme } from '../../../src/lib/yearInReview/card';
import { applyProfileOverrides, type ProfileOverride } from '../../../src/services/corrections/apply';
import type { Author, Publication } from '../../../src/types/scholar';
import { LATIN_TEXT, rest } from '../og-image/data.ts';

// Cached profile for the year-in-review share card. Reads the same
// scholar_cache row og-image and og-meta read; never triggers a paid fetch.

interface CachedPublication {
  title?: unknown;
  authors?: unknown;
  venue?: unknown;
  year?: unknown;
  citations?: unknown;
}

export interface CachedProfile {
  name?: string;
  affiliation?: string;
  totalCitations?: number;
  hIndex?: number;
  metrics?: { hIndex?: number; i10Index?: number; citationsPerYear?: Record<string, number> };
  publications?: CachedPublication[];
}

export interface YearSource {
  data: CachedProfile | null;
  claim: { slug: string; display_name: string | null } | null;
  /** ISO day the cached figures were fetched. */
  snapshotDate: string | null;
  /** Verified corrections, so the image agrees with the profile page. */
  overrides?: ProfileOverride[];
}

// Every profile write sets expires_at to now + the scholar function's cache
// duration (14 days), same derivation as og-meta's snapshotDate.
const PROFILE_CACHE_MS = 14 * 24 * 60 * 60 * 1000;

export function snapshotFromExpiry(expiresAt: string | null | undefined): string | null {
  const ms = expiresAt ? Date.parse(expiresAt) : NaN;
  return Number.isNaN(ms) ? null : new Date(ms - PROFILE_CACHE_MS).toISOString().slice(0, 10);
}

export async function fetchYearSource(authorId: string): Promise<YearSource | null> {
  const cacheKey = `https://scholar.google.com/citations?user=${encodeURIComponent(authorId)}`;
  const [dataRows, claimRows, overrides] = await Promise.all([
    rest<{ data: CachedProfile; expires_at: string | null }>(`scholar_cache?url=eq.${encodeURIComponent(cacheKey)}&select=data,expires_at&limit=1`),
    rest<NonNullable<YearSource['claim']>>(`claimed_profiles?author_id=eq.${encodeURIComponent(authorId)}&select=slug,display_name&limit=1`),
    // Best effort: a missing correction must not cost the whole image.
    rest<ProfileOverride>(`rpc/get_profile_overrides?p_author_id=${encodeURIComponent(authorId)}`).catch(() => null),
  ]);
  const row = dataRows?.[0];
  if (!row?.data) return null; // the year card needs publications and the citation graph
  return { data: row.data, claim: claimRows?.[0] ?? null, snapshotDate: snapshotFromExpiry(row.expires_at), overrides: overrides ?? [] };
}

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : 0;
};

/** The cached JSON is the scholar function's payload; coerce it into an Author. */
export function toAuthor(data: CachedProfile): Author {
  const publications: Publication[] = (data.publications ?? []).map((p) => ({
    title: typeof p.title === 'string' ? p.title : '',
    authors: Array.isArray(p.authors) ? p.authors.filter((a): a is string => typeof a === 'string') : [],
    venue: typeof p.venue === 'string' ? p.venue : '',
    year: num(p.year),
    citations: num(p.citations),
    url: '',
  }));
  return {
    name: data.name?.trim() ?? '',
    affiliation: data.affiliation?.trim() ?? '',
    topics: [],
    hIndex: num(data.hIndex ?? data.metrics?.hIndex),
    totalCitations: num(data.totalCitations),
    publications,
    metrics: { citationsPerYear: data.metrics?.citationsPerYear ?? {} } as Author['metrics'],
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function isCardTheme(v: unknown): v is CardTheme {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(CARD_THEMES, v);
}

export function isReviewYear(year: number, now: Date = new Date()): boolean {
  return Number.isInteger(year) && year >= 2000 && year <= now.getFullYear();
}

/**
 * The landscape year card as SVG, or null when the default card is the better
 * answer: no cached name, or a name in a script the bundled fonts can't draw.
 */
export function yearCardSvgFor(authorId: string, source: YearSource, year: number, theme: CardTheme): string | null {
  if (!source.data) return null;
  const author = applyProfileOverrides(toAuthor(source.data), source.overrides ?? []);
  const name = author.name || source.claim?.display_name?.trim() || '';
  if (!name || !LATIN_TEXT.test(name)) return null;
  author.name = name;
  if (!LATIN_TEXT.test(author.affiliation)) author.affiliation = '';

  const review = computeYearInReview(author, year);
  // A co-author name or title the fonts can't draw would show as boxes.
  review.highlights = review.highlights.filter((h) => LATIN_TEXT.test(h));

  const svg = renderYearCardSvg(review, {
    format: 'landscape',
    theme,
    sourceLabel: `Data: Google Scholar${source.snapshotDate ? `, ${formatDay(source.snapshotDate)}` : ''}`,
    urlLabel: source.claim ? `scholarfolio.org/${source.claim.slug}` : `scholarfolio.org/scholar/${authorId}`,
  });
  return mapFontsForResvg(svg);
}

/**
 * resvg only knows the TTFs bundled with og-image (DM Sans 400/700, Playfair
 * Display 700) and loads no system fonts: name those families alone and snap
 * every weight to the nearest shipped one, so nothing falls back to a missing face.
 */
export function mapFontsForResvg(svg: string): string {
  return svg
    .replace(/font-family="'Playfair Display'[^"]*"/g, 'font-family="Playfair Display"')
    .replace(/font-family="'DM Sans'[^"]*"/g, 'font-family="DM Sans"')
    .replace(/font-weight="(\d+)"/g, (_m, w: string) => `font-weight="${Number(w) <= 500 ? 400 : 700}"`);
}
