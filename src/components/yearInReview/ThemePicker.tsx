import { CARD_THEMES, type CardTheme } from '../../lib/yearInReview/card';
import { STORY_THEME_ORDER } from '../../lib/yearInReview/storyTheme';

interface ThemePickerProps {
  value: CardTheme;
  onChange: (theme: CardTheme) => void;
  /** 'onDark' for use over a story slide; 'page' inside the site's own UI. */
  tone?: 'page' | 'onDark';
  className?: string;
}

/** Swatch per theme (Tailwind needs literal class names). */
const SWATCH: Record<CardTheme, string> = {
  dark: 'bg-gradient-to-br from-[#0f172a] to-[#1e293b] ring-[#5eb5b5]',
  light: 'bg-gradient-to-br from-[#f8fafc] to-[#e9eef4] ring-[#1f6b6b]',
  vivid: 'bg-gradient-to-br from-[#2a0a5e] via-[#b5175e] to-[#ff7a3d] ring-[#c6ff3d]',
  sport: 'bg-[linear-gradient(180deg,#f2600c_0,#f2600c_22%,#ffffff_22%)] ring-[#f2600c]',
};

export function ThemePicker({ value, onChange, tone = 'page', className = '' }: ThemePickerProps) {
  const onDark = tone === 'onDark';
  return (
    <div role="radiogroup" aria-label="Card theme" className={`grid grid-cols-4 gap-2 ${className}`}>
      {STORY_THEME_ORDER.map(t => {
        const selected = value === t;
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={selected}
            title={CARD_THEMES[t].hint}
            onClick={() => onChange(t)}
            className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg border px-1 py-1.5 text-xs font-medium transition-colors ${
              onDark
                ? selected ? 'border-white bg-white/20 text-white' : 'border-white/30 bg-black/20 text-white/85 hover:bg-white/10'
                : selected ? 'border-[#2d7d7d] bg-[#2d7d7d]/10 text-[#1f5c5c] dark:text-[#8fd3d3]' : 'border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-slate-800'
            }`}
          >
            <span aria-hidden="true" className={`h-4 w-7 rounded border border-black/10 ${SWATCH[t]} ${selected ? 'ring-2 ring-offset-1 ring-offset-transparent' : ''}`} />
            {CARD_THEMES[t].label}
          </button>
        );
      })}
    </div>
  );
}
