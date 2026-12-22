import { describe, expect, it } from 'vitest';
import { mayBeUserToken, slimOpenAlexResponse } from '../../../../supabase/functions/scholar/openalexSlim.ts';

const institution = {
  id: 'https://openalex.org/I1', display_name: 'Lund University', country_code: 'SE',
  ror: 'https://ror.org/x', type: 'education', lineage: ['https://openalex.org/I1'],
};
const slimInst = { id: 'https://openalex.org/I1', display_name: 'Lund University', country_code: 'SE' };

describe('slimOpenAlexResponse', () => {
  it('keeps what the site reads from a work list and drops the rest of each authorship', () => {
    const body = {
      meta: { count: 1, next_cursor: 'abc' },
      results: [{
        id: 'W1', title: 'A paper', referenced_works: ['W2'],
        primary_location: { source: { id: 'S1', display_name: 'J' } },
        authorships: [{
          author_position: 'first',
          author: { id: 'A1', display_name: 'M Bexell', orcid: 'o', observed_orcids: ['o'] },
          institutions: [institution], countries: ['SE'], contributor_roles: [{ id: 'r' }],
          affiliations: [{ raw_affiliation_string: 'x' }], raw_affiliation_strings: ['x'],
        }],
      }],
    };
    expect(slimOpenAlexResponse(body)).toEqual({
      meta: body.meta,
      results: [{
        id: 'W1', title: 'A paper', referenced_works: ['W2'],
        primary_location: { source: { id: 'S1', display_name: 'J' } },
        authorships: [{ author_position: 'first', author: { id: 'A1', display_name: 'M Bexell' }, institutions: [slimInst] }],
      }],
    });
  });

  it('slims author records, alone or in a list, and keeps affiliation years', () => {
    const author = {
      id: 'A1', orcid: 'https://orcid.org/1', works_count: 3,
      last_known_institutions: [institution], affiliations: [{ institution, years: [2024, 2025] }],
    };
    const slim = { ...author, last_known_institutions: [slimInst], affiliations: [{ institution: slimInst, years: [2024, 2025] }] };
    expect(slimOpenAlexResponse(author)).toEqual(slim);
    expect(slimOpenAlexResponse({ results: [author] })).toEqual({ results: [slim] });
  });

  it('passes other shapes and nulls through', () => {
    for (const body of [null, [1], 'x', { group_by: [{ key: 'gold', count: 2 }] }, { geo: { latitude: 1 } }]) {
      expect(slimOpenAlexResponse(body)).toEqual(body);
    }
    const odd = { results: [null, { authorships: null }, { authorships: [null, { author: null }] }] };
    expect(slimOpenAlexResponse(odd)).toEqual(odd);
  });
});

describe('mayBeUserToken', () => {
  const jwt = (payload: object) => `h.${btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.s`;

  it('is true only for a JWT with a subject', () => {
    expect(mayBeUserToken(jwt({ sub: '8d7f-user', role: 'authenticated' }))).toBe(true);
    expect(mayBeUserToken(jwt({ role: 'anon' }))).toBe(false);
    expect(mayBeUserToken('sb_publishable_abc')).toBe(false);
    expect(mayBeUserToken('a.%%%.c')).toBe(false);
    expect(mayBeUserToken('')).toBe(false);
  });

  it('accepts tokens with non-ASCII profile data', () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ sub: 'u1', user_metadata: { name: 'Bazán 李' } }));
    const payload = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(mayBeUserToken(`h.${payload}.s`)).toBe(true);
  });
});
