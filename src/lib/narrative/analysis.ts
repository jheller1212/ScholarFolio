import type { Author } from '../../types/scholar';
import { findJournalRanking } from '../../data/journalRankings';
import { normalizeVenueName } from '../../utils/venue';
import { THEME_STOP_WORDS } from './stopWords';
import { getCareerSpan } from '../../services/metrics/career-span';

// Pure text/statistics helpers the narrative paragraphs are built from.
// Kept free of React so the PDF and narrative-CV exports reuse them verbatim.

// Career span is shared with the metrics so "spans N years" and
// "publications per year" agree on the same first year.
export { getCareerSpan };

export function getTopVenues(publications: Author['publications'], limit: number): { name: string; count: number }[] {
  // Map from lowercased key → { displayName (most common casing), count }
  const venueCounts = new Map<string, { displayName: string; count: number; displayCounts: Map<string, number> }>();
  publications.forEach(pub => {
    const venue = pub.venue?.trim();
    if (venue && venue.length > 0) {
      // Normalize: strip volume/issue/page info (e.g. ", vol. 15", ", 34(2)")
      // but preserve commas that are part of journal names
      const baseName = venue
        .replace(/,\s*(?:vol\.?|no\.?|pp\.?|issue|pages?|supplement)\s.*/i, '')
        .replace(/\s+\d+\s*\([\d()–-]+\)[\s,.\d–-]*$/, '')
        .replace(/,\s*\d[\d()–\s-]*$/, '')
        .replace(/\s+\d+\s*,.*$/, '')
        .replace(/\s+\d+\s*$/, '')
        // Collapse internal whitespace and strip trailing punctuation so
        // "Computers in Human Behavior." folds into "Computers in Human Behavior"
        // rather than splitting the count. Distinct titles (e.g. "… Reports")
        // are preserved.
        .replace(/\s+/g, ' ')
        .replace(/[.,;:]+$/, '')
        .trim();
      // Skip non-journal venues (repositories, working papers, etc.)
      const lowerBase = baseName.toLowerCase();
      const isNonJournal = /\b(ssrn|arxiv|researchgate|netspar|rijksoverheid|working paper|discussion paper|technical report|preprint|mimeo|unpublished|available at|course|thesis|dissertation|patent|us patent|google patent|university press|academic press|verlag|publisher|editora)\b/i.test(lowerBase);
      if (isNonJournal || baseName.length <= 3) return;

      // Group on the canonical key (shared with journal-ranking lookup) so
      // abbreviations and punctuation/whitespace variants fold together, while
      // the human-readable baseName is kept for display.
      const key = normalizeVenueName(venue);
      if (key.length >= 3) {
        const existing = venueCounts.get(key);
        if (existing) {
          existing.count++;
          existing.displayCounts.set(baseName, (existing.displayCounts.get(baseName) || 0) + 1);
          // Use the most frequently seen casing as display name
          let maxCount = 0;
          for (const [name, cnt] of existing.displayCounts) {
            if (cnt > maxCount) { maxCount = cnt; existing.displayName = name; }
          }
        } else {
          const displayCounts = new Map<string, number>();
          displayCounts.set(baseName, 1);
          venueCounts.set(key, { displayName: baseName, count: 1, displayCounts });
        }
      }
    }
  });

  // Score venues by prestige: FT50 > ABS rank > impact factor > publication count
  function prestigeScore(venue: string): number {
    const ranking = findJournalRanking(venue);
    if (!ranking) return 0;
    let score = 0;
    if (ranking.ft50) score += 1000;
    if (ranking.abs === '4*') score += 500;
    else if (ranking.abs === '4') score += 400;
    else if (ranking.abs === '3') score += 300;
    else if (ranking.abs === '2') score += 200;
    else if (ranking.abs === '1') score += 100;
    if (ranking.jcr) score += Math.min(parseFloat(ranking.jcr) * 10, 200);
    return score;
  }

  return Array.from(venueCounts.values())
    .sort((a, b) => {
      // Primary sort: publication count (descending) — narrative says "most frequent"
      if (b.count !== a.count) return b.count - a.count;
      // Tiebreak: prestige
      return prestigeScore(b.displayName) - prestigeScore(a.displayName);
    })
    .slice(0, limit)
    .map(v => ({ name: v.displayName, count: v.count }));
}

