/**
 * Owner-editable fields and their validation. Kept free of imports so the
 * browser test suite can check it against the client (see
 * src/services/corrections/__tests__/self-name-server.test.ts).
 */

export const OWNER_FIELDS = ["affiliation", "display_name", "title", "pronouns", "hide_work", "self_name"] as const;
export type OwnerField = typeof OWNER_FIELDS[number];

const MAX_LEN: Record<Exclude<OwnerField, "pronouns">, number> = {
  affiliation: 300,
  display_name: 300,
  title: 120,
  hide_work: 500,
  self_name: 120,
};
/** Upper bound on hidden papers per profile — a misattribution fix, not a curation tool. */
export const MAX_HIDDEN_WORKS = 200;
/** Upper bound on bylines an owner can mark as their own. */
export const MAX_SELF_NAMES = 30;

/** Same normalisation the client uses to match a hidden title to a publication. */
export function workTitleKey(title: string): string {
  return title.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Comparison key for a byline the owner marked as their own. Mirrors
 *  selfNameKey in src/services/corrections, which applies the override. */
export function selfNameKey(name: string): string {
  return name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[.,;:'"()]/g, "").replace(/\s+/g, " ").trim();
}

/** Validate and normalise a value for `field`; returns an error string when invalid. */
export function validateOwnerValue(field: OwnerField, raw: unknown): { value: string } | { error: string } {
  if (typeof raw !== "string") return { error: "Provide a value" };
  const text = raw.replace(/\s+/g, " ").trim();
  if (field === "pronouns") {
    const key = text.toLowerCase().split(/[\s/]+/)[0];
    return key === "they" || key === "she" || key === "he"
      ? { value: key }
      : { error: "Pronouns must be they/them, she/her or he/him" };
  }
  if (!text) return { error: "Provide a value" };
  if (text.length > MAX_LEN[field]) return { error: `Keep it under ${MAX_LEN[field]} characters` };
  if (field === "hide_work" && !workTitleKey(text)) return { error: "Provide the paper's title" };
  if (field === "self_name" && !/\p{L}/u.test(text)) return { error: "Provide the name as it appears on the paper" };
  // Plain text only — the value is rendered on a public page.
  if (/[<>]/.test(text)) return { error: "Angle brackets are not allowed" };
  return { value: text };
}
