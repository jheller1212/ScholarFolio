/**
 * Open the header's sign-in / sign-up dialog from anywhere on the page (the
 * landing page, the year-in-review story) without threading callbacks
 * through every component. AuthButton listens for this event.
 */
export const OPEN_AUTH_EVENT = 'sf:open-auth';

export interface OpenAuthDetail {
  signUp: boolean;
  /** Where the prompt was shown, for analytics. */
  context?: string;
}

export function openAuthDialog(detail: OpenAuthDetail): void {
  window.dispatchEvent(new CustomEvent<OpenAuthDetail>(OPEN_AUTH_EVENT, { detail }));
}
