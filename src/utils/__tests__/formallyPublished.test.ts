import { describe, it, expect } from 'vitest';
import { isFormallyPublished, isFormallyPublishedVenue } from '../venue';

describe('isFormallyPublishedVenue', () => {
  it.each([
    'Journal of Service Research 28 (4), 614-633, 2025',
    'Journal of Purchasing and Supply Management, 101012, 2025',
    'International Journal of Information Management 82, 102872, 2025',
  ])('counts a journal venue with volume, pages or article number: %s', venue => {
    expect(isFormallyPublishedVenue(venue)).toBe(true);
  });

  it.each([
    'Open-Source Tool to Build Conversational Ai Agents for Management and …, 2025',
    'Netspar, Network for Studies on Pensions, Aging and Retirement, 2023',
    'Netspar, 2024',
    '',
    'XR Metaverse conferentie 2025, 2025',
  ])('does not count preprints, working papers, conferences or year-only venues: "%s"', venue => {
    expect(isFormallyPublishedVenue(venue)).toBe(false);
  });

  it('trusts an OpenAlex article, review or book-chapter type', () => {
    expect(isFormallyPublished({ venue: '', type: 'article' })).toBe(true);
    expect(isFormallyPublished({ venue: 'Some Book', type: 'book-chapter' })).toBe(true);
    expect(isFormallyPublished({ venue: 'SSRN', type: 'preprint' })).toBe(false);
  });
});
