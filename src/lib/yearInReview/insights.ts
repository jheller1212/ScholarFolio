import { findJournalRanking } from '../../data/journalRankings';
import { authorListStats, coAuthorsOf } from '../../utils/authorIdentity';
import { normalizeVenueName, venueDisplayName } from '../../utils/venue';
import { PersonIndex } from './people';
import type { Publication } from '../../types/scholar';
import type { Milestone } from './compute';

/**
 * The playful extras of the year in review: trading cards, researcher type,
 * streak, trophies, venues, the career time machine, the guess-first quiz and
 * the year as a book title. All pure and deterministic, all computed from the
 * profile already loaded (no new API calls), and all about the researcher's
 * own record: nothing here ranks or compares anyone with anyone else.
 */

// ---------------------------------------------------------------------------
// 1. Co-author trading cards
// ---------------------------------------------------------------------------

export interface CoAuthorCard {
  name: string;
  /** Papers shared with the researcher, career-wide up to the review year. */
  papers: number;
  /** Sum of the citations of those shared papers. */
  citations: number;
  /** Year of the first shared paper, when known. */
  since: number | null;
}

/** Cards on the slide; the full list is in the receipts. */
export const MAX_TRADING_CARDS = 5;
/** Longest list kept for the receipts overlay. */
export const MAX_RECEIPT_ITEMS = 200;

/** Every career co-author up to `year`, most shared papers first (then citations, then name). */
export function coAuthorCards(pubs: Publication[], owner: string, year: number): CoAuthorCard[] {
  const people = new PersonIndex();
  const papers: number[] = [];
  const citations: number[] = [];
  const since: Array<number | null> = [];
  for (const p of pubs) {
    if (p.year > year) continue;
    const seen = new Set<number>();
    for (const n of coAuthorsOf(p.authors, owner)) {
      const i = people.add(n);
      if (seen.has(i)) continue;
      seen.add(i);
      papers[i] = (papers[i] ?? 0) + 1;
      citations[i] = (citations[i] ?? 0) + Math.max(0, p.citations || 0);
      if (p.year > 1900) since[i] = since[i] ? Math.min(since[i] as number, p.year) : p.year;
      else since[i] = since[i] ?? null;
    }
  }
  return people.names
    .map((name, i) => ({ name, papers: papers[i] ?? 0, citations: citations[i] ?? 0, since: since[i] ?? null }))
    .sort((a, b) => b.papers - a.papers || b.citations - a.citations || a.name.localeCompare(b.name, 'en'))
    .slice(0, MAX_RECEIPT_ITEMS);
}

// ---------------------------------------------------------------------------
// 2. Researcher type
// ---------------------------------------------------------------------------

export type ArchetypeId =
  | 'team-player'
  | 'lone-scholar'
  | 'venue-loyalist'
  | 'explorer'
  | 'slow-burner'
  | 'sprinter'
  | 'steady-hand'
  | 'craftsperson';

export interface Archetype {
  id: ArchetypeId;
  /** The headline figure of the reason line (people, papers, venues, percent, years). */
  n: number;
  /** What `n` is out of (papers, years); 0 when not used. */
  of: number;
  venue?: string;
  since?: number;
}

/**
 * Thresholds, each about the researcher's own record. A type qualifies when
 * its condition holds; among qualifying types the one furthest past its
 * threshold wins (ties in the order of ARCHETYPE_PRIORITY). The Craftsperson
 * is the friendly fallback for everyone else with at least one paper.
 */
