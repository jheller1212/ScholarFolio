import { describe, expect, it } from 'vitest';
import { generateCitationDistributionParagraph, generateGeoParagraph, generateOpenAccessParagraph } from '../extraParagraphs';
import { pronounsFor } from '../../../utils/pronouns';
import type { Author, CoAuthorGeoData } from '../../../types/scholar';

const pn = pronounsFor(undefined);

describe('open access paragraph', () => {
  const base = { publications: [], pronouns: undefined } as unknown as Author;

  it('says plainly that nothing is flagged open access at 0%', () => {
    const data = { ...base, openAccess: { total: 12, oa: 0, gold: 0, green: 0, hybrid: 0, bronze: 0, closed: 12, oaPercent: 0 } } as Author;
    const text = generateOpenAccessParagraph(data)!;
    expect(text).toBe('None of their 12 indexed works are flagged as open access in OpenAlex.');
    expect(text).not.toMatch(/small fraction/i);
  });

  it('keeps the share wording when some works are open', () => {
    const data = { ...base, openAccess: { total: 10, oa: 6, gold: 4, green: 2, hybrid: 0, bronze: 0, closed: 4, oaPercent: 60 } } as Author;
    expect(generateOpenAccessParagraph(data)).toContain('Over half (60%)');
  });
});

describe('geo paragraph', () => {
  const co = (countryCode: string): CoAuthorGeoData =>
    ({ name: 'X', institution: 'I', countryCode } as unknown as CoAuthorGeoData);

  it('states a single-country network as a fact, not a verdict', () => {
    const text = generateGeoParagraph({ mainAuthor: null, coAuthors: [co('NL'), co('NL')] }, pn)!;
    expect(text).toBe('Their co-authors with institutional data are concentrated in one country.');
    expect(text).not.toMatch(/limited/i);
  });

  it('does not grade two or three countries either', () => {
    const text = generateGeoParagraph({ mainAuthor: null, coAuthors: [co('NL'), co('DE')] }, pn)!;
    expect(text).toBe('Their co-authors span 2 countries.');
  });

  it('still describes a broad network', () => {
    const codes = ['NL', 'DE', 'US', 'CN', 'AU', 'BR'];
    const text = generateGeoParagraph({ mainAuthor: null, coAuthors: codes.map(co) }, pn)!;
    expect(text).toContain('span 6 countries across 5 continents');
    expect(text).toContain('a broad international collaboration network');
  });
});

describe('citation distribution paragraph', () => {
  it('describes the half-life as recent complete years holding half of all citations', () => {
    const metrics = { citationGini: 0, citationHalfLife: 3, ageNormalizedRate: 0 } as Author['metrics'];
    expect(generateCitationDistributionParagraph(metrics, 100, pn)).toBe(
      'The citation half-life is 3 years: the most recent 3 complete years account for half of all citations.'
    );
    const one = { ...metrics, citationHalfLife: 1 } as Author['metrics'];
    expect(generateCitationDistributionParagraph(one, 100, pn)).toContain('the most recent complete year alone');
    expect(generateCitationDistributionParagraph(one, 100, pn)).not.toMatch(/of publication/);
  });
});
