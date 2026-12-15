import { venueDisplayName } from '../../utils/venue';
import { buildHighlights, displayTitle, type CoAuthorThisYear, type Milestone, type YearInReview } from './compute';
import { MAX_TOP_VENUES, MAX_TRADING_CARDS, MIN_STREAK, type Archetype, type CareerYear, type CoAuthorCard, type QuizOption, type Trophy, type VenueCount } from './insights';
import { buildNetwork, type NetworkLayout } from './network';
import type { YearExtras } from './openalexExtras';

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
  | { id: 'coauthors'; year: number; count: number; newCount: number; people: CoAuthorThisYear[]; more: number; everyone: CoAuthorThisYear[] }
  | { id: 'network'; year: number; owner: string; count: number; network: NetworkLayout }
  | { id: 'career'; totalCitations: number; hIndex: number }
  | { id: 'academicAge'; year: number; years: number; since: number; total: number }
  | { id: 'evergreen'; year: number; paperYear: number; age: number; title: string; venue: string; citations: number }
  | { id: 'loyal'; name: string; papers: number; since: number | null }
  | { id: 'cards'; cards: CoAuthorCard[]; all: CoAuthorCard[] }
  | { id: 'archetype'; archetype: Archetype }
  | { id: 'streak'; year: number; years: number; since: number }
  | { id: 'trophies'; year: number; trophies: Trophy[] }
  | { id: 'venues'; year: number; scope: 'year' | 'career'; venues: VenueCount[]; all: VenueCount[] }
  | { id: 'timeMachine'; year: number; series: CareerYear[] }
  | { id: 'quiz'; year: number; options: QuizOption[]; answer: number }
  | { id: 'book'; year: number; title: string; keywords: string[]; papers: number }
  // OpenAlex extras: only when that data was ready as the story opened.
  | { id: 'fans'; year: number; fans: Array<{ name: string; citations: number }> }
  | { id: 'references'; year: number; median: number; oldest: { title: string; year: number } | null; sampled: number }
  | { id: 'topics'; year: number; topics: Array<{ name: string; works: number }> }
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

/**
 * Most slides in one on-screen story, summary included. The story moves on
 * only when the viewer taps, so it can be longer than the video.
 */
export const MAX_STORY_SLIDES = 16;

/** Most slides in the video, summary included (keeps it within 30 s). */
export const VIDEO_MAX_SLIDES = 10;

/**
 * Slides fed by OpenAlex rather than the profile itself. They arrive late (or
 * not at all), so they are optional extras: never in the video, and the first
 * to go when the story is over its cap, so they never push out a regular slide.
 */
export const OPENALEX_SLIDES: StorySlideId[] = ['fans', 'references', 'topics'];

/** Slides that never appear in the video: interactive ones and the OpenAlex extras. */
export const NON_VIDEO_SLIDES: StorySlideId[] = ['quiz', ...OPENALEX_SLIDES];

/** A fan needs at least this many citing papers in the year to be shown. */
export const MIN_FAN_CITATIONS = 2;
export const MAX_FANS = 3;
/** Fewest dated references behind a "reference age" slide. */
export const MIN_REFERENCES_SAMPLED = 10;
export const MAX_TOPICS = 3;

/**
 * When a story has more slides than MAX_STORY_SLIDES, these go first, weakest
 * first. The optional OpenAlex slides go before any regular one (fans last of
 * the three), so they only ever fill free room. Then the career paper count,
 * because the academic-age slide repeats it; the loyal co-author is also the
 * first trading card.
 */
const DROP_ORDER: StorySlideId[] = ['references', 'topics', 'fans', 'total', 'loyal', 'timeMachine', 'evergreen', 'network', 'streak', 'academicAge', 'venues', 'book', 'milestone', 'trophies', 'quiz', 'cards', 'archetype', 'coauthors', 'career', 'mostCited', 'citations', 'published'];

/** The video's own drop order: the fixed best subset of what the story shows. */
const VIDEO_DROP_ORDER: StorySlideId[] = ['total', 'loyal', 'timeMachine', 'streak', 'venues', 'evergreen', 'network', 'academicAge', 'book', 'milestone', 'trophies', 'cards', 'coauthors', 'archetype', 'career', 'mostCited', 'citations', 'published'];

function capWith(slides: StorySlide[], max: number, order: StorySlideId[]): StorySlide[] {
  let out = slides;
  for (const id of order) {
    if (out.length <= max) break;
    out = out.filter(s => s.id !== id);
  }
  return out.length > max ? [...out.slice(0, max - 1), out[out.length - 1]] : out;
}

/**
 * Trim a slide list to MAX_STORY_SLIDES regular slides, dropping the weakest
 * first. The OpenAlex slides come on top of that cap, in their place, so they
 * never push out a regular slide and the regular story (and therefore the
 * video) is exactly what it would be without them.
 */