export const ARCHETYPE_RULES = {
  /** Distinct career co-authors, and at least as many as papers. */
  teamPlayerMinCoAuthors: 15,
  /** Share of papers (with a known author list) that are solo, and a minimum count. */
  loneScholarMinShare: 0.4,
  loneScholarMinSolo: 3,
  /** Share of papers (with a venue) in the single most used venue, and a minimum count. */
  loyalistMinShare: 0.4,
  loyalistMinPapers: 4,
  /** Distinct venues, and distinct venues per paper. */
  explorerMinVenues: 10,
  explorerMinRatio: 0.7,
  /** Academic age; share of citations held by papers five or more years old; yearly count at its high. */
  slowBurnerMinAge: 8,
  slowBurnerMinOldShare: 0.5,
  /** Papers from the last three years: count, citations and share of all citations. */
  sprinterMinRecent: 3,
  sprinterMinCitations: 20,
  sprinterMinShare: 0.4,
  /** Years since the first paper, and share of them with a paper. */
  steadyMinSpan: 5,
  steadyMinRatio: 0.7,
} as const;

export const ARCHETYPE_PRIORITY: ArchetypeId[] = ['sprinter', 'slow-burner', 'lone-scholar', 'venue-loyalist', 'team-player', 'explorer', 'steady-hand', 'craftsperson'];

const pct = (x: number) => Math.round(x * 100);

/** The researcher's primary type, or null without any paper up to `year`. */
export function researcherArchetype(pubs: Publication[], owner: string, year: number, graph: Record<string, number> = {}): Archetype | null {
  const R = ARCHETYPE_RULES;
  const mine = pubs.filter(p => !(p.year > year));
  if (mine.length === 0) return null;
  const candidates: Array<{ a: Archetype; strength: number }> = [];

  // Team Player
  const people = new PersonIndex();
  for (const p of mine) for (const n of coAuthorsOf(p.authors, owner)) people.add(n);
  const distinct = people.names.length;
  if (distinct >= R.teamPlayerMinCoAuthors && distinct >= mine.length) {
    candidates.push({ a: { id: 'team-player', n: distinct, of: mine.length }, strength: distinct / R.teamPlayerMinCoAuthors });
  }

  // Lone Scholar
  const withAuthors = mine.filter(p => authorListStats(p.authors).count > 0);
  const solo = withAuthors.filter(p => authorListStats(p.authors).solo).length;
  if (withAuthors.length > 0 && solo >= R.loneScholarMinSolo && solo / withAuthors.length >= R.loneScholarMinShare) {
    candidates.push({ a: { id: 'lone-scholar', n: solo, of: withAuthors.length }, strength: solo / withAuthors.length / R.loneScholarMinShare });
  }

  // Venue Loyalist and Explorer
  const venues = countVenues(mine);
  const withVenue = venues.reduce((s, v) => s + v.papers, 0);
  if (venues.length > 0 && withVenue > 0) {
    const top = venues[0];
    if (top.papers >= R.loyalistMinPapers && top.papers / withVenue >= R.loyalistMinShare) {
      candidates.push({ a: { id: 'venue-loyalist', n: top.papers, of: withVenue, venue: top.name }, strength: top.papers / withVenue / R.loyalistMinShare });
    }
    if (venues.length >= R.explorerMinVenues && venues.length / withVenue >= R.explorerMinRatio) {
      candidates.push({ a: { id: 'explorer', n: venues.length, of: withVenue }, strength: venues.length / R.explorerMinVenues });
    }
  }

  // Slow Burner and Sprinter (paper citations as listed now)
  const dated = mine.filter(p => p.year > 1900);
  const totalCites = mine.reduce((s, p) => s + Math.max(0, p.citations || 0), 0);
  const years = dated.map(p => p.year);
  const first = years.length ? Math.min(...years) : null;
  if (totalCites > 0 && first !== null) {
    const old = dated.filter(p => p.year <= year - 5).reduce((s, p) => s + Math.max(0, p.citations || 0), 0);
    const oldShare = old / totalCites;
    const g = (y: number) => graph[String(y)] ?? 0;
    const recentPeak = Math.max(g(year), g(year - 1));
    let earlierPeak = 0;
    for (const [y, n] of Object.entries(graph)) if (Number(y) < year - 1) earlierPeak = Math.max(earlierPeak, n);
    if (year - first >= R.slowBurnerMinAge && oldShare >= R.slowBurnerMinOldShare && recentPeak > 0 && recentPeak >= earlierPeak) {
      candidates.push({ a: { id: 'slow-burner', n: pct(oldShare), of: 0 }, strength: oldShare / R.slowBurnerMinOldShare });
    }
    const recent = dated.filter(p => p.year >= year - 2);
    const recentCites = recent.reduce((s, p) => s + Math.max(0, p.citations || 0), 0);
    const recentShare = recentCites / totalCites;
    if (recent.length >= R.sprinterMinRecent && recentCites >= R.sprinterMinCitations && recentShare >= R.sprinterMinShare && recentShare < 1) {
      candidates.push({ a: { id: 'sprinter', n: pct(recentShare), of: recent.length }, strength: recentShare / R.sprinterMinShare });
    }
  }

  // Steady Hand
  if (first !== null) {
    const span = year - first + 1;
    const active = new Set(years).size;
    if (span >= R.steadyMinSpan && active / span >= R.steadyMinRatio) {
      candidates.push({ a: { id: 'steady-hand', n: active, of: span, since: first }, strength: active / span / R.steadyMinRatio });
    }
  }

  if (candidates.length === 0) return { id: 'craftsperson', n: mine.length, of: 0 };
  const rank = (id: ArchetypeId) => ARCHETYPE_PRIORITY.indexOf(id);
  candidates.sort((x, y) => y.strength - x.strength || rank(x.a.id) - rank(y.a.id));
  return candidates[0].a;
}

