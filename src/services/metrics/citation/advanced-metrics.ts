import type { Publication } from '../../../types/scholar';

/**
 * Citation Half-Life: how many of the most recent COMPLETE years, counted back
 * from the last complete year, account for 50% of all citations in the
 * citation graph. A value of 3 means the last three complete years hold half
 * of all citations. The current (partial) year is excluded, as it is for the
 * growth and trend metrics — including it made the half-life look shorter
 * every January, when the current year has almost no citations yet.
 *
 * This is a property of WHEN citations arrived, not of how old the cited
 * papers were when cited.
 */
export function calculateCitationHalfLife(
  citationsPerYear: Record<string, number>,
  currentYear = new Date().getFullYear()
): number {
  const lastCompleteYear = currentYear - 1;
  const years = Object.keys(citationsPerYear)
    .map(Number)
    .filter(y => Number.isFinite(y) && y <= lastCompleteYear)
    .sort((a, b) => b - a); // most recent first

  if (years.length === 0) return 0;

  const total = years.reduce((sum, y) => sum + (citationsPerYear[y] || 0), 0);
  if (total === 0) return 0;

  const halfTotal = total / 2;
  let cumulative = 0;

  for (const year of years) {
    cumulative += citationsPerYear[year] || 0;
    if (cumulative >= halfTotal) {
      return lastCompleteYear - year + 1;
    }
  }

  return lastCompleteYear - years[years.length - 1] + 1;
}

/**
 * Citation Gini Coefficient: Measures how evenly citations are distributed
 * across publications. 0 = perfectly equal, 1 = all citations on one paper.
 */
export function calculateCitationGini(publications: Publication[]): number {
  if (publications.length < 2) return 0;

  const citations = publications.map(p => p.citations).sort((a, b) => a - b);
  const n = citations.length;
  const total = citations.reduce((a, b) => a + b, 0);

  if (total === 0) return 0;

  // Gini = (2 * sum(i * x_i)) / (n * sum(x_i)) - (n + 1) / n
  let weightedSum = 0;
  for (let i = 0; i < n; i++) {
    weightedSum += (i + 1) * citations[i];
  }

  const gini = (2 * weightedSum) / (n * total) - (n + 1) / n;
  return Number(Math.max(0, Math.min(1, gini)).toFixed(2));
}

/**
 * Age-Normalized Citation Rate: total citations divided by the number of
 * complete career years (first publication year through the last complete
 * year; see `completeCareerYears`). The span comes from publication years, not
 * from the citation graph, so it is the same for Google Scholar and OpenAlex
 * profiles.
 */
export function calculateAgeNormalizedRate(
  totalCitations: number,
  careerYears: number
): number {
  const years = Math.max(1, careerYears);
  return Number((totalCitations / years).toFixed(1));
}
