import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { clearYearExtrasCache, useYearExtras } from '../useYearExtras';
import type { Author, Publication } from '../../../types/scholar';
import type { YearExtras } from '../openalexExtras';

const fetchYearExtras = vi.hoisted(() => vi.fn());
vi.mock('../openalexExtras', async importOriginal => ({
  ...(await importOriginal<typeof import('../openalexExtras')>()),
  fetchYearExtras,
}));

const EXTRAS: YearExtras = { biggestFans: [{ name: 'Grace Hopper', citations: 4 }], referenceAge: null, topTopics: [{ name: 'T', works: 1 }] };
const EMPTY: YearExtras = { biggestFans: [], referenceAge: null, topTopics: [] };

const pubs = (n: number): Publication[] =>
  Array.from({ length: n }, (_, i) => ({ title: `P${i}`, authors: ['A'], venue: 'V', year: 2020, citations: 0, url: '' }));
type A = Pick<Author, 'publications' | 'openAccess'>;
const scholar = (matched?: number): A => ({
  publications: pubs(10),
  openAccess: matched === undefined ? undefined : { total: 0, oa: 0, gold: 0, green: 0, hybrid: 0, bronze: 0, closed: 0, oaPercent: 0, openAlexAuthorId: 'A42', matchedWorks: matched },
});

describe('useYearExtras', () => {
  beforeEach(() => {
    clearYearExtrasCache();
    fetchYearExtras.mockReset();
  });

  it('waits for a confident match: nothing is fetched without one', () => {
    const { result, rerender } = renderHook(({ a, id }: { a: A | null; id: string }) => useYearExtras(a, id, 2026), { initialProps: { a: null as A | null, id: 'abcDEF' } });
    expect(result.current).toBeNull();
    rerender({ a: scholar(), id: 'abcDEF' }); // open-access stats not in yet
    rerender({ a: scholar(2), id: 'abcDEF' }); // namesake risk: too few matches
    expect(result.current).toBeNull();
    expect(fetchYearExtras).not.toHaveBeenCalled();
  });

  it('fetches once the open-access match arrives, then serves later mounts from memory', async () => {
    fetchYearExtras.mockResolvedValue(EXTRAS);
    const { result, rerender } = renderHook(({ a }: { a: A }) => useYearExtras(a, 'abcDEF', 2026), { initialProps: { a: scholar() } });
    expect(result.current).toBeNull();
    rerender({ a: scholar(8) });
    await waitFor(() => expect(result.current).toEqual(EXTRAS));
    expect(fetchYearExtras).toHaveBeenCalledTimes(1);
    expect(fetchYearExtras.mock.calls[0][0]).toBe('A42');
    expect(fetchYearExtras.mock.calls[0][1]).toBe(2026);
    expect(fetchYearExtras.mock.calls[0][2].signal).toBeInstanceOf(AbortSignal);
    // Unrelated profile updates (a new object, same match) do not refetch.
    rerender({ a: scholar(8) });
    // Reopening: a fresh mount gets the cached value at once.
    const again = renderHook(() => useYearExtras(scholar(8), 'abcDEF', 2026));
    expect(again.result.current).toEqual(EXTRAS);
    expect(fetchYearExtras).toHaveBeenCalledTimes(1);
  });

  it('uses an OpenAlex-sourced profile id directly', async () => {
    fetchYearExtras.mockResolvedValue(EXTRAS);
    const { result } = renderHook(() => useYearExtras({ publications: [] }, 'openalex:A7', 2025));
    await waitFor(() => expect(result.current).toEqual(EXTRAS));
    expect(fetchYearExtras.mock.calls[0].slice(0, 2)).toEqual(['A7', 2025]);
  });

  it('aborts on unmount and ignores a late answer', async () => {
    let resolve: (x: YearExtras) => void = () => {};
    fetchYearExtras.mockImplementation(() => new Promise<YearExtras>(r => { resolve = r; }));
    const { result, unmount } = renderHook(() => useYearExtras(scholar(8), 'abcDEF', 2026));
    const signal: AbortSignal = fetchYearExtras.mock.calls[0][2].signal;
    unmount();
    expect(signal.aborted).toBe(true);
    resolve(EXTRAS);
    await Promise.resolve();
    expect(result.current).toBeNull();
    // Nothing was cached from the aborted run.
    fetchYearExtras.mockResolvedValue(EMPTY);
    renderHook(() => useYearExtras(scholar(8), 'abcDEF', 2026));
    expect(fetchYearExtras).toHaveBeenCalledTimes(2);
  });

  it('aborts and refetches when the profile changes', async () => {
    fetchYearExtras.mockImplementation(() => new Promise<YearExtras>(() => {}));
    const { rerender } = renderHook(({ id }: { id: string }) => useYearExtras({ publications: [] }, id, 2026), { initialProps: { id: 'openalex:A1' } });
    const first: AbortSignal = fetchYearExtras.mock.calls[0][2].signal;
    rerender({ id: 'openalex:A2' });
    expect(first.aborted).toBe(true);
    expect(fetchYearExtras.mock.calls[1][0]).toBe('A2');
  });

  it('does not cache an empty answer (often a timeout), so a later load can retry', async () => {
    fetchYearExtras.mockResolvedValue(EMPTY);
    const { result } = renderHook(() => useYearExtras(scholar(8), 'abcDEF', 2026));
    await waitFor(() => expect(result.current).toEqual(EMPTY));
    renderHook(() => useYearExtras(scholar(8), 'abcDEF', 2026));
    expect(fetchYearExtras).toHaveBeenCalledTimes(2);
  });

  it('survives a rejected fetch', async () => {
    fetchYearExtras.mockRejectedValue(new Error('boom'));
    const { result } = renderHook(() => useYearExtras(scholar(8), 'abcDEF', 2026));
    await Promise.resolve();
    await Promise.resolve();
    expect(result.current).toBeNull();
  });
});
