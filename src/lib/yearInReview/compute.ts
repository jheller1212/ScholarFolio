import type { Author, Publication } from '../../types/scholar';
import { coAuthorsOf } from '../../utils/authorIdentity';
import { cleanOwnerName } from '../../utils/coAuthorCounts';
import { isFormallyPublished, venueDisplayName } from '../../utils/venue';
import {
  buildQuiz,
  careerSeries,
  coAuthorCards,
  publicationStreak,
  researcherArchetype,
  topVenues,
  trophyCase,
  yearAsBook,
  type Archetype,
  type BookTitle,
  type CareerYear,
  type CoAuthorCard,
  type Quiz,
  type TopVenues,
  type Trophy,
} from './insights';
import { PersonIndex, surnameKey } from './people';

/**
 * "Year in review": a researcher's year, Spotify-Wrapped style, computed from
 * the profile already on screen. Pure and deterministic so it can be tested
 * and rendered the same way on the page, in the PNG card and in the caption.
 *
 * Framing follows the product's rule: numbers are context, not verdict. Every
 * figure is something the researcher did or received; nothing is ranked or
 * compared with anyone else.
 */
export interface YearInReview {
  year: number;
  /** True when the year is still running: citation counts are "so far". */
  partial: boolean;
  name: string;
  affiliation: string;
  publicationsThisYear: number;
  /** Most frequent venue among this year's publications, if any. */
  topVenue: string | null;
  /** Citations received this year according to the citation graph; null when
   *  the profile has no per-year graph (then we don't guess). */
  citationsThisYear: number | null;
  citationsLastYear: number | null;
  /** Percent change vs last year; null when either side is missing or last
   *  year was zero. */
  citationGrowthPct: number | null;
  /** Co-authors on this year's papers who are on none of the researcher's
   *  earlier formally published items (preprints and working papers do not count). */
  newCoAuthors: string[];
  coAuthorsThisYear: number;
  /** Everyone who co-authored this year's papers (owner, "..." and "Unknown"
   *  excluded, spelling variants merged), most shared papers first. */
  coAuthors: CoAuthorThisYear[];
  /** For each of this year's papers, the indices into `coAuthors` of its
   *  co-authors (papers without co-authors are left out). */
  coAuthorPapers: number[][];
  /** This year's publication with the most citations (any count, incl. 0). */
  mostCitedThisYear: Publication | null;
  /** Career totals for context. */
  totalCitations: number;
  hIndex: number;
  totalPublications: number;
  firstPublicationYear: number | null;
  /** Citation graph for the last six years ending in `year`, oldest first. */
  citationSeries: Array<{ year: number; citations: number }>;
  /** Short, honest highlight lines for the card. */
  highlights: string[];
  /** "Firsts" that are true this year, most notable first. Never comparisons. */
  firsts: Milestone[];
  /** Whole years from the first indexed publication to `year`; null when the
   *  first paper is this year (or later) or there is no dated paper. */
  academicAge: number | null;
  /** The oldest paper (at least EVERGREEN_MIN_AGE years old) that is still
   *  cited: earliest year first, most citations within that year. */
  evergreenPaper: Publication | null;
  /** The co-author on the most of the researcher's papers, career-wide
   *  (at least two shared papers). */
  loyalCoAuthor: LoyalCoAuthor | null;
  /** Career co-authors as trading cards, most shared papers first (full list). */
  coAuthorCards: CoAuthorCard[];
  /** The researcher's playful primary type, from their own record. */
  archetype: Archetype | null;
  /** Consecutive years ending in `year` with at least one paper. */
  streak: number;
  /** Up to four achievements. */
  trophies: Trophy[];
  /** Venues used most, this year or career-wide (full list). */
  topVenues: TopVenues | null;
  /** Papers and citations per year since the first paper ([] for short careers). */
  careerSeries: CareerYear[];
  /** Guess-first quiz before the most-cited reveal. */
  quiz: Quiz | null;
  /** The year as a book title, from its paper titles. */
  book: BookTitle | null;
}

