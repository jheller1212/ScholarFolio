import { scholarService, type AuthorSearchResult } from './scholar/index';
import { searchOpenAlexAuthors } from './openalex';
import { ApiError } from '../utils/api';
import { trackEvent } from '../lib/analytics';

/**
 * Name search that keeps working when Google Scholar (SerpAPI) does not:
 * Scholar first, and only if Scholar is unavailable (quota, captcha, rate
 * limit, timeout, network), OpenAlex's open data. An empty Scholar answer is
 * a real "nobody found" and is returned as is, so a namesake on OpenAlex is
 * never swapped in for a researcher Scholar simply does not know.
 */

/** Set for the rest of the browser session once Scholar search reports a quota
 *  or captcha block, so later searches go straight to OpenAlex instead of
 *  waiting for the same failure. */
const SCHOLAR_DOWN_KEY = 'sf_scholar_search_down';
export const SCHOLAR_DOWN_CODES = new Set(['UPSTREAM_QUOTA', 'CAPTCHA', 'RATE_LIMITED']);

export function scholarSearchDown(): boolean {
  try { return sessionStorage.getItem(SCHOLAR_DOWN_KEY) === '1'; } catch { return false; }
}

export function markScholarSearchDown(): void {
  try { sessionStorage.setItem(SCHOLAR_DOWN_KEY, '1'); } catch { /* private mode */ }
}

export interface AuthorSearchOutcome {
  results: AuthorSearchResult[];
  source: 'scholar' | 'openalex';
}

/** Last word of a name, lowercased: the check that keeps a fallback hit to the same person. */
export function lastNameOf(name: string): string {
  return name.trim().split(/\s+/).pop()?.toLowerCase() ?? '';
}

/**
 * Scholar search with an OpenAlex fallback when Scholar is unavailable.
 * Throws only when both sources fail. `context` names the caller in the
 * fallback analytics event.
 */
export async function searchAuthorsWithFallback(query: string, context: string): Promise<AuthorSearchOutcome> {
  let scholarError: unknown = null;
  if (!scholarSearchDown()) {
    try {
      return { results: await scholarService.searchAuthors(query), source: 'scholar' };
    } catch (err) {
      scholarError = err;
      if (err instanceof ApiError && SCHOLAR_DOWN_CODES.has(err.code)) markScholarSearchDown();
    }
  }
  const results = await searchOpenAlexAuthors(query);
  trackEvent('scholar_fallback_openalex', {
    context,
    reason: scholarError instanceof ApiError ? scholarError.code : scholarError ? 'error' : 'known_down',
    found: results.length,
  });
  return { results, source: 'openalex' };
}
