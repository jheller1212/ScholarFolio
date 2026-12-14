import { describe, expect, it } from 'vitest';
import { formatFamilyFirst, isRealAuthorName, isTruncationMarker, isUnknownAuthorPlaceholder } from '../names';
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
