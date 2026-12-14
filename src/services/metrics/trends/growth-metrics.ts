import type { TimeRange } from '../../../types/scholar';

interface GrowthMetrics {
  yearlyGrowthRates: Record<number, number>;
  avgGrowthRate: number;
}

/**
 * Citation growth: the plain (unweighted) mean of the year-over-year percentage
 * changes between the last three COMPLETE years in the citation graph — i.e.
 * at most two deltas (year −3 → −2 and year −2 → −1). The current year is
 * excluded because it is still accumulating. A delta whose previous year has
 * zero citations is skipped. `yearlyGrowthRates` carries each delta keyed by
 * the later year, so callers can state the exact window they describe.
 */
export function calculateGrowthRates(
  citationsPerYear: Record<string, number>,
  timeRange: TimeRange = 'all'
): GrowthMetrics {
  const yearlyGrowthRates: Record<number, number> = {};
  let overallGrowthRate = 0;
  let validYearCount = 0;

  // Get current date info
  const now = new Date();
  const currentYear = now.getFullYear();
  // Only exclude the current (incomplete) year.
  // Google Scholar has complete previous-year data by early in the new year.
  const cutoffYear = currentYear;

  // Get years and sort them
  const years = Object.keys(citationsPerYear)
    .map(Number)
    .filter(year => {
      switch (timeRange) {
        case '5y':
          return year > currentYear - 5;
        case '10y':
          return year > currentYear - 10;
        default:
          return true;
      }
    })
    .filter(year => year < cutoffYear) // Exclude incomplete years based on current date
    .sort((a, b) => a - b);

  // Use last 3 years within the selected range for growth rate
  const lastThreeYears = years.slice(-3);

  for (let i = 1; i < lastThreeYears.length; i++) {
    const prevYear = lastThreeYears[i - 1];
    const currentYear = lastThreeYears[i];
    const prevCitations = citationsPerYear[prevYear] || 0;
    const currentCitations = citationsPerYear[currentYear] || 0;
    
    if (prevCitations > 0) {
      const growthRate = ((currentCitations - prevCitations) / prevCitations) * 100;
      yearlyGrowthRates[currentYear] = Number(growthRate.toFixed(2));
      overallGrowthRate += growthRate;
      validYearCount++;
    }
  }

  return {
    yearlyGrowthRates,
    avgGrowthRate: validYearCount > 0 ? Number((overallGrowthRate / validYearCount).toFixed(2)) : 0
  };
}