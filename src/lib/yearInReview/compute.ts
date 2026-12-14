import type { Author, Publication } from '../../types/scholar';
import { coAuthorsOf } from '../../utils/authorIdentity';
import { venueDisplayName } from '../../utils/venue';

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
  /** Co-authors who appear on this year's papers but on none before. */
  newCoAuthors: string[];
  coAuthorsThisYear: number;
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
}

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

  const seenBefore = new Set(before.flatMap(p => coAuthorsOf(p.authors, author.name).map(n => n.toLowerCase())));
  const coAuthorsThisYearSet = new Map<string, string>();
  for (const p of thisYear) {
    for (const n of coAuthorsOf(p.authors, author.name)) {
      const key = n.toLowerCase();
      if (!coAuthorsThisYearSet.has(key)) coAuthorsThisYearSet.set(key, n);
    }
  }
  const newCoAuthors = [...coAuthorsThisYearSet.entries()]
    .filter(([key]) => !seenBefore.has(key))
    .map(([, name]) => name);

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
    coAuthorsThisYear: coAuthorsThisYearSet.size,
    mostCitedThisYear,
    totalCitations: author.totalCitations ?? 0,
    hIndex: author.hIndex ?? author.metrics?.hIndex ?? 0,
    totalPublications: pubs.length,
    firstPublicationYear,
    citationSeries,
    highlights: [],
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

  if (r.newCoAuthors.length > 0) {
    const sample = r.newCoAuthors.slice(0, 2).join(' and ');
    out.push(`${fmt(r.newCoAuthors.length)} first-time ${r.newCoAuthors.length === 1 ? 'co-author' : 'co-authors'}${sample ? `, such as ${sample}` : ''}`);
  } else if (r.coAuthorsThisYear > 0) {
    out.push(`${fmt(r.coAuthorsThisYear)} ${r.coAuthorsThisYear === 1 ? 'co-author' : 'co-authors'} on this year's work`);
  }

  if (r.mostCitedThisYear && r.mostCitedThisYear.citations > 0) {
    out.push(`Most cited ${r.year} paper: "${r.mostCitedThisYear.title}" (${fmt(r.mostCitedThisYear.citations)} ${r.mostCitedThisYear.citations === 1 ? 'citation' : 'citations'})`);
  }

  if (out.length < 3 && r.firstPublicationYear) {
    const span = r.year - r.firstPublicationYear + 1;
    out.push(`${fmt(r.totalPublications)} publications and ${fmt(r.totalCitations)} citations over ${span} ${span === 1 ? 'year' : 'years'} of indexed work`);
  }
  return out.slice(0, 4);
}

export interface CaptionOptions {
  /** Where the card links back to (the public profile). */
  profileUrl: string;
  /** 'x' keeps it under 280 characters; others are more generous. */
  platform?: 'linkedin' | 'x' | 'bluesky' | 'threads' | 'generic';
}

/** Ready-to-paste caption; the researcher can edit it before posting. */
export function buildCaption(r: YearInReview, opts: CaptionOptions): string {
  const platform = opts.platform ?? 'generic';
  const sofar = r.partial ? ' so far' : '';
  const bits: string[] = [];
  if (r.publicationsThisYear > 0) bits.push(`${fmt(r.publicationsThisYear)} new ${r.publicationsThisYear === 1 ? 'paper' : 'papers'}`);
  if (r.citationsThisYear !== null && r.citationsThisYear > 0) bits.push(`${fmt(r.citationsThisYear)} citations${sofar}`);
  if (r.newCoAuthors.length > 0) bits.push(`${fmt(r.newCoAuthors.length)} new co-author${r.newCoAuthors.length === 1 ? '' : 's'}`);

  const head = `My ${r.year} in research`;
  const summary = bits.length ? `: ${bits.join(' · ')}.` : '.';
  const mostCited = r.mostCitedThisYear && r.mostCitedThisYear.citations > 0 && platform !== 'x'
    ? ` Most cited this year: "${r.mostCitedThisYear.title}".`
    : '';
  const credit = ` Made with ScholarFolio, free for every researcher: ${opts.profileUrl}`;
  const tags = platform === 'linkedin' ? ' #YearInReview #AcademicLife #Research' : platform === 'generic' ? '' : ' #YearInReview #AcademicSky';

  let text = `${head}${summary}${mostCited}${credit}${tags}`;
  if (platform === 'x' && text.length > 280) {
    text = `${head}${summary}${credit}`;
    if (text.length > 280) text = `${head}${summary} ${opts.profileUrl}`;
  }
  return text;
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