export interface LoyalCoAuthor {
  name: string;
  /** Papers shared with the researcher, all years up to the review year. */
  papers: number;
  /** Year of the first shared paper, when known. */
  since: number | null;
}

/** Youngest a paper can be to count as "evergreen". */
export const EVERGREEN_MIN_AGE = 5;

/** Years since the first indexed paper, or null when that is not a story. */
export function academicAgeOf(firstPublicationYear: number | null, year: number): number | null {
  if (!firstPublicationYear || firstPublicationYear >= year) return null;
  return year - firstPublicationYear;
}

/** The most cited paper at least EVERGREEN_MIN_AGE years before `year`
 *  (the older one on a tie): the classic that keeps being cited, not merely
 *  the oldest paper that ever picked up a citation. */
export function findEvergreenPaper(pubs: Publication[], year: number): Publication | null {
  let best: Publication | null = null;
  for (const p of pubs) {
    if (!(p.year > 1900) || p.year > year - EVERGREEN_MIN_AGE || !(p.citations > 0) || !p.title.trim()) continue;
    if (!best || p.citations > best.citations || (p.citations === best.citations && p.year < best.year)) best = p;
  }
  return best;
}

/** Most frequent co-author across the researcher's papers up to `year`. */
export function findLoyalCoAuthor(pubs: Publication[], owner: string, year: number): LoyalCoAuthor | null {
  const people = new PersonIndex();
  const counts: number[] = [];
  const since: Array<number | null> = [];
  for (const p of pubs) {
    if (p.year > year) continue;
    const seen = new Set<number>();
    for (const n of coAuthorsOf(p.authors, owner)) {
      const i = people.add(n);
      if (seen.has(i)) continue;
      seen.add(i);
      counts[i] = (counts[i] ?? 0) + 1;
      if (p.year > 1900) since[i] = since[i] ? Math.min(since[i] as number, p.year) : p.year;
    }
  }
  let best = -1;
  people.names.forEach((name, i) => {
    const n = counts[i] ?? 0;
    if (best < 0 || n > (counts[best] ?? 0) || (n === counts[best] && name.localeCompare(people.names[best], 'en') < 0)) best = i;
  });
  if (best < 0 || (counts[best] ?? 0) < 2) return null;
  return { name: people.names[best], papers: counts[best], since: since[best] ?? null };
}

export interface CoAuthorThisYear {
  name: string;
  /** Papers shared with the researcher this year. */
  papers: number;
  /** True when this person is on none of the researcher's earlier formally published items. */
  firstTime: boolean;
}

/** Longest title shown in full; longer ones are cut at a word with an ellipsis. */
export const MAX_TITLE_CHARS = 300;

/** The paper title as the story and card show it: whole, unless it is extreme. */
export function displayTitle(title: string): string {
  const t = title.trim().replace(/\s+/g, ' ');
  if (t.length <= MAX_TITLE_CHARS) return t;
  const cut = t.slice(0, MAX_TITLE_CHARS - 1);
  const atWord = cut.lastIndexOf(' ');
  return `${(atWord > MAX_TITLE_CHARS * 0.8 ? cut.slice(0, atWord) : cut).replace(/[\s,;:.]+$/, '')}…`;
}

/**
 * Surnames shared by too many researchers for a surname match to mean "the
 * same person". Everything shorter than five letters is treated the same way.
 */
