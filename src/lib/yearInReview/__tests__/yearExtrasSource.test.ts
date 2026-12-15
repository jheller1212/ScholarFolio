import { describe, it, expect } from 'vitest';
import type { Author, Publication } from '../../../types/scholar';
import { yearExtrasAuthorId } from '../yearExtrasSource';

const pubs = (n: number): Publication[] =>
  Array.from({ length: n }, (_, i) => ({ title: `P${i}`, authors: ['A'], venue: 'V', year: 2020, citations: 0, url: '' }));

function author(n: number, oa?: Partial<NonNullable<Author['openAccess']>>): Pick<Author, 'publications' | 'openAccess'> {
  return {
    publications: pubs(n),
    openAccess: oa ? ({ total: 0, oa: 0, gold: 0, green: 0, hybrid: 0, bronze: 0, closed: 0, oaPercent: 0, ...oa }) : undefined,
  };
}

describe('yearExtrasAuthorId', () => {
  it('uses an OpenAlex-sourced profile as its own record', () => {
    expect(yearExtrasAuthorId(author(0), 'openalex:A5075987185')).toBe('A5075987185');
  });

  it('accepts a Scholar match only when most publications are on the record', () => {
    expect(yearExtrasAuthorId(author(20, { openAlexAuthorId: 'A1', matchedWorks: 15 }), 'abcDEF123456')).toBe('A1');
    expect(yearExtrasAuthorId(author(20, { openAlexAuthorId: 'A1', matchedWorks: 9 }), 'abcDEF123456')).toBeNull();
    expect(yearExtrasAuthorId(author(4, { openAlexAuthorId: 'A1', matchedWorks: 2 }), 'abcDEF123456')).toBeNull();
  });

  it('returns null without stats or a record id', () => {
    expect(yearExtrasAuthorId(author(20), 'abcDEF123456')).toBeNull();
    expect(yearExtrasAuthorId(author(20, { matchedWorks: 20 }), 'abcDEF123456')).toBeNull();
    expect(yearExtrasAuthorId(author(0, { openAlexAuthorId: 'A1', matchedWorks: 3 }), null)).toBeNull();
  });
});
