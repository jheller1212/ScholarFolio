import { describe, expect, it } from 'vitest';
import { coAuthorsOf, isSameResearcher } from '../authorIdentity';
import { collectCoAuthors } from '../coAuthorCounts';
import { computeCollaborationInsights } from '../collaborationInsights';

const CIRO = 'Ciro Eduardo Bazán Navarro';

describe('isSameResearcher — paternal surname only (Hispanic double surnames)', () => {
  it.each([
    ['C Bazán', CIRO],
    ['CE Bazán', CIRO],
    ['Ciro Bazán', CIRO],
    ['C. E. Bazán', CIRO],
    ['C Bazan', CIRO],
    ['Ciro Eduardo Bazán', CIRO],
    ['CE Bazán Navarro', CIRO],
    ['C Navarro', CIRO],
    ['C Bazán', 'Ciro Bazán Navarro'],
    ['C Bazán', 'Ciro Eduardo Bazán-Navarro'],
    ['Ciro Bazán', 'Ciro Eduardo Bazán-Navarro'],
    ['J García', 'Juan García López'],
    ['J Garcia', 'Juan Garcia Lopez'],
    ['M Smith', 'Mary Ann Smith Jones'],
  ])('"%s" is the same person as "%s"', (byline, reference) => {
    expect(isSameResearcher(byline, reference)).toBe(true);
  });

  it.each([
    ['J Bazán', CIRO, 'different first initial'],
    ['M Bazán', CIRO, 'different first initial'],
    ['E Bazán', CIRO, 'initials must align from the first given name'],
    ['Carlos Bazán', CIRO, 'spelt-out given name differs'],
    ['CEX Bazán', CIRO, 'more initials than the reference has given names'],
    ['E Bazán', 'Ciro Eduardo Bazán-Navarro', 'hyphenated form, wrong initial'],
    ['J Paul', 'John Paul Smith', 'Anglo middle name, not a surname'],
    ['A Maria', 'Anna Maria Schmidt', 'middle name, not a surname'],
    ['A Silva', 'Ana Silva Costa', 'one given name and nothing Iberian-looking: stays conservative'],
    ['A García López', 'Juan García López', 'same surnames, different person'],
  ])('"%s" is NOT "%s" (%s)', (byline, reference) => {
    expect(isSameResearcher(byline, reference)).toBe(false);
  });
});

describe('owner exclusion across co-author surfaces', () => {
  const pubs = [
    { title: 'a', authors: ['CE Bazán Navarro', 'M Quispe'], year: 2020, citations: 3 },
    { title: 'b', authors: ['C Bazán', 'J Bazán', 'L Torres'], year: 2021, citations: 1 },
    { title: 'c', authors: ['C Bazán'], year: 2022, citations: 0 },
  ];

  it('coAuthorsOf drops every variant of the owner but keeps a relative', () => {
    expect(coAuthorsOf(pubs[1].authors, CIRO)).toEqual(['J Bazán', 'L Torres']);
    expect(coAuthorsOf(pubs[2].authors, CIRO)).toEqual([]);
  });

  it('co-author counts never list the owner', () => {
    const counts = collectCoAuthors(pubs as never, CIRO);
    expect([...counts.coAuthors.keys()].sort()).toEqual(['J Bazán', 'L Torres', 'M Quispe']);
  });

  it('a paper bylined "C Bazán" alone counts as solo-authored', () => {
    const insights = computeCollaborationInsights(pubs as never, CIRO);
    expect(insights?.soloPapers).toBe(1);
    expect(insights?.totalCoAuthors).toBe(3);
  });
});
