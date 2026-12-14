import { calculateHIndex, calculateH5Index } from './citation/h-index';
import { calculateGIndex } from './citation/g-index';
import { calculateI10Index } from './citation/i10-index';
import { calculateAverageCitations, calculateACC5 } from './citation/impact-metrics';
import { calculateCoAuthorMetrics } from './collaboration/co-author-metrics';
import { calculateGrowthRates } from './trends/growth-metrics';
import { findPeakYear, calculateImpactTrend } from './trends/trend-analysis';
import { calculateCitationHalfLife, calculateCitationGini, calculateAgeNormalizedRate } from './citation/advanced-metrics';
import { completeCareerYears } from './career-span';
import type { Publication, Metrics } from '../../types/scholar';

/**
 * Publications per complete career year: works dated up to the last complete
 * year, divided by the number of years from the first publication year through
 * the last complete year (minimum 1). The current year is left out of both the
 * numerator and the denominator because it is still accumulating. A record
 * whose first publication is in the current year has no complete year yet, so
 * all of its works are divided by one.
 */
export function calculatePublicationsPerYear(
  publications: ReadonlyArray<{ year: number }>,
  currentYear = new Date().getFullYear()
): string {
  if (publications.length === 0) return '0';
  const years = completeCareerYears(publications, currentYear);
  const hasCompleteYear = publications.some(p => p.year >= 1950 && p.year < currentYear);
  const counted = hasCompleteYear
    ? publications.filter(p => p.year < currentYear).length
    : publications.length;
  return (counted / years).toFixed(1);
}

class MetricsCalculator {
  public calculateMetrics(
    publications: Publication[],
    citationsPerYear: Record<string, number>,
    authorName: string
  ): Metrics {
    if (!publications || publications.length === 0) {
      return this.getEmptyMetrics();
    }

    if (!citationsPerYear || Object.keys(citationsPerYear).length === 0) {
      console.warn('[MetricsCalculator] No citationsPerYear graph data provided — metrics derived from citation graph will be empty.');
      citationsPerYear = {};
    }

    const currentYear = new Date().getFullYear();
    const citations = publications.map(p => p.citations);

    // Calculate citation metrics
    const hIndex = calculateHIndex(citations);
    const gIndex = calculateGIndex(citations);
    const i10Index = calculateI10Index(citations);
    const h5Index = calculateH5Index(publications);

    // Calculate average citations per paper from publication data
    const averages = calculateAverageCitations(
      publications.map(p => ({ year: p.year, citations: p.citations }))
    );

    // Citations per year: mean of the citation graph's complete years (the
    // current, partial year is excluded). Falls back to the publication-based
    // average when there is no graph.
    const graphYears = Object.keys(citationsPerYear).map(Number).filter(y => y < currentYear);
    const graphTotal = graphYears.reduce((sum, y) => sum + (citationsPerYear[y] || 0), 0);
    const avgCitationsFromGraph = graphYears.length > 0
      ? Number((graphTotal / graphYears.length).toFixed(1))
      : averages.perYear;

    // Calculate growth and trends
    const { yearlyGrowthRates, avgGrowthRate } = calculateGrowthRates(citationsPerYear);
    const peak = findPeakYear(citationsPerYear);
    const impactTrend = calculateImpactTrend(citationsPerYear);

    // Calculate collaboration metrics
    const coAuthorStats = calculateCoAuthorMetrics(publications, authorName);

    // Calculate advanced citation metrics. Career span comes from publication
    // years, not from the citation graph (which OpenAlex caps at ten years).
    const citationHalfLife = calculateCitationHalfLife(citationsPerYear, currentYear);
    const citationGini = calculateCitationGini(publications);
    const totalCitations = publications.reduce((sum, p) => sum + p.citations, 0);
    const ageNormalizedRate = calculateAgeNormalizedRate(totalCitations, completeCareerYears(publications, currentYear));

    // Find most cited paper
    const mostCitedPaper = publications.reduce((max, current) =>
      current.citations > max.citations ? current : max,
      publications[0]
    );

    return {
      hIndex,
      gIndex,
      i10Index,
      h5Index,
      totalPublications: publications.length,
      publicationsPerYear: calculatePublicationsPerYear(publications, currentYear),
      citationsPerYear,
      acc5: calculateACC5(publications),
      avgCitationsPerYear: avgCitationsFromGraph,
      avgCitationsPerPaper: averages.perPaper,
      citationGrowthRate: avgGrowthRate,
      yearlyGrowthRates,
      impactTrend,
      peakCitationYear: peak.year,
      peakCitations: peak.citations,
      ...coAuthorStats,
      citationHalfLife,
      citationGini,
      ageNormalizedRate,
      topPaperCitations: mostCitedPaper?.citations || 0,
      topPaperTitle: mostCitedPaper?.title || '',
      topPaperUrl: mostCitedPaper?.url || ''
    };
  }

  // Return default empty metrics object when no data is available
  private getEmptyMetrics(): Metrics {
    return {
      hIndex: 0,
      gIndex: 0,
      i10Index: 0,
      h5Index: 0,
      totalPublications: 0,
      publicationsPerYear: '0',
      citationsPerYear: {},
      acc5: 0,
      avgCitationsPerYear: 0,
      avgCitationsPerPaper: 0,
      citationGrowthRate: 0,
      yearlyGrowthRates: {},
      impactTrend: 'stable',
      peakCitationYear: 0,
      peakCitations: 0,
      collaborationScore: 0,
      soloAuthorScore: 0,
      averageAuthors: 0,
      totalCoAuthors: 0,
      topCoAuthor: '',
      topCoAuthorPapers: 0,
      topCoAuthorCitations: 0,
      topCoAuthorFirstYear: 0,
      topCoAuthorLastYear: 0,
      topCoAuthorFirstPaper: '',
      topCoAuthorLastPaper: '',
      topCoAuthors: [],
      citationHalfLife: 0,
      citationGini: 0,
      ageNormalizedRate: 0,
      topPaperCitations: 0,
      topPaperTitle: '',
      topPaperUrl: ''
    };
  }
}

export const metricsCalculator = new MetricsCalculator();
