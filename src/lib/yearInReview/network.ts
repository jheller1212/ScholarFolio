import { parseName } from '../../utils/authorIdentity';
import type { CoAuthorThisYear } from './compute';

/**
 * "Your year's network": the researcher in the centre, this year's co-authors
 * around them. A fixed radial layout (no physics, no randomness), so the same
 * review draws the same picture in the story, in the video and in tests.
 *
 * Coordinates live in a 100×100 box; renderers scale the box to their size.
 * Nothing here is ranked against anyone else: node size is only the number of
 * papers shared with the researcher this year.
 */
export const NETWORK_BOX = 100;
const CENTER = NETWORK_BOX / 2;

/** Most co-authors drawn; the rest are counted in `hiddenCount`. */
export const NETWORK_MAX_NODES = 24;
/** Names written next to nodes (the largest ones only, to stay readable). */
export const NETWORK_MAX_LABELS = 6;
export const NETWORK_LABEL_SIZE = 3.6;

export interface NetworkNode {
  /** Index into the review's co-author list; -1 for the researcher. */
  id: number;
  name: string;
  /** Short display name ("M. Okafor"); empty when the node has no label. */
  label: string;
  x: number;
  y: number;
  r: number;
  papers: number;
  firstTime: boolean;
  /** Label position (text-anchor middle), only when `label` is set. */
  labelX: number;
  labelY: number;
}

export interface NetworkEdge {
  /** Node ids (co-author indices; -1 is the researcher). `from` < `to` for peers. */
  from: number;
  to: number;
  /** Papers behind the link this year. */
  weight: number;
  kind: 'owner' | 'peer';
}

export interface NetworkLayout {
  /** The researcher first, then co-authors in drawing order. */
  nodes: NetworkNode[];
  /** Researcher links first, then links between co-authors. */
  edges: NetworkEdge[];
  /** Co-authors left out of the drawing (beyond NETWORK_MAX_NODES). */
  hiddenCount: number;
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/** "Maria Okafor" -> "M. Okafor", "D De Jong" -> "D. De Jong"; surname particles kept. */
export function shortName(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, ' ');
  const { given, last } = parseName(cleaned);
  if (!given.length || !last) return cleaned.length > 16 ? `${cleaned.slice(0, 15)}…` : cleaned;
  const initial = given[0].replace(/[^\p{L}]/gu, '').charAt(0);
  const out = initial ? `${initial.toUpperCase()}. ${last}` : last;
  return out.length > 16 ? `${out.slice(0, 15)}…` : out;
}

/** Rough width of a label in box units (DM Sans semibold). */
export function labelWidth(text: string, size: number = NETWORK_LABEL_SIZE): number {
  return text.length * size * 0.56;
}

/**
 * Lay out the network. `papers` lists, per paper this year, the indices of its
 * co-authors in `coAuthors` (as YearInReview.coAuthorPapers). `coAuthors` is
 * expected most-shared-papers first, as computeYearInReview returns it.
 */
