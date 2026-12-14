import { describe, expect, test } from 'vitest';
import { calculateAgeNormalizedRate, calculateCitationHalfLife } from '../../citation/advanced-metrics';

describe('calculateCitationHalfLife', () => {
  const now = 2026;

  test('counts the most recent complete years that hold half of all citations', () => {
    // 2025 alone holds 60/120 → half-life 1 (2025 is the last complete year).
    expect(calculateCitationHalfLife({ 2023: 20, 2024: 40, 2025: 60 }, now)).toBe(1);
    // 2025 + 2024 = 50 of 100 → 2 complete years.
    expect(calculateCitationHalfLife({ 2022: 25, 2023: 25, 2024: 25, 2025: 25 }, now)).toBe(2);
  });

  test('excludes the current (partial) year', () => {
    // Without the exclusion a huge current-year count would give a half-life of 1.
    expect(calculateCitationHalfLife({ 2022: 25, 2023: 25, 2024: 25, 2025: 25, 2026: 1000 }, now)).toBe(2);
    // A graph with only the current year has no complete year to describe.
    expect(calculateCitationHalfLife({ 2026: 500 }, now)).toBe(0);
  });

  test('returns 0 for empty or all-zero graphs', () => {
    expect(calculateCitationHalfLife({}, now)).toBe(0);
    expect(calculateCitationHalfLife({ 2024: 0, 2025: 0 }, now)).toBe(0);
  });

  test('spans back to the earliest year when citations are front-loaded', () => {
    // 2025: 10, 2024: 10, 2023: 10, 2022: 100 → 130 total, half 65, reached at 2022 → 4 years.
    expect(calculateCitationHalfLife({ 2022: 100, 2023: 10, 2024: 10, 2025: 10 }, now)).toBe(4);
  });
});

describe('calculateAgeNormalizedRate', () => {
  test('divides by the complete career years, never by less than one', () => {
    expect(calculateAgeNormalizedRate(5000, 20)).toBe(250);
    expect(calculateAgeNormalizedRate(120, 0)).toBe(120);
    expect(calculateAgeNormalizedRate(0, 7)).toBe(0);
  });
});
