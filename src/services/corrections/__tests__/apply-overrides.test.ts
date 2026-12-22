import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: {} }));

import { applyProfileOverrides, hiddenWorkTitles, selfNames, selfNameKey, workTitleKey, type ProfileOverride } from '..';
import type { Author, Publication } from '../../../types/scholar';

const pub = (title: string): Publication => ({ title, authors: [], venue: '', year: 2020, citations: 1, url: '' });
const author = (titles: string[]): Author => ({
  name: 'Ada Lovelace', affiliation: 'Uni', topics: [], hIndex: 1, totalCitations: 2,
  publications: titles.map(pub), metrics: {} as Author['metrics'],
});
const ov = (field: string, value: unknown): ProfileOverride => ({ field, value, note: null, verified_via: 'orcid' });

describe('applyProfileOverrides', () => {
  it('hides papers by normalised title and marks the correction', () => {
    const out = applyProfileOverrides(author(['On Engines', 'Not Mine: A Study']), [ov('hide_work', { title: 'not mine — a study' })]);
    expect(out.publications.map(p => p.title)).toEqual(['On Engines']);
    expect(out.corrections?.map(c => c.field)).toEqual(['hide_work']);
  });

  it('applies title and pronouns', () => {
    const out = applyProfileOverrides(author([]), [ov('title', 'Associate Professor'), ov('pronouns', 'she')]);
    expect(out.title).toBe('Associate Professor');
    expect(out.pronouns).toBe('she');
  });

  it('ignores a hide_work that matches nothing', () => {
    const a = author(['On Engines']);
    const out = applyProfileOverrides(a, [ov('hide_work', { title: 'Something else' })]);
    expect(out.publications).toHaveLength(1);
    expect(out.corrections).toBeUndefined();
  });
});

describe('self_name ("This is me")', () => {
  const paper = (title: string, authors: string[]): Publication => ({ title, authors, venue: 'Journal of Tests', year: 2022, citations: 3, url: '' });
  const ciro = (): Author => ({
    name: 'Ciro Eduardo Bazán Navarro', affiliation: 'UCSUR', topics: [], hIndex: 1, totalCitations: 9,
    publications: [
      paper('A', ['XQ Weird', 'VJ Álvarez-Quiroz']),
      paper('B', ['XQ Weird', 'R Benazic']),
      paper('C', ['XQ Weird', 'L Bayona']),
      paper('D', ['CE Bazán Navarro', 'VJ Álvarez-Quiroz']),
    ],
    metrics: { topCoAuthor: 'XQ Weird', topCoAuthorPapers: 3 } as Author['metrics'],
  });

  it('writes marked bylines as the owner and recomputes the top co-author', () => {
    const out = applyProfileOverrides(ciro(), [ov('self_name', { name: 'xq weird' })]);
    expect(out.publications.map(p => p.authors[0])).toEqual([
      'Ciro Eduardo Bazán Navarro', 'Ciro Eduardo Bazán Navarro', 'Ciro Eduardo Bazán Navarro', 'CE Bazán Navarro',
    ]);
    expect(out.metrics.topCoAuthor).toBe('VJ Álvarez-Quiroz');
    expect(out.metrics.topCoAuthorPapers).toBe(2);
    expect(out.corrections?.map(c => c.field)).toEqual(['self_name']);
  });

  it('keeps papers, titles and citations untouched', () => {
    const before = ciro();
    const out = applyProfileOverrides(before, [ov('self_name', { name: 'XQ Weird' })]);
    expect(out.publications.map(p => [p.title, p.citations])).toEqual(before.publications.map(p => [p.title, p.citations]));
    expect(out.totalCitations).toBe(before.totalCitations);
  });

  it('uses the corrected display name for the rewrite', () => {
    const out = applyProfileOverrides(ciro(), [ov('display_name', 'Ciro Bazán'), ov('self_name', { name: 'XQ Weird' })]);
    expect(out.publications[0].authors[0]).toBe('Ciro Bazán');
  });

  it('changes nothing when the marked name is on no paper', () => {
    const before = ciro();
    const out = applyProfileOverrides(before, [ov('self_name', { name: 'Someone Else' })]);
    expect(out).toBe(before);
  });
});

describe('co_author_alias', () => {
  const paper = (title: string, authors: string[]): Publication => ({ title, authors, venue: 'Journal of Tests', year: 2026, citations: 3, url: '' });
  const jonas = (...papers: string[][]): Author => ({
    ...author([]), name: 'Jonas Heller', publications: papers.map((a, i) => paper(`P${i}`, a)),
  });
  const lisa = ov('co_author_alias', { name: 'L. Bruggen', same_as: 'EC Brüggen' });

  it('writes one co-author under one byline and recomputes the counts', () => {
    const out = applyProfileOverrides(jonas(['J Heller', 'EC Brüggen'], ['L Brüggen', 'J Heller']), [lisa]);
    expect(out.publications.map(p => p.authors)).toEqual([['J Heller', 'EC Brüggen'], ['EC Brüggen', 'J Heller']]);
    expect(out.metrics.totalCoAuthors).toBe(1);
    expect(out.metrics.topCoAuthorPapers).toBe(2);
    expect(out.corrections?.map(c => c.field)).toEqual(['co_author_alias']);
  });

  it('leaves a paper listing both names alone', () => {
    const before = jonas(['J Heller', 'EC Brüggen', 'L Brüggen']);
    expect(applyProfileOverrides(before, [lisa])).toBe(before);
  });

  it('ignores incomplete, self-referring and unmatched entries', () => {
    const before = jonas(['J Heller', 'EC Brüggen']);
    const bad = [ov('co_author_alias', 'x'), ov('co_author_alias', { name: 'EC Brüggen' }), ov('co_author_alias', { name: 'EC Bruggen', same_as: 'EC Brüggen' }), lisa];
    expect(applyProfileOverrides(before, bad)).toBe(before);
  });
});

describe('helpers', () => {
  it('selfNames accepts object and bare-string values; selfNameKey folds accents and dots', () => {
    expect(selfNames([ov('self_name', { name: 'C Bazán' }), ov('self_name', 'C. Bazan'), ov('title', 'X')])).toEqual(['C Bazán', 'C. Bazan']);
    expect(selfNameKey('C. Bazán')).toBe(selfNameKey('c bazan'));
  });
  it('hiddenWorkTitles accepts object and bare-string values', () => {
    expect(hiddenWorkTitles([ov('hide_work', { title: 'A' }), ov('hide_work', 'B'), ov('title', 'C')])).toEqual(['A', 'B']);
  });
  it('workTitleKey folds accents, case and punctuation', () => {
    expect(workTitleKey('Évaluation: "Test"')).toBe('evaluation test');
  });
});
