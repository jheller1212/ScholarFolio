import { describe, expect, it } from 'vitest';
import { buildHead, yearCardUrl, yearDescription } from '../head.ts';
import { cardThemeFrom, reviewYearFrom } from '../routes.ts';
import type { ScholarData } from '../supabase.ts';

const q = (s = '') => new URLSearchParams(s);
const NOW = new Date('2026-12-14T12:00:00Z');
const YEAR = new Date().getFullYear();

const DATA: ScholarData = {
  name: 'Ada Lovelace',
  totalCitations: 1234,
  hIndex: 7,
  snapshotDate: '2026-12-10',
  metrics: { citationsPerYear: { [YEAR - 1]: 100, [YEAR]: 150 } },
  publications: [
    { title: 'Notes on the <engine>', year: YEAR, citations: 12 },
    { title: 'Second', year: String(YEAR), citations: 3 },
    { title: 'Old', year: YEAR - 4, citations: 99 },
  ],
};

describe('reviewYearFrom', () => {
  it('accepts four-digit years from 2000 to the current year', () => {
    expect(reviewYearFrom(q('review=2026'), NOW)).toBe(2026);
    expect(reviewYearFrom(q('review=2000'), NOW)).toBe(2000);
  });
  it('ignores anything else', () => {
    for (const v of ['1999', '2027', '26', '2026abc', '', 'x']) expect(reviewYearFrom(q(`review=${v}`), NOW)).toBeNull();
    expect(reviewYearFrom(q(), NOW)).toBeNull();
  });
  it('passes only known card themes', () => {
    expect(cardThemeFrom(q('theme=vivid'))).toBe('vivid');
    expect(cardThemeFrom(q('theme=<b>'))).toBeNull();
  });
});

describe('year card head', () => {
  it('points og:image and twitter:image at the year card, versioned by year and data date', () => {
    expect(yearCardUrl('ABC', 2026, DATA)).toBe('https://scholarfolio.org/og/yir/2026/ABC.png?v=2026-12-10');
    expect(yearCardUrl('openalex:A1', 2025, {}, 'sport')).toBe('https://scholarfolio.org/og/yir/2025/openalex%3AA1.png?v=0-0&theme=sport');
  });

  it('builds the description from the year\'s facts', () => {
    const d = yearDescription('Ada Lovelace', DATA, YEAR, new Date(`${YEAR}-06-01`));
    expect(d).toBe(`Ada Lovelace's ${YEAR} in research: 2 new publications · 150 citations received so far (up 50% on ${YEAR - 1}) · most cited: "Notes on the <engine>". Made with ScholarFolio, free for every researcher.`);
    expect(yearDescription('B', {}, 2020, NOW)).toBe("B's 2020 in research: no new publications indexed. Made with ScholarFolio, free for every researcher.");
  });

  it('swaps title, description, image and og:url for a ?review link', () => {
    const { tags, title } = buildHead({ data: DATA, authorId: 'ABC', claimedSlug: 'ada-lovelace', review: { year: YEAR, theme: 'vivid' } });
    expect(title).toBe(`Ada Lovelace's ${YEAR} in research`);
    expect(tags).toContain(`<meta property="og:title" content="Ada Lovelace&#39;s`.replace('&#39;', "'"));
    expect(tags).toContain(`content="https://scholarfolio.org/og/yir/${YEAR}/ABC.png?v=2026-12-10&amp;theme=vivid"`);
    expect(tags).toMatch(/<meta name="twitter:image" content="https:\/\/scholarfolio.org\/og\/yir\//);
    expect(tags).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(tags).toContain(`<meta property="og:url" content="https://scholarfolio.org/ada-lovelace?review=${YEAR}&amp;theme=vivid" />`);
    expect(tags).toContain('<link rel="canonical" href="https://scholarfolio.org/ada-lovelace" />');
    expect(tags).toContain('&lt;engine&gt;'); // cached text stays escaped
  });

  it('keeps the normal head without a review year or without cached data', () => {
    const plain = buildHead({ data: DATA, authorId: 'ABC', claimedSlug: null });
    expect(plain.title).toBe('Ada Lovelace — ScholarFolio');
    expect(plain.tags).toContain('/og/ABC.png?v=1234-7');
    const uncached = buildHead({ data: {}, authorId: 'ABC', claimedSlug: 'ada', fallbackName: 'Ada', review: { year: YEAR } });
    expect(uncached.title).toBe('Ada — ScholarFolio');
    expect(uncached.tags).not.toContain('/og/yir/');
  });
});
