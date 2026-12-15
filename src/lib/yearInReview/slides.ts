import { venueDisplayName } from '../../utils/venue';
import { buildHighlights, displayTitle, type CoAuthorThisYear, type Milestone, type YearInReview } from './compute';
import { buildNetwork, type NetworkLayout } from './network';

/**
 * The "unwrapped" story: the year in review as a sequence of full-screen
 * slides. Pure data, shared by the on-screen story player and the video
 * recorder so both say exactly the same thing.
 *
 * A slide whose number is missing or zero is left out rather than shown as
 * "0": the story celebrates what happened, and the static card still carries
 * the complete picture.
 */
export type StorySlide =
  | { id: 'intro'; name: string; year: number }
  | { id: 'milestone'; year: number; kind: Milestone }
  | { id: 'published'; year: number; count: number; topVenue: string | null }
  | { id: 'total'; total: number; since: number | null }
  | { id: 'citations'; year: number; count: number; partial: boolean; growthPct: number | null; lastYearCount: number | null; series: Array<{ year: number; citations: number }> }
  | { id: 'mostCited'; year: number; title: string; venue: string; citations: number }
  | { id: 'coauthors'; year: number; count: number; newCount: number; people: CoAuthorThisYear[]; more: number }
  | { id: 'network'; year: number; owner: string; count: number; network: NetworkLayout }
  | { id: 'career'; totalCitations: number; hIndex: number }
  | { id: 'summary'; year: number };

export type StorySlideId = StorySlide['id'];

/** Most names the co-author slide lists; the rest become "+N more". */
export const MAX_COAUTHOR_NAMES = 30;

export function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/** First name for friendly copy, skipping titles such as "Dr." or "Prof.". */
export function firstName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(p => !/^(dr|prof|professor|mr|mrs|ms|mx)\.?$/i.test(p));
  const first = parts[0] ?? name.trim();
  // An initial ("A.") is not a name to address someone by.
  return /^\p{L}\.?$/u.test(first) ? name.trim() : first;
}

/** The slides for a review, in order, with empty ones left out. */
export function buildStorySlides(r: YearInReview): StorySlide[] {
  const slides: StorySlide[] = [{ id: 'intro', name: r.name, year: r.year }];

  // One "first" badge at most, right after the intro.
  if (r.firsts.length > 0) slides.push({ id: 'milestone', year: r.year, kind: r.firsts[0] });

  if (r.publicationsThisYear > 0) {
    slides.push({ id: 'published', year: r.year, count: r.publicationsThisYear, topVenue: r.topVenue });
  }
  if (r.totalPublications > 0) {
    slides.push({ id: 'total', total: r.totalPublications, since: r.firstPublicationYear });
  }
  if (r.citationsThisYear !== null && r.citationsThisYear > 0) {
    slides.push({
      id: 'citations',
      year: r.year,
      count: r.citationsThisYear,
      partial: r.partial,
      growthPct: r.citationGrowthPct,
      lastYearCount: r.citationsLastYear,
      series: r.citationSeries,
    });
  }
  if (r.mostCitedThisYear && r.mostCitedThisYear.citations > 0 && r.mostCitedThisYear.title.trim()) {
    slides.push({
      id: 'mostCited',
      year: r.year,
      title: displayTitle(r.mostCitedThisYear.title),
      venue: venueDisplayName(r.mostCitedThisYear.venue ?? ''),
      citations: r.mostCitedThisYear.citations,
    });
  }
  if (r.coAuthorsThisYear > 0) {
    const people = r.coAuthors.slice(0, MAX_COAUTHOR_NAMES);
    slides.push({
      id: 'coauthors',
      year: r.year,
      count: r.coAuthorsThisYear,
      newCount: r.newCoAuthors.length,
      people,
      more: Math.max(0, r.coAuthorsThisYear - people.length),
    });
  }
  if (r.coAuthors.length >= 2) {
    slides.push({ id: 'network', year: r.year, owner: r.name, count: r.coAuthors.length, network: buildNetwork(r.name, r.coAuthors, r.coAuthorPapers) });
  }
  if (r.totalCitations > 0 || r.hIndex > 0) {
    slides.push({ id: 'career', totalCitations: r.totalCitations, hIndex: r.hIndex });
  }
  slides.push({ id: 'summary', year: r.year });
  return slides;
}

/**
 * Example review for the landing page preview: the same fictional researcher
 * as the example portfolio card, never a real person.
 */
