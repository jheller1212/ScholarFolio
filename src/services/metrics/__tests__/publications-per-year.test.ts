import { describe, expect, test } from 'vitest';
import { calculatePublicationsPerYear, metricsCalculator } from '../index';
import { completeCareerYears, getCareerSpan } from '../career-span';
import type { Publication } from '../../../types/scholar';

const pub = (year: number, citations = 0, title = `P${year}-${Math.random()}`): Publication =>
  ({ title, authors: ['A Author', 'B Author'], venue: 'Journal of Testing', year, citations, url: '' });

describe('career span from publication years', () => {
  test('counts complete years from the first publication to the last complete year', () => {
    const pubs = [pub(2018), pub(2020), pub(2024), pub(2026)];
    expect(getCareerSpan(pubs, 2026)).toEqual({ firstYear: 2018, lastYear: 2026, years: 9 });
    // 2018..2025 inclusive = 8 complete years
    expect(completeCareerYears(pubs, 2026)).toBe(8);
  });

  test('is at least one year', () => {
    expect(completeCareerYears([pub(2026)], 2026)).toBe(1);
    expect(completeCareerYears([], 2026)).toBe(1);
  });
});

describe('calculatePublicationsPerYear', () => {
  test('divides works up to the last complete year by the complete career span', () => {
    // 24 works dated 2018–2024 (7 years) plus 2 in the current year → 24 / 7
    const pubs = [
      ...Array.from({ length: 24 }, (_, i) => pub(2018 + (i % 7))),
      pub(2025), pub(2025),
    ];
    expect(calculatePublicationsPerYear(pubs, 2025)).toBe('3.4');
  });

  test('does not depend on how many years the citation graph covers (OpenAlex caps it at 10)', () => {
    // 20-year career, 40 papers → 2.0/year, whatever the graph says.
    const pubs = Array.from({ length: 40 }, (_, i) => pub(2006 + (i % 20), 10));
    const tenYearGraph: Record<string, number> = {};
    for (let y = 2016; y <= 2025; y++) tenYearGraph[y] = 100;
    const metrics = metricsCalculator.calculateMetrics(pubs, tenYearGraph, 'A Author');
    expect(metrics.publicationsPerYear).toBe(calculatePublicationsPerYear(pubs));
    const span = completeCareerYears(pubs);
    expect(Number(metrics.publicationsPerYear)).toBeCloseTo(40 / span, 1);
    // The age-normalised rate uses the same span, not the 10 graph years.
    expect(metrics.ageNormalizedRate).toBeCloseTo(400 / span, 1);
  });

  test('a record that only has current-year works divides by one', () => {
    const year = new Date().getFullYear();
    expect(calculatePublicationsPerYear([pub(year), pub(year), pub(year)], year)).toBe('3.0');
  });

  test('empty record', () => {
    expect(calculatePublicationsPerYear([], 2026)).toBe('0');
  });
});