/**
 * The two three-year windows the productivity narrative compares: the last
 * three COMPLETE years and the three before them. The current year is still
 * accumulating, so it is left out of both (it used to be folded into a
 * "recent" window of four calendar years that was then divided by three).
 */
export function productivityWindows(currentYear = new Date().getFullYear()): {
  recent: { from: number; to: number };
  older: { from: number; to: number };
} {
  return {
    recent: { from: currentYear - 3, to: currentYear - 1 },
    older: { from: currentYear - 6, to: currentYear - 4 },
  };
}

/** How many years a record may be old and still be called "early-stage". */
const EARLY_CAREER_YEARS = 6;

export type ProductivityPhase = 'accelerating' | 'steady' | 'decelerating' | 'emerging' | 'resumed' | 'inactive';

export function getProductivityPhase(
  publications: Author['publications'],
  currentYear = new Date().getFullYear()
): ProductivityPhase {
  const { recent, older } = productivityWindows(currentYear);
  const inWindow = (w: { from: number; to: number }) =>
    publications.filter(p => p.year >= w.from && p.year <= w.to).length;
  const recentPubs = inWindow(recent);
  const olderPubs = inWindow(older);
  const currentYearPubs = publications.filter(p => p.year === currentYear).length;

  if (recentPubs === 0 && currentYearPubs === 0) return 'inactive';

  if (olderPubs === 0) {
    if (recentPubs >= 10) return 'accelerating';
    // "Early stages of their career" is only true when the record itself is
    // young. A senior researcher returning from a gap would otherwise be
    // called an early-career scholar.
    const { firstYear } = getCareerSpan(publications, currentYear);
    const recordAge = firstYear ? currentYear - firstYear : 0;
    return recordAge <= EARLY_CAREER_YEARS ? 'emerging' : 'resumed';
  }
  const ratio = recentPubs / Math.max(olderPubs, 1);
  if (ratio > 1.3) return 'accelerating';
  if (ratio > 0.7) return 'steady';
  return 'decelerating';
}

export function getMostCitedPaper(publications: Author['publications']): Author['publications'][0] | null {
  if (publications.length === 0) return null;
  return publications.reduce((max, p) => p.citations > max.citations ? p : max, publications[0]);
}

/**
 * Parse an affiliation string into a position/title and an institution.
 * Google Scholar (and SerpAPI) often returns strings like:
 *   "Assistant Professor in Marketing, Maastricht University School of Business and Economics"
 *   "PhD Student, Stanford University"
 *   "Professor of Computer Science, MIT"
 * We split on the first comma that likely separates position from institution.
 */
/** Google Scholar's placeholder for a profile without an affiliation. */
export function isUnknownAffiliation(raw: string | null | undefined): boolean {
  return /^\s*(unknown(\s+affiliation)?|n\/?a|none)\s*$/i.test(raw ?? '');
}

export function parseAffiliation(raw: string): { position: string; institution: string } {
  if (!raw || isUnknownAffiliation(raw)) return { position: '', institution: '' };

  // Common academic title keywords that signal the start is a position, not an institution
  const titlePatterns = /^(professor|prof\.|assistant|associate|lecturer|instructor|postdoc|post-doc|phd|doctoral|research\s+(scientist|fellow|associate|assistant)|visiting|adjunct|emeritus|dean|chair|director|senior\s+lecturer|junior\s+professor)/i;

  const commaIdx = raw.indexOf(',');
  if (commaIdx === -1) {
    // No comma — decide if the whole thing is a position or institution
    if (titlePatterns.test(raw.trim())) {
      return { position: raw.trim(), institution: '' };
    }
    return { position: '', institution: raw.trim() };
  }

  const before = raw.slice(0, commaIdx).trim();
  const after = raw.slice(commaIdx + 1).trim();

  if (titlePatterns.test(before)) {
    return { position: before, institution: after };
  }

  // No recognisable title — treat the whole string as the institution
  return { position: '', institution: raw.trim() };
}

/**
 * Extract dominant themes from a set of publication titles.
 * Returns lowercased bigrams/trigrams that appear frequently.
 */
