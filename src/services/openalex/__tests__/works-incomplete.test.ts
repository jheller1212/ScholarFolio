import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../author-lookup', () => ({
  oaFetchJson: vi.fn(),
  findOpenAlexAuthor: vi.fn(),
  OA_API_URL: 'https://api.openalex.org',
  OA_EMAIL: 'test@example.com',
}));
vi.mock('../../../lib/errorLogger', () => ({ logCaughtError: vi.fn() }));

import { oaFetchJson, findOpenAlexAuthor } from '../author-lookup';
import { fetchAuthorEnrichmentWorks } from '../works';
import { fetchFieldNormalizedMetrics } from '../field-metrics';
import { openAlexService } from '../index';

const fetchMock = vi.mocked(oaFetchJson);
const authorMock = vi.mocked(findOpenAlexAuthor);

const work = (i: number) => ({
  title: `Work ${i}`,
  cited_by_count: i,
  fwci: 1 + (i % 3),
  citation_normalized_percentile: { value: 50, is_in_top_10_percent: i % 10 === 0 },
  open_access: { oa_status: i % 2 ? 'gold' : 'closed' },
  primary_location: { source: { id: 'https://openalex.org/S1', display_name: 'J' } },
});
const page = (n: number, count: number) => ({ meta: { count }, results: Array.from({ length: n }, (_, i) => work(i)) });

// "per_page=200" contains "page=2", so match the page parameter on its own.
const isPage2 = (url: string) => /[&?]page=2(&|$)/.test(url);

/** Page 1 full, page 2 fails → the list has a hole. */
function failSecondPage() {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes('/works?')) return isPage2(url) ? null : page(200, 400);
    return { results: [{ id: 'https://openalex.org/S1', summary_stats: { '2yr_mean_citedness': 3 } }] };
  });
}

describe('fetchAuthorEnrichmentWorks', () => {
  beforeEach(() => { fetchMock.mockReset(); authorMock.mockReset(); });

  it('flags a works list with a failed page as incomplete and does not cache it', async () => {
    failSecondPage();
    const result = await fetchAuthorEnrichmentWorks('A1');
    expect(result.incomplete).toBe(true);
    expect(result.works).toHaveLength(200);
    // Not cached: a second call fetches again.
    const calls = fetchMock.mock.calls.length;
    await fetchAuthorEnrichmentWorks('A1');
    expect(fetchMock.mock.calls.length).toBeGreaterThan(calls);
  });

  it('is complete when every page arrives', async () => {
    fetchMock.mockImplementation(async (url: string) => isPage2(url) ? page(50, 250) : page(200, 250));
    const result = await fetchAuthorEnrichmentWorks('A2');
    expect(result).toMatchObject({ incomplete: false });
    expect(result.works).toHaveLength(250);
  });
});

describe('consumers of an incomplete works list', () => {
  beforeEach(() => { fetchMock.mockReset(); authorMock.mockReset(); });

  it('field-normalized metrics are withheld rather than computed on holes', async () => {
    authorMock.mockResolvedValue({ id: 'https://openalex.org/A3', display_name: 'A' } as never);
    failSecondPage();
    expect(await fetchFieldNormalizedMetrics('A', 'Uni')).toBeNull();
  });

  it('open-access stats are withheld rather than computed on holes', async () => {
    authorMock.mockResolvedValue({ id: 'https://openalex.org/A4', display_name: 'A' } as never);
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('group_by')) return { group_by: [{ key: 'gold', count: 100 }, { key: 'closed', count: 300 }] };
      if (url.includes('/works?')) return isPage2(url) ? null : page(200, 400);
      return null;
    });
    expect(await openAlexService.fetchOpenAccessStats('A', 'Uni')).toBeNull();
  });
});
