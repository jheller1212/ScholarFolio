import { describe, it, expect } from 'vitest';
import { yearInReviewLink } from '../links';

describe('yearInReviewLink', () => {
  it('tags the link with the review year, source, medium, campaign and ref', () => {
    const u = new URL(yearInReviewLink('https://scholarfolio.org/ada-lovelace', 2026, 'linkedin'));
    expect(u.pathname).toBe('/ada-lovelace');
    expect(u.searchParams.get('review')).toBe('2026');
    expect(u.searchParams.get('utm_source')).toBe('linkedin');
    expect(u.searchParams.get('utm_medium')).toBe('social');
    expect(u.searchParams.get('utm_campaign')).toBe('yir2026');
    expect(u.searchParams.get('ref')).toBe('yir');
  });
  it('keeps existing query parameters on scholar links', () => {
    const u = new URL(yearInReviewLink('https://scholarfolio.org/scholar/abc123def456?x=1', 2025, 'email'));
    expect(u.searchParams.get('x')).toBe('1');
    expect(u.searchParams.get('utm_medium')).toBe('email');
  });
});
