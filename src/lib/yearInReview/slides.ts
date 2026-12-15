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
  | { id: 'academicAge'; year: number; years: number; since: number; total: number }
  | { id: 'evergreen'; year: number; paperYear: number; age: number; title: string; venue: string; citations: number }
  | { id: 'loyal'; name: string; papers: number; since: number | null }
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

/** Most slides in one story, summary included (keeps the video within 30 s). */
export const MAX_STORY_SLIDES = 10;

/**
 * When a story has more slides than MAX_STORY_SLIDES, these go first, weakest
 * first. The career paper count goes first because the academic-age slide
 * repeats it.
 */
const DROP_ORDER: StorySlideId[] = ['total', 'loyal', 'evergreen', 'academicAge', 'network', 'milestone', 'coauthors', 'career', 'mostCited', 'citations', 'published'];

/** Trim a slide list to MAX_STORY_SLIDES, dropping the weakest slides first. */
export function capStorySlides(slides: StorySlide[]): StorySlide[] {
  let out = slides;
  for (const id of DROP_ORDER) {
    if (out.length <= MAX_STORY_SLIDES) break;
    out = out.filter(s => s.id !== id);
  }
  return out.length > MAX_STORY_SLIDES ? [...out.slice(0, MAX_STORY_SLIDES - 1), out[out.length - 1]] : out;
}

/**
 * The story as played: every candidate slide, minus the hidden ones, trimmed
 * to MAX_STORY_SLIDES. Hiding a slide can let a dropped one back in.
 */
export function buildStorySlides(r: YearInReview, hidden: StorySlideId[] = []): StorySlide[] {
  return capStorySlides(applyHidden(buildAllStorySlides(r), hidden));
}

/** Every slide a review could have, in order, with empty ones left out (uncapped). */
export function buildAllStorySlides(r: YearInReview): StorySlide[] {
  const slides: StorySlide[] = [{ id: 'intro', name: r.name, year: r.year }];

  // One "first" badge at most, right after the intro.
  if (r.firsts.length > 0) slides.push({ id: 'milestone', year: r.year, kind: r.firsts[0] });

  if (r.publicationsThisYear > 0) {
    slides.push({ id: 'published', year: r.year, count: r.publicationsThisYear, topVenue: r.topVenue });
  }
  if (r.totalPublications > 0) {
    slides.push({ id: 'total', total: r.totalPublications, since: r.firstPublicationYear });
  }
  if (r.academicAge !== null && r.academicAge > 0 && r.firstPublicationYear) {
    slides.push({ id: 'academicAge', year: r.year, years: r.academicAge, since: r.firstPublicationYear, total: r.totalPublications });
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
  if (r.evergreenPaper && r.evergreenPaper.citations > 0 && r.evergreenPaper.title.trim()) {
    slides.push({
      id: 'evergreen',
      year: r.year,
      paperYear: r.evergreenPaper.year,
      age: r.year - r.evergreenPaper.year,
      title: displayTitle(r.evergreenPaper.title),
      venue: venueDisplayName(r.evergreenPaper.venue ?? ''),
      citations: r.evergreenPaper.citations,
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
  if (r.loyalCoAuthor && r.loyalCoAuthor.papers >= 2) {
    slides.push({ id: 'loyal', name: r.loyalCoAuthor.name, papers: r.loyalCoAuthor.papers, since: r.loyalCoAuthor.since });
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
    academicAge: year - 2014,
    evergreenPaper: {
      title: 'Defaults, inertia and the shopping cart',
      authors: ['A. Researcher', 'J. de Vries'],
      venue: 'Journal of Marketing Research',
      year: 2015,
      citations: 312,
      url: '',
    },
    loyalCoAuthor: { name: 'J. de Vries', papers: 9, since: 2016 },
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
  { id: 'academicAge', label: 'Academic age' },
  { id: 'evergreen', label: 'Evergreen paper' },
  { id: 'loyal', label: 'Most loyal co-author' },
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
    academicAge: has('academicAge') ? null : r.academicAge,
    evergreenPaper: has('evergreen') ? null : r.evergreenPaper,
    loyalCoAuthor: has('loyal') ? null : r.loyalCoAuthor,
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
