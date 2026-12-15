import type { YearInReview } from './compute';

/**
 * The shareable card as an SVG string. One function, three aspect ratios and
 * four themes:
 *   square    1080×1080  LinkedIn / Instagram / Threads feed
 *   landscape 1200×630   X, LinkedIn link preview, Bluesky
 *   story     1080×1920  Instagram / LinkedIn stories
 * Pure string work with no DOM APIs, mirroring netlify/functions/og-image/card.ts,
 * so it can be unit-tested and rasterised either in the browser (canvas) or by
 * resvg in a Netlify function.
 */
export type CardFormat = 'square' | 'landscape' | 'story';

export const CARD_SIZES: Record<CardFormat, { width: number; height: number }> = {
  square: { width: 1080, height: 1080 },
  landscape: { width: 1200, height: 630 },
  story: { width: 1080, height: 1920 },
};

export type CardTheme = 'dark' | 'light' | 'vivid' | 'sport';

export interface ThemePalette {
  label: string;
  hint: string;
  /** Background gradient, top-left to bottom-right. */
  bg: [string, string];
  text: string;
  muted: string;
  accent: string;
  barMuted: string;
  barHighlight: string;
  /** Name in the serif display face (true) or bold sans (false). */
  serifHeadings: boolean;
}

/** Read by the card renderer and by the animated story UI for its slide colours. */
export const CARD_THEMES: Record<CardTheme, ThemePalette> = {
  dark: {
    label: 'Dark',
    hint: 'Navy with a teal accent',
    bg: ['#0f172a', '#1e293b'],
    text: '#ffffff',
    muted: '#94a3b8',
    accent: '#5eb5b5',
    barMuted: '#334155',
    barHighlight: '#5eb5b5',
    serifHeadings: true,
  },
  light: {
    label: 'Light',
    hint: 'Off-white, calm and print-friendly',
    bg: ['#f8fafc', '#e9eef4'],
    text: '#0f172a',
    muted: '#475569',
    accent: '#1f6b6b',
    barMuted: '#cbd5e1',
    barHighlight: '#2d7d7d',
    serifHeadings: true,
  },
  vivid: {
    label: 'Vivid',
    hint: 'Bold colours, big numbers',
    bg: ['#2a0a5e', '#b5175e'],
    text: '#ffffff',
    muted: '#fde7f3',
    accent: '#c6ff3d',
    barMuted: '#6d2a8f',
    barHighlight: '#c6ff3d',
    serifHeadings: false,
  },
  sport: {
    label: 'Sport',
    hint: 'Clean stat grid, orange accent',
    bg: ['#ffffff', '#f4f4f2'],
    text: '#111827',
    muted: '#4b5563',
    accent: '#e8590c',
    barMuted: '#e5e7eb',
    barHighlight: '#e8590c',
    serifHeadings: false,
  },
};

/** Card-only shades that the story UI does not need. */
const EXTRA: Record<CardTheme, { soft: string; sub: string; stripe: string | null; onAccent: string }> = {
  dark: { soft: '#e2e8f0', sub: '#cbd5e1', stripe: '#2d7d7d', onAccent: '#0f172a' },
  light: { soft: '#1e293b', sub: '#334155', stripe: '#2d7d7d', onAccent: '#ffffff' },
  vivid: { soft: '#ffffff', sub: '#fde7f3', stripe: null, onAccent: '#1a0533' },
  sport: { soft: '#1f2937', sub: '#4b5563', stripe: null, onAccent: '#ffffff' },
};

export interface CardOptions {
  format: CardFormat;
  /** e.g. "Data: Google Scholar, 14 Dec 2026" */
  sourceLabel: string;
  /** e.g. "scholarfolio.org/jonas-heller" */
  urlLabel: string;
  /** Visual theme; defaults to 'dark'. */
  theme?: CardTheme;
  /** Optional CSS to embed (used in the browser to inline @font-face data URIs). */
  fontCss?: string;
}

const SERIF = "'Playfair Display', Georgia, serif";
const SANS = "'DM Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  let i = 0;
  for (; i < words.length; i++) {
    const word = words[i].length > maxChars ? `${words[i].slice(0, maxChars - 1)}…` : words[i];
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) { current = next; continue; }
    lines.push(current);
    if (lines.length === maxLines) { current = ''; break; }
    current = word;
  }
  if (current) lines.push(current);
  if (i < words.length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = `${last.length >= maxChars ? last.slice(0, maxChars - 1).trimEnd() : last}…`;
  }
  return lines;
}