export function capStorySlides(slides: StorySlide[]): StorySlide[] {
  const base = slides.filter(s => !OPENALEX_SLIDES.includes(s.id));
  if (base.length <= MAX_STORY_SLIDES) return slides;
  const keep = new Set<StorySlide>(capWith(base, MAX_STORY_SLIDES, DROP_ORDER));
  return slides.filter(s => keep.has(s) || OPENALEX_SLIDES.includes(s.id));
}

/**
 * The slides the video plays: the story's slides without the interactive
 * ones, trimmed to VIDEO_MAX_SLIDES with the video's drop order. Idempotent.
 */
export function videoStorySlides(slides: StorySlide[]): StorySlide[] {
  return capWith(slides.filter(s => !NON_VIDEO_SLIDES.includes(s.id)), VIDEO_MAX_SLIDES, VIDEO_DROP_ORDER);
}

/**
 * The story as played: every candidate slide, minus the hidden ones, trimmed
 * to MAX_STORY_SLIDES. Hiding a slide can let a dropped one back in.
 */
export function buildStorySlides(r: YearInReview, hidden: StorySlideId[] = [], extras: YearExtras | null = null): StorySlide[] {
  return capStorySlides(applyHidden(buildAllStorySlides(r, extras), hidden));
}

const posInt = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/**
 * The three OpenAlex slides, each only when its data clears the bar. Defensive
 * about shape: anything malformed leaves that slide out rather than failing.
 */
export function openAlexSlides(year: number, extras: YearExtras | null | undefined): {
  fans: Extract<StorySlide, { id: 'fans' }> | null;
  references: Extract<StorySlide, { id: 'references' }> | null;
  topics: Extract<StorySlide, { id: 'topics' }> | null;
} {
  const none = { fans: null, references: null, topics: null };
  if (!extras || typeof extras !== 'object') return none;
  try {
    const fans = (Array.isArray(extras.biggestFans) ? extras.biggestFans : [])
      .map(f => ({ name: text(f?.name), citations: f?.citations }))
      .filter((f): f is { name: string; citations: number } => !!f.name && posInt(f.citations) && f.citations >= MIN_FAN_CITATIONS)
      .map(f => ({ name: f.name, citations: Math.round(f.citations) }))
      .sort((a, b) => b.citations - a.citations)
      .slice(0, MAX_FANS);

    const ra = extras.referenceAge;
    const median = ra && typeof ra.median === 'number' && Number.isFinite(ra.median) && ra.median >= 0 ? Math.round(ra.median) : null;
    const sampled = ra && posInt(ra.sampled) ? ra.sampled : 0;
    const oldestTitle = text(ra?.oldest?.title);
    const oldestYear = ra?.oldest?.year;
    const oldest = oldestTitle && posInt(oldestYear) && oldestYear <= year ? { title: displayTitle(oldestTitle), year: oldestYear } : null;

    const topics = (Array.isArray(extras.topTopics) ? extras.topTopics : [])
      .map(t => ({ name: text(t?.name), works: t?.works }))
      .filter((t): t is { name: string; works: number } => !!t.name && posInt(t.works))
      .map(t => ({ name: t.name, works: Math.round(t.works) }))
      .slice(0, MAX_TOPICS);

    return {
      fans: fans.length ? { id: 'fans', year, fans } : null,
      references: median !== null && sampled >= MIN_REFERENCES_SAMPLED ? { id: 'references', year, median, oldest, sampled } : null,
      topics: topics.length ? { id: 'topics', year, topics } : null,
    };
  } catch {
    return none;
  }
}

/**
 * Every slide a review could have, in order, with empty ones left out
 * (uncapped). `extras` adds the OpenAlex slides; without it the list is
 * exactly what it was before they existed.
 */
