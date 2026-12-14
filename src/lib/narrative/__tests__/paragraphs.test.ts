import { describe, expect, it } from 'vitest';
import { generateNarrativeParagraphs } from '../paragraphs';
import type { Author, Publication } from '../../../types/scholar';

const pub = (year: number, title = `Paper ${year}`): Publication =>
  ({ title, authors: ['Ada Lovelace', 'B Author'], venue: 'Journal of Testing', year, citations: 10, url: '' });

function author(overrides: Omit<Partial<Author>, 'metrics'> & { metrics?: Partial<Author['metrics']> }): Author {
  const { metrics, ...rest } = overrides;
  return {
    name: 'Ada Lovelace',
    affiliation: 'Analytical Engine Lab',
    topics: [],
    hIndex: 3,
    totalCitations: 100,
    publications: [],
    ...rest,
    metrics: {
      hIndex: 3, i10Index: 0, citationGrowthRate: 0, yearlyGrowthRates: {},
      collaborationScore: 0, averageAuthors: 0, totalCoAuthors: 0, topCoAuthor: '', topCoAuthorPapers: 0, topCoAuthors: [],
      ...metrics,
    } as Author['metrics'],
  } as Author;
}

const now = new Date().getFullYear();

describe('productivity paragraph', () => {
  it('names the exact three-year windows and divides each by three', () => {
    const pubs = [
      pub(now - 6), pub(now - 5), pub(now - 4),                       // 3 in the older window
      pub(now - 3), pub(now - 2), pub(now - 2), pub(now - 1), pub(now - 1), pub(now - 1), // 6 in the recent one
      pub(now),                                                        // current year, not in either
    ];
    const text = generateNarrativeParagraphs(author({ publications: pubs })).join('\n');
    expect(text).toContain(`averaging **2.0** publications per year over ${now - 3}–${now - 1} compared to **1.0** over ${now - 6}–${now - 4}`);
  });

  it('does not call a returning senior researcher early-career', () => {
    const pubs = [pub(now - 20), pub(now - 18), pub(now - 15), pub(now - 12), pub(now - 10), pub(now - 2), pub(now - 1)];
    const text = generateNarrativeParagraphs(author({ publications: pubs })).join('\n');
    expect(text).not.toMatch(/early stages/);
    expect(text).toContain(`After no indexed publications over ${now - 6}–${now - 4}`);
  });

  it('treats "Unknown affiliation" as no affiliation', () => {
    const text = generateNarrativeParagraphs(author({ affiliation: 'Unknown affiliation', publications: [pub(now - 1)] }))[0];
    expect(text).toMatch(/^Ada Lovelace is a researcher\./);
    expect(text).not.toMatch(/Unknown/);
  });
});

describe('citation growth sentence', () => {
  it('names the window the deltas actually cover', () => {
    const two = author({
      publications: [pub(now - 2)],
      metrics: { citationGrowthRate: 25, yearlyGrowthRates: { [now - 2]: 20, [now - 1]: 30 } },
    });
    expect(generateNarrativeParagraphs(two).join('\n')).toContain(`25% per year over ${now - 3}–${now - 1}.`);

    const one = author({
      publications: [pub(now - 2)],
      metrics: { citationGrowthRate: 30, yearlyGrowthRates: { [now - 1]: 30 } },
    });
    const text = generateNarrativeParagraphs(one).join('\n');
    expect(text).toContain(`30% per year over ${now - 2}–${now - 1}.`);
    expect(text).not.toMatch(/last three complete years/);
  });
});
