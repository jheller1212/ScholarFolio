import { beforeEach, describe, expect, it, vi } from 'vitest';

const oaFetchJson = vi.hoisted(() => vi.fn());
vi.mock('../author-lookup', () => ({
  oaFetchJson, findOpenAlexAuthor: vi.fn(), OA_API_URL: 'https://api.openalex.org', OA_EMAIL: 'x@y.z',
}));

import { fetchInstitutionGeo } from '../coauthor-geo';

const url = (n: number) => `https://openalex.org/I${n}`;

describe('fetchInstitutionGeo', () => {
  beforeEach(() => oaFetchJson.mockReset());

  it('asks once for all institutions, whatever their order', async () => {
    oaFetchJson.mockResolvedValue({ results: [
      { id: url(2), geo: { latitude: 0, longitude: 5 } },
      { id: url(1), geo: { latitude: 50.8, longitude: 5.7 } },
      { id: url(3), geo: {} },
    ] });
    const geo = await fetchInstitutionGeo([url(2), url(1), url(3), url(2)]);
    await fetchInstitutionGeo([url(3), url(1), url(2)]);
    expect(geo).toEqual(new Map([[url(1), { lat: 50.8, lng: 5.7 }], [url(2), { lat: 0, lng: 5 }]]));
    expect(oaFetchJson).toHaveBeenCalledTimes(2);
    expect(oaFetchJson.mock.calls[0][0]).toContain('ids.openalex:I1|I2|I3&');
    expect(oaFetchJson.mock.calls[1][0]).toBe(oaFetchJson.mock.calls[0][0]);
  });

  it('falls back to single lookups when the list request fails', async () => {
    oaFetchJson.mockResolvedValueOnce(null).mockResolvedValue({ geo: { latitude: 1, longitude: 2 } });
    expect(await fetchInstitutionGeo([url(1), url(2)])).toEqual(new Map([[url(1), { lat: 1, lng: 2 }], [url(2), { lat: 1, lng: 2 }]]));
    expect(oaFetchJson).toHaveBeenCalledTimes(3);
  });

  it('requests nothing without institutions', async () => {
    expect((await fetchInstitutionGeo([])).size).toBe(0);
    expect(oaFetchJson).not.toHaveBeenCalled();
  });
});
