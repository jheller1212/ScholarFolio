import type { CoAuthorThisYear, Milestone } from './compute';
import type { NetworkLayout } from './network';
import { firstName, fmt, plural, type StorySlide } from './slides';

/**
 * Every word of the story, in one place. Second person, short, a little
 * cheeky, always honest: each line is true for the data given, nothing is
 * ranked or compared with anyone else, and a dip is never framed as failure.
 * Pure functions so the copy is unit-tested and the on-screen story and the
 * video say exactly the same thing.
 */
export interface StoryStat { value: number; label: string }

export interface SlideCopy {
  /** Small label above the punchline, e.g. "Citations · 2026". */
  kicker: string;
  /** Punchline before the number; revealed word by word. */
  pre: string;
  /** Paper title shown big (most-cited slide). */
  title?: string;
  /** The number; null for slides without one. */
  value: number | null;
  /** Text to show instead of the formatted value (e.g. a year, no comma). */
  valueText?: string;
  /** Count up from zero (not for years). */
  countUp: boolean;
  /** 'huge' fills ~40% of a phone screen; 'large' sits under a title. */
  valueSize: 'huge' | 'large';
  /** Small word before a 'large' number, e.g. "cited". */
  valuePrefix?: string;
  /** Punchline after the number. */
  post?: string;
  /** The cheeky line. */
  sub?: string;
  /** A factual extra (venue, change on last year). */
  note?: string;
  /** Co-authors listed as a name cloud; first-timers get a "new" tag. */
  people?: CoAuthorThisYear[];
  /** People beyond the listed ones ("+N more"). */
  more?: number;
  /** The network drawing (network slide). */
  network?: NetworkLayout;
  /** Secondary stat shown under the number (career h-index). */
  stat?: StoryStat;
  series?: Array<{ year: number; citations: number }>;
  /** Everything above as one plain sentence, for screen readers. */
  sentence: string;
}

/** Entrance timing, in 70 ms steps; shared by the story and the video. */
export const STORY_STEP_MS = 70;
export const STAGE = { pre: 0, title: 3, number: 5, post: 10, sub: 15, note: 17, extra: 18 } as const;

const MILESTONE_COPY: Record<Milestone, { post: string; sub: string }> = {
  'first-paper': { post: 'Your first paper.', sub: 'Everyone starts somewhere. You started here.' },
  'first-solo': { post: 'Your first solo paper.', sub: 'Just you, the data and Reviewer 2.' },
  'first-citations': { post: 'Your first citations.', sub: 'Someone read it. Then cited it.' },
};

export const SUMMARY_COPY = {
  title: (year: number) => `That was your ${year}.`,
  cta: 'Share your year',
  visitorCta: 'Unwrap your own year',
};

function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Days of `year` that have passed by `today` (the whole year once it is over). */
export function daysElapsed(year: number, partial: boolean, today: Date): number {
  const full = isLeap(year) ? 366 : 365;
  if (!partial || today.getFullYear() !== year) return full;
  const start = Date.UTC(year, 0, 1);
  const now = Date.UTC(year, today.getMonth(), today.getDate());
  return Math.min(full, Math.max(1, Math.floor((now - start) / 86400000) + 1));
}

/** "That's 2.5 a day." and friends; null below one citation a year. */
export function rateLine(count: number, year: number, partial: boolean, today: Date): string | null {
  if (count <= 0) return null;
  const rate = count / daysElapsed(year, partial, today);
  // Christmas only counts once it has happened.
  const christmas = !partial || today.getFullYear() > year || (today.getMonth() === 11 && today.getDate() >= 26);
  if (rate >= 10) return `That's ${fmt(Math.round(rate))} a day.${christmas ? ' Even on Christmas.' : ''}`;
  if (rate >= 1) {
    const r = (Math.round(rate * 10) / 10).toFixed(1).replace(/\.0$/, '');
    return `That's ${r} a day.${christmas ? ' Even on Christmas.' : ''}`;
  }
  if (rate * 7 >= 1) {
    const w = Math.round(rate * 7);
    return `That's about ${w} a week.`;
  }
  const every = Math.round(1 / rate);
  return every <= 60 ? `That's about one every ${every} days.` : null;
}

