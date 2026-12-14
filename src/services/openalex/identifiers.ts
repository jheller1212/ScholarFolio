import { OA_API_URL, OA_EMAIL, oaFetchJson } from './author-lookup';
import { OPENALEX_ID_PREFIX } from './profile';

/**
 * Researcher identifiers a visitor can paste instead of a Google Scholar URL.
 *
 * Many researchers have no Scholar profile (or cannot reach Scholar), but
 * almost all have an ORCID iD and every published author has an OpenAlex
 * record. Both resolve to the `openalex:<id>` token the app already renders
 * from open data, so the portfolio works for anyone with published work.
 */
export type ResearcherIdentifier =
  | { kind: 'scholar'; url: string }
  | { kind: 'openalex'; token: string }
  | { kind: 'orcid'; orcid: string };

const ORCID_RE = /(?:orcid\.org\/)?(\d{4}-\d{4}-\d{4}-\d{3}[\dX])\b/i;
const OPENALEX_RE = /(?:openalex\.org\/(?:authors\/)?|openalex:)?\b(A\d{6,})\b/i;

/** ISO 7064 MOD 11-2 check digit, as used by ORCID. */
export function isValidOrcid(orcid: string): boolean {
  const m = orcid.toUpperCase().match(/^(\d{4})-(\d{4})-(\d{4})-(\d{3})([\dX])$/);
  if (!m) return false;
  const digits = (m[1] + m[2] + m[3] + m[4]).split('').map(Number);
  let total = 0;
  for (const d of digits) total = (total + d) * 2;
  const remainder = total % 11;
  const check = (12 - remainder) % 11;
  const expected = check === 10 ? 'X' : String(check);
  return m[5] === expected;
}

/** Classify a pasted string. Returns null for anything that is not an identifier
 *  (a person's name, a random URL) so the caller can fall back to name search. */
export function parseResearcherIdentifier(input: string): ResearcherIdentifier | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/scholar\.google\./i.test(trimmed)) {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const urlObj = new URL(withScheme);
      const userId = urlObj.searchParams.get('user');
      if (urlObj.hostname.includes('scholar.google.') && userId && userId.length >= 12) {
        return { kind: 'scholar', url: `https://scholar.google.com/citations?user=${encodeURIComponent(userId)}` };
      }
    } catch {
      /* fall through */
    }
    return null;
  }

  const orcid = trimmed.match(ORCID_RE);
  if (orcid && isValidOrcid(orcid[1])) {
    return { kind: 'orcid', orcid: orcid[1].toUpperCase() };
  }

  const oa = trimmed.match(OPENALEX_RE);
  // A bare "A1234567" could be a name fragment only in theory; require the
  // OpenAlex host or prefix unless the whole input is the id.
  if (oa && (/openalex/i.test(trimmed) || /^A\d{6,}$/i.test(trimmed))) {
    return { kind: 'openalex', token: OPENALEX_ID_PREFIX + oa[1].toUpperCase() };
  }

  return null;
}

/** Resolve an ORCID iD to the `openalex:<id>` token of its OpenAlex author
 *  record, or null when OpenAlex knows no such author (or has no works). */
export async function resolveOrcidToOpenAlexToken(orcid: string): Promise<string | null> {
  const data = await oaFetchJson<{ id?: string; works_count?: number }>(
    `${OA_API_URL}/authors/orcid:${encodeURIComponent(orcid)}?select=id,works_count&mailto=${OA_EMAIL}`,
    10000
  );
  const id = data?.id?.replace('https://openalex.org/', '');
  if (!id || !/^A\d+$/.test(id) || !(data?.works_count ?? 0)) return null;
  return OPENALEX_ID_PREFIX + id;
}
