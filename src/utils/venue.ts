// Canonical venue-name normalization, shared by the top-venue counter
// (ResearcherNarrative) and the journal-ranking matcher (journalRankings) so the
// two stay consistent — a journal that's counted is normalized the same way it's
// looked up for FT50/ABS tags.

// Common ISO-4-style journal abbreviations → canonical full names. An abbreviated
// venue string ("Comput. Hum. Behav.") folds into the same key as the full name
// instead of splitting the count. Keys are in already-normalized form (lowercased,
// punctuation-stripped). Only EXACT matches expand, so distinct journals are never
// conflated (e.g. "computers in human behavior reports" stays separate).
const VENUE_ABBREVIATIONS: Record<string, string> = {
  'comput hum behav': 'computers in human behavior',
  'j mark': 'journal of marketing',
  'j mark res': 'journal of marketing research',
  'j consum res': 'journal of consumer research',
  'j consum psychol': 'journal of consumer psychology',
  'j retail': 'journal of retailing',
  'j retail consum serv': 'journal of retailing and consumer services',
  'j bus res': 'journal of business research',
  'j serv res': 'journal of service research',
  'j serv manag': 'journal of service management',
  'int j res mark': 'international journal of research in marketing',
  'j acad mark sci': 'journal of the academy of marketing science',
  'eur j mark': 'european journal of marketing',
  'ind mark manag': 'industrial marketing management',
  'psychol mark': 'psychology and marketing',
  'psychol sci': 'psychological science',
  'mark sci': 'marketing science',
  'mis q': 'mis quarterly',
  'inf syst res': 'information systems research',
};

/**
 * Normalize a raw venue string to a canonical match key: strip volume/issue/page
 * suffixes, parentheticals, conference/proceedings tails, and punctuation; collapse
 * whitespace; fold `&`→`and` and a leading `the`; then expand known abbreviations.
 * Returns '' when nothing meaningful remains.
 */
/** Human-readable venue without the trailing volume/issue/page noise Scholar
 *  appends ("The Leadership Quarterly 37 (3), 101952, 2026" → "The Leadership Quarterly"). */
export function venueDisplayName(venue: string): string {
  return (venue || '')
    .replace(/,\s*(?:vol\.?|no\.?|pp\.?|issue|pages?|supplement)\s.*/i, '')
    .replace(/\s+\d+\s*\([\d()–-]+\)[\s,.\d–-]*$/, '')
    .replace(/,\s*\d[\d()–\s-]*$/, '')
    .replace(/\s+\d+\s*,.*$/, '')
    .replace(/\s+\d+\s*$/, '')
    .replace(/\s+/g, ' ')
    .replace(/[.,;:]+$/, '')
    .trim();
}

export function normalizeVenueName(name: string): string {
  if (!name) return '';
  const base = name.toLowerCase()
    .replace(/,.*$/, '')            // drop everything after the first comma (vol/page)
    .replace(/\s+\d+.*$/, '')       // drop volume/issue numbers and everything after
    .replace(/\([^)]*\)/g, '')      // drop parenthetical content
    .replace(/proceedings.*$/i, '')
    .replace(/conference.*$/i, '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.,;:-]/g, '')       // strip punctuation (folds "behavior." → "behavior")
    .replace(/&/g, 'and')
    .replace(/^the\s+/, '');
  return VENUE_ABBREVIATIONS[base] ?? base;
}

/** Working papers, preprints and conference abstracts: not a formal publication. */
const INFORMAL_VENUE = /\b(ssrn|arxiv|biorxiv|medrxiv|research ?square|preprints?|netspar|nber|working papers?|discussion papers?|mimeo|conferen\w*|congress|symposium|abstracts?|workshop)\b/i;
const FORMAL_TYPES = new Set(['article', 'review', 'book-chapter']);

/**
 * Whether a venue string looks like a formal publication: it carries volume,
 * issue, page or article-number style numbers besides the year
 * ("Journal of Service Research 28 (4), 614-633, 2025",
 * "Journal of Purchasing and Supply Management, 101012, 2025"). Preprints,
 * working papers, conference abstracts and venues with only a year do not.
 */
export function isFormallyPublishedVenue(venue: string | undefined | null): boolean {
  const v = (venue ?? '').trim();
  if (!v || INFORMAL_VENUE.test(v)) return false;
  const withoutYears = v.replace(/\b(19|20)\d{2}\b/g, ' ');
  return /\b\d+\b/.test(withoutYears);
}

/** A publication that counts as a formal, published item: by OpenAlex work
 *  type when it is article/review/book-chapter, otherwise by its venue. */
export function isFormallyPublished(pub: { venue?: string; type?: string }): boolean {
  if (pub.type && FORMAL_TYPES.has(pub.type)) return true;
  return isFormallyPublishedVenue(pub.venue);
}