// ---------------------------------------------------------------------------
// 3. Streak
// ---------------------------------------------------------------------------

/** Shortest streak worth a slide. */
export const MIN_STREAK = 3;

/** Consecutive years ending at `year` with at least one publication (0 without a paper in `year`). */
export function publicationStreak(pubs: Publication[], year: number): number {
  const years = new Set(pubs.map(p => p.year).filter(y => y > 1900 && y <= year));
  let n = 0;
  while (years.has(year - n)) n++;
  return n;
}

// ---------------------------------------------------------------------------
// 4. Trophy case
// ---------------------------------------------------------------------------

export type Trophy =
  /** Career citations passed `threshold`; `thisYear` when the graph shows it happened in the review year. */
  | { kind: 'citations'; threshold: number; thisYear: boolean }
  /** Career papers passed `threshold` in the review year. */
  | { kind: 'papers'; threshold: number }
  /** A review-year paper in a journal on the curated rankings list. */
  | { kind: 'ranked'; venue: string }
  /** A personal first (beyond the one the milestone slide already shows). */
  | { kind: 'first'; milestone: Milestone }
  /** One paper passed `threshold` citations. */
  | { kind: 'paper'; threshold: number; title: string };

export const MAX_TROPHIES = 4;
export const CITATION_THRESHOLDS = [100, 500, 1000, 5000, 10000, 25000, 50000, 100000];
export const PAPER_THRESHOLDS = [10, 25, 50, 100, 150, 200, 300, 500];
export const PAPER_CITATION_THRESHOLDS = [100, 250, 500, 1000, 5000];

function highestAtMost(thresholds: number[], n: number): number | null {
  let best: number | null = null;
  for (const t of thresholds) if (t <= n) best = t;
  return best;
}

function crossedBetween(thresholds: number[], before: number, after: number): number | null {
  let best: number | null = null;
  for (const t of thresholds) if (before < t && t <= after) best = t;
  return best;
}

export interface TrophyInput {
  pubs: Publication[];
  year: number;
  totalCitations: number;
  graph: Record<string, number>;
  /** The year's firsts (from computeYearInReview); the first is already its own slide. */
  firsts: Milestone[];
  /** True for the running year (career totals then describe the review year). */
  partial: boolean;
}

