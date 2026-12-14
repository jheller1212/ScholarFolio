import { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, BookOpen, Calendar, Award, Star, TrendingUp, Unlock, Lock, ChevronDown } from 'lucide-react';
import type { Publication, JournalRanking, OpenAccessStats, OaStatus, S2PublicationData } from '../types/scholar';

const OA_COLORS: Record<OaStatus, { bg: string; text: string; label: string; tooltip: string }> = {
  gold: { bg: 'bg-amber-100 dark:bg-amber-900/40', text: 'text-amber-800 dark:text-amber-300', label: 'Gold OA', tooltip: 'Published in an open access journal' },
  green: { bg: 'bg-emerald-100 dark:bg-emerald-900/40', text: 'text-emerald-800 dark:text-emerald-300', label: 'Green OA', tooltip: 'Available via a repository (e.g. institutional or preprint)' },
  hybrid: { bg: 'bg-sky-100 dark:bg-sky-900/40', text: 'text-sky-800 dark:text-sky-300', label: 'Hybrid OA', tooltip: 'Open access in a subscription journal' },
  bronze: { bg: 'bg-orange-100 dark:bg-orange-900/40', text: 'text-orange-800 dark:text-orange-300', label: 'Bronze OA', tooltip: 'Free to read on publisher site, but no open license' },
  closed: { bg: 'bg-gray-100 dark:bg-slate-700', text: 'text-gray-500 dark:text-gray-400', label: 'Closed', tooltip: 'Not freely available' },
};

/** Rows rendered at first; the rest arrive in pages so 1000+ publications stay responsive. */
const PAGE_SIZE = 50;

/**
 * Lookup key for per-publication enrichment (OA status, Semantic Scholar).
 * Unicode-aware: keeps letters and digits in any script, so a Chinese,
 * Japanese or Cyrillic title keeps a distinct key instead of collapsing to "".
 */
