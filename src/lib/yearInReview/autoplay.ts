/**
 * Hand-off from the landing page's "Your year in review" search to the
 * profile it opens: the profile plays the story straight away, as if the
 * visitor had followed a ?review=YYYY link. Lives in sessionStorage for two
 * minutes so a failed or abandoned search does not surprise a later visit.
 */
const KEY = 'sf_yir_autoplay';
const TTL_MS = 2 * 60 * 1000;

export function requestReviewAutoplay(year: number): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ year, at: Date.now() }));
  } catch {
    // Storage unavailable: the profile opens normally.
  }
}

/** The pending year, if any; side-effect free (safe in a state initializer). */
export function peekReviewAutoplay(now: number = Date.now()): number | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const { year, at } = parsed as { year?: unknown; at?: unknown };
    if (typeof year !== 'number' || typeof at !== 'number' || now - at > TTL_MS) return null;
    return year;
  } catch {
    return null;
  }
}

export function clearReviewAutoplay(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

/** Year from a ?review=YYYY link, if it is a plausible review year. */
export function reviewYearFromSearch(search: string, currentYear: number = new Date().getFullYear()): number | null {
  const y = Number(new URLSearchParams(search).get('review'));
  return Number.isInteger(y) && y >= 2000 && y <= currentYear ? y : null;
}

/** Puts ?review=YYYY in the address bar (or removes it) without a reload. */
export function setReviewParam(year: number | null): void {
  try {
    const url = new URL(window.location.href);
    if (year === null) {
      if (!url.searchParams.has('review')) return;
      url.searchParams.delete('review');
    } else {
      if (url.searchParams.get('review') === String(year)) return;
      url.searchParams.set('review', String(year));
    }
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch {
    // Non-critical.
  }
}

/** Mirrors the hidden-slide choice into ?hide= (removed when empty). */
export function setHideParam(serialized: string): void {
  try {
    const url = new URL(window.location.href);
    if ((url.searchParams.get('hide') ?? '') === serialized) return;
    if (serialized) url.searchParams.set('hide', serialized);
    else url.searchParams.delete('hide');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch {
    // Non-critical.
  }
}

const BANNER_KEY = 'sf_yir_banner_dismissed';

export function isReviewBannerDismissed(): boolean {
  try {
    return sessionStorage.getItem(BANNER_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissReviewBanner(): void {
  try {
    sessionStorage.setItem(BANNER_KEY, '1');
  } catch {
    // Dismissal lasts until the component unmounts.
  }
}
