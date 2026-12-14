import { venueDisplayName } from '../../utils/venue';
import type { YearInReview } from './compute';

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
  | { id: 'published'; year: number; count: number; topVenue: string | null }
  | { id: 'total'; total: number; since: number | null }
  | { id: 'citations'; year: number; count: number; partial: boolean; growth: string | null; series: Array<{ year: number; citations: number }> }
  | { id: 'mostCited'; year: number; title: string; venue: string; citations: number }
  | { id: 'coauthors'; year: number; count: number; firstTime: boolean; names: string[] }
  | { id: 'career'; totalCitations: number; hIndex: number }
  | { id: 'summary'; year: number };

export type StorySlideId = StorySlide['id'];

export function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

export function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/**
 * Neutral wording for the change in citations: a rise is named, a fall is
 * stated as last year's figure (with a reminder when the year is still
 * running), never as a loss.
 */
export function growthNote(r: Pick<YearInReview, 'year' | 'partial' | 'citationGrowthPct' | 'citationsLastYear'>): string | null {
  const prev = r.year - 1;
  const last = r.citationsLastYear ?? 0;
  const pct = r.citationGrowthPct;
  if (pct === null) return last > 0 ? `${fmt(last)} in ${prev}` : null;
  if (pct >= 3) return `Up ${pct}% on ${prev}`;
  if (pct > -3) return `About the same as ${prev}`;
  return r.partial ? `${fmt(last)} in ${prev}, and ${r.year} is still running` : `${fmt(last)} in ${prev}`;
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
      growth: growthNote(r),
      series: r.citationSeries,
    });
  }
  if (r.mostCitedThisYear && r.mostCitedThisYear.citations > 0 && r.mostCitedThisYear.title.trim()) {
    slides.push({
      id: 'mostCited',
      year: r.year,
      title: r.mostCitedThisYear.title.trim(),
      venue: venueDisplayName(r.mostCitedThisYear.venue ?? ''),
      citations: r.mostCitedThisYear.citations,
    });
  }
  if (r.newCoAuthors.length > 0) {
    slides.push({ id: 'coauthors', year: r.year, count: r.newCoAuthors.length, firstTime: true, names: r.newCoAuthors.slice(0, 3) });
  } else if (r.coAuthorsThisYear > 0) {
    slides.push({ id: 'coauthors', year: r.year, count: r.coAuthorsThisYear, firstTime: false, names: [] });
  }
  if (r.totalCitations > 0 || r.hIndex > 0) {
    slides.push({ id: 'career', totalCitations: r.totalCitations, hIndex: r.hIndex });
  }
  slides.push({ id: 'summary', year: r.year });
  return slides;
}

/** One plain sentence per slide, for screen readers and alt text. */
export function slideSentence(s: StorySlide): string {
  switch (s.id) {
    case 'intro':
      return `${s.name}, your ${s.year} in research.`;
    case 'published':
      return `You published ${fmt(s.count)} new ${plural(s.count, 'paper', 'papers')} in ${s.year}.${s.topVenue ? ` Most often in ${s.topVenue}.` : ''}`;
    case 'total':
      return `That brings you to ${fmt(s.total)} ${plural(s.total, 'publication', 'publications')}${s.since ? ` since ${s.since}` : ''}.`;
    case 'citations':
      return `Your work was cited ${fmt(s.count)} ${plural(s.count, 'time', 'times')} in ${s.year}${s.partial ? ' so far' : ''}.${s.growth ? ` ${s.growth}.` : ''}`;
    case 'mostCited':
      return `Your most cited ${s.year} paper: ${s.title}, cited ${fmt(s.citations)} ${plural(s.citations, 'time', 'times')}.`;
    case 'coauthors':
      return s.firstTime
        ? `You worked with ${fmt(s.count)} first-time ${plural(s.count, 'co-author', 'co-authors')}${s.names.length ? `, including ${s.names.join(', ')}` : ''}.`
        : `You worked with ${fmt(s.count)} ${plural(s.count, 'co-author', 'co-authors')} in ${s.year}.`;
    case 'career':
      return `Across your career: ${fmt(s.totalCitations)} citations and an h-index of ${fmt(s.hIndex)}.`;
    case 'summary':
      return `Your ${s.year} in review, ready to share.`;
  }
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
      '3 first-time co-authors, such as M. Okafor and L. Jansen',
    ],
  };
}
