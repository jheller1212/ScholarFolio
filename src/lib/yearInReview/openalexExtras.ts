import { oaFetchJson, OA_API_URL, OA_EMAIL } from '../../services/openalex/author-lookup';
import { resolveOrcidToOpenAlexToken } from '../../services/openalex/identifiers';
import { OPENALEX_ID_PREFIX, toOpenAlexShortId } from '../../services/openalex/profile';

/**
 * Extra "Year in review" facts from OpenAlex: who cited the researcher most
 * this year, how old the work they cite is, and what they wrote about.
 *
 * Everything here is about the researcher's own year. Nothing ranks or
 * compares them against other people.
 *
 * Cost: at most 6 OpenAlex requests, all through the shared cached proxy
 * (`oaFetchJson`), under one ~8 s budget. Any failure leaves the affected
 * field empty or null; `fetchYearExtras` never throws.
 */

export interface YearExtras {
  biggestFans: Array<{ name: string; citations: number; exampleTitle?: string }>;
  referenceAge: { median: number; mean: number; oldest?: { title: string; year: number }; sampled: number } | null;
  topTopics: Array<{ name: string; works: number }>;
}

// ---- Raw OpenAlex shapes (only the selected fields) ----

export interface OaAuthorship {
  author?: { id?: string | null; display_name?: string | null } | null;
}

export interface OaYearWork {
  id?: string;
  title?: string | null;
  display_name?: string | null;
  publication_year?: number | null;
  type?: string | null;
  referenced_works?: string[] | null;
  primary_topic?: { id?: string; display_name?: string | null } | null;
  authorships?: OaAuthorship[] | null;
}

export interface OaRefWork {
  id?: string;
  title?: string | null;
  display_name?: string | null;
  publication_year?: number | null;
}

interface OaList<T> {
  meta?: { count?: number };
  results?: T[];
}

export const TOTAL_TIMEOUT_MS = 8000;
/** OpenAlex OR filters take at most 100 values; 50 keeps URLs short. */
export const REF_BATCH = 50;
export const MAX_REF_LOOKUPS = 100;
/** Most-cited works whose citations are scanned for "biggest fans". */
export const MAX_CITED_WORKS = 100;
const PER_PAGE = 200;
const MAX_CITING_PAGES = 2;

/** Not scholarly publications: don't count them as the year's work. */
const NON_PUBLICATION_TYPES = new Set([
  'dataset', 'peer-review', 'paratext', 'grant', 'erratum', 'retraction', 'supplementary-materials',
]);

/** "https://openalex.org/W123" or "W123" -> "W123"; anything else -> null. */
export function shortWorkId(id: string | null | undefined): string | null {
  const s = (id || '').replace('https://openalex.org/', '').trim();
  return /^W\d+$/i.test(s) ? s.toUpperCase() : null;
}

/** "openalex:A1", "https://openalex.org/A1" or "A1" -> "A1"; anything else -> null. */
export function shortAuthorId(id: string | null | undefined): string | null {
  const s = toOpenAlexShortId(id || '');
  return /^A\d+$/i.test(s) ? s.toUpperCase() : null;
}

