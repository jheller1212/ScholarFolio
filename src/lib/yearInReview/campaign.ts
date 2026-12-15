/**
 * The year-in-review campaign: while it runs, the landing page leads with a
 * full campaign page; afterwards it falls back to the compact block so the
 * page sells ScholarFolio itself again.
 */

/** First moment the campaign page is no longer shown (local time). */
export function campaignEnd(year: number): Date {
  return new Date(year + 1, 0, 1, 0, 0, 0, 0);
}

/** First moment the campaign page is shown: 1 December of the review year. */
export function campaignStart(year: number): Date {
  return new Date(year, 11, 1, 0, 0, 0, 0);
}

/** True from 1 December up to (not including) 1 January. */
export function isCampaignActive(now: Date = new Date()): boolean {
  const year = now.getFullYear();
  return now >= campaignStart(year) && now < campaignEnd(year);
}
