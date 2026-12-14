import { describe, it, expect } from 'vitest';
import { venueDisplayName } from '../venue';

describe('venueDisplayName', () => {
  it('strips volume, issue, pages and year', () => {
    expect(venueDisplayName('The Leadership Quarterly 37 (3), 101952, 2026')).toBe('The Leadership Quarterly');
    expect(venueDisplayName('Journal of Marketing, vol. 88, no. 2, pp. 1-20')).toBe('Journal of Marketing');
    expect(venueDisplayName('Computers in Human Behavior.')).toBe('Computers in Human Behavior');
  });
});