export function buildAllStorySlides(r: YearInReview, extras: YearExtras | null = null): StorySlide[] {
  const oa = openAlexSlides(r.year, extras);
  const slides: StorySlide[] = [{ id: 'intro', name: r.name, year: r.year }];

  // One "first" badge at most, right after the intro.
  if (r.firsts.length > 0) slides.push({ id: 'milestone', year: r.year, kind: r.firsts[0] });

  if (r.publicationsThisYear > 0) {
    slides.push({ id: 'published', year: r.year, count: r.publicationsThisYear, topVenue: r.topVenue });
  }
  if (r.book && r.book.title.trim()) {
    slides.push({ id: 'book', year: r.year, title: r.book.title, keywords: r.book.keywords, papers: r.book.papers });
  }
  if (oa.topics) slides.push(oa.topics);
  if (r.totalPublications > 0) {
    slides.push({ id: 'total', total: r.totalPublications, since: r.firstPublicationYear });
  }
  if (r.academicAge !== null && r.academicAge > 0 && r.firstPublicationYear) {
    slides.push({ id: 'academicAge', year: r.year, years: r.academicAge, since: r.firstPublicationYear, total: r.totalPublications });
  }
  if (r.careerSeries.length >= 3 && r.careerSeries.some(c => c.papers > 0 || c.citations > 0)) {
    slides.push({ id: 'timeMachine', year: r.year, series: r.careerSeries });
  }
  if (r.streak >= MIN_STREAK) {
    slides.push({ id: 'streak', year: r.year, years: r.streak, since: r.year - r.streak + 1 });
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
  if (r.quiz && r.quiz.options.length >= 2) {
    slides.push({ id: 'quiz', year: r.year, options: r.quiz.options, answer: r.quiz.answer });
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
  if (oa.fans) slides.push(oa.fans);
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
  if (r.trophies.length > 0) {
    slides.push({ id: 'trophies', year: r.year, trophies: r.trophies });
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
      everyone: r.coAuthors,
    });
  }
  if (r.coAuthors.length >= 2) {
    slides.push({ id: 'network', year: r.year, owner: r.name, count: r.coAuthors.length, network: buildNetwork(r.name, r.coAuthors, r.coAuthorPapers) });
  }
  if (r.coAuthorCards.length >= 2) {
    slides.push({ id: 'cards', cards: r.coAuthorCards.slice(0, MAX_TRADING_CARDS), all: r.coAuthorCards });
  }
  if (r.loyalCoAuthor && r.loyalCoAuthor.papers >= 2) {
    slides.push({ id: 'loyal', name: r.loyalCoAuthor.name, papers: r.loyalCoAuthor.papers, since: r.loyalCoAuthor.since });
  }
  if (r.topVenues && r.topVenues.venues.length >= 2) {
    slides.push({ id: 'venues', year: r.year, scope: r.topVenues.scope, venues: r.topVenues.venues.slice(0, MAX_TOP_VENUES), all: r.topVenues.venues });
  }
  if (oa.references) slides.push(oa.references);
  if (r.archetype) {
    slides.push({ id: 'archetype', archetype: r.archetype });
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
    coAuthorCards: [
      { name: 'J. de Vries', papers: 9, citations: 640, since: 2016 },
      { name: 'K. Brandt', papers: 6, citations: 212, since: 2018 },
      { name: 'P. Moreau', papers: 3, citations: 148, since: 2017 },
      { name: 'M. Okafor', papers: 3, citations: 31, since: year },
      { name: 'R. Silva', papers: 2, citations: 35, since: 2021 },
      { name: 'L. Jansen', papers: 1, citations: 5, since: year },
      { name: 'S. Tanaka', papers: 1, citations: 0, since: year },
    ],
    archetype: { id: 'steady-hand', n: 12, of: year - 2014 + 1, since: 2014 },
    streak: year - 2018 + 1,
    trophies: [
      { kind: 'ranked', venue: 'Journal of Consumer Research' },
      { kind: 'paper', threshold: 250, title: 'Defaults, inertia and the shopping cart' },
      { kind: 'citations', threshold: 1000, thisYear: false },
    ],
    topVenues: {
      scope: 'year',
      venues: [
        { name: 'Journal of Consumer Research', papers: 2 },
        { name: 'Journal of Marketing', papers: 1 },
        { name: 'Journal of Marketing Research', papers: 1 },
      ],
    },
    careerSeries: exampleCareer(year),
    quiz: {
      options: [
        { title: 'Default effects in subscription markets', citations: 11 },
        { title: 'When nudges travel: a field experiment on default effects across markets', citations: 23 },
        { title: 'Choice architecture for sustainable diets', citations: 6 },
      ],
      answer: 1,
    },
    book: { title: "Default: The Director's Cut", keywords: ['Default'], papers: 4 },
  };
}

/** The example researcher's papers and citations per year, 2014 to `year`. */
function exampleCareer(year: number): CareerYear[] {
  const papers = [1, 2, 3, 0, 3, 3, 4, 3, 4, 4, 3, 4, 4];
  const citations = [0, 2, 8, 15, 24, 31, 38, 42, 76, 118, 164, 212, 196];
  const out: CareerYear[] = [];
  for (let y = 2014; y <= year; y++) {
    const back = year - y;
    const i = papers.length - 1 - back;
    out.push({ year: y, papers: i >= 0 ? papers[i] : 0, citations: i >= 0 ? citations[i] : 0 });
  }
  return out;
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
  { id: 'book', label: 'Your year as a book' },
  { id: 'timeMachine', label: 'Time machine' },
  { id: 'streak', label: 'Publishing streak' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'trophies', label: 'Trophy case' },
  { id: 'cards', label: 'Co-author cards' },
  { id: 'venues', label: 'Top venues' },
  { id: 'archetype', label: 'Researcher type' },
  { id: 'fans', label: 'Biggest fans' },
  { id: 'references', label: 'Age of your references' },
  { id: 'topics', label: 'Your year in topics' },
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
