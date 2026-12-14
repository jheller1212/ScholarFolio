import type { Publication } from '../../../types/scholar';
import { authorListStats } from '../../../utils/authorIdentity';
import { collectCoAuthors, rankCoAuthors } from '../../../utils/coAuthorCounts';

interface CoAuthorStats {
  totalCoAuthors: number;
  averageAuthors: number;
  soloAuthorScore: number;
  collaborationScore: number;
  topCoAuthor: string;
  topCoAuthorPapers: number;
  topCoAuthorCitations: number;
  topCoAuthorFirstYear: number;
  topCoAuthorLastYear: number;
  topCoAuthorFirstPaper: string;
  topCoAuthorLastPaper: string;
  topCoAuthors: Array<{ name: string; papers: number }>;
}

/**
 * Collaboration statistics for the Impact Metrics cards. Co-author identity,
 * the publication subset (journal-type, see utils/coAuthorCounts.ts) and the
 * handling of Scholar's "..." marker are shared with the Collaboration
 * Insights panel, so the two surfaces always agree.
 *
 * A truncated author list ("A, B, ...") is multi-author by definition but is
 * left OUT of the average-authors mean because its true length is unknown.
 */
export function calculateCoAuthorMetrics(publications: Publication[], authorName: string): CoAuthorStats {
  const counts = collectCoAuthors(publications, authorName);
  const pubs = counts.publications;

  let totalAuthors = 0;
  let countedPubs = 0; // publications whose full author count is known
  let soloCount = 0;
  for (const pub of pubs) {
    const stats = authorListStats(pub.authors);
    if (stats.solo) soloCount++;
    if (!stats.truncated && stats.count > 0) {
      totalAuthors += stats.count;
      countedPubs++;
    }
  }

  const ranked = rankCoAuthors(counts);
  const top = ranked[0];

  // Top co-authors sorted by paper count (max 4, min 2 papers each)
  const topCoAuthors = ranked
    .slice(0, 4)
    .filter(d => d.papers >= 2)
    .map(d => ({ name: d.name, papers: d.papers }));

  const n = Math.max(1, pubs.length);
  return {
    totalCoAuthors: counts.coAuthors.size,
    averageAuthors: countedPubs > 0 ? parseFloat((totalAuthors / countedPubs).toFixed(1)) : 0,
    soloAuthorScore: Math.round((soloCount / n) * 100),
    collaborationScore: Math.round(((pubs.length - soloCount) / n) * 100),
    topCoAuthor: top?.name ?? '',
    topCoAuthorPapers: top?.papers ?? 0,
    topCoAuthorCitations: top?.citations ?? 0,
    topCoAuthorFirstYear: top?.firstYear ?? 0,
    topCoAuthorLastYear: top?.lastYear ?? 0,
    topCoAuthorFirstPaper: top?.firstPaper ?? '',
    topCoAuthorLastPaper: top?.lastPaper ?? '',
    topCoAuthors
  };
}
