import { describe, expect, it, test } from 'vitest';
import { cleanPersonName, formatFamilyFirst, isRealAuthorName, isTruncationMarker, isUnknownAuthorPlaceholder } from '../names';
import { authorListStats } from '../authorIdentity';

describe('author-list entries', () => {
  it('recognises truncation markers and placeholders as non-authors', () => {
    for (const marker of ['...', '…', '. . .', 'et al.', 'et al', 'and others']) {
      expect(isTruncationMarker(marker), marker).toBe(true);
      expect(isRealAuthorName(marker), marker).toBe(false);
    }
    for (const placeholder of ['Unknown', 'unknown author', 'N/A']) {
      expect(isUnknownAuthorPlaceholder(placeholder), placeholder).toBe(true);
      expect(isRealAuthorName(placeholder), placeholder).toBe(false);
      expect(isTruncationMarker(placeholder), placeholder).toBe(false);
    }
    expect(isRealAuthorName('J Heller')).toBe(true);
    expect(isRealAuthorName('Unknown Smith')).toBe(true);
  });

  it('authorListStats counts named authors and flags truncation', () => {
    expect(authorListStats(['J Heller'])).toEqual({ count: 1, truncated: false, solo: true });
    expect(authorListStats(['J Heller', '...'])).toEqual({ count: 1, truncated: true, solo: false });
    expect(authorListStats(['J Heller', 'Unknown'])).toEqual({ count: 1, truncated: false, solo: true });
    expect(authorListStats(['A', 'B', 'C'])).toEqual({ count: 3, truncated: false, solo: false });
    expect(authorListStats(undefined)).toEqual({ count: 0, truncated: false, solo: false });
  });
});

describe('formatFamilyFirst', () => {
  it('inverts "First Last" and keeps surname particles with the family name', () => {
    expect(formatFamilyFirst('Ada Lovelace')).toBe('Lovelace, Ada');
    expect(formatFamilyFirst('Ko de Ruyter')).toBe('de Ruyter, Ko');
    expect(formatFamilyFirst('Jan van der Berg')).toBe('van der Berg, Jan');
    expect(formatFamilyFirst('Mary Ann Smith')).toBe('Smith, Mary Ann');
  });

  it('leaves already-inverted and single names alone', () => {
    expect(formatFamilyFirst('García López, José')).toBe('García López, José');
    expect(formatFamilyFirst('Madonna')).toBe('Madonna');
    expect(formatFamilyFirst('')).toBe('');
  });
});

describe('cleanPersonName', () => {
  test.each([
    ['Prof dr Frank Rozemeijer', 'Frank Rozemeijer'],
    ['Beth Faiman PhD, MSN, APN-BC, FAAN', 'Beth Faiman'],
    ['Nikhil Agrawal,Ph.D.', 'Nikhil Agrawal'],
    ['Anthony R. Artino, Jr.', 'Anthony R. Artino'],
    ['A. Eugene DePrince III', 'A. Eugene DePrince'],
    ['Donglei (Emma) Fan', 'Donglei Fan'],
    ['Bo Chen (陈博)', 'Bo Chen'],
    ['Popoola, Abiola Babatunde', 'Abiola Babatunde Popoola'],
    ['Smith, JA', 'JA Smith'],
    ['Md Аsikur Rаhmаn Chy', 'Md Asikur Rahman Chy'],
  ])('%s → %s', (raw, clean) => {
    expect(cleanPersonName(raw)).toBe(clean);
  });

  test('never drops below two tokens', () => {
    expect(cleanPersonName('Dr Smith')).toBe('Dr Smith');
    expect(cleanPersonName('Smith PhD')).toBe('Smith PhD');
  });

  test('leaves capital two-letter initials and surnames that look like degrees alone', () => {
    expect(cleanPersonName('DR Smith')).toBe('DR Smith');
    expect(cleanPersonName('Lin MA')).toBe('Lin MA');
    expect(cleanPersonName('Yong CAO')).toBe('Yong CAO');
  });

  test('does not touch genuinely Cyrillic names', () => {
    expect(cleanPersonName('Анна Петрова')).toBe('Анна Петрова');
  });
});
