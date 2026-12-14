import type { YearInReview } from './compute';

/**
 * The shareable card as an SVG string. One function, three aspect ratios:
 *   square    1080×1080  LinkedIn / Instagram / Threads feed
 *   landscape 1200×630   X, LinkedIn link preview, Bluesky
 *   story     1080×1920  Instagram / LinkedIn stories
 * Pure string work, mirroring netlify/functions/og-image/card.ts, so it can be
 * unit-tested and rasterised either in the browser (canvas) or by resvg.
 */
export type CardFormat = 'square' | 'landscape' | 'story';

export const CARD_SIZES: Record<CardFormat, { width: number; height: number }> = {
  square: { width: 1080, height: 1080 },
  landscape: { width: 1200, height: 630 },
  story: { width: 1080, height: 1920 },
};

export interface CardOptions {
  format: CardFormat;
  /** e.g. "Data: Google Scholar, 14 Dec 2026" */
  sourceLabel: string;
  /** e.g. "scholarfolio.org/jonas-heller" */
  urlLabel: string;
  /** Optional CSS to embed (used in the browser to inline @font-face data URIs). */
  fontCss?: string;
}

const SERIF = "'Playfair Display', Georgia, serif";
const SANS = "'DM Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";
const TEAL = '#5eb5b5';
const TEAL_DARK = '#2d7d7d';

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

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

function textLines(lines: string[], x: number, y: number, size: number, opts: { family: string; weight: number; fill: string; lineHeight?: number; anchor?: string }): string {
  const lh = opts.lineHeight ?? size * 1.2;
  return lines
    .map((l, i) => `<text x="${x}" y="${y + i * lh}" font-family="${opts.family}" font-weight="${opts.weight}" font-size="${size}" fill="${opts.fill}"${opts.anchor ? ` text-anchor="${opts.anchor}"` : ''}>${esc(l)}</text>`)
    .join('\n');
}

interface Stat { value: string; label: string }

function stats(r: YearInReview): Stat[] {
  const sofar = r.partial ? ' so far' : '';
  const out: Stat[] = [{ value: fmt(r.publicationsThisYear), label: `new publication${r.publicationsThisYear === 1 ? '' : 's'}` }];
  if (r.citationsThisYear !== null) {
    out.push({ value: fmt(r.citationsThisYear), label: `citations in ${r.year}${sofar}` });
  }
  if (r.newCoAuthors.length > 0) {
    out.push({ value: fmt(r.newCoAuthors.length), label: `first-time co-author${r.newCoAuthors.length === 1 ? '' : 's'}` });
  } else {
    out.push({ value: fmt(r.coAuthorsThisYear), label: `co-author${r.coAuthorsThisYear === 1 ? '' : 's'} this year` });
  }
  return out;
}

function miniChart(r: YearInReview, x: number, y: number, w: number, h: number): string {
  if (r.citationSeries.length === 0) return '';
  const max = Math.max(1, ...r.citationSeries.map(s => s.citations));
  const gap = 14;
  const barW = (w - gap * (r.citationSeries.length - 1)) / r.citationSeries.length;
  const bars = r.citationSeries.map((s, i) => {
    const bh = Math.max(4, Math.round((s.citations / max) * (h - 36)));
    const bx = x + i * (barW + gap);
    const by = y + (h - 36) - bh;
    const isYear = s.year === r.year;
    return `<rect x="${bx}" y="${by}" width="${barW}" height="${bh}" rx="6" fill="${isYear ? TEAL : '#334155'}"${isYear && r.partial ? ' fill-opacity="0.75"' : ''}/>
<text x="${bx + barW / 2}" y="${y + h - 10}" text-anchor="middle" font-family="${SANS}" font-weight="${isYear ? 600 : 400}" font-size="20" fill="${isYear ? '#ffffff' : '#94a3b8'}">${s.year}</text>`;
  });
  return `<text x="${x}" y="${y - 14}" font-family="${SANS}" font-weight="500" font-size="20" fill="#94a3b8">Citations per year</text>\n${bars.join('\n')}`;
}

function logo(x: number, y: number, scale: number): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
  <path d="M5 10C5 8 7 7 9 7C11 7 13 8 15 9C17 8 19 7 21 7C23 7 25 8 25 10V23C25 24 24 25 22 25C20 25 18 24 15 23C12 24 10 25 8 25C6 25 5 24 5 23V10Z" stroke="${TEAL}" stroke-width="1.8" fill="none"/>
  <line x1="15" y1="9" x2="15" y2="23" stroke="${TEAL}" stroke-width="1.5"/>
  <path d="M17 16L20 12L23 8" stroke="${TEAL}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
  <circle cx="23" cy="8" r="1.5" fill="${TEAL}"/>
