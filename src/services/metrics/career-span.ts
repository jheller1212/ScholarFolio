/**
 * Career span derived from publication years — the one definition shared by the
 * metrics (publications per year, age-normalised citation rate) and the
 * narrative ("publication record spans N years").
 *
 * It deliberately does NOT use the citation graph: Google Scholar's graph only
 * starts when citations start, and OpenAlex's `counts_by_year` is capped at the
 * last ten years, so a graph-based span under-counted long careers and inflated
 * every per-year rate for OpenAlex-fallback profiles.
 */
export interface CareerSpan {
  firstYear: number;
  lastYear: number;
  /** Inclusive year count, firstYear..lastYear. 0 when no usable year exists. */
  years: number;
}

export function getCareerSpan(
  publications: ReadonlyArray<{ year: number }>,
  currentYear = new Date().getFullYear()
): CareerSpan {
  // Filter out garbage years: must be after 1950 and not in the future
  let years = publications.map(p => p.year).filter(y => y >= 1950 && y <= currentYear + 1);
  if (years.length === 0) return { firstYear: 0, lastYear: 0, years: 0 };

  // Remove statistical outliers on the early end (misattributed old publications).
  // Use IQR-based fence, but never tighter than 10 years below Q1: researchers whose
  // output clusters in a few recent years would otherwise lose a genuine early paper
  // (e.g. Q1=2023, Q3=2025 gives a fence at 2020 and drops a real 2019 first publication).
  if (years.length >= 5) {
    const sorted = [...years].sort((a, b) => a - b);
    const q1 = sorted[Math.floor(sorted.length * 0.25)];
    const q3 = sorted[Math.floor(sorted.length * 0.75)];
    const iqr = q3 - q1;
    const lowerFence = q1 - Math.max(1.5 * iqr, 10);
    years = years.filter(y => y >= lowerFence);
  }

  if (years.length === 0) return { firstYear: 0, lastYear: 0, years: 0 };
  const firstYear = years.reduce((a, b) => a < b ? a : b);
  const lastYear = years.reduce((a, b) => a > b ? a : b);
  return { firstYear, lastYear, years: lastYear - firstYear + 1 };
}

/**
 * Number of complete calendar years from the first publication year through
 * the last complete year (the current year is still accumulating, so it is left
 * out). Never below 1, so a brand-new record divides by one year rather than
 * by zero.
 */
export function completeCareerYears(
  publications: ReadonlyArray<{ year: number }>,
  currentYear = new Date().getFullYear()
): number {
  const { firstYear } = getCareerSpan(publications, currentYear);
  if (!firstYear) return 1;
  return Math.max(1, currentYear - firstYear);
}