const COMMON_SURNAMES = new Set([
  'zhang', 'huang', 'zhao', 'zhou', 'smith', 'brown', 'jones', 'kumar', 'singh',
  'nguyen', 'garcia', 'martin', 'muller', 'mueller', 'schmidt', 'schneider',
  'fischer', 'weber', 'meyer', 'wagner', 'becker', 'hoffmann', 'johnson',
  'williams', 'miller', 'davis', 'wilson', 'taylor', 'thomas', 'moore',
  'anderson', 'jackson', 'white', 'harris', 'clark', 'lewis', 'robinson',
  'walker', 'young', 'allen', 'wright', 'scott', 'green', 'baker', 'adams',
  'nelson', 'hill', 'campbell', 'mitchell', 'roberts', 'carter', 'phillips',
  'evans', 'turner', 'torres', 'parker', 'collins', 'edwards', 'stewart',
  'morris', 'murphy', 'rodriguez', 'martinez', 'hernandez', 'lopez',
  'gonzalez', 'perez', 'sanchez', 'ramirez', 'rossi', 'russo', 'ferrari',
  'esposito', 'bianchi', 'romano', 'colombo', 'ricci', 'jansen', 'janssen',
  'dejong', 'devries', 'peeters', 'visser', 'bakker', 'smit', 'meijer',
  'mulder', 'bos', 'yamamoto', 'tanaka', 'watanabe', 'suzuki', 'takahashi',
  'sato', 'nakamura', 'kobayashi', 'ahmed', 'ahmad', 'khan', 'hassan',
  'ali', 'sharma', 'gupta', 'patel', 'shah', 'silva', 'santos', 'oliveira',
  'pereira', 'ferreira', 'costa', 'rodrigues', 'almeida', 'kowalski',
  'nowak', 'ivanov', 'petrov', 'yilmaz', 'kaya', 'demir',
]);

/**
 * Whether a co-author on this year's paper has, in all likelihood, appeared on
 * an earlier paper under a different first-name form. Within one researcher's
 * own publication list a distinctive surname is almost always the same
 * collaborator: "L Brüggen" (Lisa) and "EC Brüggen" (Elisabeth C.) are one
 * person, but no initials rule can see that. Common surnames stay strict, so
 * two different Wangs or Smiths are not merged.
 */
function distinctiveSurnameSeen(earlier: Set<string>, name: string): boolean {
  const key = surnameKey(name).replace(/[\s-]/g, '');
  if (key.length < 5 || COMMON_SURNAMES.has(key)) return false;
  return earlier.has(key);
}

/** A personal first: first-ever paper, first citations, first solo paper. */
export type Milestone = 'first-paper' | 'first-solo' | 'first-citations';

const CURRENT_YEAR = () => new Date().getFullYear();

