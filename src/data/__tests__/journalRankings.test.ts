import { describe, expect, it } from 'vitest';
import { findJournalRanking, journalLookupKey, JOURNAL_RANKINGS } from '../journalRankings';

const keyOf = (venue: string): string | undefined => {
  const r = findJournalRanking(venue);
  if (!r) return undefined;
  return Object.entries(JOURNAL_RANKINGS).find(([, v]) => v === r)?.[0];
};

describe('journal ranking data', () => {
  it('carries the JCR edition year on every impact factor', () => {
    for (const [name, r] of Object.entries(JOURNAL_RANKINGS)) {
      if (r.jcr) expect(r.jcrYear, name).toBe(2021);
      else expect(r.jcrYear, name).toBeUndefined();
    }
    expect(JOURNAL_RANKINGS['journal of marketing'].jcr).toBe('12.367');
    expect(JOURNAL_RANKINGS['journal of the academy of marketing science'].jcr).toBe('11.421');
  });

  it('does not invent ABS/ABDC grades for journals those lists do not rank', () => {
    for (const name of ['nature', 'science', 'proceedings of the national academy of sciences']) {
      expect(JOURNAL_RANKINGS[name].abs, name).toBeUndefined();
      expect(JOURNAL_RANKINGS[name].abdc, name).toBeUndefined();
      expect(JOURNAL_RANKINGS[name].jcr, name).toBeTruthy();
    }
  });
});

describe('findJournalRanking', () => {
  it.each([
    ['The Accounting Review', 'the accounting review'],
    ['Accounting Review', 'the accounting review'],
    ['PNAS', 'proceedings of the national academy of sciences'],
    ['Proceedings of the National Academy of Sciences', 'proceedings of the national academy of sciences'],
    ['Proceedings of the National Academy of Sciences of the United States of America', 'proceedings of the national academy of sciences'],
    ['Proc. Natl. Acad. Sci. USA 118 (3)', 'proceedings of the national academy of sciences'],
    ['Nature', 'nature'],
    ['Science', 'science'],
    ['Journal of Business Research 123, 45-67', 'journal of business research'],
    ['Strategic Management Journal 43 (2), 100-120', 'strategic management journal'],
    ['Psychology & Marketing', 'psychology and marketing'],
    ['J Mark Res', 'journal of marketing research'],
    ['Journal of Marketing Research 58 (1)', 'journal of marketing research'],
    ['European Journal of Marketing', undefined],
    ['Journal of Financial Economics', 'journal of financial economics'],
    ['Review of Financial Studies', 'review of financial studies'],
    ['Journal of Management Studies', 'journal of management studies'],
    ['Research Policy', 'research policy'],
    ['Journal of Retailing', 'journal of retailing'],
    ['Information Systems Research', 'information systems research'],
    ['Journal of the Academy of Marketing Science', 'journal of the academy of marketing science'],
    ['Journal of Accounting Research', 'journal of accounting research'],
    ['Advances in Consumer Research', 'advances in consumer research'],
  ])('matches %s', (venue, expected) => {
    expect(keyOf(venue)).toBe(expected);
  });

  it.each([
    'International Journal of Research in Marketing',
    'Journal of Applied Social Psychology',
    'Information Systems Journal',
    'Journal of Experimental Social Psychology',
    'Journal of Experimental Psychology: General',
    'Journal of Business Ethics Education',
    'Harvard Business Review Digital Articles',
    'Nature Communications',
    'Nature Human Behaviour',
    'Science Advances',
    'Journal of Management Inquiry',
    'Journal of Marketing Management',
    'Journal of Marketing Education',
    'Management Science Letters',
    'Journal of Finance and Accounting',
    'Journal of Consumer Behaviour',
    'International Journal of Consumer Studies',
    'Journal of Economic Psychology',
    'Business Ethics Quarterly',
    'Operations Research Letters',
    'Journal of Accounting and Public Policy',
    'ACR North American Advances',
    'arXiv preprint arXiv:2101.00001',
    'Frontiers in Psychology',
  ])('does not match %s', (venue) => {
    expect(keyOf(venue)).toBeUndefined();
  });

  it('still matches the FT50 Journal of Finance exactly, not Journal of Financial Economics', () => {
    expect(keyOf('Journal of Finance')).toBe('journal of finance');
    expect(keyOf('The Journal of Finance 76 (4)')).toBe('journal of finance');
  });

  it('normalises data keys with the same function as venues', () => {
    expect(journalLookupKey('The Accounting Review')).toBe(journalLookupKey('the accounting review'));
    expect(journalLookupKey('PNAS')).toBe('pnas');
    expect(journalLookupKey('')).toBe('');
  });
});
