import { amsterdamDay, normalizePath, yirShareStats } from '../yirShares';
import type { AnalyticsRow } from '../acquisition';

function row(event: string, session: string, pathname: string, at: string, properties: Record<string, unknown> = {}): AnalyticsRow {
  return { event, session_id: session, pathname, properties, referrer: null, created_at: at };
}

describe('normalizePath', () => {
  it('treats encoded and decoded profile paths as the same', () => {
    expect(normalizePath('/scholar/openalex%3AA123')).toBe('/scholar/openalex:A123');
    expect(normalizePath('/jonas-heller/')).toBe('/jonas-heller');
    expect(normalizePath(null)).toBe('/');
  });
});

describe('amsterdamDay', () => {
  it('uses Amsterdam time, so a late-evening UTC event lands on the next day', () => {
    expect(amsterdamDay('2026-12-15T23:30:00Z')).toBe('2026-12-16');
    expect(amsterdamDay('2026-12-15T12:00:00Z')).toBe('2026-12-15');
  });
});

describe('yirShareStats', () => {
  const rows: AnalyticsRow[] = [
    // A opens and shares their own story twice (LinkedIn, then download)
    row('year_in_review_story_open', 'A', '/ada', '2026-12-15T10:00:00Z'),
    row('year_in_review_story_complete', 'A', '/ada', '2026-12-15T10:01:00Z'),
    row('year_in_review_share', 'A', '/ada', '2026-12-15T10:02:00Z', { channel: 'linkedin' }),
    row('year_in_review_share', 'A', '/ada', '2026-12-15T10:03:00Z', { channel: 'download' }),
    row('year_in_review_download', 'A', '/ada', '2026-12-15T10:03:00Z'),
    // B arrives through Ada's shared link, watches it, then opens and shares their own
    row('profile_view', 'B', '/ada', '2026-12-15T12:00:00Z', { entry: 'yir' }),
    row('year_in_review_story_open', 'B', '/ada', '2026-12-15T12:00:30Z'),
    row('year_in_review_story_open', 'B', '/scholar/openalex%3AA9', '2026-12-15T12:05:00Z'),
    row('year_in_review_share', 'B', '/scholar/openalex:A9', '2026-12-15T12:06:00Z', { channel: 'native' }),
    // C arrives through Ada's link and only watches
    row('profile_view', 'C', '/ada/', '2026-12-16T09:00:00Z', { entry: 'yir' }),
    row('year_in_review_story_open', 'C', '/ada', '2026-12-16T09:00:10Z'),
    // D views a profile by search: not a share arrival
    row('profile_view', 'D', '/bob', '2026-12-16T09:30:00Z', { entry: 'search' }),
  ];
  const stats = yirShareStats(rows);

  it('counts story and share sessions, and share clicks by channel', () => {
    expect(stats.storyOpens).toBe(3);
    expect(stats.storyCompletes).toBe(1);
    expect(stats.sharingSessions).toBe(2);
    expect(stats.shareClicks).toBe(3);
    expect(stats.byChannel).toEqual([['linkedin', 1], ['download', 1], ['native', 1]]);
    expect(stats.downloadSessions).toBe(1);
  });

  it('counts arrivals through shared links per profile', () => {
    expect(stats.arrivals).toBe(2);
    expect(stats.arrivalsByProfile).toEqual([{ path: '/ada', sessions: 2 }]);
  });

  it('tracks arrivals that go on to open and share a story of their own', () => {
    expect(stats.arrivalsMadeOwn).toBe(1);
    expect(stats.arrivalsSharedOwn).toBe(1);
  });

  it('breaks the loop down by day, newest first', () => {
    expect(stats.byDay).toEqual([
      { day: '2026-12-16', opens: 1, sharers: 0, arrivals: 1 },
      { day: '2026-12-15', opens: 2, sharers: 2, arrivals: 1 },
    ]);
  });
});