function titleOf(w: { title?: string | null; display_name?: string | null }): string {
  return (w.title || w.display_name || '').trim();
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** The review year's real publications (no errata, datasets, …). */
export function publicationsOnly(works: readonly OaYearWork[]): OaYearWork[] {
  return works.filter(w => !w.type || !NON_PUBLICATION_TYPES.has(w.type));
}

/** Top OpenAlex topics across the year's works, by each work's primary topic. */
export function aggregateTopTopics(works: readonly OaYearWork[], limit = 3): YearExtras['topTopics'] {
  const counts = new Map<string, number>();
  for (const w of publicationsOnly(works)) {
    const name = w.primary_topic?.display_name?.trim();
    if (name) counts.set(name, (counts.get(name) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([name, works]) => ({ name, works }));
}

/** Distinct referenced work ids across the year's works, sorted. */
export function collectReferencedIds(works: readonly OaYearWork[]): string[] {
  const ids = new Set<string>();
  for (const w of publicationsOnly(works)) {
    for (const r of w.referenced_works || []) {
      const id = shortWorkId(r);
      if (id) ids.add(id);
    }
  }
  return [...ids].sort();
}

/** Evenly spaced, deterministic sample (stable cache keys across reloads). */
export function sampleEvenly<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  const out: T[] = [];
  const step = items.length / max;
  for (let i = 0; i < max; i++) out.push(items[Math.floor(i * step)]);
  return out;
}

/**
 * Age of cited literature: for each (citing paper, referenced work) pair where
 * the reference's year is known, citing year minus reference year (floored at
 * 0 for references dated after the paper, e.g. a later journal version).
 */
export function computeReferenceAge(
  works: readonly OaYearWork[],
  refs: readonly OaRefWork[],
  reviewYear: number,
): YearExtras['referenceAge'] {
  const refById = new Map<string, OaRefWork>();
  for (const r of refs) {
    const id = shortWorkId(r.id);
    if (id && typeof r.publication_year === 'number' && r.publication_year > 0) refById.set(id, r);
  }
  const ages: number[] = [];
  let oldest: { title: string; year: number } | undefined;
  for (const w of publicationsOnly(works)) {
    const citingYear = w.publication_year || reviewYear;
    for (const rid of w.referenced_works || []) {
      const id = shortWorkId(rid);
      const ref = id ? refById.get(id) : undefined;
      if (!ref || typeof ref.publication_year !== 'number') continue;
      ages.push(Math.max(0, citingYear - ref.publication_year));
      const t = titleOf(ref);
      if (t && (!oldest || ref.publication_year < oldest.year)) oldest = { title: t, year: ref.publication_year };
    }
  }
  if (!ages.length) return null;
  const sorted = [...ages].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const mean = ages.reduce((s, a) => s + a, 0) / ages.length;
  return { median: round1(median), mean: round1(mean), ...(oldest ? { oldest } : {}), sampled: ages.length };
}

/**
 * Authors whose works published in the review year cite the researcher most.
 * Counts citing works per author. Skips citing works the researcher wrote
 * (self-citations) and co-author self-citations: when a citing work carries
 * `referenced_works`, anyone who co-authored one of the researcher's papers it
 * cites; without it (the cheap default fetch), anyone who co-authored any of
 * `citedWorks`.
 */
export function aggregateBiggestFans(
  citingWorks: readonly OaYearWork[],
  citedWorks: readonly OaYearWork[],
  researcherIds: readonly string[],
  limit = 3,
): YearExtras['biggestFans'] {
  const self = new Set(researcherIds.map(shortAuthorId).filter((x): x is string => !!x));
  const coAuthorsByCited = new Map<string, Set<string>>();
  const allCoAuthors = new Set<string>();
  for (const w of citedWorks) {
    const wid = shortWorkId(w.id);
    if (!wid) continue;
    const set = new Set<string>();
    for (const a of w.authorships || []) {
      const aid = shortAuthorId(a.author?.id);
      if (aid) {
        set.add(aid);
        allCoAuthors.add(aid);
      }
    }
    coAuthorsByCited.set(wid, set);
  }

  const fans = new Map<string, { name: string; citations: number; exampleTitle?: string }>();
  const seenWorks = new Set<string>();
  for (const cw of citingWorks) {
    const cwid = shortWorkId(cw.id);
    if (cwid) {
      if (seenWorks.has(cwid)) continue;
      seenWorks.add(cwid);
    }
    const authors = (cw.authorships || [])
      .map(a => ({ id: shortAuthorId(a.author?.id), name: (a.author?.display_name || '').trim() }))
      .filter(a => a.id && a.name) as Array<{ id: string; name: string }>;
    if (authors.some(a => self.has(a.id))) continue;

    let excluded = allCoAuthors;
    if (Array.isArray(cw.referenced_works)) {
      excluded = new Set<string>();
      for (const r of cw.referenced_works) {
        const rid = shortWorkId(r);
        const co = rid ? coAuthorsByCited.get(rid) : undefined;
        if (co) for (const a of co) excluded.add(a);
      }
    }
    const title = titleOf(cw);
    const counted = new Set<string>();
    for (const a of authors) {
      if (excluded.has(a.id) || counted.has(a.id)) continue;
      counted.add(a.id);
      const f = fans.get(a.id);
      if (f) {
        f.citations++;
        if (!f.exampleTitle && title) f.exampleTitle = title;
      } else {
        fans.set(a.id, { name: a.name, citations: 1, ...(title ? { exampleTitle: title } : {}) });
      }
    }
  }
  return [...fans.values()]
    .sort((a, b) => b.citations - a.citations || a.name.localeCompare(b.name))
    .slice(0, limit);
}

// ---- Network ----

/** Aborts after `ms` or when `parent` does. */
function budgetSignal(ms: number, parent?: AbortSignal): { signal: AbortSignal; done: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  const onAbort = () => controller.abort();
  if (parent) {
    if (parent.aborted) controller.abort();
    else parent.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer);
      parent?.removeEventListener('abort', onAbort);
    },
  };
}

