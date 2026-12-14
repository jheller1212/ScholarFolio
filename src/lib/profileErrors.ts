/**
 * Plain-language copy for a failed profile lookup. The raw message (often an
 * upstream/SerpAPI string) stays available behind a details toggle and in the
 * error log; visitors get something they can act on.
 */
export interface FriendlyProfileError {
  title: string;
  message: string;
}

export function friendlyProfileError(code: string | null | undefined): FriendlyProfileError {
  switch (code) {
    case 'RATE_LIMITED':
      return {
        title: 'Too many lookups at once',
        message: 'We had to pause lookups for a moment to keep the service fair for everyone. Give it a minute, then retry.',
      };
    case 'CREDITS_EXHAUSTED':
      return {
        title: "You've reached your lookup limit",
        message: 'This profile needs a fresh lookup and your allowance for now is used up. Profiles shared by direct link stay free to open.',
      };
    case 'NO_DATA':
      return {
        title: "We couldn't load this profile",
        message: 'The profile came back empty. It may be private, removed, or temporarily unavailable on Google Scholar.',
      };
    case 'NOT_FOUND':
      return {
        title: 'Profile not found',
        message: "We couldn't find a Google Scholar profile with that ID. Check the URL, or search by name instead.",
      };
    case 'PRIVATE':
      return {
        title: 'This profile is private',
        message: 'Google Scholar only shares public profiles. If it is yours, open Google Scholar, go to your profile, click the edit (pencil) icon next to your name and set it to "Public". Then retry here.',
      };
    case 'CAPTCHA':
    case 'UPSTREAM_QUOTA':
      return {
        title: 'Google Scholar is rate-limiting us right now',
        message: 'Cached profiles still work; try again in a few minutes. Or search by name to use open data from OpenAlex in the meantime.',
      };
    case 'TIMEOUT':
      return {
        title: 'The lookup took too long',
        message: 'Google Scholar did not respond in time. Large profiles can take a while; retry in a moment and we will pick up where it left off.',
      };
    default:
      return {
        title: "We couldn't load this profile right now",
        message: 'Google Scholar did not respond in time. This is usually temporary: retry in a moment, or search by name to find the researcher (we fall back to open data from OpenAlex when Scholar is unavailable).',
      };
  }
}

/**
 * Best guess at a name to prefill the "search by name" box after a failure:
 * the known fallback name, else a vanity slug in the current path.
 */
export function nameQueryForFailedLookup(nameFallback: string | undefined, pathname: string): string {
  if (nameFallback?.trim()) return nameFallback.trim();
  const slug = pathname.replace(/^\//, '').replace(/\/$/, '');
  if (/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) return slug.replace(/-/g, ' ');
  return '';
}
