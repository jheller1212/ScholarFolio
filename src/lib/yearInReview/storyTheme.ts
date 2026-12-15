import { CARD_THEMES, type CardTheme } from './card';

/**
 * Colours for one story slide. Every theme takes its palette from the card
 * themes so the story and the card it ends on match. The vivid theme turns
 * each slide into its own bold colour block; sport keeps a light ground with
 * an orange accent and a stat-grid layout.
 */
export interface StorySkin {
  theme: CardTheme;
  /** Gradient stops, top-left to bottom-right. */
  bg: [string, string];
  /** The slide's colour block (its shape varies per slide). */
  block: string;
  /** Colour of the slide's sticker. */
  sticker: string;
  text: string;
  muted: string;
  accent: string;
  barMuted: string;
  barHighlight: string;
  serifHeadings: boolean;
  /** Draw the athletic stat grid (sport). */
  grid: boolean;
  /** Colour of the progress segments over this slide. */
  track: string;
  trackFill: string;
}

/** Bold colour pairs for the vivid theme: background stops and a block. */
const VIVID_BLOCKS: Array<{ bg: [string, string]; block: string; text: string; muted: string; accent: string }> = [
  { bg: ['#2a0a5e', '#b5175e'], block: '#ff7a3d', text: '#ffffff', muted: '#fde7f3', accent: '#c6ff3d' },
  { bg: ['#e0245e', '#ff5c3d'], block: '#ffd23d', text: '#ffffff', muted: '#ffe9f1', accent: '#2a0f4d' },
  { bg: ['#4f2cff', '#2f8bff'], block: '#00d1c1', text: '#ffffff', muted: '#e3e9ff', accent: '#ffe14d' },
  { bg: ['#00704d', '#00a870'], block: '#004d35', text: '#ffffff', muted: '#e6fff2', accent: '#e9ff70' },
  { bg: ['#d9430b', '#ff7a1f'], block: '#ff3d7f', text: '#ffffff', muted: '#fff1e3', accent: '#25124d' },
  { bg: ['#8a2be2', '#d63dff'], block: '#3dd6ff', text: '#ffffff', muted: '#f4e6ff', accent: '#fff04d' },
];

/** Per-slide block and sticker colours for the calmer themes. */
const THEME_BLOCKS: Record<Exclude<CardTheme, 'vivid'>, Array<{ block: string; sticker: string }>> = {
  dark: [
    { block: '#1f5c5c', sticker: '#5eb5b5' },
    { block: '#3b2a5e', sticker: '#f5b84b' },
    { block: '#2d7d7d', sticker: '#ffffff' },
    { block: '#5e2a4a', sticker: '#5eb5b5' },
  ],
  light: [
    { block: '#cfe8e8', sticker: '#2d7d7d' },
    { block: '#f6dcc8', sticker: '#c2410c' },
    { block: '#dde3f3', sticker: '#1f6b6b' },
    { block: '#ecdcf3', sticker: '#7c3aed' },
  ],
  sport: [
    { block: '#f2600c', sticker: '#111827' },
    { block: '#ffe1cc', sticker: '#f2600c' },
    { block: '#fdba74', sticker: '#111827' },
    { block: '#ffd2b3', sticker: '#111827' },
  ],
};

export const STORY_THEME_ORDER: CardTheme[] = ['dark', 'light', 'vivid', 'sport'];

export function isCardTheme(value: unknown): value is CardTheme {
  return typeof value === 'string' && (STORY_THEME_ORDER as string[]).includes(value);
}

export function storySkin(theme: CardTheme, slideIndex: number): StorySkin {
  const base = CARD_THEMES[theme];
  const light = theme === 'light' || theme === 'sport';
  const skin: StorySkin = {
    theme,
    bg: base.bg,
    block: '#000000',
    sticker: base.accent,
    text: base.text,
    muted: base.muted,
    accent: base.accent,
    barMuted: base.barMuted,
    barHighlight: base.barHighlight,
    serifHeadings: base.serifHeadings,
    grid: theme === 'sport',
    track: light ? 'rgba(15,23,42,0.15)' : 'rgba(255,255,255,0.28)',
    trackFill: light ? base.accent : '#ffffff',
  };
  const pick = <T,>(list: T[]): T => list[((slideIndex % list.length) + list.length) % list.length];
  if (theme !== 'vivid') {
    const b = pick(THEME_BLOCKS[theme]);
    return { ...skin, block: b.block, sticker: b.sticker };
  }
  const v = pick(VIVID_BLOCKS);
  return {
    ...skin,
    bg: v.bg,
    block: v.block,
    sticker: v.accent,
    text: v.text,
    muted: v.muted,
    accent: v.accent,
    barMuted: 'rgba(255,255,255,0.35)',
    barHighlight: v.accent,
    track: 'rgba(255,255,255,0.35)',
    trackFill: '#ffffff',
  };
}

/** CSS custom properties for a skin; the story's Tailwind classes read them. */
export function skinVars(skin: StorySkin): Record<string, string> {
  return {
    '--s-bg1': skin.bg[0],
    '--s-bg2': skin.bg[1],
    '--s-block': skin.block,
    '--s-sticker': skin.sticker,
    '--s-text': skin.text,
    '--s-muted': skin.muted,
    '--s-accent': skin.accent,
    '--s-bar': skin.barMuted,
    '--s-bar-hi': skin.barHighlight,
    '--s-track': skin.track,
    '--s-track-fill': skin.trackFill,
  };
}

const THEME_KEY = 'sf_yir_theme';

/** The theme the visitor picked last time, if any (per browser). */
/** The theme every story opens in unless a shared link says otherwise. */
export const DEFAULT_STORY_THEME: CardTheme = 'vivid';

export function readSavedTheme(fallback: CardTheme = 'dark'): CardTheme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return isCardTheme(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

export function saveTheme(theme: CardTheme): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Private mode or storage disabled: the choice lasts for this visit only.
  }
}

/**
 * A theme that tends to suit a platform: Light for LinkedIn's feed, Vivid for
 * Bluesky and Threads. Only a suggestion; null keeps the current theme.
 */
export function suggestedTheme(platform: 'linkedin' | 'x' | 'bluesky' | 'threads' | 'story'): CardTheme | null {
  if (platform === 'linkedin') return 'light';
  if (platform === 'bluesky' || platform === 'threads' || platform === 'story') return 'vivid';
  return null;
}