function mostFrequent(values: string[]): string | null {
  const counts = new Map<string, number>();
  for (const v of values) {
    const key = v.trim();
    if (!key) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestN = 0;
  for (const [k, n] of counts) {
    if (n > bestN) { best = k; bestN = n; }
  }
  return best;
}

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

export function computeYearInReview(author: Author, year: number = CURRENT_YEAR()): YearInReview {
  const pubs = author.publications ?? [];
  const thisYear = pubs.filter(p => p.year === year);
  const before = pubs.filter(p => p.year > 0 && p.year < year);

  const graph = author.metrics?.citationsPerYear ?? {};
  const hasGraph = Object.keys(graph).length > 0;
  const citationsThisYear = hasGraph ? (graph[String(year)] ?? 0) : null;
  const citationsLastYear = hasGraph ? (graph[String(year - 1)] ?? 0) : null;
  const citationGrowthPct =
    citationsThisYear !== null && citationsLastYear !== null && citationsLastYear > 0
      ? Math.round(((citationsThisYear - citationsLastYear) / citationsLastYear) * 100)
      : null;

  const owner = cleanOwnerName(author.name);
  // Only formally published earlier items count as a prior collaboration: a
  // 2025 preprint or working paper of this year's paper does not make its
  // co-authors "old" co-authors.
  const earlier = new PersonIndex();
  const earlierSurnames = new Set<string>();
  for (const p of before.filter(isFormallyPublished)) {
    for (const n of coAuthorsOf(p.authors, owner)) {
      earlier.add(n);
      earlierSurnames.add(surnameKey(n).replace(/[\s-]/g, ''));
    }
  }

  const people = new PersonIndex();
  const papersPer: number[] = [];
  const paperPeople: number[][] = [];
  for (const p of thisYear) {
    const onPaper: number[] = [];
    for (const n of coAuthorsOf(p.authors, owner)) {
      const i = people.add(n);
      if (onPaper.includes(i)) continue;
      onPaper.push(i);
      papersPer[i] = (papersPer[i] ?? 0) + 1;
    }
    if (onPaper.length) paperPeople.push(onPaper);
  }
  const unsorted: CoAuthorThisYear[] = people.names.map((name, i) => ({
    name,
    papers: papersPer[i] ?? 0,
    firstTime: earlier.find(name) < 0 && !distinctiveSurnameSeen(earlierSurnames, name),
  }));
  const order = unsorted
    .map((c, i) => ({ c, i }))
    .sort((a, b) => b.c.papers - a.c.papers || a.c.name.localeCompare(b.c.name, 'en'));
  const coAuthors = order.map(o => o.c);
  const newIndex = new Map(order.map((o, j) => [o.i, j]));
  const coAuthorPapers = paperPeople.map(list => list.map(i => newIndex.get(i) ?? 0).sort((a, b) => a - b));
  const newCoAuthors = coAuthors.filter(c => c.firstTime).map(c => c.name);

  const mostCitedThisYear = thisYear.length
    ? [...thisYear].sort((a, b) => b.citations - a.citations)[0]
    : null;

  const years = pubs.map(p => p.year).filter(y => y > 1900);
  const firstPublicationYear = years.length ? Math.min(...years) : null;

  const citationSeries: YearInReview['citationSeries'] = [];
  if (hasGraph) {
    for (let y = year - 5; y <= year; y++) {
      citationSeries.push({ year: y, citations: graph[String(y)] ?? 0 });
    }
  }

  // Personal firsts. A solo paper has no co-author besides the researcher.
  const isSolo = (p: Publication) => p.authors.length > 0 && coAuthorsOf(p.authors, author.name).length === 0;
  const firsts: Milestone[] = [];
  if (firstPublicationYear === year && thisYear.length > 0) firsts.push('first-paper');
  else if (thisYear.some(isSolo) && !before.some(isSolo)) firsts.push('first-solo');
  const careerCitations = author.totalCitations ?? 0;
  if (hasGraph && citationsThisYear !== null && citationsThisYear > 0 && careerCitations > 0
    && Object.entries(graph).every(([y, n]) => Number(y) === year || !n)) {
    firsts.push('first-citations');
  }

  const partial = year >= CURRENT_YEAR();
  const review: YearInReview = {
    year,
    partial,
    name: author.name,
    affiliation: author.affiliation ?? '',
    publicationsThisYear: thisYear.length,
    topVenue: mostFrequent(thisYear.map(p => venueDisplayName(p.venue))),
    citationsThisYear,
    citationsLastYear,
    citationGrowthPct,
    newCoAuthors,
    coAuthorsThisYear: coAuthors.length,
    coAuthors,
    coAuthorPapers,
    mostCitedThisYear,
    totalCitations: author.totalCitations ?? 0,
    hIndex: author.hIndex ?? author.metrics?.hIndex ?? 0,
    totalPublications: pubs.length,
    firstPublicationYear,
    citationSeries,
    highlights: [],
    firsts,
    academicAge: academicAgeOf(firstPublicationYear, year),
    evergreenPaper: findEvergreenPaper(pubs, year),
    loyalCoAuthor: findLoyalCoAuthor(pubs, owner, year),
    coAuthorCards: coAuthorCards(pubs, owner, year),
    archetype: researcherArchetype(pubs, owner, year, graph),
    streak: publicationStreak(pubs, year),
    trophies: trophyCase({ pubs, year, totalCitations: author.totalCitations ?? 0, graph, firsts, partial }),
    topVenues: topVenues(pubs, year),
    careerSeries: careerSeries(pubs, graph, year),
    quiz: buildQuiz(pubs, year),
    book: yearAsBook(pubs, year),
  };
  review.highlights = buildHighlights(review);
  return review;
}

/** Three to four short lines. Each is true for the data given, never a verdict. */
export function buildHighlights(r: YearInReview): string[] {
  const out: string[] = [];
  const sofar = r.partial ? ' so far' : '';

  if (r.publicationsThisYear > 0) {
    out.push(`${fmt(r.publicationsThisYear)} new ${r.publicationsThisYear === 1 ? 'publication' : 'publications'} in ${r.year}${r.topVenue ? `, including work in ${r.topVenue}` : ''}`);
  } else {
    out.push(`No new publications indexed for ${r.year}${sofar}. Research takes time; citations below keep arriving on earlier work`);
  }

  if (r.citationsThisYear !== null) {
    let line = `${fmt(r.citationsThisYear)} ${r.citationsThisYear === 1 ? 'citation' : 'citations'} received in ${r.year}${sofar}`;
    if (r.citationGrowthPct !== null && r.citationsLastYear) {
      line += r.citationGrowthPct >= 0 ? ` (up ${r.citationGrowthPct}% on ${r.year - 1})` : ` (${Math.abs(r.citationGrowthPct)}% fewer than ${r.year - 1})`;
    }
    out.push(line);
  }

  if (r.coAuthorsThisYear > 0) {
    const sample = r.coAuthors.slice(0, 3).map(c => c.name);
    const others = r.coAuthorsThisYear - sample.length;
    let line = `${fmt(r.coAuthorsThisYear)} ${r.coAuthorsThisYear === 1 ? 'co-author' : 'co-authors'} in ${r.year}`;
    if (sample.length) line += `${others > 0 ? ', including' : ':'} ${joinAnd(sample)}`;
    if (r.newCoAuthors.length > 0) line += ` (${fmt(r.newCoAuthors.length)} for the first time)`;
    out.push(line);
  }

  if (r.mostCitedThisYear && r.mostCitedThisYear.citations > 0) {
    out.push(`Most cited ${r.year} paper: "${displayTitle(r.mostCitedThisYear.title)}" (${fmt(r.mostCitedThisYear.citations)} ${r.mostCitedThisYear.citations === 1 ? 'citation' : 'citations'})`);
  }

  if (out.length < 3 && r.firstPublicationYear) {
    const span = r.year - r.firstPublicationYear + 1;
    out.push(`${fmt(r.totalPublications)} publications and ${fmt(r.totalCitations)} citations over ${span} ${span === 1 ? 'year' : 'years'} of indexed work`);
  }
  return out.slice(0, 4);
}

export type CaptionTone = 'grateful' | 'wry' | 'milestone';

export const CAPTION_TONES: Array<{ id: CaptionTone; label: string; hint: string }> = [
  { id: 'grateful', label: 'Grateful', hint: 'Thank the people behind the work' },
  { id: 'wry', label: 'Wry', hint: 'A little self-deprecating' },
  { id: 'milestone', label: 'Milestone', hint: 'Lead with your firsts' },
];

export interface CaptionOptions {
  /** Where the card links back to (the public profile). */
  profileUrl: string;
  /** 'x' keeps it under 280 characters; others are more generous. */
  platform?: 'linkedin' | 'x' | 'bluesky' | 'threads' | 'generic';
  /** Voice of the caption; without it, the neutral summary caption. */
  tone?: CaptionTone;
}

const FIRST_PHRASE: Record<Milestone, string> = {
  'first-paper': 'my first paper',
  'first-solo': 'my first solo paper',
  'first-citations': 'my first citations',
};

function joinAnd(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** What happened, in plain words: "3 new papers and 919 citations so far". */

/** The year's facts as short list items ("3 new papers", "919 citations so far"). */
function factItems(r: YearInReview): string[] {
  const sofar = r.partial ? ' so far' : '';
  const items: string[] = [];
  if (r.publicationsThisYear > 0) items.push(`${fmt(r.publicationsThisYear)} new ${r.publicationsThisYear === 1 ? 'paper' : 'papers'}`);
  if (r.citationsThisYear !== null && r.citationsThisYear > 0) items.push(`${fmt(r.citationsThisYear)} ${r.citationsThisYear === 1 ? 'citation' : 'citations'}${sofar}`);
  if (r.newCoAuthors.length > 0) items.push(`${fmt(r.newCoAuthors.length)} new ${r.newCoAuthors.length === 1 ? 'co-author' : 'co-authors'}`);
  return items;
}

/** Character limits of the short-post platforms (X counts a link as 23, Bluesky 300 graphemes). */
const LIMITS: Partial<Record<NonNullable<CaptionOptions['platform']>, number>> = { x: 280, bluesky: 300 };

/**
 * Lay a caption out for the feed: a headline, the facts as a short list, the
 * personal line, the link, then hashtags, each block separated by a blank
 * line. LinkedIn, Threads and the share sheet keep these line breaks; X and
 * Bluesky get a compact version that fits their limits.
 */
function layoutCaption(r: YearInReview, opts: CaptionOptions, body: string, tags: string): string {
  const platform = opts.platform ?? 'generic';
  const items = factItems(r);
  const limit = LIMITS[platform];
  if (limit) {
    const facts = items.length ? `My ${r.year} in research: ${items.join(', ')}.` : `My ${r.year} in research.`;
    const candidates = [
      `${facts}\n\n${body}\n\n${opts.profileUrl}`,
      `${facts}\n\n${opts.profileUrl}`,
      `My ${r.year} in research.\n\n${opts.profileUrl}`,
    ];
    return candidates.find(c => c.length <= limit) ?? candidates[candidates.length - 1];
  }
  const blocks = [
    items.length ? `My ${r.year} in research:\n\n${items.map(i => `\u25aa\ufe0f ${i}`).join('\n')}` : `My ${r.year} in research.`,
    body,
    `See mine and make yours (free, no account): ${opts.profileUrl}`,
  ];
  if (tags) blocks.push(tags);
  return blocks.filter(Boolean).join('\n\n');
}

/**
 * Captions in a human, first-person voice. No hashtag walls (two at most,
 * LinkedIn only), no rocket or sparkle emoji, no "thrilled to announce".
 */
export function buildToneCaption(r: YearInReview, opts: CaptionOptions & { tone: CaptionTone }): string {
  const names = r.newCoAuthors.slice(0, 2);
  let body: string;
  switch (opts.tone) {
    case 'grateful':
      body = names.length
        ? `None of it happens alone. Thank you to my co-authors and students, and welcome aboard ${joinAnd(names)}.`
        : 'None of it happens alone. Thank you to my co-authors and students.';
      break;
    case 'wry':
      body = r.publicationsThisYear > 0
        ? 'Reviewer 2 did not win this year.'
        : 'No new papers this year. Reviewer 2 is taking full credit.';
      break;
    case 'milestone': {
      const firsts = r.firsts.map(f => FIRST_PHRASE[f]);
      body = firsts.length
        ? `This year brought ${joinAnd(firsts)}. Noting it here so future me remembers.`
        : 'Another year of work in the books. Noting it here so future me remembers.';
      break;
    }
  }
  const tags = opts.platform === 'linkedin' ? '#YearInReview #AcademicLife' : '';
  return layoutCaption(r, opts, body, tags);
}

/** Ready-to-paste caption; the researcher can edit it before posting. */
export function buildCaption(r: YearInReview, opts: CaptionOptions): string {
  if (opts.tone) return buildToneCaption(r, { ...opts, tone: opts.tone });
  const body = r.mostCitedThisYear && r.mostCitedThisYear.citations > 0
    ? `Most cited this year: "${r.mostCitedThisYear.title}".`
    : 'Made with ScholarFolio, free for every researcher.';
  const tags = opts.platform === 'linkedin' ? '#YearInReview #AcademicLife' : '';
  return layoutCaption(r, opts, body, tags);
}

/** Years a review makes sense for: the current year and up to three before it,
 *  limited to years with any indexed publication or citation. */
export function availableReviewYears(author: Author): number[] {
  const current = CURRENT_YEAR();
  const graph = author.metrics?.citationsPerYear ?? {};
  const years: number[] = [];
  for (let y = current; y >= current - 3; y--) {
    const hasPub = (author.publications ?? []).some(p => p.year === y);
    const hasCites = (graph[String(y)] ?? 0) > 0;
    if (hasPub || hasCites) years.push(y);
  }
  return years.length ? years : [current];
}
