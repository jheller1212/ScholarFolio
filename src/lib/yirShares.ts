import type { AnalyticsRow } from './acquisition';

/**
 * Year-in-review sharing loop, from analytics_events:
 * people open their story, share it, others arrive through that shared link
 * (profile_view with entry "yir"), and some of those go on to open and share
 * a story of their own. That last step is what makes a campaign spread.
 */

export const YIR_EVENTS = [
  'year_in_review_story_open',
  'year_in_review_story_complete',
  'year_in_review_share',
  'year_in_review_download',
  'year_in_review_video',
] as const;

export interface ShareArrival {
  /** Profile path the shared link pointed to. */
  path: string;
  sessions: number;
}

export interface YirShareStats {
  storyOpens: number;
  storyCompletes: number;
  sharingSessions: number;
  shareClicks: number;
  byChannel: Array<[string, number]>;
  downloadSessions: number;
  /** Sessions that landed on a profile through a shared year-in-review link. */
  arrivals: number;
  arrivalsByProfile: ShareArrival[];
  /** Of those arrivals: opened a story for a different profile (their own, usually). */
  arrivalsMadeOwn: number;
  /** Of those arrivals: shared a story for a different profile. */
  arrivalsSharedOwn: number;
  byDay: Array<{ day: string; opens: number; sharers: number; arrivals: number }>;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

/** Same profile whether the path is URL-encoded or not, with or without a trailing slash. */
export function normalizePath(path: string | null): string {
  if (!path) return '/';
  let p = path;
  try {
    p = decodeURIComponent(path);
  } catch {
    // keep the raw path
  }
  return p.length > 1 ? p.replace(/\/$/, '') : p;
}

/** Calendar day in Amsterdam time, YYYY-MM-DD. */
export function amsterdamDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/Amsterdam' });
}

function isShareArrival(row: AnalyticsRow): boolean {
  return row.event === 'profile_view' && str(row.properties?.entry) === 'yir';
}

export function yirShareStats(rows: AnalyticsRow[]): YirShareStats {
  const sessionsFor = (event: string) => new Set(rows.filter(r => r.event === event && r.session_id).map(r => r.session_id as string));

  const shares = rows.filter(r => r.event === 'year_in_review_share');
  const channels = new Map<string, number>();
  for (const r of shares) {
    const c = str(r.properties?.channel) ?? 'unknown';
    channels.set(c, (channels.get(c) ?? 0) + 1);
  }

  // First shared-link arrival per session decides which profile brought it in.
  const arrivalBySession = new Map<string, AnalyticsRow>();
  for (const r of rows) {
    if (!r.session_id || !isShareArrival(r)) continue;
    const prev = arrivalBySession.get(r.session_id);
    if (!prev || r.created_at < prev.created_at) arrivalBySession.set(r.session_id, r);
  }

  const rowsBySession = new Map<string, AnalyticsRow[]>();
  for (const r of rows) {
    if (!r.session_id || !arrivalBySession.has(r.session_id)) continue;
    const list = rowsBySession.get(r.session_id) ?? [];
    list.push(r);
    rowsBySession.set(r.session_id, list);
  }

  const byProfile = new Map<string, number>();
  let madeOwn = 0;
  let sharedOwn = 0;
  for (const [session, arrival] of arrivalBySession) {
    const arrivedAt = normalizePath(arrival.pathname);
    byProfile.set(arrivedAt, (byProfile.get(arrivedAt) ?? 0) + 1);
    const later = (rowsBySession.get(session) ?? []).filter(r => r.created_at >= arrival.created_at && normalizePath(r.pathname) !== arrivedAt);
    if (later.some(r => r.event === 'year_in_review_story_open')) madeOwn++;
    if (later.some(r => r.event === 'year_in_review_share')) sharedOwn++;
  }

  const days = new Map<string, { opens: Set<string>; sharers: Set<string>; arrivals: Set<string> }>();
  const dayOf = (iso: string) => {
    const d = amsterdamDay(iso);
    let entry = days.get(d);
    if (!entry) {
      entry = { opens: new Set(), sharers: new Set(), arrivals: new Set() };
      days.set(d, entry);
    }
    return entry;
  };
  for (const r of rows) {
    if (!r.session_id) continue;
    if (r.event === 'year_in_review_story_open') dayOf(r.created_at).opens.add(r.session_id);
    if (r.event === 'year_in_review_share') dayOf(r.created_at).sharers.add(r.session_id);
  }
  for (const [session, arrival] of arrivalBySession) dayOf(arrival.created_at).arrivals.add(session);

  return {
    storyOpens: sessionsFor('year_in_review_story_open').size,
    storyCompletes: sessionsFor('year_in_review_story_complete').size,
    sharingSessions: sessionsFor('year_in_review_share').size,
    shareClicks: shares.length,
    byChannel: [...channels.entries()].sort((a, b) => b[1] - a[1]),
    downloadSessions: sessionsFor('year_in_review_download').size,
    arrivals: arrivalBySession.size,
    arrivalsByProfile: [...byProfile.entries()]
      .map(([path, sessions]) => ({ path, sessions }))
      .sort((a, b) => b.sessions - a.sessions),
    arrivalsMadeOwn: madeOwn,
    arrivalsSharedOwn: sharedOwn,
    byDay: [...days.entries()]
      .map(([day, d]) => ({ day, opens: d.opens.size, sharers: d.sharers.size, arrivals: d.arrivals.size }))
      .sort((a, b) => (a.day < b.day ? 1 : -1)),
  };
}
