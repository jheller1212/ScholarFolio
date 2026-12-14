/**
 * The single definition of "who are this researcher's co-authors, and how many
 * papers do they share" — used by the Impact Metrics cards
 * (services/metrics/collaboration/co-author-metrics.ts), the Collaboration
 * Insights panel and the network nodes (utils/collaborationInsights.ts).
 *
 * The two used to count differently (journal-only vs every venue, "..."
 * counted as an author in one place and not the other), so one page could
 * say "Top co-author: 19 papers" next to a network node reading "23 shared
 * papers". Anything that counts collaborators must go through here.
 *
 * Definition:
 *  - Publications counted: journal-type publications (books, chapters, theses,
 *    working papers and preprints are left out). OpenAlex profiles use the
 *    work `type`; Google Scholar profiles use a venue denylist. When no
 *    journal-type publication is detected, every publication counts.
 *  - Authors counted: named authors only. Scholar's "..." truncation marker
 *    and "Unknown" placeholders are never authors. The profile owner is
 *    recognised under spelling variants (initials, maiden names, diacritics).
 *  - Owner name: the profile name with any " - Professor…" title suffix
 *    stripped; when no name is given, the most frequent author in the list.
 */
import type { Publication } from '../types/scholar';
import { coAuthorsOf, inferMainAuthor } from './authorIdentity';

// Venues that indicate non-journal output, used only for Google Scholar profiles
// (which carry no work type). OpenAlex profiles use the reliable `type` field.
// Deliberately excludes "proceedings"/"press": conference papers are the primary
// peer-reviewed venue in CS/engineering, and excluding them gutted co-author
// stats for conference-heavy scholars (measured: 18–53% of works dropped). This
// targets the actual reported issue — book chapters — plus theses and preprints.
const NON_JOURNAL_VENUE = /\b(book|chapter|handbook|encyclopedia|encyclopaedia|thesis|dissertation|working paper|discussion paper|mimeo|preprint|arxiv|ssrn|biorxiv)\b/i;

/** Whether a publication is a peer-reviewed journal article for the purposes of
 *  collaboration counting. */
export function isJournalArticle(pub: Publication): boolean {
  if (pub.type) return pub.type === 'article' || pub.type === 'review';
  const venue = pub.venue || '';
  if (!venue) return true;
  return !NON_JOURNAL_VENUE.test(venue);
}

/** The publications collaboration statistics are computed over. */
export function collaborationPublications(publications: Publication[]): Publication[] {
  const journalPubs = publications.filter(isJournalArticle);
  return journalPubs.length > 0 ? journalPubs : publications;
}

const TITLE_SUFFIX = /\s*[-–—]\s*(Full|Associate|Assistant|Emeritus|Adjunct|Visiting|Research)?\s*(Professor|Lecturer|Fellow|Director|Dean|Chair|Researcher|Scientist|Engineer|Doctor|PhD|Dr)\b.*/i;

/** Strip title suffixes like " - Full Professor" from a profile name. */
export function cleanOwnerName(name: string): string {
  const trimmed = (name || '').trim();
  return trimmed.replace(TITLE_SUFFIX, '').trim() || trimmed;
}

/** The owner's name to match bylines against, inferred when none is given. */
export function resolveOwnerName(publications: Publication[], authorName?: string): string {
  return cleanOwnerName(authorName || '') || inferMainAuthor(publications);
}

export interface CoAuthorRecord {
  name: string;
  papers: number;
  citations: number;
  /** Years of the shared papers (only years > 0). */
  years: number[];
  firstYear: number;
  lastYear: number;
  firstPaper: string;
  lastPaper: string;
}

export interface CoAuthorCounts {
  /** The name every byline was compared against. */
  owner: string;
  /** The publications the counts are based on (see collaborationPublications). */
  publications: Publication[];
  /** One record per distinct named co-author. */
  coAuthors: Map<string, CoAuthorRecord>;
}

/**
 * Count shared papers and citations per co-author over the collaboration
 * publications. Returns an empty map when the owner cannot be determined.
 */
export function collectCoAuthors(publications: Publication[], authorName?: string): CoAuthorCounts {
  const pubs = collaborationPublications(publications);
  const owner = resolveOwnerName(pubs, authorName);
  const coAuthors = new Map<string, CoAuthorRecord>();
  if (!owner) return { owner, publications: pubs, coAuthors };

  for (const pub of pubs) {
    for (const name of coAuthorsOf(pub.authors, owner)) {
      const existing = coAuthors.get(name);
      if (!existing) {
        coAuthors.set(name, {
          name,
          papers: 1,
          citations: pub.citations,
          years: pub.year > 0 ? [pub.year] : [],
          firstYear: pub.year,
          lastYear: pub.year,
          firstPaper: pub.title,
          lastPaper: pub.title,
        });
        continue;
      }
      existing.papers++;
      existing.citations += pub.citations;
      if (pub.year > 0) existing.years.push(pub.year);
      if (pub.year < existing.firstYear) {
        existing.firstYear = pub.year;
        existing.firstPaper = pub.title;
      }
      if (pub.year > existing.lastYear) {
        existing.lastYear = pub.year;
        existing.lastPaper = pub.title;
      }
    }
  }
  return { owner, publications: pubs, coAuthors };
}

/** Co-authors ordered by shared papers (desc), ties by shared citations. */
export function rankCoAuthors(counts: CoAuthorCounts): CoAuthorRecord[] {
  return [...counts.coAuthors.values()].sort((a, b) => b.papers - a.papers || b.citations - a.citations);
}