/** Up to four achievements, the review year's own first. */
export function trophyCase({ pubs, year, totalCitations, graph, firsts, partial }: TrophyInput): Trophy[] {
  const out: Trophy[] = [];
  const hasGraph = Object.keys(graph).length > 0;

  // Citations: totals at the end of the review year and of the year before.
  let citationTrophy: Trophy | null = null;
  if (totalCitations > 0) {
    if (hasGraph) {
      let later = 0;
      for (const [y, n] of Object.entries(graph)) if (Number(y) > year) later += n;
      const after = Math.max(0, totalCitations - later);
      const before = Math.max(0, after - (graph[String(year)] ?? 0));
      const crossed = crossedBetween(CITATION_THRESHOLDS, before, after);
      const reached = highestAtMost(CITATION_THRESHOLDS, after);
      if (crossed) citationTrophy = { kind: 'citations', threshold: crossed, thisYear: true };
      else if (reached) citationTrophy = { kind: 'citations', threshold: reached, thisYear: false };
    } else if (partial) {
      const reached = highestAtMost(CITATION_THRESHOLDS, totalCitations);
      if (reached) citationTrophy = { kind: 'citations', threshold: reached, thisYear: false };
    }
  }
  if (citationTrophy && citationTrophy.kind === 'citations' && citationTrophy.thisYear) out.push(citationTrophy);

  const before = pubs.filter(p => p.year > 1900 && p.year < year).length;
  const during = pubs.filter(p => p.year === year).length;
  const paperCross = crossedBetween(PAPER_THRESHOLDS, before, before + during);
  if (paperCross) out.push({ kind: 'papers', threshold: paperCross });

  const ranked = pubs.find(p => p.year === year && p.venue && findJournalRanking(p.venue));
  if (ranked) out.push({ kind: 'ranked', venue: venueDisplayName(ranked.venue) });

  for (const m of firsts.slice(1)) out.push({ kind: 'first', milestone: m });

  const top = pubs.filter(p => !(p.year > year) && p.title.trim()).sort((a, b) => b.citations - a.citations)[0];
  const paperT = top ? highestAtMost(PAPER_CITATION_THRESHOLDS, top.citations) : null;
  if (top && paperT) out.push({ kind: 'paper', threshold: paperT, title: top.title.trim() });

  if (citationTrophy && citationTrophy.kind === 'citations' && !citationTrophy.thisYear) out.push(citationTrophy);
  return out.slice(0, MAX_TROPHIES);
}

// ---------------------------------------------------------------------------
// 5. Top venues
// ---------------------------------------------------------------------------

export interface VenueCount { name: string; papers: number }
export interface TopVenues {
  /** 'year': the review year's papers; 'career': everything up to it. */
  scope: 'year' | 'career';
  /** Every venue, most papers first (the slide shows the first three). */
  venues: VenueCount[];
}

export const MAX_TOP_VENUES = 3;

/** Venues merged by their canonical key, most papers first, then by name. */
export function countVenues(pubs: Publication[]): VenueCount[] {
  const byKey = new Map<string, { papers: number; names: Map<string, number> }>();
  for (const p of pubs) {
    const key = normalizeVenueName(p.venue ?? '');
    const name = venueDisplayName(p.venue ?? '');
    if (!key || !name) continue;
    const e = byKey.get(key) ?? { papers: 0, names: new Map<string, number>() };
    e.papers++;
    e.names.set(name, (e.names.get(name) ?? 0) + 1);
    byKey.set(key, e);
  }
  const out: VenueCount[] = [];
  for (const e of byKey.values()) {
    let best = '';
    let bestN = 0;
    for (const [n, c] of e.names) if (c > bestN || (c === bestN && n.length > best.length)) { best = n; bestN = c; }
    out.push({ name: best, papers: e.papers });
  }
  return out.sort((a, b) => b.papers - a.papers || a.name.localeCompare(b.name, 'en')).slice(0, MAX_RECEIPT_ITEMS);
}

