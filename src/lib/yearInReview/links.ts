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
 * shows the card in the theme that was shared.
 */
export function yearInReviewLink(profileUrl: string, year: number, source: CampaignSource, theme?: CardTheme): string {
  const url = new URL(profileUrl);
  url.searchParams.set('review', String(year));
  if (theme && theme !== 'dark') url.searchParams.set('theme', theme);
  url.searchParams.set('utm_source', source);
  url.searchParams.set('utm_medium', MEDIUM[source]);
  url.searchParams.set('utm_campaign', `yir${year}`);
  return withRef(url.toString(), 'yir');
}
