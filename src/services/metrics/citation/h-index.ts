import type { Publication } from '../../../types/scholar';

export function calculateHIndex(citations: number[]): number {
  const sortedCitations = [...citations].sort((a, b) => b - a);
  let hIndex = 0;

  for (let i = 0; i < sortedCitations.length; i++) {
    if (sortedCitations[i] >= i + 1) {
      hIndex = i + 1;
    } else {
      break;
    }
  }

  return hIndex;
}

/** First publication year the h5-index covers: the current year and the four before it. */
export function h5SinceYear(currentYear = new Date().getFullYear()): number {
  return currentYear - 4;
}

/**
 * h-index over the papers PUBLISHED in the last five calendar years (including
 * the current one), using their all-time citation counts.
 *
 * This is NOT Google Scholar Metrics' h5-index, which counts the citations a
 * venue's articles RECEIVED in the last five years. The two agree only by
 * coincidence, so UI labels must say "papers published since <year>".
 */
export function calculateH5Index(publications: Publication[]): number {
  const since = h5SinceYear();
  const recentPubs = publications.filter(pub => pub.year >= since);
  const citations = recentPubs.map(p => p.citations).sort((a, b) => b - a);

  let h5Index = 0;
  for (let i = 0; i < citations.length; i++) {
    if (citations[i] >= i + 1) h5Index = i + 1;
    else break;
  }

  return h5Index;
}