/**
 * The review year's venues when it has a repeat venue (more timely), else the
 * career list when that has one; null when no venue was used twice.
 */
export function topVenues(pubs: Publication[], year: number): TopVenues | null {
  const thisYear = countVenues(pubs.filter(p => p.year === year));
  if (thisYear.length >= 2 && thisYear[0].papers >= 2) return { scope: 'year', venues: thisYear };
  const career = countVenues(pubs.filter(p => !(p.year > year)));
  if (career.length >= 2 && career[0].papers >= 2) return { scope: 'career', venues: career };
  return null;
}

// ---------------------------------------------------------------------------
// 6. Career time machine
// ---------------------------------------------------------------------------

export interface CareerYear { year: number; papers: number; citations: number }

/** Most years the time machine draws (the most recent ones). */
export const MAX_CAREER_YEARS = 30;
export const MIN_CAREER_YEARS = 3;

/** Papers and citations per year since the first paper, up to `year`; [] for under three years. */
export function careerSeries(pubs: Publication[], graph: Record<string, number>, year: number): CareerYear[] {
  const years = pubs.map(p => p.year).filter(y => y > 1900 && y <= year);
  const graphYears = Object.entries(graph).filter(([, n]) => n > 0).map(([y]) => Number(y)).filter(y => y > 1900 && y <= year);
  const first = years.length ? Math.min(...years) : graphYears.length ? Math.min(...graphYears) : null;
  if (first === null || year - first + 1 < MIN_CAREER_YEARS) return [];
  const start = Math.max(first, year - MAX_CAREER_YEARS + 1);
  const out: CareerYear[] = [];
  for (let y = start; y <= year; y++) {
    out.push({ year: y, papers: years.filter(v => v === y).length, citations: graph[String(y)] ?? 0 });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 7. Guess-first quiz
// ---------------------------------------------------------------------------

export interface QuizOption { title: string; citations: number }
export interface Quiz {
  /** Two or three of the year's papers, in a fixed shuffled order. */
  options: QuizOption[];
  /** Index of the most cited one in `options`. */
  answer: number;
}

/** FNV-1a: a small stable string hash for deterministic choices. */
export function stableHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic shuffle (Fisher-Yates driven by a seeded LCG). */
export function seededShuffle<T>(items: T[], seed: string): T[] {
  const out = [...items];
  let s = stableHash(seed) || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * "Which paper was your crowd-pleaser?": the year's three most cited papers
 * (two when that is all there is), shuffled the same way every time. Only when
 * the winner is cited and clearly ahead, so the answer is never a coin toss.
 */
export function buildQuiz(pubs: Publication[], year: number): Quiz | null {
  const papers = pubs.filter(p => p.year === year && p.title.trim()).sort((a, b) => b.citations - a.citations || a.title.localeCompare(b.title, 'en'));
  if (papers.length < 2) return null;
  const [best, second] = papers;
  if (!(best.citations > 0) || best.citations <= second.citations) return null;
  const picked = papers.slice(0, 3).map(p => ({ title: p.title.trim(), citations: p.citations }));
  const options = seededShuffle(picked, `${year}|${picked.map(p => p.title).join('|')}`);
  return { options, answer: options.findIndex(o => o.title === picked[0].title) };
}

// ---------------------------------------------------------------------------
// 9. Your year as a book
// ---------------------------------------------------------------------------

/** English function words plus the filler of academic titles. */
const STOPWORDS = new Set(`
a about above across after again against all also am among an and any are as at be because been before being below between both but by can could did do does doing down during each either few for from further had has have having her here hers him his how however i if in into is it its itself just less like more most much my neither no nor not now of off on once only or other our ours out over own per same she should since so some such than that the their theirs them then there these they this those through to too toward towards under until up upon very via was we were what when where whether which while who whom whose why will with within without would yet you your
new novel toward understanding evidence study studies analysis analyses approach approaches based using use role roles effect effects impact impacts case review research paper papers insights perspective perspectives framework model models results finding findings data method methods theory theories role implications investigation exploring examining examination introduction special issue part does do how why what among across beyond versus vs revisited
`.trim().split(/\s+/));

export interface BookTitle {
  title: string;
  /** The keyword(s) the title was built from, as displayed. */
  keywords: string[];
  /** Papers whose titles were read. */
  papers: number;
}

export const BOOK_TEMPLATES = [
  (k: string) => `${k} and Other Stories`,
  (k: string) => `The ${k} Chronicles`,
  (k: string) => `A Year of ${k}`,
  (k: string) => `${k}: The Director's Cut`,
  (k: string) => `Notes on ${k}`,
];
export const BOOK_PAIR_TEMPLATE = (a: string, b: string) => `Of ${a} and ${b}`;

function keyOf(word: string): string {
  const w = word.toLowerCase();
  if (w.length > 5 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) return w.slice(0, -1);
  return w;
}

function displayWord(word: string): string {
  if (/^[A-Z]{2,6}s?$/.test(word)) return word; // acronyms (AI, ESG, LLMs) stay as written
  const w = word.toLowerCase();
  return w.replace(/(^|-)(\p{L})/gu, (_, sep: string, c: string) => sep + c.toUpperCase());
}

/** Meaningful keywords of the titles, by how many titles use them, then frequency, length and alphabet. */
export function titleKeywords(titles: string[]): Array<{ word: string; titles: number }> {
  const stats = new Map<string, { titles: number; count: number; forms: Map<string, number> }>();
  for (const title of titles) {
    const seen = new Set<string>();
    for (const raw of title.split(/[^\p{L}\p{N}'-]+/u)) {
      const token = raw.replace(/^['-]+|['-]+$/g, '').replace(/'s$/i, '');
      if (!token || /\d/.test(token)) continue;
      const acronym = /^[A-Z]{2,6}s?$/.test(token);
      if (!acronym && token.length < 4) continue;
      const key = acronym ? token.replace(/s$/, '').toLowerCase() : keyOf(token);
      if (STOPWORDS.has(key) || STOPWORDS.has(token.toLowerCase())) continue;
      const e = stats.get(key) ?? { titles: 0, count: 0, forms: new Map<string, number>() };
      e.count++;
      const form = acronym ? token : token.toLowerCase();
      e.forms.set(form, (e.forms.get(form) ?? 0) + 1);
      if (!seen.has(key)) { e.titles++; seen.add(key); }
      stats.set(key, e);
    }
  }
  return [...stats.entries()]
    .map(([key, e]) => {
      let form = key;
      let n = 0;
      for (const [f, c] of e.forms) if (c > n || (c === n && f < form)) { form = f; n = c; }
      return { key, form, ...e };
    })
    .sort((a, b) => b.titles - a.titles || b.count - a.count || b.key.length - a.key.length || a.key.localeCompare(b.key, 'en'))
    .map(e => ({ word: displayWord(e.form), titles: e.titles }));
}

/** A book title for the year from its paper titles; null with fewer than two titled papers. */
export function yearAsBook(pubs: Publication[], year: number): BookTitle | null {
  const titles = pubs.filter(p => p.year === year).map(p => p.title.trim()).filter(Boolean);
  if (titles.length < 2) return null;
  const words = titleKeywords(titles);
  if (words.length === 0) return null;
  const [k1, k2] = words;
  const h = stableHash(`${k1.word}|${year}`);
  if (k2 && k1.titles >= 2 && k2.titles >= 2 && h % 3 === 0) {
    return { title: BOOK_PAIR_TEMPLATE(k1.word, k2.word), keywords: [k1.word, k2.word], papers: titles.length };
  }
  return { title: BOOK_TEMPLATES[h % BOOK_TEMPLATES.length](k1.word), keywords: [k1.word], papers: titles.length };
}
