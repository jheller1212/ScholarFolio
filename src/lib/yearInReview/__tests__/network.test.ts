import { describe, it, expect } from 'vitest';
import { buildNetwork, NETWORK_BOX, NETWORK_MAX_NODES, shortName } from '../network';
import type { CoAuthorThisYear } from '../compute';

const people = (n: number): CoAuthorThisYear[] =>
  Array.from({ length: n }, (_, i) => ({ name: `Given${i} Surname${i}`, papers: Math.max(1, 5 - i), firstTime: i % 3 === 0 }));

describe('buildNetwork', () => {
  const co = people(5);
  const papers = [[0, 1, 2], [0, 3], [0, 1], [4]];
  const net = buildNetwork('Ada Lovelace', co, papers);

  it('puts the researcher in the centre and is deterministic', () => {
    expect(net.nodes[0]).toMatchObject({ id: -1, x: 50, y: 50 });
    expect(buildNetwork('Ada Lovelace', co, papers)).toEqual(net);
    expect(net.nodes[1]).toMatchObject({ id: 0, x: 50, y: 20 });
    expect(net.nodes[2]).toMatchObject({ id: 1, x: 78.53, y: 40.73 });
  });

  it('places every co-author on a ring inside the box', () => {
    expect(net.nodes).toHaveLength(6);
    for (const n of net.nodes.slice(1)) {
      expect(Math.hypot(n.x - 50, n.y - 50)).toBeCloseTo(30, 0);
      expect(n.x - n.r).toBeGreaterThanOrEqual(0);
      expect(n.x + n.r).toBeLessThanOrEqual(NETWORK_BOX);
    }
  });

  it('links the researcher to everyone and co-authors who shared a paper', () => {
    expect(net.edges.filter(e => e.kind === 'owner').map(e => [e.to, e.weight])).toEqual([[0, 5], [1, 4], [2, 3], [3, 2], [4, 1]]);
    expect(net.edges.filter(e => e.kind === 'peer').map(e => [e.from, e.to, e.weight])).toEqual([[0, 1, 2], [0, 2, 1], [0, 3, 1], [1, 2, 1]]);
  });

  it('sizes nodes by shared papers and keeps first-timers flagged', () => {
    const byId = new Map(net.nodes.map(n => [n.id, n]));
    expect(byId.get(0)!.r).toBeGreaterThan(byId.get(4)!.r);
    expect(byId.get(0)!.firstTime).toBe(true);
    expect(byId.get(1)!.firstTime).toBe(false);
  });

  it('caps the drawing for big teams, labels only the largest nodes, and keeps labels inside the box', () => {
    const big = people(40);
    const layout = buildNetwork('Ada Lovelace', big, [big.map((_, i) => i)]);
    expect(layout.nodes).toHaveLength(NETWORK_MAX_NODES + 1);
    expect(layout.hiddenCount).toBe(40 - NETWORK_MAX_NODES);
    const labelled = layout.nodes.filter(n => n.label);
    expect(labelled.length).toBeGreaterThan(0);
    expect(labelled.length).toBeLessThanOrEqual(6);
    for (const n of labelled) {
      expect(n.id).toBeLessThan(6);
      expect(n.labelX).toBeGreaterThan(0);
      expect(n.labelX).toBeLessThan(NETWORK_BOX);
    }
    // Edges only between drawn nodes.
    const drawn = new Set(layout.nodes.map(n => n.id));
    expect(layout.edges.every(e => drawn.has(e.from) && drawn.has(e.to))).toBe(true);
  });

  it('shortens names for labels', () => {
    expect(shortName('Maria Okafor')).toBe('M. Okafor');
    expect(shortName('M. Okafor')).toBe('M. Okafor');
    expect(shortName('D De Jong')).toBe('D. De Jong');
    expect(shortName('M van der Werf')).toBe('M. van der Werf');
  });
});
