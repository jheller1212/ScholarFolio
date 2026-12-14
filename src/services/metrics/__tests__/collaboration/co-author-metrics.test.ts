import { describe, expect, test } from 'vitest';
import { calculateCoAuthorMetrics } from '../../collaboration/co-author-metrics';
import { computeCollaborationInsights, networkCoAuthorNodes } from '../../../../utils/collaborationInsights';
import { collectCoAuthors } from '../../../../utils/coAuthorCounts';
import type { Publication } from '../../../../types/scholar';

const pub = (authors: string[], extra: Partial<Publication> = {}): Publication => ({
  title: extra.title ?? `T-${authors.join('|')}-${extra.year ?? 2020}`,
  authors,
  venue: extra.venue ?? 'Journal of Testing',
  year: extra.year ?? 2020,
  citations: extra.citations ?? 0,
  url: '',
  ...extra,
});

const OWNER = 'Jonas Heller';

describe('author-list markers and placeholders', () => {
  test('"..." is not an author and a truncated list is not solo', () => {
    const m = calculateCoAuthorMetrics([
      pub(['J Heller', '...']),
      pub(['J Heller']),
    ], OWNER);
    expect(m.totalCoAuthors).toBe(0);
    expect(m.soloAuthorScore).toBe(50);
    expect(m.collaborationScore).toBe(50);
    // Only the fully-known list contributes to the mean.
    expect(m.averageAuthors).toBe(1);
  });

  test('"Unknown" is treated as no author', () => {
    const m = calculateCoAuthorMetrics([
      pub(['J Heller', 'Unknown']),
      pub(['Unknown']),
    ], OWNER);
    expect(m.totalCoAuthors).toBe(0);
    expect(m.topCoAuthor).toBe('');
    expect(m.soloAuthorScore).toBe(50);
    expect(m.averageAuthors).toBe(1);
  });

  test('truncated lists are left out of the average-authors mean', () => {
    const m = calculateCoAuthorMetrics([
      pub(['J Heller', 'A Author', 'B Author', 'C Author']), // 4
      pub(['J Heller', 'D Author']),                         // 2
      pub(['J Heller', 'E Author', '...']),                  // unknown
    ], OWNER);
    expect(m.averageAuthors).toBe(3);
    expect(m.collaborationScore).toBe(100);
  });
});

describe('one shared co-author definition', () => {
  const fixture: Publication[] = [
    pub(['J Heller', 'M Chylinski', 'K de Ruyter'], { citations: 50, year: 2019 }),
    pub(['Jonas Heller', 'M Chylinski', 'D Mahr'], { citations: 20, year: 2020 }),
    pub(['J Heller', 'M Chylinski', '...'], { citations: 5, year: 2021 }),
    pub(['J Heller', 'K de Ruyter'], { citations: 10, year: 2022, venue: 'Handbook of Marketing', title: 'A chapter' }),
    pub(['J Heller', 'Unknown'], { citations: 1, year: 2023 }),
    pub(['J Heller'], { citations: 3, year: 2024 }),
    pub(['J Heller', 'M Chylinski', 'D Mahr'], { citations: 7, year: 2024, venue: 'arXiv preprint arXiv:2401.1' }),
  ];

  test('metric cards and collaboration insights report the same numbers', () => {
    const cards = calculateCoAuthorMetrics(fixture, `${OWNER} - Assistant Professor`);
    const insights = computeCollaborationInsights(fixture, OWNER)!;
    const shared = collectCoAuthors(fixture, OWNER);

    expect(cards.totalCoAuthors).toBe(insights.totalCoAuthors);
    expect(cards.totalCoAuthors).toBe(shared.coAuthors.size);
    expect(networkCoAuthorNodes(fixture, OWNER).sort()).toEqual([...shared.coAuthors.keys()].sort());

    expect(cards.topCoAuthor).toBe(insights.topByPapers!.name);
    expect(cards.topCoAuthorPapers).toBe(insights.topByPapers!.papers);
    expect(cards.topCoAuthorCitations).toBe(insights.topByPapers!.citations);
    expect(cards.averageAuthors).toBe(Number(insights.avgAuthors));
    expect(cards.soloAuthorScore).toBe(insights.soloPercent);
  });

  test('counts journal-type publications only, with markers and placeholders removed', () => {
    const cards = calculateCoAuthorMetrics(fixture, OWNER);
    // The book chapter and the arXiv preprint are left out; 5 journal-type papers remain.
    // M Chylinski shares 3 of them (spelling variants are merged upstream by normalizeAuthorNames).
    expect(cards.topCoAuthor).toMatch(/Chylinski/);
    expect(cards.topCoAuthorPapers).toBe(3);
    expect(cards.topCoAuthorCitations).toBe(75);
    // Co-authors: Chylinski, de Ruyter, Mahr — not "..." or "Unknown".
    expect(cards.totalCoAuthors).toBe(3);
    // Solo: two of the five — the single-author paper and the "Unknown" one (one named author).
    expect(cards.soloAuthorScore).toBe(40);
  });
});