export function extractTitleThemes(publications: Author['publications'], authorName?: string, fieldTopics?: string[]): string[] {
  const bigramCounts = new Map<string, number>();

  for (const pub of publications) {
    // Skip non-English titles: non-Latin scripts are always excluded; for diacritics,
    // use a ratio check to allow English titles with occasional accented proper nouns
    if (/[\u0400-\u04FF\u4E00-\u9FFF\u3040-\u309F\u30A0-\u30FF\uAC00-\uD7AF]/.test(pub.title)) continue;
    const alphaChars = pub.title.replace(/[^a-zA-ZÀ-ÖØ-öø-ÿĀ-ſ]/g, '');
    const nonAsciiCount = (pub.title.match(/[À-ÖØ-öø-ÿĀ-ſ]/g) || []).length;
    if (alphaChars.length > 0 && nonAsciiCount / alphaChars.length > 0.15) continue;

    const words = pub.title.toLowerCase()
      .replace(/[^a-z\s-]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !THEME_STOP_WORDS.has(w));

    // Only count bigrams — they are far better topic labels than single words.
    // "virtual reality" > "virtual"; "machine learning" > "learning"
    for (let i = 0; i < words.length - 1; i++) {
      const bigram = `${words[i]} ${words[i + 1]}`;
      bigramCounts.set(bigram, (bigramCounts.get(bigram) || 0) + 1);
    }
  }

  // Build a set of author name words to exclude (e.g., "ruyter wetzels")
  const authorWords = new Set<string>();
  if (authorName) {
    for (const part of authorName.toLowerCase().split(/\s+/)) {
      if (part.length > 2) authorWords.add(part);
    }
  }
  // Build a set of exact topic phrases to exclude (avoid repeating field labels as themes)
  const topicPhrases = new Set<string>();
  if (fieldTopics) {
    for (const topic of fieldTopics) {
      topicPhrases.add(topic.toLowerCase().trim());
    }
  }

  // Minimum frequency: ≥2 for small corpora, ≥3 for larger ones (reduces noise)
  const minCount = publications.length >= 50 ? 3 : 2;

  const sorted = Array.from(bigramCounts.entries())
    .filter(([term, count]) => {
      if (count < minCount) return false;
      const words = term.split(' ');
      // Skip bigrams containing author name parts (e.g., "ruyter wetzels")
      if (words.some(w => authorWords.has(w))) return false;
      // Skip bigrams that exactly match a field topic (avoid repeating discipline labels)
      if (topicPhrases.has(term)) return false;
      // Skip bigrams where both words are ≤3 chars (likely noise)
      if (words.every(w => w.length <= 3)) return false;
      // Skip bigrams that are only Latin/non-English characters patterns
      // (heuristic: if both words have no common English letter patterns)
      return true;
    })
    .sort((a, b) => b[1] - a[1]);

  // Deduplicate: skip bigrams that heavily overlap with already-selected ones
  // e.g., if "virtual reality" is selected, skip "augmented virtual"
  const selected: string[] = [];
  for (const [term] of sorted) {
    if (selected.length >= 6) break;
    const words = term.split(' ');
    // Skip if either word in this bigram is already the key word in a selected bigram
    const overlaps = selected.some(s => {
      const sw = s.split(' ');
      return words.some(w => sw.includes(w));
    });
    if (overlaps) continue;
    selected.push(term);
  }
  return selected;
}

/** A method label needs this many distinct titles as evidence before it is stated. */
const METHOD_MIN_TITLES = 2;

/**
 * Infer research methods/approaches from publication titles. A label is only
 * reported when at least METHOD_MIN_TITLES titles support it; a single title
 * ("A survey of the literature on…", "A thought experiment…") is not evidence
 * that the researcher runs surveys or experiments.
 */
