import React, { useState } from 'react';
import { ArrowLeft, Compass } from 'lucide-react';
import { Logo } from './Logo';
import { NameSearchInput } from './NameSearchInput';
import { ScholarSearchModal } from './ScholarSearchModal';

interface NotFoundPageProps {
  onHome: () => void;
  onSearch: (url: string) => void;
  authControls?: React.ReactNode;
}

/**
 * Shown for a path that is neither a content page, a profile path nor a
 * claimed vanity slug. Offers the way back and the name search, so a mistyped
 * or expired link still leads somewhere useful.
 */
export function NotFoundPage({ onHome, onSearch, authControls }: NotFoundPageProps) {
  const [showSearch, setShowSearch] = useState(false);
  const [query, setQuery] = useState('');
  const path = typeof window !== 'undefined' ? window.location.pathname : '';

  return (
    <div className="min-h-[70vh]">
      <header className="border-b border-gray-100/80 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-4 py-2.5 flex items-center gap-3">
          <button
            onClick={onHome}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Back to home"
          >
            <ArrowLeft className="h-4 w-4 text-gray-500 dark:text-gray-400" />
          </button>
          <Logo size={24} />
          <span className="font-semibold text-sm text-gray-900 dark:text-gray-100">ScholarFolio</span>
          <div className="ml-auto">{authControls}</div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 py-16 text-center">
        <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 flex items-center justify-center">
          <Compass className="h-6 w-6 text-[#2d7d7d]" aria-hidden="true" />
        </div>
        <h1 className="font-serif text-3xl font-bold text-[#1e293b] dark:text-gray-100 mb-2">Page not found</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-1">
          There is nothing at <span className="font-mono break-all">{path}</span>.
        </p>
        <p className="text-sm text-gray-600 dark:text-gray-400 mb-8">
          Profile links look like <span className="font-mono">scholarfolio.org/your-name</span>; the link may be mistyped or the profile not claimed yet.
        </p>

        <div className="relative z-[5] text-left mb-4">
          <NameSearchInput onSearch={(q) => { setQuery(q); setShowSearch(true); }} isLoading={false} />
        </div>

        <a
          href="/"
          onClick={(e) => { e.preventDefault(); onHome(); }}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#2d7d7d] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to the start page
        </a>
      </main>

      <ScholarSearchModal
        isOpen={showSearch}
        onClose={() => { setShowSearch(false); setQuery(''); }}
        onSelect={onSearch}
        initialQuery={query}
      />
    </div>
  );
}
