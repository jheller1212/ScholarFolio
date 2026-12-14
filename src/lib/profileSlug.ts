// Letters NFKD can't split into base + accent. Without these, "Søren" or
// "Weiß" would lose a letter and leave a stray hyphen.
const SPECIAL_LETTERS: Record<string, string> = {
  ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ı: 'i',
};

/**
 * Suggested vanity slug for a researcher name, e.g. "Jonas Heller" -> "jonas-heller",
 * "Frédéric Dufays" -> "frederic-dufays". Only used to pre-fill a NEW claim;
 * existing slugs are stored and never regenerated.
 *
 * Slugs are ASCII (they live in URLs people type), so a name written entirely
 * in another script (e.g. 王小明) has no letters to keep. Pass the Scholar
 * id as `fallbackId` and it becomes the slug instead of an empty string that
 * would hide the claim offer from every researcher with a non-Latin name.
 */
export function nameToSlug(name: string, fallbackId?: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[ßæœøđðþłı]/g, (c) => SPECIAL_LETTERS[c] ?? c)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  if (slug.length >= 3) return slug;
  const id = (fallbackId ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '');
  return id.length >= 3 ? id : slug;
}
