import type { Author, Publication } from '../../types/scholar';
import { buildAuthorResult, type AuthorSearchResult } from '../scholar/index';
import { oaFetchJson, OA_API_URL, OA_EMAIL } from './author-lookup';
import { extractLastName, surnamesCompatible } from '../../utils/names';
import { openAlexRecordsFor } from './author-aliases';

/**
 * OpenAlex fallback profile source.
 *
 * When Google Scholar is unavailable (SerpAPI empty + scrape blocked), we can
 * still build a full ScholarFolio profile from OpenAlex's open dataset. These
 * profiles are namespaced with an `openalex:` identifier prefix so the rest of
 * the app can route them without colliding with Google Scholar user IDs.
 */

export const OPENALEX_ID_PREFIX = 'openalex:';

/** Strip the `openalex:` prefix and any OpenAlex URL wrapper, returning the bare id (e.g. "A5023888391"). */
export function toOpenAlexShortId(identifier: string): string {
  return identifier
    .replace(OPENALEX_ID_PREFIX, '')
    .replace('https://openalex.org/', '')
    .trim();
}

/** The `openalex:<id>` token of a person's canonical record. Anything stored
 *  against a profile (corrections, analytics) is keyed on this, so it holds
 *  whichever of a split author's records the visitor opened. */
export async function canonicalOpenAlexId(identifier: string): Promise<string> {
  return OPENALEX_ID_PREFIX + (await openAlexRecordsFor(toOpenAlexShortId(identifier)))[0];
}

interface OaAuthorRecord {
  id: string;
  display_name: string;
  works_count?: number;
  cited_by_count?: number;
  summary_stats?: { h_index?: number; i10_index?: number };
  last_known_institutions?: Array<{ display_name?: string }>;
  affiliations?: Array<{ institution?: { display_name?: string }; years?: number[] }>;
  counts_by_year?: Array<{ year: number; cited_by_count: number }>;
  topics?: Array<{ id: string; display_name: string; count?: number }>;
  x_concepts?: Array<{ id: string; display_name: string; score?: number }>;
}

interface OaWork {
  title?: string;
  display_name?: string;
  publication_year?: number;
  cited_by_count?: number;
  doi?: string;
  id?: string;
  type?: string;
  authorships?: Array<{ author?: { display_name?: string } }>;
  primary_location?: { source?: { display_name?: string } };
}

const SELECT_AUTHOR = 'id,display_name,works_count,cited_by_count,summary_stats,last_known_institutions,affiliations,counts_by_year,topics,x_concepts';
const SELECT_WORK = 'title,display_name,publication_year,cited_by_count,doi,id,type,authorships,primary_location';
const MAX_WORKS = 400;

// OpenAlex `type` values that are not scholarly publications. These are excluded
// from the publications list so they don't inflate publication counts, co-author
// tallies, venue stats, or any metric derived from the works array. (h-index and
// total citations come from OpenAlex's own author-level summary_stats, so they are
// unaffected.) Denylist rather than allowlist so unknown/new real work types are
// kept by default.
const NON_PUBLICATION_TYPES = new Set([
  'dataset',
  'peer-review',
  'paratext',
  'grant',
  'erratum',
  'retraction',
  'supplementary-materials',
]);

/**
 * Search OpenAlex for authors by name, returning candidates shaped like Scholar
 * search results. Used as a last-resort fallback when Scholar search hard-fails.
 */
export async function searchOpenAlexAuthors(query: string): Promise<AuthorSearchResult[]> {
  const data = await oaFetchJson<{ results: OaAuthorRecord[] }>(
    `${OA_API_URL}/authors?search=${encodeURIComponent(query)}&per_page=10&select=${SELECT_AUTHOR}&mailto=${OA_EMAIL}`,
    10000
  );

  // oaFetchJson returns null when the request itself failed. Report that as a
  // failure, so callers can tell "OpenAlex is down" from "nobody found".
  if (data === null) throw new Error('OpenAlex author search unavailable');
  const results = data.results;
  if (!results?.length) return [];

  return results
    .filter(a => (a.works_count ?? 0) > 0)
    .map(a => ({
      name: a.display_name,
      affiliation: affiliationOf(a),
      imageUrl: '',
      authorId: OPENALEX_ID_PREFIX + a.id.replace('https://openalex.org/', ''),
      citedBy: a.cited_by_count ?? 0,
      interests: interestsOf(a),
    }));
}

