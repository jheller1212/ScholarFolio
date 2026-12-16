/**
 * Author identity — the single definition of "are these two bylines the same
 * researcher?".
 *
 * This lived inline in the co-author metrics service while three other places
 * (the citation network, the collaboration insights panel, the co-author map)
 * each compared author strings with `===`. The result was that a researcher
 * whose name varies between papers appeared as their own top collaborator in
 * every tab that hadn't been fixed. Anything comparing author names must import
 * from here rather than grow a fourth implementation.
 *
 * Behaviour is exercised by scripts/name-audit — see that README for the
 * variant classes covered and the known limitations.
 */
import {
  canonicalNameKey,
  cleanPersonName,
  foldNamePunctuation,
  isRealAuthorName,
  isTruncationMarker,
  surnamesCompatible,
} from './names';
import { editDistanceWithin } from '../lib/editDistance';

export { isRealAuthorName, isTruncationMarker };

/**
 * What an author list actually tells us about a publication's authorship.
 * Google Scholar truncates long lists with a "..." entry and some sources emit
 * "Unknown" — neither is a person, and a truncated list has MORE authors than
 * entries, so `authors.length` is wrong in both directions.
 *
 * - `count`: the number of real, named authors.
 * - `truncated`: true when the list carries a truncation marker; the full
 *   author count is then unknown and the paper is certainly not solo-authored.
 * - `solo`: exactly one named author and no truncation.
 */
export function authorListStats(authors: ReadonlyArray<string> | undefined): {
  count: number;
  truncated: boolean;
  solo: boolean;
} {
  const list = authors ?? [];
  const count = list.filter(isRealAuthorName).length;
  const truncated = list.some(isTruncationMarker);
  return { count, truncated, solo: count === 1 && !truncated };
}

