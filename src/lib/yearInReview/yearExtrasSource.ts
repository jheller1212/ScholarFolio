import type { Author } from '../../types/scholar';
import { shortAuthorId } from './openalexExtras';

/**
 * Share of a Scholar profile's publications that must appear on the matched
 * OpenAlex record before its fans, references and topics are shown as theirs.
 * OpenAlex picks the record by name and affiliation; a namesake's record would
 * otherwise put a stranger's fans on someone's story.
 */
export const MIN_MATCH_SHARE = 0.5;
export const MIN_MATCHED_WORKS = 3;

/**
 * The OpenAlex author id whose data may be shown in this profile's year in
 * review, or null when we cannot be confident it is the same person.
 * - OpenAlex-sourced profiles ("openalex:A…") are their own record.
 * - Scholar profiles qualify only when most of their publications were found
 *   on the matched record.
 */
export function yearExtrasAuthorId(author: Pick<Author, 'publications' | 'openAccess'>, profileId: string | null | undefined): string | null {
  if (profileId?.startsWith('openalex:')) return shortAuthorId(profileId);
  const oa = author.openAccess;
  const id = oa?.openAlexAuthorId ? shortAuthorId(oa.openAlexAuthorId) : null;
  if (!id) return null;
  const pubs = author.publications?.length ?? 0;
  const matched = oa?.matchedWorks ?? 0;
  if (pubs === 0 || matched < MIN_MATCHED_WORKS || matched / pubs < MIN_MATCH_SHARE) return null;
  return id;
}
