import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  aggregateBiggestFans,
  aggregateTopTopics,
  collectReferencedIds,
  computeReferenceAge,
  fetchYearExtras,
  sampleEvenly,
  shortAuthorId,
  type OaRefWork,
  type OaYearWork,
} from '../openalexExtras';

const W = (n: number) => `https://openalex.org/W${n}`;
const A = (n: number) => `https://openalex.org/A${n}`;
const au = (n: number, name: string) => ({ author: { id: A(n), display_name: name } });

const SELF = 'A1';

const yearWorks: OaYearWork[] = [
  {
    id: W(100), title: 'Paper one', publication_year: 2026, type: 'article',
    referenced_works: [W(1), W(2), W(3)],
    primary_topic: { id: 'T1', display_name: 'Memory Processes' },
  },
  {
    id: W(101), title: 'Paper two', publication_year: 2026, type: 'preprint',
    referenced_works: [W(2), W(4)],
    primary_topic: { id: 'T1', display_name: 'Memory Processes' },
  },
  {
    id: W(102), title: 'Paper three', publication_year: 2026, type: 'article',
    referenced_works: [],
    primary_topic: { id: 'T2', display_name: 'Decision Making' },
  },
  {
    id: W(103), title: 'Erratum', publication_year: 2026, type: 'erratum',
    referenced_works: [W(5)],
    primary_topic: { id: 'T3', display_name: 'Should Not Count' },
  },
];

const refs: OaRefWork[] = [
  { id: W(1), title: 'Old classic', publication_year: 1966 },
  { id: W(2), title: 'Recent', publication_year: 2024 },
  { id: W(3), title: 'Mid', publication_year: 2016 },
  { id: W(4), title: 'Future version', publication_year: 2027 },
];

describe('aggregateTopTopics', () => {
  it('counts primary topics, skips non-publications, orders by count', () => {
    expect(aggregateTopTopics(yearWorks)).toEqual([
      { name: 'Memory Processes', works: 2 },
      { name: 'Decision Making', works: 1 },
    ]);
  });
  it('is empty without works', () => {
    expect(aggregateTopTopics([])).toEqual([]);
  });
});

describe('reference age', () => {
  it('collects distinct referenced ids from real publications only', () => {
    expect(collectReferencedIds(yearWorks)).toEqual(['W1', 'W2', 'W3', 'W4']);
  });

  it('computes median, mean and the oldest reference per citing pair', () => {
    // Pairs: 2026-1966=60, 2026-2024=2, 2026-2016=10, 2026-2024=2, 2026-2027 -> 0
    const r = computeReferenceAge(yearWorks, refs, 2026);
    expect(r).toEqual({ median: 2, mean: 14.8, oldest: { title: 'Old classic', year: 1966 }, sampled: 5 });
  });

  it('returns null when no reference year is known', () => {
    expect(computeReferenceAge(yearWorks, [], 2026)).toBeNull();
  });

  it('samples evenly and deterministically', () => {
    const items = Array.from({ length: 10 }, (_, i) => i);
    expect(sampleEvenly(items, 5)).toEqual([0, 2, 4, 6, 8]);
    expect(sampleEvenly(items, 20)).toEqual(items);
  });
});

describe('aggregateBiggestFans', () => {
  const cited: OaYearWork[] = [
    { id: W(10), authorships: [au(1, 'Self'), au(2, 'Coauthor Carol')] },
    { id: W(11), authorships: [au(1, 'Self')] },
  ];
  const citing: OaYearWork[] = [
    { id: W(200), title: 'Fan paper A', referenced_works: [W(10)], authorships: [au(3, 'Fan Fiona'), au(2, 'Coauthor Carol')] },
    { id: W(201), title: 'Fan paper B', referenced_works: [W(11)], authorships: [au(3, 'Fan Fiona'), au(4, 'Ben')] },
    // Carol cites a paper she did not co-author: counts.
    { id: W(202), title: 'Carol solo', referenced_works: [W(11)], authorships: [au(2, 'Coauthor Carol')] },
    // Self-citation: skipped entirely.
    { id: W(203), title: 'Own follow-up', referenced_works: [W(10)], authorships: [au(1, 'Self'), au(4, 'Ben')] },
    // Duplicate record of a citing work is not counted twice.
    { id: W(201), title: 'Fan paper B', referenced_works: [W(11)], authorships: [au(3, 'Fan Fiona')] },
    { id: W(204), title: 'Anonymous', referenced_works: [W(10)], authorships: [{ author: { id: null, display_name: 'Nobody' } }] },
  ];

  it('counts citing works per author, excluding self and co-author self-citations', () => {
    expect(aggregateBiggestFans(citing, cited, [SELF])).toEqual([
      { name: 'Fan Fiona', citations: 2, exampleTitle: 'Fan paper A' },
      { name: 'Ben', citations: 1, exampleTitle: 'Fan paper B' },
      { name: 'Coauthor Carol', citations: 1, exampleTitle: 'Carol solo' },
    ]);
  });

  it('without referenced_works, excludes co-authors of any cited work', () => {
    const lean = citing.map(({ referenced_works: _r, ...w }) => w);
    expect(aggregateBiggestFans(lean, cited, [SELF])).toEqual([
      { name: 'Fan Fiona', citations: 2, exampleTitle: 'Fan paper A' },
      { name: 'Ben', citations: 1, exampleTitle: 'Fan paper B' },
    ]);
  });

  it('treats every split record id as the researcher', () => {
    const fans = aggregateBiggestFans(citing, cited, ['A1', 'openalex:A3']);
    expect(fans.map(f => f.name)).not.toContain('Fan Fiona');
  });
});

