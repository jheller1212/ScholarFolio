import { describe, it, expect } from 'vitest';
import type { Author, Publication } from '../../../types/scholar';
import { computeYearInReview } from '../compute';
import { approxTextWidth, CARD_SIZES, CARD_THEMES, renderYearCardSvg, type CardFormat, type CardTheme } from '../card';

const YEAR = new Date().getFullYear();
const THEMES = Object.keys(CARD_THEMES) as CardTheme[];
const FORMATS = Object.keys(CARD_SIZES) as CardFormat[];

function pub(p: Partial<Publication>): Publication {
  return { title: 'T', authors: ['A Author'], venue: 'V', year: YEAR, citations: 0, url: '', ...p };
}

function author(over: Partial<Author> = {}): Author {
  return {
    name: 'Ada <with> "quotes" & Lovelace',
    affiliation: 'Analytical Engine Institute & Society for Very Long Affiliation Names of the Nineteenth Century',
    topics: [],
    hIndex: 7,
    totalCitations: 98765,
    publications: [
      pub({ title: 'Old paper', year: YEAR - 2, authors: ['Ada Lovelace', 'Charles Babbage'], venue: 'Journal of Engines 12 (3), 45-67, ' + (YEAR - 2), citations: 50 }),
      pub({ title: 'Notes on the analytical engine with an extremely long and descriptive title that keeps going', year: YEAR, authors: ['Ada Lovelace', 'Mary Somerville'], venue: 'Journal of Engines', citations: 31 }),
      pub({ title: 'Second', year: YEAR, authors: ['Ada Lovelace', 'Luigi Menabrea'], venue: 'Journal of Engines', citations: 3 }),
    ],
    metrics: { citationsPerYear: { [YEAR - 3]: 4000, [YEAR - 2]: 9000, [YEAR - 1]: 10000, [YEAR]: 123456 } } as unknown as Author['metrics'],
    ...over,
  };
}

const UNESCAPE: Array<[RegExp, string]> = [[/&lt;/g, '<'], [/&gt;/g, '>'], [/&quot;/g, '"'], [/&amp;/g, '&']];

interface TextEl { x: number; size: number; weight: number; serif: boolean; anchor: string; spacing: number; text: string }

function texts(svg: string): TextEl[] {
  const out: TextEl[] = [];
  for (const m of svg.matchAll(/<text ([^>]*)>([\s\S]*?)<\/text>/g)) {
    const attr = (k: string) => m[1].match(new RegExp(`${k}="([^"]*)"`))?.[1];
    let text = m[2].replace(/<[^>]+>/g, '');
    for (const [re, ch] of UNESCAPE) text = text.replace(re, ch);
    out.push({
      x: Number(attr('x')),
      size: Number(attr('font-size')),
      weight: Number(attr('font-weight') ?? 400),
      serif: (attr('font-family') ?? '').includes('Playfair'),
      anchor: attr('text-anchor') ?? 'start',
      spacing: Number(attr('letter-spacing') ?? 0),
      text,
    });
  }
  return out;
}

function lum(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe('card themes', () => {
  const r = computeYearInReview(author(), YEAR);

  it('keeps every palette complete', () => {
    for (const t of THEMES) {
      const p = CARD_THEMES[t];
      expect(p.label).toBeTruthy();
      expect(p.hint).toBeTruthy();
      for (const c of [...p.bg, p.text, p.muted, p.accent, p.barMuted, p.barHighlight]) expect(c).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(CARD_THEMES.vivid).toMatchObject({ label: 'Vivid', hint: 'Bold colours, big numbers' });
    expect(CARD_THEMES.sport).toMatchObject({ label: 'Sport', hint: 'Clean stat grid, orange accent' });
    // Brand-distinct: not the streaming service's green or the fitness app's orange.
    expect(CARD_THEMES.vivid.accent.toLowerCase()).not.toBe('#1db954');
    expect(CARD_THEMES.sport.accent.toLowerCase()).not.toBe('#fc4c02');
  });

  it('meets WCAG AA for body text on both background stops', () => {
    for (const t of THEMES) {
      const p = CARD_THEMES[t];
      for (const bg of p.bg) {
        expect(contrast(p.text, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.muted, bg)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(p.accent, bg)).toBeGreaterThanOrEqual(3); // large text and graphics
      }
    }
    // Light uses the accent for the small URL and labels too.
    for (const bg of CARD_THEMES.light.bg) expect(contrast(CARD_THEMES.light.accent, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('defaults to the dark theme', () => {
    const opts = { format: 'square' as const, sourceLabel: 's', urlLabel: 'u' };
    expect(renderYearCardSvg(r, opts)).toBe(renderYearCardSvg(r, { ...opts, theme: 'dark' }));
  });

  for (const theme of THEMES) {
    for (const format of FORMATS) {
      it(`renders ${theme} × ${format} complete, escaped and inside the card`, () => {
        const { width: W, height: H } = CARD_SIZES[format];
        const svg = renderYearCardSvg(r, { format, theme, sourceLabel: 'Data: Google Scholar, 14 Dec 2026', urlLabel: 'scholarfolio.org/ada-lovelace' });
        expect(svg.startsWith('<svg')).toBe(true);
        expect(svg).toContain(`width="${W}" height="${H}"`);
        expect(svg).toContain(CARD_THEMES[theme].bg[0]);

        // Escaping: the raw name never reaches the markup.
        expect(svg).not.toContain('<with>');
        expect(svg).toContain('&lt;with&gt;');

        const els = texts(svg);
        const all = els.map(e => e.text).join(' ').replace(/\s+/g, ' ');
        expect(all).toContain('ScholarFolio');
        expect(all).toContain(`${YEAR} in review`);
        expect(all).toContain('Ada <with> "quotes" & Lovelace');
        expect(all).toContain('Analytical Engine Institute');
        expect(all).toContain('123,456'); // citations this year, shrunk to fit
        expect(all).toContain('Data: Google Scholar, 14 Dec 2026');
        expect(all).toContain('scholarfolio.org/ada-lovelace');
        // At least one highlight line (bulleted, beyond the stat labels).
        expect(r.highlights.some(h => all.includes(h.split(' ').slice(0, 3).join(' ')))).toBe(true);

        for (const e of els) {
          const w = approxTextWidth(e.text, e.size, { weight: e.weight, serif: e.serif, letterSpacing: e.spacing });
          const left = e.anchor === 'end' ? e.x - w : e.anchor === 'middle' ? e.x - w / 2 : e.x;
          const right = left + w;
          expect(left, `"${e.text}" starts off the card`).toBeGreaterThanOrEqual(0);
          expect(right, `"${e.text}" runs past the card edge`).toBeLessThanOrEqual(W);
        }
      });
    }
  }

  it('lays out a sparse profile (no graph, no co-authors) in every theme', () => {
    const sparse = computeYearInReview(author({ name: 'Bo', affiliation: '', publications: [], metrics: { citationsPerYear: {} } as unknown as Author['metrics'] }), YEAR);
    for (const theme of THEMES) for (const format of FORMATS) {
      const svg = renderYearCardSvg(sparse, { format, theme, sourceLabel: 's', urlLabel: 'u' });
      expect(svg).not.toMatch(/NaN|undefined/);
      expect(svg).toContain(`${YEAR} in review`);
    }
  });
});
