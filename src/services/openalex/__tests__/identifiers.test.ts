import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'k' }));
vi.mock('../author-lookup', () => ({
  oaFetchJson: vi.fn(),
  OA_API_URL: 'https://api.openalex.org',
  OA_EMAIL: 'test@example.com',
}));

import { oaFetchJson } from '../author-lookup';
import { isValidOrcid, parseResearcherIdentifier, resolveOrcidToOpenAlexToken } from '../identifiers';

const mockFetch = vi.mocked(oaFetchJson);

describe('isValidOrcid', () => {
  it('accepts ORCID iDs with a correct check digit', () => {
    expect(isValidOrcid('0000-0002-1825-0097')).toBe(true); // Josiah Carberry, ORCID's example
    expect(isValidOrcid('0000-0001-5109-3700')).toBe(true);
    expect(isValidOrcid('0000-0002-1694-233X')).toBe(true);
  });
  it('rejects a wrong check digit or malformed id', () => {
    expect(isValidOrcid('0000-0002-1825-0098')).toBe(false);
    expect(isValidOrcid('0000-0002-1825')).toBe(false);
  });
});

describe('parseResearcherIdentifier', () => {
  it('recognises Google Scholar profile URLs (any country domain, extra params)', () => {
    expect(parseResearcherIdentifier('https://scholar.google.nl/citations?hl=nl&user=uFCQVmYAAAAJ&view_op=list_works'))
      .toEqual({ kind: 'scholar', url: 'https://scholar.google.com/citations?user=uFCQVmYAAAAJ' });
    expect(parseResearcherIdentifier('scholar.google.com/citations?user=uFCQVmYAAAAJ'))
      .toEqual({ kind: 'scholar', url: 'https://scholar.google.com/citations?user=uFCQVmYAAAAJ' });
  });
  it('rejects a Scholar URL without a user id', () => {
    expect(parseResearcherIdentifier('https://scholar.google.com/citations?view_op=search_authors')).toBeNull();
  });
  it('recognises ORCID iDs bare and as URLs', () => {
    expect(parseResearcherIdentifier('0000-0002-1825-0097')).toEqual({ kind: 'orcid', orcid: '0000-0002-1825-0097' });
    expect(parseResearcherIdentifier('https://orcid.org/0000-0002-1694-233x')).toEqual({ kind: 'orcid', orcid: '0000-0002-1694-233X' });
  });
  it('ignores an ORCID-shaped string with a bad check digit', () => {
    expect(parseResearcherIdentifier('0000-0002-1825-0098')).toBeNull();
  });
  it('recognises OpenAlex author ids and URLs', () => {
    expect(parseResearcherIdentifier('https://openalex.org/A5023888391')).toEqual({ kind: 'openalex', token: 'openalex:A5023888391' });
    expect(parseResearcherIdentifier('https://api.openalex.org/authors/a5023888391')).toEqual({ kind: 'openalex', token: 'openalex:A5023888391' });
    expect(parseResearcherIdentifier('openalex:A5023888391')).toEqual({ kind: 'openalex', token: 'openalex:A5023888391' });
    expect(parseResearcherIdentifier('A5023888391')).toEqual({ kind: 'openalex', token: 'openalex:A5023888391' });
  });
  it('returns null for names and unrelated URLs', () => {
    expect(parseResearcherIdentifier('Jonas Heller')).toBeNull();
    expect(parseResearcherIdentifier('https://example.com/A1234567')).toBeNull();
    expect(parseResearcherIdentifier('')).toBeNull();
  });
});

describe('resolveOrcidToOpenAlexToken', () => {
  beforeEach(() => mockFetch.mockReset());
  it('returns the openalex token for a known author', async () => {
    mockFetch.mockResolvedValueOnce({ id: 'https://openalex.org/A5023888391', works_count: 12 });
    await expect(resolveOrcidToOpenAlexToken('0000-0002-1825-0097')).resolves.toBe('openalex:A5023888391');
    expect(mockFetch.mock.calls[0][0]).toContain('/authors/orcid:0000-0002-1825-0097');
  });
  it('returns null when OpenAlex has no record or no works', async () => {
    mockFetch.mockResolvedValueOnce(null);
    await expect(resolveOrcidToOpenAlexToken('0000-0002-1825-0097')).resolves.toBeNull();
    mockFetch.mockResolvedValueOnce({ id: 'https://openalex.org/A1', works_count: 0 });
    await expect(resolveOrcidToOpenAlexToken('0000-0002-1825-0097')).resolves.toBeNull();
  });
});