/** Strip diacritics for letter-shape tests, without lowercasing. */
function bareLetters(token: string): string {
  return token.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Diacritic-stripped, lowercased, punctuation-folded — the comparison form. */
export function normalizeName(name: string): string {
  return canonicalNameKey(name);
}

/** Same cleaning as normalizeName but keeps casing AND diacritics: casing is
 *  what distinguishes an initials block ("RFJ") from a short given name
 *  ("Ann"), and the diacritics are needed to tell "Schäfer" from "Schafer"
 *  when matching against the "Schaefer" spelling. */
export function cleanKeepCase(name: string): string {
  return foldNamePunctuation(name)
    .replace(/[.,;:'"()]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A compact block of initials: "R", "RFJ", "HHHW" — all caps, ≤5 letters —
 *  or a single letter in any case. A two-letter token in mixed case ("Oh",
 *  "Li", "Jo", "Bo") is a given name: reading it as initials made "Oh-Ran
 *  Kwon" fail to match "OR Kwon" and "Lily Li-Wen Wang" fail "LLW Wang". */
export function isInitialsBlock(token: string): boolean {
  if (!token) return false;
  const bare = bareLetters(token);
  return /^[A-Z]{1,5}$/.test(bare) || bare.length === 1;
}

/** Expand given names into their initials sequence:
 *  "Richard F.J." → [r,f,j];  "RFJ" → [r,f,j];  "Marnik" → [m].
 *  Hyphenated given names contribute one initial per component, matching how
 *  bylines render them ("Zhi-Qin" → [z,q], "Jean-Luc" → [j,l]). */
export function initialsSequence(given: string[]): string[] {
  const out: string[] = [];
  for (const token of given) {
    for (const part of token.split('-').filter(Boolean)) {
      // Compare on the diacritic-stripped letter so "Á" and "A" agree.
      const bare = canonicalNameKey(part);
      if (!bare) continue;
      if (isInitialsBlock(part)) {
        for (const ch of bare) out.push(ch);
      } else {
        out.push(bare[0]);
      }
    }
  }
  return out;
}

const SURNAME_PARTICLES = new Set(['van', 'von', 'de', 'del', 'della', 'di', 'da', 'do', 'dos', 'das', 'du', 'le', 'la', 'el', 'al', 'bin', 'ibn', 'den', 'der', 'het', 'ter', 'ten']);

/** Parse a name into { given, last }. Handles "Last, First" and multi-word
 *  surname particles (van, de, von …). */
export function parseName(cleaned: string): { given: string[]; last: string } {
  if (cleaned.includes(',')) {
    const [last, ...rest] = cleaned.split(',').map(s => s.trim());
    const given = rest.join(' ').split(' ').filter(Boolean);
    return { given, last };
  }

  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length === 0) return { given: [], last: '' };
  if (parts.length === 1) return { given: [], last: parts[0] };

  const prefixes = SURNAME_PARTICLES;
  // The surname begins at the FIRST particle, not the last: Portuguese and
  // Spanish names put a full double surname behind one ("AI dos Santos Couto"
  // is given "AI" + surname "dos Santos Couto"). Walking back only over
  // consecutive particles would leave "Santos" parsed as a given name and the
  // author unrecognisable against a profile reading "Ana Couto".
  let lastStart = parts.length - 1;
  for (let i = 1; i < parts.length - 1; i++) {
    if (prefixes.has(parts[i].toLowerCase())) {
      lastStart = i;
      break;
    }
  }

  return {
    given: parts.slice(0, lastStart),
    last: parts.slice(lastStart).join(' '),
  };
}

/** Check if two given-name parts are compatible.
 *  "e" matches "emir", "ec" matches "ec", "emir" matches "emir" */
function givenPartMatches(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.length <= 2 && b.startsWith(a)) return true;
  if (b.length <= 2 && a.startsWith(b)) return true;
  return false;
}

/** Two names that agree on surname and given names, allowing initials and
 *  missing middle names. Stricter than isSameResearcher. */
export function isSameAuthor(nameA: string, nameB: string): boolean {
  const a = parseName(normalizeName(cleanPersonName(nameA)));
  const b = parseName(normalizeName(cleanPersonName(nameB)));

  if (a.last !== b.last) return false;
  if (a.given.length === 0 || b.given.length === 0) return true;

  const shorter = a.given.length <= b.given.length ? a.given : b.given;
  const longer = a.given.length <= b.given.length ? b.given : a.given;

  const used = new Set<number>();
  for (const sp of shorter) {
    let matched = false;
    for (let i = 0; i < longer.length; i++) {
      if (!used.has(i) && givenPartMatches(sp, longer[i])) {
        used.add(i);
        matched = true;
        break;
      }
    }
    if (!matched) {
      // Combined initials: "ec" matching "elisabeth" + "carla"
      if (sp.length > 1 && sp.length <= 4) {
        const initials = sp.split('');
        let allMatch = true;
        const tempUsed = new Set(used);
        for (const initial of initials) {
          let found = false;
          for (let i = 0; i < longer.length; i++) {
            if (!tempUsed.has(i) && longer[i].startsWith(initial)) {
              tempUsed.add(i);
              found = true;
              break;
            }
          }
          if (!found) { allMatch = false; break; }
        }
        if (allMatch) {
          for (const i of tempUsed) used.add(i);
          matched = true;
        }
      }
      if (!matched) return false;
    }
  }

  return true;
}

function initialsCompatible(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  return shorter.every((ch, i) => ch === longer[i]);
}

/** Surname component sets built from the trailing tokens, for names whose
 *  compound surname isn't marked by a hyphen. Only considers splits that leave
 *  at least one given-name token, and only multi-component surnames — single
 *  surnames are already handled by surnamesCompatible. */
function surnameComponentSets(parsed: { given: string[]; last: string }): Array<Set<string>> {
  const tokens = [...parsed.given, ...parsed.last.split(/\s+/).filter(Boolean)];
  const sets: Array<Set<string>> = [];
  for (let take = 1; take <= 2 && take < tokens.length; take++) {
    const tail = tokens.slice(tokens.length - take);
    const components = tail
      .flatMap(token => token.split('-'))
      .map(part => canonicalNameKey(part))
      .filter(part => part.length >= 3);
    if (components.length >= 2) sets.push(new Set(components));
  }
  return sets;
}

function compoundSurnamesMatch(
  a: { given: string[]; last: string },
  b: { given: string[]; last: string }
): boolean {
  const setsA = surnameComponentSets(a);
  const setsB = surnameComponentSets(b);
  for (const sa of setsA) {
    for (const sb of setsB) {
      if (sa.size !== sb.size) continue;
      if ([...sa].every(part => sb.has(part))) return true;
    }
  }
  return false;
}

/**
 * Whether a byline denotes the same researcher as `reference` — the check that
 * decides if someone is being listed as their own collaborator.
 *
 * Beyond isSameAuthor it accepts the ways one person's name legitimately
 * varies between papers: maiden vs married surnames ("MK Pein" vs
 * "M Pein-Hackelbusch"), spelling variants ("Schäfer"/"Schaefer"), bylines
 * carrying more initials than the profile name ("Marnik Dekimpe" →
 * "MGM Dekimpe"), and compound surnames written with a space instead of a
 * hyphen ("Joan Díaz-Calafat" vs "J Diaz Calafat").
 *
 * Deliberately conservative in the other direction: a differing initial still
 * means a different person, so relatives and same-surname colleagues stay
 * separate (verified against real pairs — Doina vs Cornelia Caragea, Arthur J.
 * vs David Cropley).
 */
export function isSameResearcher(rawByline: string, rawReference: string): boolean {
  if (!isRealAuthorName(rawByline) || !rawReference) return false;
  const byline = cleanPersonName(rawByline);
  const reference = cleanPersonName(rawReference);
  if (isSameAuthor(byline, reference)) return true;
  if (sameNameReversed(byline, reference)) return true;

  const a = parseName(cleanKeepCase(byline));
  const b = parseName(cleanKeepCase(reference));
  if (!a.last || a.given.length === 0 || b.given.length === 0) return false;

  const aInitials = initialsSequence(a.given);
  const bInitials = initialsSequence(b.given);

  if (
    surnamesCompatible(a.last, b.last)
    && a.given.every(isInitialsBlock)
    && initialsCompatible(aInitials, bInitials)
  ) {
    return true;
  }

  if (compoundSurnamesMatch(a, b) && initialsCompatible(aInitials, bInitials)) return true;

  if (isPaternalSurnameByline(a, reference)) return true;

  return surnamesCompatible(a.last, b.last)
    && initialsCompatible(aInitials, bInitials)
    && givenNamesDifferByOneTypo(a.given, b.given);
}

/**
 * The same full name written in the other order: "CAO Yong" for "Yong CAO",
 * "ALI RAMI" for "Rami Ali". Only spelt-out names (every token at least three
 * letters) with exactly the same tokens, so initials never take part.
 */
function sameNameReversed(a: string, b: string): boolean {
  const ta = canonicalNameKey(a).split(' ').filter(Boolean);
  const tb = canonicalNameKey(b).split(' ').filter(Boolean);
  if (ta.length < 2 || ta.length !== tb.length) return false;
  if (ta.some(t => t.length < 3) || tb.some(t => t.length < 3)) return false;
  if (ta.join(' ') === tb.join(' ')) return false;
  return [...ta].sort().join(' ') === [...tb].sort().join(' ');
}

/**
 * Hispanic and Lusophone double surnames: "Ciro Eduardo Bazán Navarro" (given
 * "Ciro Eduardo", paternal "Bazán", maternal "Navarro") very often publishes as
 * "C Bazán" — the paternal surname alone. Space-separated, the paternal surname
 * is indistinguishable from a middle name to parseName, so none of the checks
 * above see it as a surname.
 *
 * The rule, kept deliberately narrow:
 *  1. The reference has at least three name tokens once a trailing hyphenated
 *     double surname is split ("Bazán-Navarro" counts as two).
 *  2. The byline's surname is a single token equal (diacritic-insensitively)
 *     to the reference's SECOND-TO-LAST token — the paternal surname followed
 *     by exactly one maternal surname. Not a particle, at least 3 letters.
 *  3. The byline's given names align, in order and from the first one, with
 *     the reference tokens before that surname: initials must match the
 *     corresponding initial, spelt-out names must match the whole token, and
 *     the byline may not carry more names than the reference has. "C Bazán",
 *     "CE Bazán" and "Ciro Bazán" match; "E Bazán" and "J Bazán" do not.
 *  4. When only ONE given name precedes the matched token ("Juan García
 *     López" vs "J García") the structure is the same as an Anglo middle name
 *     ("John Paul Smith" vs "J Paul"), so the reference must also look Iberian:
 *     a hyphenated double surname, a diacritic in the surname tokens, or a
 *     surname ending in the patronymic "-ez". With two or more given tokens in
 *     front the middle-name reading would need the byline to use a third
 *     forename as a surname, which is not a realistic co-author.
 */
function isPaternalSurnameByline(
  byline: { given: string[]; last: string },
  reference: string
): boolean {
  if (byline.given.length === 0 || /[\s-]/.test(byline.last)) return false;
  const bylineSurname = canonicalNameKey(byline.last);
  if (bylineSurname.length < 3 || SURNAME_PARTICLES.has(bylineSurname)) return false;

  const cleaned = cleanKeepCase(reference);
  if (cleaned.includes(',')) return false;
  const tokens = cleaned.split(' ').filter(Boolean);
  let hyphenated = false;
  const last = tokens[tokens.length - 1] ?? '';
  const lastParts = last.split('-').filter(Boolean);
  if (lastParts.length === 2) {
    tokens.splice(tokens.length - 1, 1, ...lastParts);
    hyphenated = true;
  }
  if (tokens.length < 3) return false;

  const k = tokens.length - 2;
  const paternal = tokens[k];
  const maternal = tokens[k + 1];
  if (canonicalNameKey(paternal) !== bylineSurname) return false;
  if (isInitialsBlock(maternal) || isInitialsBlock(paternal)) return false;

  const givenTokens = tokens
    .slice(0, k)
    .filter(t => !SURNAME_PARTICLES.has(t.toLowerCase()));
  if (givenTokens.length === 0) return false;

  if (givenTokens.length === 1 && !hyphenated) {
    const surnameText = `${paternal} ${maternal}`;
    const iberian = surnameText !== bareLetters(surnameText)
      || /ez$/i.test(paternal)
      || /ez$/i.test(maternal);
    if (!iberian) return false;
  }

  return givenNamesAlign(byline.given, givenTokens);
}

/** One position in a sequence of given names: its initial, and the spelt-out
 *  name when the token is not itself an initial. */
interface GivenUnit { initial: string; full: string | null }

function givenUnits(tokens: string[]): GivenUnit[] {
  const units: GivenUnit[] = [];
  for (const token of tokens) {
    for (const part of token.split('-').filter(Boolean)) {
      const key = canonicalNameKey(part);
      if (!key) continue;
      if (isInitialsBlock(part)) {
        for (const ch of key) units.push({ initial: ch, full: null });
      } else {
        units.push({ initial: key[0], full: key });
      }
    }
  }
  return units;
}

/** Byline given names that are an in-order prefix of the reference's: each
 *  initial matches the reference name at that position, each spelt-out name
 *  matches it exactly. */
function givenNamesAlign(bylineGiven: string[], referenceGiven: string[]): boolean {
  const a = givenUnits(bylineGiven);
  const b = givenUnits(referenceGiven);
  if (a.length === 0 || a.length > b.length) return false;
  return a.every((unit, i) => {
    if (unit.initial !== b[i].initial) return false;
    if (unit.full && b[i].full && unit.full !== b[i].full) return false;
    return true;
  });
}

/**
 * Given names that agree except for a single misspelt token — the profile
 * "Jonah Japhet Haruna" against a byline reading "J Japhat Haruna".
 *
 * Deliberately narrow: same token count, exactly one differing pair, one
 * character apart, and both tokens at least five characters. The length floor
 * is what keeps genuinely distinct short names apart — Jan/Jon, Erik/Eric,
 * Marc/Mark are all one edit apart and must not merge.
 */
function givenNamesDifferByOneTypo(a: string[], b: string[]): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let differing = 0;
  for (let i = 0; i < a.length; i++) {
    const x = canonicalNameKey(a[i]);
    const y = canonicalNameKey(b[i]);
    if (x === y) continue;
    // An initial standing in for the full name is not a typo — isSameAuthor
    // already accepts that, and it must not consume the single allowance.
    if (x.length <= 2 || y.length <= 2) {
      if (x[0] === y[0]) continue;
      return false;
    }
    differing++;
    if (differing > 1) return false;
    if (x.length < 5 || y.length < 5) return false;
    if (!editDistanceWithin(x, y, 1)) return false;
  }
  return differing === 1;
}

/**
 * Drop the profile owner and non-person entries (Scholar's "..." truncation
 * marker) from an author list. The one helper every co-author view should use.
 */
export function coAuthorsOf(authors: string[] | undefined, owner: string): string[] {
  return (authors ?? []).filter(a => isRealAuthorName(a) && !isSameResearcher(a, owner));
}

/**
 * Best guess at whose profile a publication list belongs to, for views that
 * aren't given the profile name: the most frequent real author name.
 */
export function inferMainAuthor(publications: Array<{ authors?: string[] }>): string {
  const freq = new Map<string, number>();
  for (const pub of publications) {
    for (const a of pub.authors ?? []) {
      if (isRealAuthorName(a)) freq.set(a, (freq.get(a) ?? 0) + 1);
    }
  }
  let best = '';
  let bestCount = 0;
  for (const [name, count] of freq) {
    if (count > bestCount) { best = name; bestCount = count; }
  }
  return best;
}