// eslint-disable-next-line react-refresh/only-export-components -- key helper lives with the list that consumes it
export function publicationKey(title: string): string {
  return (title || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** The ASCII-only key the OpenAlex service still uses; empty for non-Latin titles. */
function asciiKey(title: string): string {
  return (title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function OaBadge({ status, oaUrl }: { status: OaStatus; oaUrl?: string }) {
  const style = OA_COLORS[status];
  const badge = (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium ${style.bg} ${style.text} cursor-help`}
      title={style.tooltip}
    >
      {status === 'closed' ? <Lock className="h-3 w-3 mr-0.5" aria-hidden="true" /> : <Unlock className="h-3 w-3 mr-0.5" aria-hidden="true" />}
      {style.label}
    </span>
  );
  if (oaUrl && status !== 'closed') {
    return (
      <a href={oaUrl} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>
        {badge}
      </a>
    );
  }
  return badge;
}

interface PublicationsListProps {
  publications: Publication[];
  openAccess?: OpenAccessStats;
  s2Data?: Record<string, S2PublicationData>;
}

type SortField = 'year' | 'citations' | 'title';

const SORT_OPTIONS: Array<{ field: SortField; label: string }> = [
  { field: 'citations', label: 'Citations' },
  { field: 'year', label: 'Year' },
  { field: 'title', label: 'Title' },
];

/** One-line explanations of each journal list, shown on hover and read by screen readers. */
const RANKING_HELP = {
  ft50: 'FT50: one of the 50 journals the Financial Times uses to rank business schools',
  abs: (grade: string) => `ABS ${grade}: Chartered ABS Academic Journal Guide grade (4* highest, 1 lowest)`,
  sjr: (quartile: string) => `SJR ${quartile}: Scimago Journal Rank quartile in its subject area (Q1 = top 25%)`,
  abdc: (grade: string) => `ABDC ${grade}: Australian Business Deans Council journal quality list (A* highest, C lowest)`,
  jif: (year?: number) => `Journal Impact Factor${year ? ` (JCR ${year})` : ''}: average citations per paper the journal received over two years${year ? '' : '; edition year not recorded'}`,
};

function formatJif(jcr: string): string {
  const n = Number(jcr);
  return Number.isFinite(n) ? n.toFixed(1) : jcr;
}

function JournalRankingBadge({ ranking }: { ranking: JournalRanking }) {
  // The JCR edition year the impact factor was taken from; shown so "JIF 5.0
  // (2021)" is never mistaken for a current figure.
  const jcrYear = ranking.jcrYear;
  return (
    <div className="flex flex-wrap gap-1.5">
      {ranking.ft50 && (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 cursor-help" title={RANKING_HELP.ft50} aria-label={RANKING_HELP.ft50}>
          <Award className="h-3 w-3 mr-0.5" aria-hidden="true" />
          FT50
        </span>
      )}
      {ranking.abs && (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 text-[#2d7d7d] dark:text-[#5bbdbd] cursor-help" title={RANKING_HELP.abs(ranking.abs)} aria-label={RANKING_HELP.abs(ranking.abs)}>
          <Star className="h-3 w-3 mr-0.5" aria-hidden="true" />
          ABS {ranking.abs}
        </span>
      )}
      {ranking.sjr && (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-teal-100 dark:bg-teal-900/40 text-teal-800 dark:text-teal-300 cursor-help" title={RANKING_HELP.sjr(ranking.sjr)} aria-label={RANKING_HELP.sjr(ranking.sjr)}>
          <TrendingUp className="h-3 w-3 mr-0.5" aria-hidden="true" />
          SJR {ranking.sjr}
        </span>
      )}
      {ranking.abdc && (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-purple-100 dark:bg-purple-900/40 text-purple-800 dark:text-purple-300 cursor-help" title={RANKING_HELP.abdc(ranking.abdc)} aria-label={RANKING_HELP.abdc(ranking.abdc)}>
          <Star className="h-3 w-3 mr-0.5" aria-hidden="true" />
          ABDC {ranking.abdc}
        </span>
      )}
      {ranking.jcr && (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-100 dark:bg-indigo-900/40 text-indigo-800 dark:text-indigo-300 cursor-help" title={RANKING_HELP.jif(jcrYear)} aria-label={RANKING_HELP.jif(jcrYear)}>
          <TrendingUp className="h-3 w-3 mr-0.5" aria-hidden="true" />
          JIF {formatJif(ranking.jcr)}{jcrYear ? ` (${jcrYear})` : ''}
        </span>
      )}
    </div>
  );
}

export function PublicationsList({ publications, openAccess, s2Data }: PublicationsListProps) {
  const [sortField, setSortField] = useState<SortField>('citations');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Sorting 1000+ rows on every render (each hover, each enrichment update)
  // made long profiles sluggish; sort once per field/list change.
  const sortedPublications = useMemo(() => {
    const sorted = [...publications];
    switch (sortField) {
      case 'year':
        sorted.sort((a, b) => b.year - a.year);
        break;
      case 'citations':
        sorted.sort((a, b) => b.citations - a.citations);
        break;
      case 'title':
        sorted.sort((a, b) => a.title.localeCompare(b.title));
        break;
    }
    return sorted;
  }, [publications, sortField]);

  // A new profile or sort order starts from the first page again.
  useEffect(() => { setVisibleCount(PAGE_SIZE); }, [publications, sortField]);

  if (!publications.length) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-lg p-6 text-center">
        <BookOpen className="h-8 w-8 text-gray-400 dark:text-gray-500 mx-auto mb-2" aria-hidden="true" />
        <p className="text-gray-600 dark:text-gray-400">No publications found</p>
      </div>
    );
  }

  const visible = sortedPublications.slice(0, visibleCount);
  const remaining = sortedPublications.length - visible.length;

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 mb-4">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100 flex items-center">
          <BookOpen className="h-5 w-5 text-[#2d7d7d] mr-2" aria-hidden="true" />
          Publications ({publications.length})
        </h2>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Sort publications">
          <span className="text-[11px] text-gray-500 dark:text-gray-400 mr-1">Sort by</span>
          {SORT_OPTIONS.map(({ field, label }) => (
            <button
              key={field}
              onClick={() => setSortField(field)}
              aria-pressed={sortField === field}
              className={`text-xs px-2 py-1 rounded ${
                sortField === field
                  ? 'bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 text-[#2d7d7d] dark:text-[#5bbdbd]'
                  : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-slate-700'
              }`}
            >
              {label}
              <ArrowUpDown className="h-3 w-3 ml-1 inline" aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {visible.map((pub, index) => {
          const key = publicationKey(pub.title);
          const legacyKey = asciiKey(pub.title);
          // OpenAlex data is still keyed ASCII-only; fall back to it when it
          // has a usable (non-empty) key.
          const pubOaStatus = openAccess?.publicationOa?.[key] ?? (legacyKey ? openAccess?.publicationOa?.[legacyKey] : undefined);
          const pubS2 = s2Data?.[key] ?? (legacyKey ? s2Data?.[legacyKey] : undefined);
          return (
          <div key={`${key}-${pub.year}-${index}`} className="border-b border-gray-100 dark:border-slate-700 last:border-0 pb-4 last:pb-0">
            <a
              href={pub.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-start justify-between gap-4 hover:bg-gray-50 dark:hover:bg-slate-700/50 rounded p-2 -mx-2 transition-colors"
            >
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-medium text-gray-900 dark:text-gray-100 hover:text-[#2d7d7d] mb-1">
                  {pub.title}
                </h4>
                <p className="text-xs text-gray-600 dark:text-gray-400 mb-2">
                  {pub.authors.join(', ')}
                </p>
                <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 dark:text-gray-400">
                  <span className="flex items-center">
                    <Calendar className="h-3 w-3 mr-1" aria-hidden="true" />
                    {pub.year}
                  </span>
                  {pub.venue && (
                    <span className="text-gray-400 dark:text-gray-500">{pub.venue}</span>
                  )}
                  {pubS2 && pubS2.influentialCitationCount > 0 && (
                    <span
                      className="inline-flex items-center text-[#2d7d7d] dark:text-[#5bbdbd]"
                      title="Influential citations — papers where this work is central to the citing paper's contribution (Semantic Scholar)"
                    >
                      <Star className="h-3 w-3 mr-0.5" aria-hidden="true" />
                      {pubS2.influentialCitationCount} influential
                    </span>
                  )}
                </div>
                {(pub.journalRanking || pubOaStatus) && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {pubOaStatus && <OaBadge status={pubOaStatus.status} oaUrl={pubOaStatus.oaUrl} />}
                    {pub.journalRanking && <JournalRankingBadge ranking={pub.journalRanking} />}
                  </div>
                )}
                {pubS2?.tldr && (
                  <p className="mt-2 text-xs text-gray-500 dark:text-gray-400 italic leading-relaxed">
                    {pubS2.tldr}
                  </p>
                )}
              </div>
              <div className="flex flex-col items-center shrink-0 min-w-[60px]">
                <span className="text-lg font-bold text-[#2d7d7d]">{pub.citations.toLocaleString()}</span>
                <span className="text-[10px] text-gray-400 dark:text-gray-500 uppercase tracking-wide">citations</span>
              </div>
            </a>
          </div>
          );
        })}
      </div>

      {remaining > 0 && (
        <div className="mt-5 flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={() => setVisibleCount(c => c + PAGE_SIZE)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#2d7d7d] dark:text-[#5bbdbd] bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 hover:bg-[#d5ecec] dark:hover:bg-[#2d7d7d]/30 rounded-lg transition-colors"
          >
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            Show {Math.min(PAGE_SIZE, remaining)} more
          </button>
          <p className="text-[11px] text-gray-400 dark:text-gray-500">
            Showing {visible.length} of {sortedPublications.length}
          </p>
        </div>
      )}
    </div>
  );
}