/** Change on last year; a fall is "seasons", never a loss. */
export function growthLine(pct: number | null, partial: boolean): string | null {
  if (pct === null) return null;
  if (pct >= 3) return `Up ${pct}% on last year.`;
  if (pct > -3) return `About the same as last year${partial ? ', so far' : ''}.`;
  return partial ? 'Fewer than last year, so far. Research has seasons.' : 'Fewer than last year. Research has seasons.';
}

function joinSentence(parts: Array<string | undefined | null>): string {
  return parts.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

export function slideCopy(slide: Exclude<StorySlide, { id: 'summary' }>, today: Date = new Date()): SlideCopy {
  switch (slide.id) {
    case 'intro': {
      const sub = 'Short and sweet. Like a good abstract.';
      return {
        kicker: slide.name,
        pre: `${firstName(slide.name)}, your`,
        value: slide.year,
        valueText: String(slide.year),
        countUp: false,
        valueSize: 'huge',
        post: 'in research is ready.',
        sub,
        sentence: `${slide.name}, your ${slide.year} in research is ready. ${sub}`,
      };
    }
    case 'milestone': {
      const what = MILESTONE_COPY[slide.kind];
      return {
        kicker: `Milestone · ${slide.year}`,
        pre: 'New badge:',
        value: 1,
        valueText: '1st',
        countUp: false,
        valueSize: 'huge',
        post: what.post,
        sub: what.sub,
        sentence: `New badge: ${what.post} ${what.sub}`,
      };
    }
    case 'published': {
      const post = `new ${plural(slide.count, 'paper', 'papers')}.`;
      const sub = slide.count === 1 ? "Peer review didn't stop you." : "Peer review didn't stop you. Not once.";
      const note = slide.topVenue ? `Most often in ${slide.topVenue}.` : undefined;
      return {
        kicker: `Publications · ${slide.year}`,
        pre: 'You shipped',
        value: slide.count,
        countUp: true,
        valueSize: 'huge',
        post,
        sub,
        note,
        sentence: joinSentence([`You shipped ${fmt(slide.count)} ${post}`, sub, note]),
      };
    }
    case 'total': {
      const post = slide.since
        ? `${plural(slide.total, 'paper', 'papers')} since ${slide.since}.`
        : `${plural(slide.total, 'paper', 'papers')}, all-time.`;
      const sub = "Who's counting? (We are.)";
      return {
        kicker: 'Career',
        pre: "That's",
        value: slide.total,
        countUp: true,
        valueSize: 'huge',
        post,
        sub,
        sentence: joinSentence([`That's ${fmt(slide.total)} ${post}`, sub]),
      };
    }
    case 'citations': {
      const post = `${plural(slide.count, 'time', 'times')}, someone cited you in ${slide.year}${slide.partial ? ' so far' : ''}.`;
      const sub = rateLine(slide.count, slide.year, slide.partial, today) ?? undefined;
      const note = growthLine(slide.growthPct, slide.partial) ?? undefined;
      return {
        kicker: `Citations · ${slide.year}`,
        pre: 'Count them:',
        value: slide.count,
        countUp: true,
        valueSize: 'huge',
        post,
        sub,
        note,
        series: slide.series,
        sentence: joinSentence([`${fmt(slide.count)} ${post}`, sub, note]),
      };
    }
    case 'mostCited': {
      const post = `${plural(slide.citations, 'time', 'times')}.`;
      return {
        kicker: slide.venue || `Most cited · ${slide.year}`,
        pre: `Your ${slide.year} hit:`,
        title: slide.title,
        value: slide.citations,
        countUp: true,
        valueSize: 'large',
        valuePrefix: 'cited',
        post,
        sentence: `Your ${slide.year} hit: ${slide.title}, cited ${fmt(slide.citations)} ${post}`,
      };
    }
    case 'coauthors': {
      const pre = 'You worked with';
      const post = `${plural(slide.count, 'co-author', 'co-authors')} this year.`;
      const firstTime = slide.newCount > 0
        ? slide.newCount === slide.count && slide.count > 1
          ? `All ${fmt(slide.newCount)} of them for the first time.`
          : slide.count === 1 ? 'For the first time, too.' : `${fmt(slide.newCount)} of them for the first time.`
        : undefined;
      const people = slide.people.length ? slide.people : undefined;
      const sub = firstTime ? `${firstTime} Say hi!` : people ? 'Say hi to the team:' : 'Science is a team sport.';
      const listed = people ? `${people.map(p => p.name).join(', ')}${slide.more ? ` and ${fmt(slide.more)} more` : ''}.` : undefined;
      return {
        kicker: `Collaboration · ${slide.year}`,
        pre,
        value: slide.count,
        countUp: true,
        valueSize: 'large',
        post,
        sub,
        people,
        more: slide.more || undefined,
        sentence: joinSentence([`${pre} ${fmt(slide.count)} ${post}`, sub, listed]),
      };
    }
    case 'network': {
      const pre = `Your ${slide.year} network.`;
      const sub = 'Every line is a shared paper.';
      const hidden = slide.network.hiddenCount;
      const note = hidden > 0 ? `Showing ${fmt(slide.count - hidden)} of ${fmt(slide.count)} co-authors, most shared papers first.` : undefined;
      const fresh = slide.network.nodes.some(n => n.firstTime);
      return {
        kicker: `Network · ${slide.year}`,
        pre,
        value: null,
        countUp: false,
        valueSize: 'large',
        sub,
        note: note ?? (fresh ? 'Highlighted: first-time co-authors.' : undefined),
        network: slide.network,
        sentence: joinSentence([pre, `You in the middle, ${fmt(slide.count)} co-authors around you.`, sub, note]),
      };
    }
    case 'career': {
      const sub = 'Context, not verdict.';
      if (slide.totalCitations > 0) {
        const post = `${plural(slide.totalCitations, 'citation', 'citations')}.`;
        const stat = slide.hIndex > 0 ? { value: slide.hIndex, label: 'h-index' } : undefined;
        return {
          kicker: 'All-time',
          pre: 'All-time:',
          value: slide.totalCitations,
          countUp: true,
          valueSize: 'huge',
          post,
          stat,
          sub,
          sentence: joinSentence([`All-time: ${fmt(slide.totalCitations)} ${post}`, stat ? `h-index ${fmt(stat.value)}.` : undefined, sub]),
        };
      }
      return {
        kicker: 'All-time',
        pre: 'All-time h-index:',
        value: slide.hIndex,
        countUp: true,
        valueSize: 'huge',
        sub,
        sentence: `All-time h-index: ${fmt(slide.hIndex)}. ${sub}`,
      };
    }
  }
}

/** Display text of the big number. */
export function valueText(c: SlideCopy, shown: number = c.value ?? 0): string {
  return c.valueText ?? fmt(shown);
}

/**
 * Font size of the big number in container-width units (cqw), shared by the
 * story and the video: as large as fits the slide width, capped so a single
 * digit fills about 40% of a phone screen's height.
 */
export function bigNumberCqw(text: string, size: SlideCopy['valueSize'] = 'huge'): number {
  const available = size === 'huge' ? 78 : 50;
  const cap = size === 'huge' ? 92 : 30;
  let em = 0;
  for (const ch of text) em += /[,.]/.test(ch) ? 0.3 : 0.64; // DM Sans bold digits, measured with headroom
  em -= 0.055 * text.length; // tight tracking
  return Math.round(Math.min(cap, available / Math.max(em, 0.1)) * 10) / 10;
}

/**
 * Font size of a paper title in cqw, stepped down by length so the whole
 * title fits the slide (and the video frame, which uses the same units).
 * Titles over MAX_TITLE_CHARS are cut before they get here.
 */
export function titleCqw(title: string): number {
  const n = title.length;
  if (n <= 50) return 7.4;
  if (n <= 80) return 6.6;
  if (n <= 120) return 5.8;
  if (n <= 170) return 5.1;
  if (n <= 230) return 4.6;
  return 4.2;
}

/** Name-cloud font size in cqw: smaller as the list grows. */
export function nameCloudCqw(count: number): number {
  if (count <= 3) return 5.6;
  if (count <= 6) return 5;
  if (count <= 10) return 4.4;
  if (count <= 16) return 3.9;
  if (count <= 24) return 3.4;
  return 3.1;
}
