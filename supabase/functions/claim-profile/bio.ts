/**
 * The owner's own bio ("In their own words" on a verified profile).
 *
 * Kept free of Deno/npm imports so the browser tests can exercise exactly the
 * rule the edge function applies. The bio is shown to every visitor, so it is
 * validated here, never only in the browser.
 */

export const BIO_MAX_LENGTH = 1000;

/**
 * Normalise a bio for storage. Line breaks survive (the profile renders them),
 * everything else that isn't printable text goes: C0/C1 control characters,
 * and the bidi overrides that could make the text display differently from
 * what was typed. An empty result means "remove my bio" and maps to null.
 */
export function sanitizeBio(raw: unknown): { value: string | null } | { error: string } {
  if (raw === null || raw === undefined) return { value: null };
  if (typeof raw !== "string") return { error: "Bio must be text" };
  const text = raw
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, " ")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, "")
    .replace(/[‎‏‪-‮⁦-⁩]/g, "")
    .replace(/[  ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text) return { value: null };
  if (text.length > BIO_MAX_LENGTH) return { error: `Keep your bio under ${BIO_MAX_LENGTH} characters` };
  return { value: text };
}
