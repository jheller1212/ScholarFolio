import { describe, expect, it } from 'vitest';
import { titlesMatch } from '../index';

describe('Semantic Scholar title matching', () => {
  it('accepts the same title under punctuation and casing differences', () => {
    expect(titlesMatch('Trust in AI: A Field Study', 'trust in ai a field study')).toBe(true);
    expect(titlesMatch('Hello', 'Hello')).toBe(true);
  });

  it('rejects a short title that is merely a substring of a longer paper', () => {
    expect(titlesMatch('Trust', 'Trust and reciprocity in online marketplaces')).toBe(false);
    expect(titlesMatch('Consumer behavior', 'Consumer behavior in augmented reality retail settings')).toBe(false);
  });

  it('accepts near-identical long titles (one token differs)', () => {
    const a = 'augmented reality in retail how virtual try on shapes consumer decision making over time today';
    const b = 'augmented reality in retail how virtual try on shapes consumer decision making over time';
    expect(titlesMatch(a, b)).toBe(true);
  });

  it('rejects titles of similar length that share few tokens', () => {
    expect(titlesMatch('A theory of consumer trust', 'A model of market pricing')).toBe(false);
  });

  it('rejects empty input', () => {
    expect(titlesMatch('', 'Anything')).toBe(false);
  });
});
