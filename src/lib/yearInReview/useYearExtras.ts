import { useEffect, useMemo, useState } from 'react';
import { fetchYearExtras, type YearExtras } from './openalexExtras';
import { yearExtrasAuthorId } from './yearExtrasSource';
import type { Author } from '../../types/scholar';

/** Fetched extras per "authorId:year", kept for the page's lifetime. */
const cache = new Map<string, YearExtras>();

/** Test hook: forget everything fetched so far. */
export function clearYearExtrasCache(): void {
  cache.clear();
}

function hasAny(x: YearExtras): boolean {
  return x.biggestFans.length > 0 || x.referenceAge !== null || x.topTopics.length > 0;
}

/**
 * OpenAlex extras (biggest fans, reference age, topics) for a profile's review
 * year, fetched in the background as soon as we can tell the OpenAlex record
 * is this person's (for Scholar profiles that needs the open-access stats,
 * which arrive after the profile). Starts on profile load, not on story open,
 * so the data is usually ready by the time someone taps through.
 *
 * Returns null until the data is in, and whenever the profile has no
 * confident OpenAlex match. Never throws; aborts on unmount or profile change.
 * Results with something in them are cached in memory per author and year, so
 * reopening the story never refetches. Empty results (often a timeout) are not
 * cached, so the next profile load can try again.
 */
export function useYearExtras(author: Pick<Author, 'publications' | 'openAccess'> | null, profileId: string | null | undefined, year: number | null | undefined): YearExtras | null {
  const publications = author?.publications;
  const openAccess = author?.openAccess;
  const authorId = useMemo(() => {
    if (!publications) return null;
    try {
      return yearExtrasAuthorId({ publications, openAccess }, profileId);
    } catch {
      return null;
    }
  }, [publications, openAccess, profileId]);
  const key = authorId && year ? `${authorId}:${year}` : null;
  const [fetched, setFetched] = useState<{ key: string; extras: YearExtras } | null>(null);

  useEffect(() => {
    if (!key || !authorId || !year || cache.has(key)) return;
    const controller = new AbortController();
    fetchYearExtras(authorId, year, { signal: controller.signal })
      .then(extras => {
        if (controller.signal.aborted) return;
        if (hasAny(extras)) cache.set(key, extras);
        setFetched({ key, extras });
      })
      .catch(() => { /* fetchYearExtras never throws; belt and braces */ });
    return () => controller.abort();
  }, [key, authorId, year]);

  if (!key) return null;
  return cache.get(key) ?? (fetched?.key === key ? fetched.extras : null);
}