</g>`;
}

export function renderYearCardSvg(r: YearInReview, opts: CardOptions): string {
  const { width: W, height: H } = CARD_SIZES[opts.format];
  const M = opts.format === 'landscape' ? 72 : 80;
  const contentW = W - M * 2;
  const isStory = opts.format === 'story';
  const isLandscape = opts.format === 'landscape';

  const scale = isLandscape ? 0.82 : 1;
  const titleSize = Math.round(30 * scale);
  const nameSize = Math.round((isStory ? 64 : 56) * scale);
  const statSize = Math.round(84 * scale);
  const labelSize = Math.round(24 * scale);
  const hlSize = Math.round(26 * scale);

  let y = isStory ? 180 : isLandscape ? 86 : 110;
  const parts: string[] = [];

  // Header
  parts.push(logo(M, y - 34 * scale, 1.5 * scale));
  parts.push(`<text x="${M + 56 * scale}" y="${y}" font-family="${SERIF}" font-weight="700" font-size="${Math.round(34 * scale)}"><tspan fill="#ffffff">Scholar</tspan><tspan fill="${TEAL}">Folio</tspan></text>`);
  parts.push(`<text x="${W - M}" y="${y}" text-anchor="end" font-family="${SANS}" font-weight="600" font-size="${titleSize}" fill="${TEAL}">${r.year} in review</text>`);
  y += isStory ? 120 : isLandscape ? 70 : 90;

  // Name + affiliation
  const nameLines = wrapText(r.name, isLandscape ? 34 : 26, 2);
  parts.push(textLines(nameLines, M, y, nameSize, { family: SERIF, weight: 700, fill: '#ffffff', lineHeight: nameSize * 1.1 }));
  y += nameLines.length * nameSize * 1.1;
  if (r.affiliation) {
    const affSize = Math.round(26 * scale);
    const affLines = wrapText(r.affiliation, isLandscape ? 70 : 52, isLandscape ? 1 : 2);
    parts.push(textLines(affLines, M, y + 6, affSize, { family: SANS, weight: 400, fill: '#cbd5e1', lineHeight: affSize * 1.25 }));
    y += affLines.length * affSize * 1.25 + 6;
  }
  y += isStory ? 90 : isLandscape ? 40 : 56;

  // Stats row (landscape keeps the right column free for the chart)
  const st = stats(r);
  const statsTop = y;
  const colW = (isLandscape ? contentW * 0.58 : contentW) / st.length;
  st.forEach((s, i) => {
    const x = M + i * colW;
    parts.push(`<text x="${x}" y="${y + statSize}" font-family="${SANS}" font-weight="700" font-size="${statSize}" fill="#ffffff">${esc(s.value)}</text>`);
    parts.push(textLines(wrapText(s.label, 18, 2), x, y + statSize + labelSize + 12, labelSize, { family: SANS, weight: 400, fill: '#94a3b8', lineHeight: labelSize * 1.15 }));
  });
  y += statSize + labelSize * 2 + (isStory ? 110 : isLandscape ? 36 : 52);

  // Highlights and chart. Landscape: side by side. Square/story: stacked, and
  // a highlight that would run into the chart is dropped (the chart carries
  // more information than a third sentence).
  const hlAll = (isLandscape ? r.highlights.slice(1) : r.highlights).slice(0, isStory ? 4 : isLandscape ? 3 : 3);
  const footerSpace = isLandscape ? 96 : isStory ? 200 : 120;
  if (isLandscape) {
    const chartX = M + Math.round(contentW * 0.62);
    const chartW = contentW - Math.round(contentW * 0.62);
    const chartTop = statsTop + 10;
    const chartH = H - footerSpace - chartTop;
    let hy = y;
    for (const line of hlAll) {
      const lines = wrapText(line, 44, 2);
      if (hy + lines.length * hlSize * 1.25 > H - footerSpace) break;
      parts.push(`<circle cx="${M + 8}" cy="${hy - hlSize * 0.35}" r="6" fill="${TEAL}"/>`);
      parts.push(textLines(lines, M + 30, hy, hlSize, { family: SANS, weight: 400, fill: '#e2e8f0', lineHeight: hlSize * 1.25 }));
      hy += lines.length * hlSize * 1.25 + 18;
    }
    if (r.citationSeries.length && chartH > 90) parts.push(miniChart(r, chartX, chartTop, chartW, chartH));
  } else {
    const chartH = isStory ? 320 : 200;
    const chartTop = H - footerSpace - chartH;
    const hasChart = r.citationSeries.length > 0;
    const limit = hasChart ? chartTop - 24 : H - footerSpace;
    for (const line of hlAll) {
      const lines = wrapText(line, 54, 2);
      const needed = lines.length * hlSize * 1.25;
      if (y + needed > limit) break;
      parts.push(`<circle cx="${M + 8}" cy="${y - hlSize * 0.35}" r="6" fill="${TEAL}"/>`);
      parts.push(textLines(lines, M + 30, y, hlSize, { family: SANS, weight: 400, fill: '#e2e8f0', lineHeight: hlSize * 1.25 }));
      y += needed + (isStory ? 30 : 18);
    }
    if (hasChart) parts.push(miniChart(r, M, chartTop, contentW, chartH));
  }

  // Footer
  const footY = H - (isLandscape ? 40 : isStory ? 140 : 52);
  parts.push(`<text x="${M}" y="${footY}" font-family="${SANS}" font-weight="400" font-size="${Math.round(20 * scale)}" fill="#94a3b8">${esc(opts.sourceLabel)}</text>`);
  parts.push(`<text x="${W - M}" y="${footY}" text-anchor="end" font-family="${SANS}" font-weight="500" font-size="${Math.round(22 * scale)}" fill="${TEAL}">${esc(opts.urlLabel)}</text>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0f172a"/>
      <stop offset="1" stop-color="#1e293b"/>
    </linearGradient>
    ${opts.fontCss ? `<style>${opts.fontCss}</style>` : ''}
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="12" height="${H}" fill="${TEAL_DARK}"/>
${parts.join('\n')}
</svg>`;
}