export interface FontSpec { weight?: number; serif?: boolean; letterSpacing?: number }

/**
 * Rough rendered width of a line. Neither resvg nor an <img>-loaded SVG can
 * measure text for us, so layout wraps and shrinks on per-character em
 * estimates for DM Sans / Playfair, erring wide so lines never hit the edge.
 */
export function approxTextWidth(text: string, size: number, font: FontSpec = {}): number {
  let em = 0;
  let n = 0;
  for (const ch of text) {
    n++;
    if (ch === ' ') em += 0.28;
    else if (/[0-9]/.test(ch)) em += 0.58;
    else if (/[MW]/.test(ch)) em += 0.9;
    else if (/[A-Z]/.test(ch)) em += 0.7;
    else if (/[mw]/.test(ch)) em += 0.8;
    else if (/[a-z]/.test(ch)) em += 0.54;
    else if (/[.,:;'!|ilj]/.test(ch)) em += 0.3;
    else em += 0.62;
  }
  const bold = (font.weight ?? 400) >= 600 ? 1.06 : 1;
  const serif = font.serif ? 1.04 : 1;
  return em * size * bold * serif + (font.letterSpacing ?? 0) * n;
}

/** Wrap to at most maxLines that each fit maxWidth (by the estimate above). */
export function fitLines(text: string, maxWidth: number, size: number, font: FontSpec, maxLines: number): string[] {
  for (let chars = Math.max(4, Math.floor(maxWidth / (size * 0.45))); chars >= 4; chars--) {
    const lines = wrapText(text, chars, maxLines);
    if (lines.every(l => approxTextWidth(l, size, font) <= maxWidth)) return lines;
  }
  return wrapText(text, 4, maxLines);
}

/** Largest font size (≤ maxSize) at which a single line fits maxWidth. */
export function fitSize(text: string, maxWidth: number, maxSize: number, font: FontSpec): number {
  const unit = approxTextWidth(text, 1, font);
  return unit > 0 ? Math.max(12, Math.min(maxSize, Math.floor(maxWidth / unit))) : maxSize;
}

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

interface TextOpts { family: string; weight: number; fill: string; lineHeight?: number; anchor?: string; letterSpacing?: number }

function textLines(lines: string[], x: number, y: number, size: number, opts: TextOpts): string {
  const lh = opts.lineHeight ?? size * 1.2;
  const ls = opts.letterSpacing ? ` letter-spacing="${opts.letterSpacing}"` : '';
  return lines
    .map((l, i) => `<text x="${r1(x)}" y="${r1(y + i * lh)}" font-family="${opts.family}" font-weight="${opts.weight}" font-size="${r1(size)}" fill="${opts.fill}"${opts.anchor ? ` text-anchor="${opts.anchor}"` : ''}${ls}>${esc(l)}</text>`)
    .join('\n');
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

interface Stat { value: string; label: string }

function stats(r: YearInReview): Stat[] {
  const sofar = r.partial ? ' so far' : '';
  const out: Stat[] = [{ value: fmt(r.publicationsThisYear), label: `new publication${r.publicationsThisYear === 1 ? '' : 's'}` }];
  if (r.citationsThisYear !== null) {
    out.push({ value: fmt(r.citationsThisYear), label: `citations in ${r.year}${sofar}` });
  }
  out.push({ value: fmt(r.coAuthorsThisYear), label: `co-author${r.coAuthorsThisYear === 1 ? '' : 's'} this year` });
  return out;
}

/** Highlights, optionally without the first (publication) line the stats already carry. */
function pickHighlights(r: YearInReview, skipFirst: boolean, max: number): string[] {
  const list = skipFirst && r.highlights.length > 1 ? r.highlights.slice(1) : r.highlights;
  return list.slice(0, max);
}

function logo(x: number, y: number, scale: number, color: string): string {
  return `<g transform="translate(${r1(x)} ${r1(y)}) scale(${r1(scale * 100) / 100})">
  <path d="M5 10C5 8 7 7 9 7C11 7 13 8 15 9C17 8 19 7 21 7C23 7 25 8 25 10V23C25 24 24 25 22 25C20 25 18 24 15 23C12 24 10 25 8 25C6 25 5 24 5 23V10Z" stroke="${color}" stroke-width="1.8" fill="none"/>
  <line x1="15" y1="9" x2="15" y2="23" stroke="${color}" stroke-width="1.5"/>
  <path d="M17 16L20 12L23 8" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  <circle cx="23" cy="8" r="1.5" fill="${color}"/>
</g>`;
}

interface Ctx {
  r: YearInReview;
  opts: CardOptions;
  pal: ThemePalette;
  ex: (typeof EXTRA)[CardTheme];
  W: number;
  H: number;
  M: number;
  contentW: number;
  isStory: boolean;
  isLandscape: boolean;
}

/** Logo, wordmark and "<year> in review", shared by every theme. */
function header(c: Ctx, y: number, scale: number, titleFont: { family: string; weight: number }): string[] {
  const { r, pal, M, W } = c;
  return [
    logo(M, y - 34 * scale, 1.5 * scale, pal.accent),
    `<text x="${r1(M + 56 * scale)}" y="${y}" font-family="${SERIF}" font-weight="700" font-size="${Math.round(34 * scale)}"><tspan fill="${pal.text}">Scholar</tspan><tspan fill="${pal.accent}">Folio</tspan></text>`,
    `<text x="${W - M}" y="${y}" text-anchor="end" font-family="${titleFont.family}" font-weight="${titleFont.weight}" font-size="${Math.round(30 * scale)}" fill="${pal.accent}">${r.year} in review</text>`,
  ];
}

/** Source on the left, profile URL on the right, never overlapping. */
function footer(c: Ctx, y: number, size: number, url: { fill: string; weight: number }): string[] {
  const { opts, pal, M, W, contentW } = c;
  const urlSize = fitSize(opts.urlLabel, contentW * 0.6, size * 1.1, { weight: url.weight });
  const urlW = approxTextWidth(opts.urlLabel, urlSize, { weight: url.weight });
  const src = fitLines(opts.sourceLabel, Math.max(80, contentW - urlW - 28), size, {}, 1);
  return [
    textLines(src, M, y, size, { family: SANS, weight: 400, fill: pal.muted }),
    `<text x="${W - M}" y="${y}" text-anchor="end" font-family="${SANS}" font-weight="${url.weight}" font-size="${r1(urlSize)}" fill="${url.fill}">${esc(opts.urlLabel)}</text>`,
  ];
}

/** Name and affiliation; returns the parts and the y below them. */
function identity(c: Ctx, y: number, nameSize: number, affSize: number, maxNameLines: number, maxAffLines: number, nameWeight = 700): { parts: string[]; y: number } {
  const { r, pal, ex, M, contentW } = c;
  const parts: string[] = [];
  const serif = pal.serifHeadings;
  const nameLines = fitLines(r.name, contentW, nameSize, { weight: nameWeight, serif }, maxNameLines);
  parts.push(textLines(nameLines, M, y, nameSize, { family: serif ? SERIF : SANS, weight: nameWeight, fill: pal.text, lineHeight: nameSize * 1.1 }));
  y += nameLines.length * nameSize * 1.1;
  if (r.affiliation) {
    const affLines = fitLines(r.affiliation, contentW, affSize, {}, maxAffLines);
    parts.push(textLines(affLines, M, y + 6, affSize, { family: SANS, weight: 400, fill: ex.sub, lineHeight: affSize * 1.25 }));
    y += affLines.length * affSize * 1.25 + 6;
  }
  return { parts, y };
}

/** Font steps for a highlight that does not fit two lines: smaller, more lines. */
const HIGHLIGHT_STEPS: Array<{ scale: number; lines: number }> = [
  { scale: 1, lines: 2 },
  { scale: 0.88, lines: 3 },
  { scale: 0.78, lines: 4 },
  { scale: 0.7, lines: 5 },
  { scale: 0.62, lines: 6 },
];

/**
 * A highlight shown whole (a paper title is never cut): the largest step at
 * which it wraps without truncation into the lines allowed and the height
 * left. Null when no step fits the height; the caller then drops the line.
 */
export function fitHighlight(text: string, maxW: number, size: number, height: number): { lines: string[]; size: number } | null {
  for (const st of HIGHLIGHT_STEPS) {
    const s = size * st.scale;
    const lines = fitLines(text, maxW, s, {}, 99);
    if (lines.length <= st.lines && lines.length * s * 1.25 <= height) return { lines, size: s };
  }
  return null;
}

/** Bulleted highlights from y, stopping before `limit`. */
function highlightList(c: Ctx, lines: string[], y: number, x: number, maxW: number, size: number, limit: number, gap: number, bullet: 'dot' | 'square'): { parts: string[]; y: number } {
  const { pal, ex } = c;
  const parts: string[] = [];
  for (const line of lines) {
    const fit = fitHighlight(line, maxW, size, limit - y);
    if (!fit) break;
    const { lines: wrapped, size: lineSize } = fit;
    const needed = wrapped.length * lineSize * 1.25;
    parts.push(bullet === 'dot'
      ? `<circle cx="${r1(x - 22)}" cy="${r1(y - lineSize * 0.35)}" r="6" fill="${pal.accent}"/>`
      : `<rect x="${r1(x - 28)}" y="${r1(y - lineSize * 0.62)}" width="12" height="12" fill="${pal.accent}"/>`);
    parts.push(textLines(wrapped, x, y, lineSize, { family: SANS, weight: 400, fill: ex.soft, lineHeight: lineSize * 1.25 }));
    y += needed + gap;
  }
  return { parts, y };
}

/**
 * Square/story: highlights stacked above a chart at the bottom. A highlight
 * that would run into the chart is dropped (the chart carries more than a
 * third sentence), but the chart shrinks, then yields, so one always shows.
 */
function highlightsAboveChart(
  c: Ctx, hl: string[], y: number, x: number, size: number, gap: number, bullet: 'dot' | 'square',
  chart: { height: number; min: number; gap: number; bottom: number; draw: (top: number, h: number) => string },
): string[] {
  let h = c.r.citationSeries.length > 0 ? chart.height : 0;
  for (;;) {
    const limit = h ? chart.bottom - h - chart.gap : chart.bottom;
    const list = highlightList(c, hl, y, x, c.M + c.contentW - x, size, limit, gap, bullet);
    if (list.parts.length || hl.length === 0 || h === 0) {
      return h ? [...list.parts, chart.draw(chart.bottom - h, h)] : list.parts;
    }
    h = h - 20 >= chart.min ? h - 20 : 0;
  }
}

function barChart(c: Ctx, x: number, y: number, w: number, h: number): string {
  const { r, pal } = c;
  if (r.citationSeries.length === 0) return '';
  const max = Math.max(1, ...r.citationSeries.map(s => s.citations));
  const gap = 14;
  const barW = (w - gap * (r.citationSeries.length - 1)) / r.citationSeries.length;
  const bars = r.citationSeries.map((s, i) => {
    const bh = Math.max(4, Math.round((s.citations / max) * (h - 36)));
    const bx = x + i * (barW + gap);
    const by = y + (h - 36) - bh;
    const isYear = s.year === r.year;
    return `<rect x="${r1(bx)}" y="${r1(by)}" width="${r1(barW)}" height="${bh}" rx="6" fill="${isYear ? pal.barHighlight : pal.barMuted}"${isYear && r.partial ? ' fill-opacity="0.75"' : ''}/>
<text x="${r1(bx + barW / 2)}" y="${r1(y + h - 10)}" text-anchor="middle" font-family="${SANS}" font-weight="${isYear ? 600 : 400}" font-size="20" fill="${isYear ? pal.text : pal.muted}">${s.year}</text>`;
  });
  return `<text x="${r1(x)}" y="${r1(y - 14)}" font-family="${SANS}" font-weight="500" font-size="20" fill="${pal.muted}">Citations per year</text>\n${bars.join('\n')}`;
}

/** Thin line chart in the style of a mapped route; the running year is dashed. */
function routeChart(c: Ctx, x: number, y: number, w: number, h: number, labelSize: number): string {
  const { r, pal } = c;
  const series = r.citationSeries;
  if (series.length === 0) return '';
  const max = Math.max(1, ...series.map(s => s.citations));
  const bottom = y + h - labelSize - 18;
  const top = y + labelSize * 2 + 26;
  const pts = series.map((s, i) => ({
    x: series.length === 1 ? x + w / 2 : x + (i * w) / (series.length - 1),
    y: bottom - (s.citations / max) * (bottom - top),
  }));
  const path = (p: typeof pts) => p.map((q, i) => `${i ? 'L' : 'M'}${r1(q.x)} ${r1(q.y)}`).join(' ');
  const solid = r.partial && pts.length > 1 ? pts.slice(0, -1) : pts;
  const last = pts[pts.length - 1];
  const lastValue = fmt(series[series.length - 1].citations);
  const out = [
    `<text x="${r1(x)}" y="${r1(y)}" font-family="${SANS}" font-weight="600" font-size="${labelSize}" letter-spacing="2" fill="${pal.muted}">CITATIONS PER YEAR</text>`,
    `<line x1="${r1(x)}" y1="${r1(bottom)}" x2="${r1(x + w)}" y2="${r1(bottom)}" stroke="${pal.barMuted}" stroke-width="2"/>`,
    pts.length > 1 ? `<path d="${path(pts)} L${r1(last.x)} ${r1(bottom)} L${r1(pts[0].x)} ${r1(bottom)} Z" fill="${pal.accent}" fill-opacity="0.08"/>` : '',
    solid.length > 1 ? `<path d="${path(solid)}" fill="none" stroke="${pal.accent}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>` : '',
    r.partial && pts.length > 1 ? `<path d="${path(pts.slice(-2))}" fill="none" stroke="${pal.accent}" stroke-width="4" stroke-dasharray="8 8" stroke-linecap="round"/>` : '',
    ...pts.slice(0, -1).map(p => `<circle cx="${r1(p.x)}" cy="${r1(p.y)}" r="5" fill="${pal.bg[0]}" stroke="${pal.accent}" stroke-width="3"/>`),
    `<circle cx="${r1(last.x)}" cy="${r1(last.y)}" r="9" fill="${pal.accent}"/>`,
    `<text x="${r1(last.x - 14)}" y="${r1(last.y - 20)}" text-anchor="end" font-family="${SANS}" font-weight="700" font-size="${labelSize + 6}" fill="${pal.text}">${lastValue}</text>`,
    `<text x="${r1(x)}" y="${r1(y + h)}" font-family="${SANS}" font-weight="400" font-size="${labelSize}" fill="${pal.muted}">${series[0].year}</text>`,
    `<text x="${r1(x + w)}" y="${r1(y + h)}" text-anchor="end" font-family="${SANS}" font-weight="600" font-size="${labelSize}" fill="${pal.text}">${series[series.length - 1].year}</text>`,
  ];
  return out.filter(Boolean).join('\n');
}

/** Dark and light: the original layout, with stats in a row and a bar chart. */
function classicLayout(c: Ctx): string[] {
  const { r, pal, M, H, contentW, isStory, isLandscape } = c;
  const scale = isLandscape ? 0.82 : 1;
  const statSize = Math.round(84 * scale);
  const labelSize = Math.round(24 * scale);
  const hlSize = Math.round(26 * scale);

  let y = isStory ? 180 : isLandscape ? 86 : 110;
  const parts = header(c, y, scale, { family: SANS, weight: 600 });
  y += isStory ? 120 : isLandscape ? 70 : 90;

  const id = identity(c, y, Math.round((isStory ? 64 : 56) * scale), Math.round(26 * scale), 2, isLandscape ? 1 : 2);
  parts.push(...id.parts);
  y = id.y + (isStory ? 90 : isLandscape ? 40 : 56);

  const st = stats(r);
  const statsTop = y;
  const colW = (isLandscape ? contentW * 0.58 : contentW) / st.length;
  let labelLines = 1;
  st.forEach((s, i) => {
    const x = M + i * colW;
    const size = fitSize(s.value, colW - 20, statSize, { weight: 700 });
    const labels = fitLines(s.label, colW - 20, labelSize, {}, 2);
    labelLines = Math.max(labelLines, labels.length);
    parts.push(`<text x="${r1(x)}" y="${r1(y + statSize)}" font-family="${SANS}" font-weight="700" font-size="${size}" fill="${pal.text}">${esc(s.value)}</text>`);
    parts.push(textLines(labels, x, y + statSize + labelSize + 12, labelSize, { family: SANS, weight: 400, fill: pal.muted, lineHeight: labelSize * 1.15 }));
  });
  y += statSize + labelSize + 12 + (labelLines - 1) * labelSize * 1.15 + (isStory ? 110 : isLandscape ? 50 : 64);

  // Landscape: highlights and chart side by side. Square/story: stacked, and a
  // highlight that would run into the chart is dropped (the chart carries more
  // information than a third sentence).
  const footerSpace = isLandscape ? 96 : isStory ? 200 : 120;
  if (isLandscape) {
    const hl = pickHighlights(r, true, 3);
    const chartX = M + Math.round(contentW * 0.62);
    const chartW = contentW - Math.round(contentW * 0.62);
    const chartTop = statsTop + 10;
    const chartH = H - footerSpace - chartTop;
    parts.push(...highlightList(c, hl, y, M + 30, chartX - 24 - (M + 30), hlSize, H - footerSpace, 18, 'dot').parts);
    if (r.citationSeries.length && chartH > 90) parts.push(barChart(c, chartX, chartTop, chartW, chartH));
  } else {
    const hl = pickHighlights(r, false, isStory ? 4 : 3);
    parts.push(...highlightsAboveChart(c, hl, y, M + 30, hlSize, isStory ? 30 : 18, 'dot', {
      height: isStory ? 320 : 200, min: 120, gap: 24, bottom: H - footerSpace,
      draw: (top, h) => barChart(c, M, top, contentW, h),
    }));
  }

  const footY = H - (isLandscape ? 40 : isStory ? 140 : 52);
  parts.push(...footer(c, footY, Math.round(20 * scale), { fill: pal.accent, weight: 500 }));
  return parts;
}

/**
 * Vivid: a saturated gradient, huge stacked numbers and a tilted sticker
 * behind the first one. Landscape puts the numbers in columns.
 */
function vividLayout(c: Ctx): string[] {
  const { r, pal, ex, M, W, H, contentW, isStory, isLandscape } = c;
  let y = isStory ? 170 : isLandscape ? 76 : 110;
  const parts = header(c, y, isLandscape ? 0.82 : 1, { family: SANS, weight: 700 });
  y += isStory ? 130 : isLandscape ? 74 : 100;

  const id = identity(c, y, isStory ? 76 : isLandscape ? 48 : 64, isLandscape ? 22 : 28, isLandscape ? 1 : 2, isStory ? 2 : 1);
  parts.push(...id.parts);
  y = id.y + (isStory ? 80 : isLandscape ? 34 : 50);

  const st = stats(r);
  const numberFill = (i: number) => (i === 0 ? ex.onAccent : i === 2 ? pal.accent : pal.text);
  const sticker = (x: number, baseline: number, size: number, numW: number) => {
    const top = baseline - size * 0.78 - 16;
    const h = size * 0.78 + 34;
    const w = numW + 40;
    return `<rect x="${r1(x - 20)}" y="${r1(top)}" width="${r1(w)}" height="${r1(h)}" rx="18" fill="${pal.accent}" transform="rotate(-4 ${r1(x - 20 + w / 2)} ${r1(top + h / 2)})"/>`;
  };

  if (isLandscape) {
    const colW = contentW / st.length;
    const labelSize = 20;
    let bottom = y;
    st.forEach((s, i) => {
      const x = M + i * colW + (i === 0 ? 14 : 0);
      const avail = colW - 44;
      const size = fitSize(s.value, avail, 96, { weight: 700 });
      const baseline = y + 96 * 0.78;
      const numW = approxTextWidth(s.value, size, { weight: 700 });
      if (i === 0) parts.push(sticker(x, baseline, size, numW));
      parts.push(`<text x="${r1(x)}" y="${r1(baseline)}" font-family="${SANS}" font-weight="700" font-size="${size}" fill="${numberFill(i)}">${esc(s.value)}</text>`);
      const labels = fitLines(s.label, avail, labelSize, { weight: 600 }, 2);
      parts.push(textLines(labels, x, baseline + 42, labelSize, { family: SANS, weight: 600, fill: ex.sub, lineHeight: labelSize * 1.2 }));
      bottom = Math.max(bottom, baseline + 42 + (labels.length - 1) * labelSize * 1.2);
    });
    y = bottom + 46;
    const hl = pickHighlights(r, true, 2);
    parts.push(...highlightList(c, hl, y, M + 30, contentW - 30, 21, H - 80, 12, 'dot').parts);
  } else {
    const maxSize = isStory ? 190 : 132;
    const labelSize = isStory ? 36 : 28;
    st.forEach((s, i) => {
      const x = M + (i === 0 ? 20 : 0);
      const size = fitSize(s.value, contentW * 0.62, maxSize, { weight: 700 });
      const baseline = y + size * 0.78;
      const numW = approxTextWidth(s.value, size, { weight: 700 });
      if (i === 0) parts.push(sticker(x, baseline, size, numW));
      parts.push(`<text x="${r1(x)}" y="${r1(baseline)}" font-family="${SANS}" font-weight="700" font-size="${size}" fill="${numberFill(i)}">${esc(s.value)}</text>`);
      const labelX = x + numW + (i === 0 ? 40 : 22);
      const avail = W - M - labelX;
      if (avail >= labelSize * 6) {
        const labels = fitLines(s.label, avail, labelSize, { weight: 600 }, 2);
        const blockH = (labels.length - 1) * labelSize * 1.15;
        const firstY = baseline - size * 0.39 - blockH / 2 + labelSize * 0.35;
        parts.push(textLines(labels, labelX, firstY, labelSize, { family: SANS, weight: 600, fill: ex.sub, lineHeight: labelSize * 1.15 }));
        y = baseline + (isStory ? 76 : 46);
      } else {
        const labels = fitLines(s.label, contentW, labelSize, { weight: 600 }, 1);
        parts.push(textLines(labels, M, baseline + labelSize + 14, labelSize, { family: SANS, weight: 600, fill: ex.sub }));
        y = baseline + labelSize + (isStory ? 90 : 60);
      }
    });
    y += isStory ? 30 : 16;
    const hlSize = isStory ? 32 : 26;
    const footerSpace = isStory ? 210 : 120;
    const hl = pickHighlights(r, true, isStory ? 4 : 3);
    parts.push(...highlightList(c, hl, y, M + 30, contentW - 30, hlSize, H - footerSpace, isStory ? 34 : 18, 'dot').parts);
  }

  const footY = H - (isLandscape ? 40 : isStory ? 140 : 52);
  parts.push(...footer(c, footY, isLandscape ? 17 : 21, { fill: pal.accent, weight: 600 }));
  return parts;
}

/**
 * Sport: white card, orange accent, a stat grid with small uppercase labels
 * and big numbers, and a thin route-like line chart.
 */
function sportLayout(c: Ctx): string[] {
  const { r, pal, M, H, contentW, isStory, isLandscape } = c;
  const scale = isLandscape ? 0.82 : 1;
  let y = isStory ? 170 : isLandscape ? 74 : 110;
  const parts = header(c, y, scale, { family: SANS, weight: 700 });
  y += isStory ? 120 : isLandscape ? 64 : 92;

  const id = identity(c, y, isStory ? 68 : isLandscape ? 42 : 58, isLandscape ? 20 : 26, isLandscape ? 1 : 2, isLandscape ? 1 : 2);
  parts.push(...id.parts);
  y = id.y + (isStory ? 70 : isLandscape ? 26 : 44);

  const st = stats(r);
  if (r.totalCitations > 0 && st.length < 4) st.push({ value: fmt(r.totalCitations), label: 'career citations' });
  const cols = st.length === 4 ? 2 : st.length;
  const rows = Math.ceil(st.length / cols);
  const gridW = isLandscape ? contentW * 0.56 : contentW;
  const cellW = gridW / cols;
  const cellH = isStory ? 190 : isLandscape ? 104 : 140;
  const labelSize = isStory ? 22 : isLandscape ? 14 : 18;
  const spacing = isLandscape ? 1.5 : 2;
  const valueMax = isStory ? 104 : isLandscape ? 56 : 76;
  const gridTop = y;
  st.forEach((s, i) => {
    const cx = M + (i % cols) * cellW;
    const cy = gridTop + Math.floor(i / cols) * cellH;
    const inner = cellW - 28;
    parts.push(`<line x1="${r1(cx)}" y1="${r1(cy)}" x2="${r1(cx + inner)}" y2="${r1(cy)}" stroke="${pal.barMuted}" stroke-width="2"/>`);
    parts.push(`<rect x="${r1(cx)}" y="${r1(cy - 2)}" width="44" height="4" fill="${pal.accent}"/>`);
    const label = fitLines(s.label.toUpperCase(), inner, labelSize, { weight: 600, letterSpacing: spacing }, 1);
    parts.push(textLines(label, cx, cy + labelSize + 16, labelSize, { family: SANS, weight: 600, fill: pal.muted, letterSpacing: spacing }));
    const size = fitSize(s.value, inner, valueMax, { weight: 700 });
    parts.push(`<text x="${r1(cx)}" y="${r1(cy + labelSize + 22 + valueMax * 0.86)}" font-family="${SANS}" font-weight="700" font-size="${size}" fill="${pal.text}">${esc(s.value)}</text>`);
  });
  y = gridTop + rows * cellH + (isStory ? 40 : isLandscape ? 22 : 24);

  const footerSpace = isLandscape ? 84 : isStory ? 210 : 124;
  const hlSize = isStory ? 30 : isLandscape ? 19 : 25;
  if (isLandscape) {
    const chartX = M + contentW * 0.62;
    if (r.citationSeries.length) parts.push(routeChart(c, chartX, gridTop + 14, contentW * 0.38, rows * cellH - 14, 15));
    const hl = pickHighlights(r, true, 2);
    parts.push(...highlightList(c, hl, y + hlSize * 0.4, M + 28, contentW - 28, hlSize, H - footerSpace, 10, 'square').parts);
  } else {
    const hl = pickHighlights(r, true, isStory ? 4 : 3);
    parts.push(...highlightsAboveChart(c, hl, y + hlSize, M + 28, hlSize, isStory ? 28 : 16, 'square', {
      height: isStory ? 330 : 190, min: 130, gap: 30, bottom: H - footerSpace,
      draw: (top, h) => routeChart(c, M, top, contentW, h, isStory ? 22 : 18),
    }));
  }

  const footY = H - (isLandscape ? 36 : isStory ? 140 : 50);
  const fSize = Math.round((isStory ? 22 : 20) * scale);
  parts.push(`<line x1="${M}" y1="${r1(footY - fSize - 14)}" x2="${M + contentW}" y2="${r1(footY - fSize - 14)}" stroke="${pal.barMuted}" stroke-width="2"/>`);
  parts.push(...footer(c, footY, fSize, { fill: pal.text, weight: 600 }));
  return parts;
}

function background(theme: CardTheme, c: Ctx): string {
  const { pal, ex, W, H } = c;
  const out = [`<rect width="${W}" height="${H}" fill="url(#bg)"/>`];
  if (theme === 'vivid') {
    out.push(`<circle cx="${r1(W * 0.92)}" cy="${r1(H * 0.86)}" r="${r1(Math.min(W, H) * 0.42)}" fill="${pal.accent}" fill-opacity="0.10"/>`);
    out.push(`<circle cx="${r1(W * 0.08)}" cy="${r1(H * 0.04)}" r="${r1(Math.min(W, H) * 0.22)}" fill="#ffffff" fill-opacity="0.06"/>`);
  } else if (theme === 'sport') {
    out.push(`<rect width="${W}" height="10" fill="${pal.accent}"/>`);
  }
  if (ex.stripe) out.push(`<rect width="12" height="${H}" fill="${ex.stripe}"/>`);
  return out.join('\n  ');
}

export function renderYearCardSvg(r: YearInReview, opts: CardOptions): string {
  const theme: CardTheme = opts.theme && opts.theme in CARD_THEMES ? opts.theme : 'dark';
  const { width: W, height: H } = CARD_SIZES[opts.format];
  const M = opts.format === 'landscape' ? (theme === 'dark' || theme === 'light' ? 72 : 64) : 80;
  const c: Ctx = {
    r, opts, pal: CARD_THEMES[theme], ex: EXTRA[theme], W, H, M, contentW: W - M * 2,
    isStory: opts.format === 'story', isLandscape: opts.format === 'landscape',
  };
  const parts = theme === 'vivid' ? vividLayout(c) : theme === 'sport' ? sportLayout(c) : classicLayout(c);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c.pal.bg[0]}"/>
      <stop offset="1" stop-color="${c.pal.bg[1]}"/>
    </linearGradient>
    ${opts.fontCss ? `<style>${opts.fontCss}</style>` : ''}
  </defs>
  ${background(theme, c)}
${parts.join('\n')}
</svg>`;
}