function worksUrl(filter: string, select: string, perPage = PER_PAGE, extra = ''): string {
  return `${OA_API_URL}/works?filter=${filter}&select=${select}&per_page=${perPage}${extra}&mailto=${OA_EMAIL}`;
}

const EMPTY: YearExtras = { biggestFans: [], referenceAge: null, topTopics: [] };

/**
 * Fetch the three extras for one researcher's review year. `openAlexAuthorId`
 * accepts "A123", "openalex:A123" or the full OpenAlex URL. Pass
 * `opts.recordIds` (e.g. from `openAlexRecordsFor`) when one person is split
 * across several OpenAlex author records. Never throws.
 */
export async function fetchYearExtras(
  openAlexAuthorId: string,
  year: number,
  opts?: { signal?: AbortSignal; recordIds?: string[] },
): Promise<YearExtras> {
  const mainId = shortAuthorId(openAlexAuthorId);
  if (!mainId || !Number.isInteger(year) || year < 1900 || year > 2200) return { ...EMPTY };
  const ids = [...new Set([mainId, ...(opts?.recordIds || []).map(shortAuthorId).filter((x): x is string => !!x)])];
  const authorFilter = `author.id:${ids.join('|')}`;
  const budget = budgetSignal(TOTAL_TIMEOUT_MS, opts?.signal);
  const { signal } = budget;
  const get = <T>(url: string) => oaFetchJson<T>(url, TOTAL_TIMEOUT_MS, signal);

  try {
    // 1 + 2 in parallel: this year's works, and the most-cited works overall.
    const [yearData, citedData] = await Promise.all([
      get<OaList<OaYearWork>>(worksUrl(
        `${authorFilter},publication_year:${year}`,
        'id,title,publication_year,type,referenced_works,primary_topic',
      )),
      get<OaList<OaYearWork>>(worksUrl(authorFilter, 'id,authorships', MAX_CITED_WORKS, '&sort=cited_by_count:desc')),
    ]);

    const yearWorks = yearData?.results || [];
    const topTopics = aggregateTopTopics(yearWorks);

    // 3-4: years of a sample of referenced works.
    const refIds = sampleEvenly(collectReferencedIds(yearWorks), MAX_REF_LOOKUPS);
    const refBatches: string[][] = [];
    for (let i = 0; i < refIds.length; i += REF_BATCH) refBatches.push(refIds.slice(i, i + REF_BATCH));
    const refsPromise = Promise.all(refBatches.map(b =>
      get<OaList<OaRefWork>>(worksUrl(`openalex_id:${b.join('|')}`, 'id,title,publication_year', REF_BATCH)),
    ));

    // 5-6: works published this year that cite the researcher's top works.
    const citedWorks = (citedData?.results || []).filter(w => shortWorkId(w.id));
    const citedIds = citedWorks.map(w => shortWorkId(w.id) as string);
    const citingPromise = (async (): Promise<OaYearWork[]> => {
      if (!citedIds.length) return [];
      const url = worksUrl(`cites:${citedIds.join('|')},publication_year:${year}`, 'id,title,authorships');
      const first = await get<OaList<OaYearWork>>(url);
      const out = [...(first?.results || [])];
      const total = first?.meta?.count ?? 0;
      for (let page = 2; page <= MAX_CITING_PAGES && (page - 1) * PER_PAGE < total; page++) {
        const next = await get<OaList<OaYearWork>>(`${url}&page=${page}`);
        if (!next?.results?.length) break;
        out.push(...next.results);
      }
      return out;
    })();

    const [refPages, citingWorks] = await Promise.all([refsPromise, citingPromise]);
    const refs = refPages.flatMap(p => p?.results || []);

    return {
      biggestFans: aggregateBiggestFans(citingWorks, citedWorks, ids),
      referenceAge: computeReferenceAge(yearWorks, refs, year),
      topTopics,
    };
  } catch {
    return { ...EMPTY };
  } finally {
    budget.done();
  }
}

/**
 * The OpenAlex author id to use for a profile, or null when it can't be
 * resolved reliably. OpenAlex-sourced profiles ("openalex:A…") carry it
 * directly; otherwise an ORCID iD resolves exactly. No name guessing.
 */
export async function resolveYearExtrasAuthorId(input: { profileId?: string; orcid?: string }): Promise<string | null> {
  try {
    if (input.profileId?.startsWith(OPENALEX_ID_PREFIX)) return shortAuthorId(input.profileId);
    if (input.orcid) {
      const token = await resolveOrcidToOpenAlexToken(input.orcid.replace('https://orcid.org/', ''));
      return token ? shortAuthorId(token) : null;
    }
  } catch {
    /* fall through */
  }
  return null;
}