export function buildNetwork(
  owner: string,
  coAuthors: CoAuthorThisYear[],
  papers: number[][],
  opts: { maxNodes?: number; maxLabels?: number } = {},
): NetworkLayout {
  const maxNodes = opts.maxNodes ?? NETWORK_MAX_NODES;
  const maxLabels = opts.maxLabels ?? NETWORK_MAX_LABELS;
  const shown = coAuthors.slice(0, maxNodes).map((c, id) => ({ ...c, id }));
  const shownIds = new Set(shown.map(c => c.id));

  // Group people who share a paper next to each other on the ring, so links
  // between co-authors are short chords instead of lines across the middle.
  const firstPaper = new Map<number, number>();
  papers.forEach((list, p) => list.forEach(i => { if (!firstPaper.has(i)) firstPaper.set(i, p); }));
  const byGroup = (a: { id: number }, b: { id: number }) =>
    (firstPaper.get(a.id) ?? 0) - (firstPaper.get(b.id) ?? 0) || a.id - b.id;

  // One ring up to 12 people; beyond that the most frequent co-authors sit on
  // the outer ring, where their names have room, and the rest on an inner one.
  const n = shown.length;
  const rings: Array<{ members: typeof shown; radius: number; offset: number }> = [];
  if (n <= 12) {
    rings.push({ members: [...shown].sort(byGroup), radius: n <= 6 ? 30 : 33, offset: 0 });
  } else {
    const innerCount = Math.min(8, Math.ceil(n / 3));
    rings.push({ members: shown.slice(n - innerCount).sort(byGroup), radius: 19, offset: 0.5 });
    rings.push({ members: shown.slice(0, n - innerCount).sort(byGroup), radius: 36, offset: 0 });
  }

  const maxPapers = Math.max(1, ...shown.map(c => c.papers));
  const crowd = n > 16 ? 0.8 : n > 10 ? 0.9 : 1;
  const radiusFor = (papers: number) =>
    round((2.4 + (maxPapers > 1 ? 2.8 * Math.sqrt((papers - 1) / (maxPapers - 1)) : 0.6)) * crowd);

  // Labels: the largest nodes, ties broken by list order (already deterministic).
  const labelled = new Set(shown.slice(0, Math.min(maxLabels, n)).map(c => c.id));

  const nodes: NetworkNode[] = [{
    id: -1, name: owner, label: '', x: CENTER, y: CENTER, r: 7.5, papers: 0, firstTime: false, labelX: CENTER, labelY: CENTER,
  }];
  for (const ring of rings) {
    const count = ring.members.length;
    ring.members.forEach((c, k) => {
      const angle = -Math.PI / 2 + ((k + ring.offset) / count) * Math.PI * 2;
      const x = CENTER + ring.radius * Math.cos(angle);
      const y = CENTER + ring.radius * Math.sin(angle);
      const r = radiusFor(c.papers);
      const label = labelled.has(c.id) ? shortName(c.name) : '';
      // Label below nodes in the lower half and above in the upper half,
      // pulled inwards so it never leaves the box.
      const half = labelWidth(label) / 2;
      const below = Math.sin(angle) > -0.2;
      nodes.push({
        id: c.id,
        name: c.name,
        label,
        x: round(x),
        y: round(y),
        r,
        papers: c.papers,
        firstTime: c.firstTime,
        labelX: round(Math.min(NETWORK_BOX - half - 0.5, Math.max(half + 0.5, x))),
        labelY: round(below ? y + r + NETWORK_LABEL_SIZE * 1.05 : y - r - NETWORK_LABEL_SIZE * 0.45),
      });
    });
  }

  // Drop a label that would overlap one already placed (largest nodes win).
  const placed: Array<{ x0: number; x1: number; y0: number; y1: number }> = [];
  const byRank = nodes.filter(nd => nd.label).sort((a, b) => a.id - b.id);
  for (const nd of byRank) {
    const half = labelWidth(nd.label) / 2;
    const box = { x0: nd.labelX - half, x1: nd.labelX + half, y0: nd.labelY - NETWORK_LABEL_SIZE, y1: nd.labelY + NETWORK_LABEL_SIZE * 0.3 };
    if (placed.some(p => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) nd.label = '';
    else placed.push(box);
  }

  const edges: NetworkEdge[] = shown.map(c => ({ from: -1, to: c.id, weight: c.papers, kind: 'owner' as const }));
  const peers = new Map<string, NetworkEdge>();
  for (const list of papers) {
    const onPaper = [...new Set(list.filter(i => shownIds.has(i)))].sort((a, b) => a - b);
    for (let a = 0; a < onPaper.length; a++) {
      for (let b = a + 1; b < onPaper.length; b++) {
        const key = `${onPaper[a]}-${onPaper[b]}`;
        const e = peers.get(key);
        if (e) e.weight++;
        else peers.set(key, { from: onPaper[a], to: onPaper[b], weight: 1, kind: 'peer' });
      }
    }
  }
  edges.push(...[...peers.values()].sort((a, b) => a.from - b.from || a.to - b.to));

  return { nodes, edges, hiddenCount: Math.max(0, coAuthors.length - shown.length) };
}

/** Node lookup by id, for drawing edges. */
export function nodeMap(layout: NetworkLayout): Map<number, NetworkNode> {
  return new Map(layout.nodes.map(n => [n.id, n]));
}
