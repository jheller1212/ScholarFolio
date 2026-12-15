import { withRef } from '../entryAttribution';
import type { CardTheme } from './card';

/** Where a year-in-review link was shared; becomes utm_source. */
export type CampaignSource = 'linkedin' | 'x' | 'bluesky' | 'threads' | 'generic' | 'email' | 'dm';

const MEDIUM: Record<CampaignSource, string> = {
  linkedin: 'social',
  x: 'social',
  bluesky: 'social',
  threads: 'social',
  generic: 'share',
  email: 'email',
  dm: 'dm',
};

/**
 * Link back to a profile's year-in-review card, tagged so the admin
 * acquisition panel can tell which platform a visit came from:
 * ?review=YYYY opens the card, ref=yir marks the entry, utm_* name the source.
 * A non-default theme rides along as ?theme= so the link preview (og-meta)
 * shows the card in the theme that was shared, and ?hide= keeps the slides
 * the sharer removed out of the story.
 */
export function yearInReviewLink(profileUrl: string, year: number, source: CampaignSource, theme?: CardTheme, hide?: string): string {
  const url = new URL(profileUrl);
  url.searchParams.set('review', String(year));
  // Always carry the theme: it sets both the story and the link preview image.
  if (theme) url.searchParams.set('theme', theme);
  // Slides the sharer left out (comma list) stay out for whoever opens it.
  if (hide) url.searchParams.set('hide', hide);
  url.searchParams.set('utm_source', source);
  url.searchParams.set('utm_medium', MEDIUM[source]);
  url.searchParams.set('utm_campaign', `yir${year}`);
  return withRef(url.toString(), 'yir');
}

/**
 * Ask the server to render the year card that link previews will show, so it
 * is already cached when LinkedIn, X or Bluesky fetch it. Without this the
 * first preview of a profile waits about five seconds for the render. Uses
 * the same URL the og-meta edge function emits (year, author, data day).
 */
export function yearCardPreviewUrl(authorId: string, year: number, dataAsOf: Date, theme?: string): string {
  const version = dataAsOf.toISOString().slice(0, 10);
  const themeParam = theme && theme !== 'dark' ? `&theme=${encodeURIComponent(theme)}` : '';
  return `/og/yir/${year}/${encodeURIComponent(authorId)}.png?v=${encodeURIComponent(version)}${themeParam}`;
}

export function warmYearCardPreview(authorId: string, year: number, dataAsOf: Date, themes: string[] = ['dark', 'light']): void {
  if (typeof Image === 'undefined' || !authorId || authorId.startsWith('openalex:')) return;
  for (const theme of themes) {
    const img = new Image();
    img.decoding = 'async';
    img.src = yearCardPreviewUrl(authorId, year, dataAsOf, theme);
  }
}
