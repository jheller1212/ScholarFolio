import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ApiError } from '../../utils/api';

const searchAuthors = vi.fn();
const searchOpenAlexAuthors = vi.fn();
const trackEvent = vi.fn();

vi.mock('../scholar/index', () => ({ scholarService: { searchAuthors: (q: string) => searchAuthors(q) } }));
vi.mock('../openalex', () => ({ searchOpenAlexAuthors: (q: string) => searchOpenAlexAuthors(q) }));
vi.mock('../../lib/analytics', () => ({ trackEvent: (...args: unknown[]) => trackEvent(...args) }));

import { lastNameOf, scholarSearchDown, searchAuthorsWithFallback } from '../authorSearch';

const scholarHit = { name: 'Ada Lovelace', affiliation: 'X', imageUrl: '', authorId: 'abcDEF123456', citedBy: 10, interests: [] };
const oaHit = { name: 'Ada Lovelace', affiliation: 'Y', imageUrl: '', authorId: 'openalex:A123', citedBy: 8, interests: [] };

beforeEach(() => {
  searchAuthors.mockReset();
  searchOpenAlexAuthors.mockReset();
  trackEvent.mockReset();
  sessionStorage.clear();
});

describe('searchAuthorsWithFallback', () => {
  it('returns Scholar results when Scholar works, without touching OpenAlex', async () => {
    searchAuthors.mockResolvedValue([scholarHit]);
    await expect(searchAuthorsWithFallback('Ada Lovelace', 'test')).resolves.toEqual({ results: [scholarHit], source: 'scholar' });
    expect(searchOpenAlexAuthors).not.toHaveBeenCalled();
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it('keeps an empty Scholar answer empty: no namesake from OpenAlex', async () => {
    searchAuthors.mockResolvedValue([]);
    await expect(searchAuthorsWithFallback('Nobody Known', 'test')).resolves.toEqual({ results: [], source: 'scholar' });
    expect(searchOpenAlexAuthors).not.toHaveBeenCalled();
  });

  it('falls back to OpenAlex when the SerpAPI quota is used up, and remembers it for the session', async () => {
    searchAuthors.mockRejectedValue(new ApiError('Our Google Scholar data provider has reached its request limit', 'UPSTREAM_QUOTA'));
    searchOpenAlexAuthors.mockResolvedValue([oaHit]);
    await expect(searchAuthorsWithFallback('Ada Lovelace', 'coauthor')).resolves.toEqual({ results: [oaHit], source: 'openalex' });
    expect(scholarSearchDown()).toBe(true);
    expect(trackEvent).toHaveBeenCalledWith('scholar_fallback_openalex', { context: 'coauthor', reason: 'UPSTREAM_QUOTA', found: 1 });

    // Next search skips Scholar entirely.
    searchAuthors.mockClear();
    await searchAuthorsWithFallback('Grace Hopper', 'coauthor');
    expect(searchAuthors).not.toHaveBeenCalled();
    expect(trackEvent).toHaveBeenLastCalledWith('scholar_fallback_openalex', { context: 'coauthor', reason: 'known_down', found: 1 });
  });

  it('falls back on a timeout too, but does not mark Scholar as down for the session', async () => {
    searchAuthors.mockRejectedValue(new ApiError('timed out', 'TIMEOUT'));
    searchOpenAlexAuthors.mockResolvedValue([oaHit]);
    await expect(searchAuthorsWithFallback('Ada Lovelace', 'test')).resolves.toMatchObject({ source: 'openalex' });
    expect(scholarSearchDown()).toBe(false);
  });

  it('throws only when both sources fail', async () => {
    searchAuthors.mockRejectedValue(new ApiError('quota', 'UPSTREAM_QUOTA'));
    searchOpenAlexAuthors.mockRejectedValue(new Error('OpenAlex down'));
    await expect(searchAuthorsWithFallback('Ada Lovelace', 'test')).rejects.toThrow('OpenAlex down');
  });
});

describe('lastNameOf', () => {
  it('takes the last word, lowercased', () => {
    expect(lastNameOf('  Dominik  Mahr ')).toBe('mahr');
    expect(lastNameOf('Minou van der Werf')).toBe('werf');
    expect(lastNameOf('')).toBe('');
  });
});
