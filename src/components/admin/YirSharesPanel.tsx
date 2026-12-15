import { useEffect, useMemo, useState } from 'react';
import { Loader2, Share2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { YIR_EVENTS, yirShareStats } from '../../lib/yirShares';
import type { AnalyticsRow } from '../../lib/acquisition';

type WindowDays = 1 | 7 | 30;
const WINDOWS: WindowDays[] = [1, 7, 30];
const BATCH = 1000;
const FIELDS = 'event,pathname,properties,referrer,session_id,created_at';

async function fetchRows(since: string): Promise<AnalyticsRow[]> {
  const rows: AnalyticsRow[] = [];
  const pages = [
    (from: number) => supabase.from('analytics_events').select(FIELDS)
      .in('event', [...YIR_EVENTS]).gte('created_at', since)
      .order('created_at', { ascending: false }).range(from, from + BATCH - 1),
    // Only arrivals through a shared year-in-review link, not every profile view.
    (from: number) => supabase.from('analytics_events').select(FIELDS)
      .eq('event', 'profile_view').eq('properties->>entry', 'yir').gte('created_at', since)
      .order('created_at', { ascending: false }).range(from, from + BATCH - 1),
  ];
  for (const page of pages) {
    for (let from = 0; ; from += BATCH) {
      const { data, error } = await page(from);
      if (error) throw error;
      rows.push(...((data ?? []) as AnalyticsRow[]));
      if (!data || data.length < BATCH) break;
    }
  }
  return rows;
}

/**
 * The year-in-review sharing loop: stories opened, shared, visits that came
 * in through a shared link, and how many of those made and shared their own.
 */
export function YirSharesPanel() {
  const [rows, setRows] = useState<AnalyticsRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState<WindowDays>(7);

  useEffect(() => {
    const since = new Date(Date.now() - 30 * 86400e3).toISOString();
    fetchRows(since)
      .then(setRows)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Failed to load analytics'));
  }, []);

  const stats = useMemo(() => {
    if (!rows) return null;
    const since = new Date(Date.now() - days * 86400e3).toISOString();
    return yirShareStats(rows.filter(r => r.created_at >= since));
  }, [rows, days]);

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-card p-6">
      <div className="flex items-center gap-2 mb-5">
        <Share2 className="h-4 w-4 text-[#2d7d7d]" />
        <h3 className="text-sm font-semibold text-gray-900">Year in review: sharing</h3>
        <div className="ml-auto flex gap-1">
          {WINDOWS.map(w => (
            <button
              key={w}
              onClick={() => setDays(w)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium ${days === w ? 'bg-[#2d7d7d] text-white' : 'text-gray-500 hover:bg-gray-100'}`}
            >
              {w === 1 ? '24h' : `${w}d`}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!error && !stats && (
        <div className="flex items-center gap-2 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</div>
      )}

      {stats && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
            <Stat label="Stories opened" value={stats.storyOpens} />
            <Stat label="Watched to the end" value={stats.storyCompletes} />
            <Stat label="Sessions that shared" value={stats.sharingSessions} />
            <Stat label="Card downloads" value={stats.downloadSessions} />
            <Stat label="Arrived via a shared link" value={stats.arrivals} highlight />
            <Stat label="…then opened their own" value={stats.arrivalsMadeOwn} highlight />
            <Stat label="…then shared their own" value={stats.arrivalsSharedOwn} highlight />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-6">
            <div>
              <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Share clicks by channel</h4>
              {stats.byChannel.length === 0 ? <p className="text-xs text-gray-400 italic">No shares yet</p> : (
                <div className="space-y-1.5 text-sm">
                  {stats.byChannel.map(([channel, n]) => (
                    <div key={channel} className="flex justify-between gap-3">
                      <span className="text-gray-600">{channel}</span>
                      <span className="font-medium text-gray-900 tabular-nums">{n}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Shared links that brought visits</h4>
              {stats.arrivalsByProfile.length === 0 ? <p className="text-xs text-gray-400 italic">None yet</p> : (
                <div className="space-y-1.5 text-sm">
                  {stats.arrivalsByProfile.slice(0, 10).map(a => (
                    <div key={a.path} className="flex justify-between gap-3">
                      <a href={a.path} target="_blank" rel="noreferrer" className="text-[#2d7d7d] hover:underline truncate" title={a.path}>{a.path}</a>
                      <span className="font-medium text-gray-900 tabular-nums">{a.sessions}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">By day (sessions)</h4>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-gray-500 border-b border-gray-100">
                    <th className="pb-1.5 font-medium">Day</th>
                    <th className="pb-1.5 font-medium text-right">Opened</th>
                    <th className="pb-1.5 font-medium text-right">Shared</th>
                    <th className="pb-1.5 font-medium text-right">Arrived</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.byDay.map(d => (
                    <tr key={d.day} className="border-b border-gray-50">
                      <td className="py-1 text-gray-700">{d.day}</td>
                      <td className="py-1 text-right tabular-nums">{d.opens}</td>
                      <td className="py-1 text-right tabular-nums">{d.sharers}</td>
                      <td className="py-1 text-right tabular-nums">{d.arrivals}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="text-[11px] text-gray-400 mt-4">
            A share click means the share menu was used, not that a post went out. Downloaded cards and native shares without a link cannot be traced to visits. Your own test sessions count too.
          </p>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className={`rounded-xl p-3 ${highlight ? 'bg-[#2d7d7d]/5' : 'bg-gray-50'}`}>
      <div className="text-xl font-semibold text-gray-900 tabular-nums">{value}</div>
      <div className="text-[11px] text-gray-500 leading-tight mt-0.5">{label}</div>
    </div>
  );
}