/**
 * Build a full Author profile from an OpenAlex author id (with or without the
 * `openalex:` prefix). Fetches the author record plus their most-cited works and
 * runs them through the same metrics pipeline used for Google Scholar profiles.
 */
export async function fetchOpenAlexProfile(identifier: string): Promise<Author> {
  const shortId = toOpenAlexShortId(identifier);
  // OpenAlex author ids are always "A" followed by digits. Validate before
  // interpolating into request URLs so a crafted ?user= token can't inject.
  if (!/^A\d+$/.test(shortId)) {
    throw new Error('Invalid OpenAlex author id');
  }
  // One person can be split across several OpenAlex records; load them all so
  // whichever id the visitor arrived with shows the same, complete profile.
  const recordIds = await openAlexRecordsFor(shortId);
  const authorFilter = recordIds.map(id => `https://openalex.org/${id}`).join('|');

  const records = (await Promise.all(
    recordIds.map(id => oaFetchJson<OaAuthorRecord>(
      `${OA_API_URL}/authors/${id}?select=${SELECT_AUTHOR}&mailto=${OA_EMAIL}`,
      15000
    ))
  )).filter((r): r is OaAuthorRecord => r !== null);
  if (records.length === 0) {
    throw new Error('OpenAlex author not found');
  }

  // Most-cited works first so a bounded fetch still captures everything that
  // drives h-index / i10 / citation charts for prolific authors.
  const works: OaWork[] = [];
  let cursor = '*';
  while (works.length < MAX_WORKS && cursor) {
    const page = await oaFetchJson<{ results: OaWork[]; meta?: { next_cursor?: string } }>(
      `${OA_API_URL}/works?filter=authorships.author.id:${authorFilter}` +
      `&select=${SELECT_WORK}&sort=cited_by_count:desc&per_page=200&cursor=${encodeURIComponent(cursor)}&mailto=${OA_EMAIL}`,
      15000
    );
    const batch = page?.results ?? [];
    works.push(...batch);
    cursor = batch.length > 0 ? (page?.meta?.next_cursor ?? '') : '';
  }

  const author = records.length === 1 ? records[0] : mergeAuthorRecords(records, works);

  const publications: Publication[] = works
    .filter(w => (w.title || w.display_name) && !NON_PUBLICATION_TYPES.has(w.type ?? ''))
    .map(w => ({
      title: (w.title || w.display_name || '').trim(),
      authors: (w.authorships || [])
        .map(a => a.author?.display_name || '')
        .filter(Boolean),
      venue: w.primary_location?.source?.display_name || '',
      year: w.publication_year || 0,
      citations: w.cited_by_count ?? 0,
      url: workUrl(w),
      type: w.type,
    }));

  // Real citations-per-year straight from OpenAlex's author counts.
  const citationsPerYear: Record<string, number> = {};
  for (const c of author.counts_by_year || []) {
    if (c.year) citationsPerYear[String(c.year)] = c.cited_by_count;
  }

  return buildAuthorResult({
    name: author.display_name,
    affiliation: affiliationOf(author),
    imageUrl: undefined,
    topics: interestsOf(author).map(name => ({ name, url: '', paperCount: 0 })),
    hIndex: author.summary_stats?.h_index ?? 0,
    totalCitations: author.cited_by_count ?? 0,
    publications,
    metrics: { citationsPerYear, citationGraphSource: 'cited_by_graph' },
    cacheStatus: 'miss',
  });
}

/**
 * Fold several records of one person into a single author record. Name and
 * topics come from the canonical (first) record. Citation counts add up because
 * the records hold disjoint works; h-index can't be added, so it is recomputed
 * from the combined works list.
 */