describe('shortAuthorId', () => {
  it('normalises the accepted id forms', () => {
    expect(shortAuthorId('openalex:A123')).toBe('A123');
    expect(shortAuthorId('https://openalex.org/A123')).toBe('A123');
    expect(shortAuthorId('W123')).toBeNull();
    expect(shortAuthorId('A1; drop')).toBeNull();
  });
});

describe('fetchYearExtras', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  /** Stubs the Supabase OpenAlex proxy: routes on the forwarded oaPath. */
  function stubProxy(route: (oaPath: string) => unknown, calls: string[] = []) {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const { oaPath } = JSON.parse(String(init?.body)) as { oaPath: string };
      calls.push(decodeURIComponent(oaPath));
      const body = route(decodeURIComponent(oaPath));
      if (body === undefined) return new Response('{}', { status: 500 });
      return new Response(JSON.stringify(body), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('assembles all three extras from at most 6 requests', async () => {
    const calls: string[] = [];
    stubProxy(p => {
      if (p.includes('publication_year:2026') && p.includes('author.id:')) return { meta: { count: 4 }, results: yearWorks };
      if (p.includes('sort=cited_by_count:desc')) {
        return { results: [{ id: W(10), authorships: [au(1, 'Self'), au(2, 'Carol')] }] };
      }
      if (p.includes('openalex_id:')) return { results: refs };
      if (p.includes('cites:W10')) {
        return { meta: { count: 1 }, results: [{ id: W(300), title: 'A fan', referenced_works: [W(10)], authorships: [au(9, 'Fan')] }] };
      }
      return undefined;
    }, calls);

    const r = await fetchYearExtras('openalex:A1', 2026);
    expect(calls.length).toBeLessThanOrEqual(6);
    expect(r.topTopics[0]).toEqual({ name: 'Memory Processes', works: 2 });
    expect(r.referenceAge?.median).toBe(2);
    expect(r.biggestFans).toEqual([{ name: 'Fan', citations: 1, exampleTitle: 'A fan' }]);
    expect(calls.every(c => c.includes('select='))).toBe(true);
  });

  it('degrades each field independently when requests fail', async () => {
    stubProxy(p => (p.includes('publication_year:2026') && p.includes('author.id:')
      ? { results: yearWorks }
      : undefined));
    const r = await fetchYearExtras('A1', 2026);
    expect(r.topTopics.length).toBe(2);
    expect(r.referenceAge).toBeNull();
    expect(r.biggestFans).toEqual([]);
  });

  it('never throws, even when fetch rejects', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    await expect(fetchYearExtras('A1', 2026)).resolves.toEqual({ biggestFans: [], referenceAge: null, topTopics: [] });
  });

  it('rejects malformed ids without any request', async () => {
    const fetchMock = stubProxy(() => ({ results: [] }));
    await expect(fetchYearExtras('A1&filter=x', 2026)).resolves.toEqual({ biggestFans: [], referenceAge: null, topTopics: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns empty results promptly when the caller aborts', async () => {
    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => new Promise((_, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    })));
    const controller = new AbortController();
    const p = fetchYearExtras('A1', 2026, { signal: controller.signal });
    controller.abort();
    await expect(p).resolves.toEqual({ biggestFans: [], referenceAge: null, topTopics: [] });
  });
});
