/**
 * Semantic Scholar API service
 * Enriches publications with influential citation counts, TLDR summaries,
 * and recommendation data. All endpoints are free, no API key required.
 *
 * Rate limit: 100 requests per 5 minutes (unauthenticated)
 * Batch endpoint: up to 500 papers per request
 */

const BATCH_SIZE = 500;
const FIELDS = 'title,citationCount,influentialCitationCount,tldr,externalIds';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || '';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

/**
 * Call the Semantic Scholar Graph API through the `scholar` edge function so
 * the visitor's IP never reaches S2 (GDPR: no undisclosed client-side transfer
 * to a US third party). `path` is relative to the S2 host, e.g.
 * "/graph/v1/paper/search?query=...". Pass `body` for the POST batch endpoint.
 * Returns null on any failure — callers already treat S2 as best-effort.
 */
export async function s2Fetch<T>(path: string, body?: unknown): Promise<T | null> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/scholar`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({ action: 's2', s2Path: path, s2Body: body }),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export interface S2PaperData {
  paperId: string;
  title: string;
  citationCount: number;
  influentialCitationCount: number;
  tldr?: {
    model: string;
    text: string;
  };
  externalIds?: {
    DOI?: string;
    MAG?: string;
    CorpusId?: number;
  };
}

export interface S2EnrichmentResult {
  /** Map from normalized title to S2 paper data */
  papers: Map<string, S2PaperData>;
  /** Aggregate stats across all matched papers */
  stats: {
    matched: number;
    total: number;
    totalInfluentialCitations: number;
    papersWithTldr: number;
  };
}

/** Normalize a title for matching between Google Scholar and Semantic Scholar */
export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Minimum share of tokens two titles must share to be the same paper. */
const TITLE_TOKEN_OVERLAP = 0.9;
/** The shorter title must be at least this fraction of the longer one's length. */
const TITLE_LENGTH_RATIO = 0.9;

/**
 * Whether a Semantic Scholar search hit is the paper we asked for. Accepts
 * normalised equality, or ≥90% token overlap between titles of similar length
 * (the shorter at least 90% of the longer, in characters). Substring matching
 * either way is deliberately NOT accepted: a short title such as "Trust" was
 * a substring of some unrelated longer title and inherited that paper's
 * citation and TLDR data.
 */
export function titlesMatch(a: string, b: string): boolean {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return false;
  if (na === nb) return true;

  const shorter = Math.min(na.length, nb.length);
  const longer = Math.max(na.length, nb.length);
  if (shorter / longer < TITLE_LENGTH_RATIO) return false;

  const ta = new Set(na.split(' '));
  const tb = new Set(nb.split(' '));
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared++;
  const union = new Set([...ta, ...tb]).size;
  return union > 0 && shared / union >= TITLE_TOKEN_OVERLAP;
}

/**
 * Search S2 for a paper by title and return the best match
 */
async function searchPaperByTitle(title: string): Promise<S2PaperData | null> {
  const data = await s2Fetch<{ data?: S2PaperData[] }>(
    `/graph/v1/paper/search?query=${encodeURIComponent(title)}&limit=1&fields=${FIELDS}`
  );
  if (!data?.data?.length) return null;
  return data.data[0];
}

/**
 * Batch fetch S2 data for papers with known DOIs
 */
async function batchFetchByDois(dois: string[]): Promise<(S2PaperData | null)[]> {
  if (dois.length === 0) return [];

  const results: (S2PaperData | null)[] = [];

  for (let i = 0; i < dois.length; i += BATCH_SIZE) {
    const batch = dois.slice(i, i + BATCH_SIZE);
    const data = await s2Fetch<(S2PaperData | null)[]>(
      `/graph/v1/paper/batch?fields=${FIELDS}`,
      { ids: batch.map(d => `DOI:${d}`) }
    );
    if (!Array.isArray(data)) {
      results.push(...batch.map(() => null));
      continue;
    }
    results.push(...data);
  }

  return results;
}

/**
 * Enrich a list of publications with Semantic Scholar data.
 *
 * Strategy:
 * 1. First try to match via DOIs from OpenAlex (batch endpoint, fast)
 * 2. For unmatched papers, fall back to title search (slower, rate-limited)
 *
 * @param publications - Publications with titles (and optionally DOIs from OpenAlex)
 * @param doiMap - Optional map of normalized title → DOI (from OpenAlex)
 */
export async function enrichWithSemanticScholar(
  publications: Array<{ title: string }>,
  doiMap?: Map<string, string>
): Promise<S2EnrichmentResult> {
  const papers = new Map<string, S2PaperData>();
  const normalizedTitles = publications.map(p => normalizeTitle(p.title));

  // Phase 1: Batch fetch papers with DOIs
  const titlesToDois: Array<{ normalizedTitle: string; doi: string }> = [];
  const titlesWithoutDoi: string[] = [];

  for (const pub of publications) {
    const nt = normalizeTitle(pub.title);
    const doi = doiMap?.get(nt);
    if (doi) {
      titlesToDois.push({ normalizedTitle: nt, doi });
    } else {
      titlesWithoutDoi.push(nt);
    }
  }

  if (titlesToDois.length > 0) {
    const batchResults = await batchFetchByDois(titlesToDois.map(t => t.doi));
    for (let i = 0; i < batchResults.length; i++) {
      const result = batchResults[i];
      if (result) {
        papers.set(titlesToDois[i].normalizedTitle, result);
      }
    }
  }

  // Phase 2: Title search for unmatched papers (limit to avoid rate limits)
  const unmatchedTitles = normalizedTitles.filter(nt => !papers.has(nt));
  const titleSearchLimit = Math.min(unmatchedTitles.length, 10); // Cap at 10 title searches

  for (let i = 0; i < titleSearchLimit; i++) {
    const nt = unmatchedTitles[i];
    const originalTitle = publications.find(p => normalizeTitle(p.title) === nt)?.title;
    if (!originalTitle) continue;

    const result = await searchPaperByTitle(originalTitle);
    if (result && titlesMatch(result.title, originalTitle)) {
      papers.set(nt, result);
    }

    // Small delay between title searches to respect rate limits
    if (i < titleSearchLimit - 1) {
      await new Promise(r => setTimeout(r, 200));
    }
  }

  // Compute aggregate stats
  let totalInfluentialCitations = 0;
  let papersWithTldr = 0;

  papers.forEach(p => {
    totalInfluentialCitations += p.influentialCitationCount;
    if (p.tldr?.text) papersWithTldr++;
  });

  return {
    papers,
    stats: {
      matched: papers.size,
      total: publications.length,
      totalInfluentialCitations,
      papersWithTldr,
    },
  };
}
