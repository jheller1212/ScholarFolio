import { describe, expect, it } from 'vitest';
import { getProductivityPhase, inferResearchMethods, parseAffiliation, isUnknownAffiliation, productivityWindows } from '../analysis';
import type { Publication } from '../../../types/scholar';

const pub = (year: number, title = `Paper ${year}`): Publication =>
  ({ title, authors: ['A Author'], venue: 'J', year, citations: 0, url: '' });

describe('getProductivityPhase', () => {
  const now = 2026;

  it('calls a young record with a few recent papers "emerging"', () => {
    expect(getProductivityPhase([pub(2024), pub(2025)], now)).toBe('emerging');
  });

  it('does not call a senior researcher returning from a gap "early-stage"', () => {
    const senior = [pub(2005), pub(2008), pub(2012), pub(2015), pub(2016), pub(2024), pub(2025)];
    expect(getProductivityPhase(senior, now)).toBe('resumed');
  });

  it('compares two three-year windows of complete years', () => {
    const { recent, older } = productivityWindows(now);
    expect(recent).toEqual({ from: 2023, to: 2025 });
    expect(older).toEqual({ from: 2020, to: 2023 - 1 });
    const steady = [pub(2020), pub(2021), pub(2022), pub(2023), pub(2024), pub(2025)];
    expect(getProductivityPhase(steady, now)).toBe('steady');
    const accelerating = [pub(2021), pub(2023), pub(2024), pub(2024), pub(2025), pub(2025)];
    expect(getProductivityPhase(accelerating, now)).toBe('accelerating');
  });

  it('is only inactive when nothing is dated in the recent window or the current year', () => {
    expect(getProductivityPhase([pub(2015), pub(2019)], now)).toBe('inactive');
    expect(getProductivityPhase([pub(2015), pub(2019), pub(2026)], now)).toBe('resumed');
  });
});

describe('parseAffiliation', () => {
  it('treats Google Scholar\'s "Unknown affiliation" as no affiliation', () => {
    expect(isUnknownAffiliation('Unknown affiliation')).toBe(true);
    expect(isUnknownAffiliation('unknown')).toBe(true);
    expect(isUnknownAffiliation('Maastricht University')).toBe(false);
    expect(parseAffiliation('Unknown affiliation')).toEqual({ position: '', institution: '' });
    expect(parseAffiliation('Assistant Professor, Maastricht University')).toEqual({
      position: 'Assistant Professor', institution: 'Maastricht University',
    });
  });
});

describe('inferResearchMethods', () => {
  it('does not read a literature survey or a thought experiment as a method', () => {
    expect(inferResearchMethods([
      pub(2020, 'A survey of the literature on trust'),
      pub(2021, 'A thought experiment about markets'),
    ])).toEqual([]);
  });

  it('needs at least two titles before stating a method', () => {
    expect(inferResearchMethods([pub(2020, 'Evidence from a field experiment')])).toEqual([]);
    expect(inferResearchMethods([
      pub(2020, 'Evidence from a field experiment'),
      pub(2021, 'Three online experiments on nudging'),
      pub(2022, 'Survey data on consumer trust'),
      pub(2023, 'National surveys of retail workers'),
    ])).toEqual(['experimental methods', 'survey research']);
  });
});