export function exampleReview(year: number = new Date().getFullYear()): YearInReview {
  const series = [42, 76, 118, 164, 212, 196].map((citations, i) => ({ year: year - 5 + i, citations }));
  return {
    year,
    partial: true,
    name: 'Dr. A. Researcher',
    affiliation: 'Department of Marketing, Your University',
    publicationsThisYear: 4,
    topVenue: 'Journal of Consumer Research',
    citationsThisYear: 196,
    citationsLastYear: 212,
    citationGrowthPct: -8,
    newCoAuthors: ['M. Okafor', 'L. Jansen', 'S. Tanaka'],
    coAuthorsThisYear: 7,
    coAuthors: [
      { name: 'M. Okafor', papers: 3, firstTime: true },
      { name: 'J. de Vries', papers: 2, firstTime: false },
      { name: 'K. Brandt', papers: 2, firstTime: false },
      { name: 'L. Jansen', papers: 1, firstTime: true },
      { name: 'P. Moreau', papers: 1, firstTime: false },
      { name: 'R. Silva', papers: 1, firstTime: false },
      { name: 'S. Tanaka', papers: 1, firstTime: true },
    ],
    coAuthorPapers: [[0, 1], [0, 2, 3], [0, 1, 2], [4, 5, 6]],
    mostCitedThisYear: {
      title: 'When nudges travel: a field experiment on default effects across markets',
      authors: ['A. Researcher', 'M. Okafor'],
      venue: 'Journal of Consumer Research',
      year,
      citations: 23,
      url: '',
    },
    totalCitations: 1284,
    hIndex: 17,
    totalPublications: 38,
    firstPublicationYear: 2014,
    citationSeries: series,
    highlights: [
      `4 new publications in ${year}, including work in Journal of Consumer Research`,
      `196 citations received in ${year} so far`,
      `7 co-authors in ${year}, including M. Okafor, J. de Vries and K. Brandt (3 for the first time)`,
    ],
    firsts: [],
  };
}

/** Slides the researcher may leave out of their story, card and video. */
export const HIDEABLE_SLIDES: Array<{ id: StorySlideId; label: string }> = [
  { id: 'milestone', label: 'Milestone badge' },
  { id: 'published', label: 'New papers' },
  { id: 'total', label: 'Career papers' },
  { id: 'citations', label: 'Citations this year' },
  { id: 'mostCited', label: 'Most cited paper' },
  { id: 'coauthors', label: 'Co-authors' },
  { id: 'network', label: 'Network' },
  { id: 'career', label: 'All-time numbers' },
];
const HIDEABLE_IDS = new Set<string>(HIDEABLE_SLIDES.map(h => h.id));

/** ?hide=citations,career from a URL search string (unknown ids ignored). */
export function parseHidden(search: string): StorySlideId[] {
  const raw = new URLSearchParams(search).get('hide') ?? '';
  const out: StorySlideId[] = [];
  for (const part of raw.split(',')) {
    const id = part.trim();
    if (HIDEABLE_IDS.has(id) && !out.includes(id as StorySlideId)) out.push(id as StorySlideId);
  }
  return out;
}

/** Stable, URL-friendly form of a hidden set ('' when nothing is hidden). */
export function serializeHidden(hidden: StorySlideId[]): string {
  return HIDEABLE_SLIDES.map(h => h.id).filter(id => hidden.includes(id)).join(',');
}

export function applyHidden(slides: StorySlide[], hidden: StorySlideId[]): StorySlide[] {
  if (hidden.length === 0) return slides;
  return slides.filter(s => !HIDEABLE_IDS.has(s.id) || !hidden.includes(s.id));
}

/**
 * The review as the card should show it with some slides hidden: hidden
 * facts leave the highlight lines, and hidden citations leave the card's
 * stats and chart too.
 */
export function maskReview(r: YearInReview, hidden: StorySlideId[]): YearInReview {
  if (hidden.length === 0) return r;
  const has = (id: StorySlideId) => hidden.includes(id);
  const noCitations = has('citations');
  const variant: YearInReview = {
    ...r,
    publicationsThisYear: has('published') ? 0 : r.publicationsThisYear,
    topVenue: has('published') ? null : r.topVenue,
    citationsThisYear: noCitations ? null : r.citationsThisYear,
    citationsLastYear: noCitations ? null : r.citationsLastYear,
    citationGrowthPct: noCitations ? null : r.citationGrowthPct,
    citationSeries: noCitations ? [] : r.citationSeries,
    mostCitedThisYear: has('mostCited') ? null : r.mostCitedThisYear,
    newCoAuthors: has('coauthors') ? [] : r.newCoAuthors,
    coAuthorsThisYear: has('coauthors') ? 0 : r.coAuthorsThisYear,
    coAuthors: has('coauthors') ? [] : r.coAuthors,
    coAuthorPapers: has('coauthors') ? [] : r.coAuthorPapers,
    firstPublicationYear: has('total') || has('career') ? null : r.firstPublicationYear,
    firsts: has('milestone') ? [] : r.firsts,
  };
  const highlights = buildHighlights(variant).filter(line => !(has('published') && line.startsWith('No new publications')));
  return {
    ...r,
    citationsThisYear: variant.citationsThisYear,
    citationsLastYear: variant.citationsLastYear,
    citationGrowthPct: variant.citationGrowthPct,
    citationSeries: variant.citationSeries,
    mostCitedThisYear: variant.mostCitedThisYear,
    firsts: variant.firsts,
    highlights,
  };
}