export function mergeAuthorRecords(records: OaAuthorRecord[], works: OaWork[]): OaAuthorRecord {
  const byYear = new Map<number, number>();
  for (const r of records) {
    for (const c of r.counts_by_year ?? []) {
      byYear.set(c.year, (byYear.get(c.year) ?? 0) + c.cited_by_count);
    }
  }

  const citations = works.map(w => w.cited_by_count ?? 0).sort((a, b) => b - a);
  const hIndex = citations.filter((c, i) => c >= i + 1).length;

  return {
    ...records[0],
    works_count: records.reduce((n, r) => n + (r.works_count ?? 0), 0),
    cited_by_count: records.reduce((n, r) => n + (r.cited_by_count ?? 0), 0),
    summary_stats: { h_index: hIndex, i10_index: citations.filter(c => c >= 10).length },
    last_known_institutions: records.flatMap(r => r.last_known_institutions ?? []),
    affiliations: records.flatMap(r => r.affiliations ?? []),
    counts_by_year: [...byYear].map(([year, cited_by_count]) => ({ year, cited_by_count })),
  };
}

function affiliationOf(a: OaAuthorRecord): string {
  const lastKnown = (a.last_known_institutions ?? [])
    .map(i => i.display_name)
    .filter((n): n is string => Boolean(n));

  if (lastKnown.length === 0) {
    return a.affiliations?.[0]?.institution?.display_name || '';
  }
  if (lastKnown.length === 1) return lastKnown[0];

  // OpenAlex often returns several "last known" institutions when it isn't sure
  // which is current (e.g. a scholar with visiting/adjunct roles, or one who
  // recently moved). Its ordering isn't meaningful, so picking [0] can surface a
  // short visiting stint — or a stale former employer — over the real current
  // institution. Rank candidates by recency FIRST (most recent publication year
  // under that institution), then by tenure (how many years published there).
  // Recency-first avoids showing a 20-year former institution to someone who
  // moved two years ago; tenure breaks ties among concurrently-active
  // appointments (favouring the long-term home over a brief visiting role).
  // This only re-ranks within OpenAlex's own candidate set, so it can never
  // surface a misattributed one-off institution.
  const tenure = new Map<string, { years: number; recent: number }>();
  for (const aff of a.affiliations ?? []) {
    const name = aff.institution?.display_name;
    if (!name) continue;
    const years = aff.years ?? [];
    tenure.set(name, { years: years.length, recent: years.length ? Math.max(...years) : 0 });
  }

  return lastKnown.reduce((best, name) => {
    const s = tenure.get(name) ?? { years: 0, recent: 0 };
    const b = tenure.get(best) ?? { years: 0, recent: 0 };
    if (s.recent > b.recent || (s.recent === b.recent && s.years > b.years)) return name;
    return best;
  }, lastKnown[0]);
}

function interestsOf(a: OaAuthorRecord): string[] {
  const fromTopics = (a.topics || []).map(t => t.display_name).filter(Boolean);
  if (fromTopics.length) return fromTopics.slice(0, 8);
  return (a.x_concepts || []).map(c => c.display_name).filter(Boolean).slice(0, 8);
}

function workUrl(w: OaWork): string {
  if (w.doi) return w.doi.startsWith('http') ? w.doi : `https://doi.org/${w.doi}`;
  return w.id || '';
}

/**
 * Resolve a name to a full OpenAlex profile, for use when Google Scholar can't
 * be reached and nothing is cached (e.g. a claimed vanity URL). Returns null
 * rather than a guess: the surname must be compatible with the requested name,
 * so a failed lookup never renders somebody else's publications under a
 * researcher's own link.
 */
export async function resolveOpenAlexFallback(
  name: string
): Promise<{ id: string; profile: Author } | null> {
  const wanted = extractLastName(name);
  if (!wanted) return null;

  let candidates: AuthorSearchResult[];
  try {
    candidates = await searchOpenAlexAuthors(name);
  } catch {
    return null;
  }

  // Candidates come back ordered by OpenAlex relevance; take the most-cited of
  // those whose surname actually matches, which prefers the fuller record when
  // a researcher is split across duplicates.
  const match = candidates
    .filter(c => surnamesCompatible(extractLastName(c.name), wanted))
    .sort((a, b) => b.citedBy - a.citedBy)[0];
  if (!match) return null;

  try {
    return { id: match.authorId, profile: await fetchOpenAlexProfile(match.authorId) };
  } catch {
    return null;
  }
}