export function inferResearchMethods(publications: Author['publications']): string[] {
  // Only use academic paper titles — skip book-like titles, interviews, memoirs
  const academicTitles = publications
    .filter(p => !/\b(interview|memoir|autobiography|biography|lecture|speech|letter|obituary|tribute|foreword|preface|afterword)\b/i.test(p.title))
    .map(p => p.title.toLowerCase());

  // Each pattern: [regex tested against each title, human-readable label].
  // "survey" and "experiment" are deliberately narrow: "a survey of the
  // literature" and "thought experiment" are not empirical methods.
  const methodPatterns: [RegExp, string][] = [
    [/\bmeta[- ]?analy/, 'meta-analysis'],
    [/\brandomized|randomised|\brct\b/, 'randomized controlled trials'],
    [/\b(?:laboratory|lab|field|online|natural|randomi[sz]ed|controlled|choice|conjoint|vignette|behavio(?:u)?ral|quasi)[- ]experiments?\b|\bexperimental (?:study|studies|evidence|investigation|design|research|test|approach|data)\b|\bexperiments\b/, 'experimental methods'],
    [/\blongitudinal\b/, 'longitudinal studies'],
    [/\bcross[- ]?sectional\b/, 'cross-sectional analysis'],
    [/\bsurvey (?:data|evidence|study|studies|research|results|respondents|experiment|findings)\b|\bsurvey of \d|\b(?:online|national|household|panel|consumer|employee|representative) surveys?\b|\bsurveys\b/, 'survey research'],
    [/\binterview(?:s|ing)?\b/, 'interview-based research'],
    [/\bethnograph/, 'ethnographic methods'],
    [/\bqualitative\b/, 'qualitative methods'],
    [/\bcase stud(?:y|ies)\b/, 'case study research'],
    [/\bmachine learning|deep learning|\bneural net/, 'machine learning'],
    [/\bnatural language processing|\bnlp\b/, 'natural language processing'],
    [/\bsimulat(?:ion|ing|e)\b/, 'simulation'],
    [/\bcomputational\b/, 'computational approaches'],
    [/\bstatistical\b/, 'statistical analysis'],
    [/\bregression\b/, 'regression analysis'],
    [/\bstructural equation\b/, 'structural equation modeling'],
    [/\bgrounded theory\b/, 'grounded theory'],
    [/\bsystematic review\b/, 'systematic reviews'],
    [/\bliterature review\b/, 'literature reviews'],
    [/\bempirical\b/, 'empirical analysis'],
    [/\bfield (?:study|experiment|research)\b/, 'field research'],
    [/\baction research\b/, 'action research'],
    [/\bmixed[- ]?method/, 'mixed-methods research'],
    [/\bgenome|genomic|proteomic|transcriptom/, 'genomics/proteomics'],
    [/\bclinical trial/, 'clinical trials'],
    [/\bcohort\b/, 'cohort studies'],
    [/\bnetwork analysis\b/, 'network analysis'],
    [/\btext mining|sentiment analysis/, 'text mining'],
    [/\bbayesian\b/, 'Bayesian methods'],
    [/\bdesign science\b/, 'design science'],
    [/\barchival\b/, 'archival research'],
    [/\beconometric/, 'econometric analysis'],
    [/\bpanel data\b/, 'panel data analysis'],
    [/\binstrumental variable/, 'instrumental variable methods'],
    [/\bdifference[- ]?in[- ]?difference/, 'difference-in-differences'],
  ];

  // "Thought experiments" are philosophy, not an empirical method.
  const NOT_EVIDENCE: Partial<Record<string, RegExp>> = {
    'experimental methods': /\bthought experiments?\b/,
  };

  const detected: string[] = [];
  for (const [regex, label] of methodPatterns) {
    const exclude = NOT_EVIDENCE[label];
    const supporting = academicTitles.filter(t => regex.test(t) && !(exclude && exclude.test(t))).length;
    if (supporting >= METHOD_MIN_TITLES) {
      detected.push(label);
    }
  }
  return detected.slice(0, 4); // Cap at 4 to keep the sentence readable
}

/**
 * Infer an academic discipline label from the affiliation and/or topics.
 * E.g. "Assistant Professor in Marketing" → "Marketing"
 *      "Department of Computer Science" → "Computer Science"
 */
export function inferDiscipline(affiliation: string, topicNames: string[]): string | null {
  // Try to extract from affiliation: "Professor of/in X", "Department of X"
  // Prefer position-based patterns (more reliable than institution-based)
  const positionPatterns = [
    /(?:professor|prof\.?)\s+(?:of|in|for)\s+(.+?)(?:\s*[,;]|$)/i,
    /(?:department|dept\.?)\s+(?:of|in)\s+(.+?)(?:\s*[,;]|$)/i,
  ];
  for (const pattern of positionPatterns) {
    const match = affiliation.match(pattern);
    if (match) {
      const field = match[1].trim().replace(/\s+at\s+.*$/i, '');
      // Reject if it looks like an institution name rather than a discipline
      if (field.length > 2 && field.length < 60 && !/\b(university|institute|college|school|center|centre|lab|studies)\b/i.test(field)) {
        return field;
      }
    }
  }
  // Fall back to first topic if it looks like a discipline (short, not too specific)
  if (topicNames.length > 0) {
    const first = topicNames[0];
    if (first.split(/\s+/).length <= 5) return first;
  }
  return null;
}
