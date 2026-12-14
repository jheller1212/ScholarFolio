import type { Publication } from '../types/scholar';
import { authorListStats, isRealAuthorName, isSameResearcher } from './authorIdentity';
import { collectCoAuthors, rankCoAuthors } from './coAuthorCounts';

export interface CollaborationInsights {
  totalCoAuthors: number;
  soloPapers: number;
  collabPapers: number;
  soloPercent: number;
  avgAuthors: string;
  topByPapers: { name: string; papers: number; citations: number } | null;
  topByCitations: { name: string; papers: number; citations: number } | null;
  oneTimeCollaborators: number;
  oneTimeCitations: number;
  topOneTimer: { name: string; citations: number } | null;
}

/**
 * The "Collaboration Insights" figures shown on the Co-author Network tab.
 *
 * Pure and exported so the name-matching audit can assert on the same numbers
 * the tab renders — this panel is where a user found her own maiden name
 * ranked as her most frequent collaborator, and a check that runs against a
 * copy of the logic would not have caught it.
 *
 * Counting (which publications, which bylines, who the owner is) is shared
 * with the Impact Metrics cards through utils/coAuthorCounts.ts, so "Top
 * co-author: N papers" there and "N shared papers" here are the same N.
 */
export function computeCollaborationInsights(
  publications: Publication[],
  authorName?: string
): CollaborationInsights | null {
  if (!publications.length) return null;

  const counts = collectCoAuthors(publications, authorName);
  const { owner, publications: pubs, coAuthors } = counts;
  if (!owner) return null;

  // Solo papers: exactly one named author (truncation markers and "Unknown"
  // placeholders are not authors), who is the owner under some spelling. A
  // truncated list ("A, B, ...") is multi-author by definition.
  const soloPapers = pubs.filter(p => {
    const stats = authorListStats(p.authors);
    return stats.solo && isSameResearcher(p.authors.find(isRealAuthorName) ?? '', owner);
  });
  const collabPapers = pubs.filter(p => {
    const stats = authorListStats(p.authors);
    return stats.truncated || stats.count > 1;
  });

  const ranked = rankCoAuthors(counts);
  const topByPapers = ranked[0];
  const topByCitations = [...coAuthors.values()].sort((a, b) => b.citations - a.citations)[0];

  const oneTimers = [...coAuthors.values()]
    .filter(d => d.papers === 1)
    .sort((a, b) => b.citations - a.citations);
  const oneTimeCitations = oneTimers.reduce((sum, d) => sum + d.citations, 0);

  // Mean over publications whose full author count is known: a truncated list
  // has more authors than entries, so it would only bias the mean downward.
  const counted = pubs
    .map(p => authorListStats(p.authors))
    .filter(s => !s.truncated && s.count > 0);
  const avgAuthors = counted.length > 0
    ? counted.reduce((sum, s) => sum + s.count, 0) / counted.length
    : 0;

  return {
    totalCoAuthors: coAuthors.size,
    soloPapers: soloPapers.length,
    collabPapers: collabPapers.length,
    soloPercent: Math.round((soloPapers.length / pubs.length) * 100),
    avgAuthors: avgAuthors.toFixed(1),
    topByPapers: topByPapers
      ? { name: topByPapers.name, papers: topByPapers.papers, citations: topByPapers.citations }
      : null,
    topByCitations: topByCitations
      ? { name: topByCitations.name, papers: topByCitations.papers, citations: topByCitations.citations }
      : null,
    oneTimeCollaborators: oneTimers.length,
    oneTimeCitations,
    topOneTimer: oneTimers[0]
      ? { name: oneTimers[0].name, citations: oneTimers[0].citations }
      : null,
  };
}

/**
 * Co-author nodes of the network graph: every distinct collaborator over the
 * same publication subset the counts use, owner variants and truncation
 * markers removed.
 */
export function networkCoAuthorNodes(publications: Publication[], authorName?: string): string[] {
  return [...collectCoAuthors(publications, authorName).coAuthors.keys()];
}
