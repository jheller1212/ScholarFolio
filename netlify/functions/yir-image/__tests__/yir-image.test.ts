// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { YearSource } from '../data.ts';

const db = vi.hoisted(() => ({ source: null as YearSource | null, down: false }));

vi.mock('../../og-image/data.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../og-image/data.ts')>();
  return {
    ...real,
    rest: async (query: string) => {
      if (db.down) throw new Error('down');
      if (query.startsWith('scholar_cache')) {
        return db.source?.data ? [{ data: db.source.data, expires_at: '2026-12-28T10:00:00Z' }] : [];
      }
      if (query.startsWith('rpc/get_profile_overrides')) {
        if (!db.source?.overrides) throw new Error('no overrides');
        return db.source.overrides;
      }
      return db.source?.claim ? [db.source.claim] : [];
    },
  };
});

const { mapFontsForResvg, snapshotFromExpiry, toAuthor, yearCardSvgFor, fetchYearSource } = await import('../data.ts');
const { default: handler, parseRequest } = await import('../yir-image.ts');

const NOW = new Date('2026-12-14T12:00:00Z');
const YEAR = new Date().getFullYear();

const DATA = {
  name: 'Ada Lovelace',
  affiliation: 'Analytical Engine Society',
  totalCitations: 1234,
  hIndex: 7,
  metrics: { citationsPerYear: { [YEAR - 1]: 100, [YEAR]: 150 } },
  publications: [
    { title: 'Notes', year: String(YEAR), authors: ['Ada Lovelace', 'Charles Babbage'], venue: 'Journal of Engines', citations: '12' },
    { title: 'Older', year: YEAR - 3, authors: ['Ada Lovelace'], citations: 40 },
  ],
};

beforeEach(() => {
  db.source = { data: DATA, claim: { slug: 'ada-lovelace', display_name: null }, snapshotDate: null };
  db.down = false;
});

describe('parseRequest', () => {
  const u = (p: string) => new URL(`https://scholarfolio.org${p}`);
  it('reads year, author id and theme', () => {
    expect(parseRequest(u('/og/yir/2026/ABC123.png?theme=vivid&v=2026-12-14'), NOW)).toEqual({ year: 2026, authorId: 'ABC123', theme: 'vivid' });
    expect(parseRequest(u('/og/yir/2025/openalex%3AA123.png'), NOW)).toEqual({ year: 2025, authorId: 'openalex:A123', theme: 'dark' });
  });
  it('defaults an unknown theme to dark', () => {
    expect(parseRequest(u('/og/yir/2026/A.png?theme=neon'), NOW)?.theme).toBe('dark');
  });
  it('rejects years outside 2000..current, bad paths and bad encoding', () => {
    for (const p of ['/og/yir/1999/A.png', '/og/yir/2027/A.png', '/og/yir/2026/A.jpg', '/og/yir/26/A.png', '/og/yir/2026/%E0%A4%A.png']) {
      expect(parseRequest(u(p), NOW)).toBeNull();
    }
  });
});

describe('corrections', () => {
  it('counts a co-author with two bylines once, like the profile page', async () => {
    const publications = [
      { title: 'A', year: YEAR, authors: ['Ada Lovelace', 'EC Brüggen'], citations: 1 },
      { title: 'B', year: YEAR, authors: ['Ada Lovelace', 'L Brüggen'], citations: 1 },
    ];
    db.source = { data: { ...DATA, publications }, claim: null, snapshotDate: null };
    // Labels wrap over several <text> lines, so compare the running text.
    const cardText = async () => yearCardSvgFor('A', (await fetchYearSource('A'))!, YEAR, 'light')!.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    expect(await cardText()).toMatch(/2 co-authors this year/);
    db.source.overrides = [{ field: 'co_author_alias', value: { name: 'L Brüggen', same_as: 'EC Brüggen' }, note: null, verified_via: 'admin' }];
    expect(await cardText()).toMatch(/1 co-author this year/);
  });
});

describe('year card data', () => {
  it('coerces the cached payload into an Author', () => {
    const a = toAuthor(DATA);
    expect(a.publications[0]).toMatchObject({ year: YEAR, citations: 12, venue: 'Journal of Engines' });
    expect(a.publications[1].venue).toBe('');
    expect(a.metrics.citationsPerYear[String(YEAR)]).toBe(150);
  });

  it('derives the data date from expires_at', () => {
    expect(snapshotFromExpiry('2026-12-28T10:00:00Z')).toBe('2026-12-14');
    expect(snapshotFromExpiry(null)).toBeNull();
  });

  it('reads the cache row, claim and data date', async () => {
    const source = await fetchYearSource('ABC');
    expect(source?.snapshotDate).toBe('2026-12-14');
    expect(source?.claim?.slug).toBe('ada-lovelace');
    db.source = null;
    expect(await fetchYearSource('ABC')).toBeNull();
  });

  it('renders the landscape card with resvg-safe fonts', () => {
    const svg = yearCardSvgFor('ABC', { ...db.source!, snapshotDate: '2026-12-14' }, YEAR, 'sport');
    expect(svg).toContain('width="1200" height="630"');
    expect(svg).toContain(`${YEAR} in review`);
    expect(svg).toContain('scholarfolio.org/ada-lovelace');
    expect(svg).toContain('Data: Google Scholar, 14 Dec 2026');
    expect(svg).not.toMatch(/font-weight="(?!400"|700")/);
    expect(svg).not.toContain('system-ui');
  });

  it('returns null for names the bundled fonts cannot draw, and drops such highlights', () => {
    expect(yearCardSvgFor('ABC', { ...db.source!, data: { ...DATA, name: '山田太郎' } }, YEAR, 'dark')).toBeNull();
    const svg = yearCardSvgFor('ABC', {
      ...db.source!,
      data: { ...DATA, publications: [{ title: 'Paper', year: YEAR, authors: ['Ada Lovelace', '山田太郎'], citations: 1 }] },
    }, YEAR, 'dark');
    expect(svg).not.toContain('山田');
  });

  it('maps every weight to a shipped TTF', () => {
    expect(mapFontsForResvg(`<text font-family="'DM Sans', system-ui" font-weight="500"/><text font-weight="600"/>`))
      .toBe('<text font-family="DM Sans" font-weight="400"/><text font-weight="700"/>');
  });
});

describe('yir-image handler', () => {
  const get = (path: string) => handler(new Request(`https://scholarfolio.org${path}`));

  it('renders a PNG with year+data-versioned cache headers', async () => {
    const res = await get(`/og/yir/${YEAR}/ABC.png?theme=vivid&v=2026-12-14`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('netlify-cdn-cache-control')).toContain('durable');
    expect(res.headers.get('netlify-vary')).toBe('query=v|theme');
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(1, 4)].map((b) => String.fromCharCode(b)).join('')).toBe('PNG');
  }, 20000);

  it('falls back to the normal profile card when the profile is not cached', async () => {
    db.source = null;
    const res = await get(`/og/yir/${YEAR}/openalex%3AA1.png`);
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/og/openalex%3AA1.png');
  });

  it('falls back to the profile card when the lookup fails, and to the default for a bad year', async () => {
    db.down = true;
    expect((await get(`/og/yir/${YEAR}/ABC.png`)).headers.get('location')).toBe('/og/ABC.png');
    expect((await get('/og/yir/1999/ABC.png')).headers.get('location')).toBe('/og-default.png');
  });
});
