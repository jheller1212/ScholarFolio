import { useMemo, useState } from 'react';
import { AlertCircle, Loader2, Search, UserCheck, Undo2 } from 'lucide-react';
import { submitOwnerCorrection } from '../../services/corrections/ownerApi';
import { selfNameKey } from '../../services/corrections';

export interface CoAuthorCandidate {
  name: string;
  papers: number;
}

interface SelfNamesPanelProps {
  authorId: string;
  /** Co-authors currently on the profile, most shared papers first. */
  coAuthors: CoAuthorCandidate[];
  /** Bylines already marked as the owner, loaded from the active overrides. */
  initialMine: string[];
  onChanged: () => void;
}

const MAX_LISTED = 40;

/**
 * "This is me": the owner marks a co-author entry that is really one of their
 * own name variants ("C Bazán" for Ciro Eduardo Bazán Navarro). Those bylines
 * then count as the owner everywhere, and co-author statistics are recomputed.
 * Each click saves at once; papers and citations are never touched.
 */
export function SelfNamesPanel({ authorId, coAuthors, initialMine, onChanged }: SelfNamesPanelProps) {
  const [mine, setMine] = useState<string[]>(initialMine);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mineKeys = useMemo(() => new Set(mine.map(selfNameKey)), [mine]);
  const candidates = useMemo(() => {
    const q = selfNameKey(query);
    return coAuthors
      .filter(c => !mineKeys.has(selfNameKey(c.name)))
      .filter(c => !q || selfNameKey(c.name).includes(q))
      .slice(0, MAX_LISTED);
  }, [coAuthors, mineKeys, query]);

  const toggle = async (name: string, markAsMine: boolean) => {
    setBusy(name);
    setError(null);
    try {
      await submitOwnerCorrection(authorId, 'self_name', name, !markAsMine);
      setMine(prev => markAsMine ? [...prev, name] : prev.filter(n => selfNameKey(n) !== selfNameKey(name)));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  const button = (name: string, markAsMine: boolean) => (
    <button onClick={() => toggle(name, markAsMine)} disabled={busy !== null}
      className="flex-shrink-0 inline-flex items-center gap-1 text-[11px] font-medium text-[#2d7d7d] dark:text-[#5bbdbd] hover:underline disabled:opacity-50">
      {busy === name ? <Loader2 className="h-3 w-3 animate-spin" /> : markAsMine ? <UserCheck className="h-3 w-3" /> : <Undo2 className="h-3 w-3" />}
      {markAsMine ? 'This is me' : 'Not me'}
    </button>
  );

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        Listed as your own co-author? Papers sometimes carry a shorter form of your name, such as only your first
        surname. Mark it as you and it stops counting as a collaborator. Your papers and citations stay exactly as they are.
      </p>
      {mine.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1">Marked as you ({mine.length})</p>
          <ul className="divide-y divide-gray-100 dark:divide-slate-700">
            {mine.map(n => (
              <li key={`m-${n}`} className="flex items-center justify-between gap-3 py-2">
                <span className="text-xs text-gray-700 dark:text-gray-200">{n}</span>
                {button(n, false)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
        <input type="text" value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a co-author by name"
          aria-label="Find a co-author by name"
          className="w-full pl-8 pr-3 py-2 text-sm text-gray-900 dark:text-gray-100 bg-white dark:bg-slate-800 rounded-lg border border-gray-300 dark:border-slate-600 focus:border-[#2d7d7d] focus:ring-1 focus:ring-[#2d7d7d] outline-none" />
      </div>
      <ul className="max-h-64 overflow-y-auto divide-y divide-gray-100 dark:divide-slate-700">
        {candidates.map(c => (
          <li key={`c-${c.name}`} className="flex items-center justify-between gap-3 py-2">
            <span className="text-xs text-gray-700 dark:text-gray-200">
              {c.name} <span className="text-gray-400">· {c.papers} paper{c.papers === 1 ? '' : 's'}</span>
            </span>
            {button(c.name, true)}
          </li>
        ))}
        {candidates.length === 0 && <li className="py-2 text-xs text-gray-400">No matching co-authors.</li>}
      </ul>
      {error && (
        <div className="text-xs text-red-600 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-lg flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />{error}
        </div>
      )}
    </div>
  );
}
