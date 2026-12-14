import { CARD_SIZES, renderYearCardSvg, type CardFormat, type CardOptions } from './card';
import type { YearInReview } from './compute';

/**
 * Browser-side rasterisation of the card. Fonts inside an <img>-loaded SVG
 * cannot reach the page's @font-face rules, so the self-hosted woff2 files are
 * inlined as data URIs. If that fails (offline, blocked), the card still
 * renders with system fonts.
 */
const FONT_FILES: Array<{ family: string; weight: number; file: string }> = [
  { family: 'DM Sans', weight: 400, file: '/fonts/dm-sans-400-latin.woff2' },
  { family: 'DM Sans', weight: 500, file: '/fonts/dm-sans-500-latin.woff2' },
  { family: 'DM Sans', weight: 600, file: '/fonts/dm-sans-600-latin.woff2' },
  { family: 'Playfair Display', weight: 700, file: '/fonts/playfair-display-700-latin.woff2' },
];

let fontCssPromise: Promise<string> | null = null;

async function toDataUri(path: string): Promise<string | null> {
  try {
    const res = await fetch(path);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    let binary = '';
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return `data:font/woff2;base64,${btoa(binary)}`;
  } catch {
    return null;
  }
}

export function embeddedFontCss(): Promise<string> {
  if (!fontCssPromise) {
    fontCssPromise = (async () => {
      const rules = await Promise.all(FONT_FILES.map(async f => {
        const uri = await toDataUri(f.file);
        return uri ? `@font-face{font-family:'${f.family}';font-weight:${f.weight};src:url(${uri}) format('woff2');}` : '';
      }));
      return rules.join('');
    })();
  }
  return fontCssPromise;
}

export async function renderYearCardPng(
  review: YearInReview,
  opts: Omit<CardOptions, 'fontCss'>,
  pixelRatio = 2
): Promise<Blob> {
  const fontCss = await embeddedFontCss();
  const svg = renderYearCardSvg(review, { ...opts, fontCss });
  const { width, height } = CARD_SIZES[opts.format];
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not render the card image'));
      i.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width * pixelRatio;
    canvas.height = height * pixelRatio;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.scale(pixelRatio, pixelRatio);
    ctx.drawImage(img, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not encode PNG'))), 'image/png')
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function cardFileName(review: YearInReview, format: CardFormat): string {
  const safe = review.name.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || 'researcher';
  return `ScholarFolio_${review.year}_in_review_${safe}_${format}.png`;
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Web Share with the image attached (mobile browsers); false when unsupported. */
export async function shareCardNatively(blob: Blob, fileName: string, text: string): Promise<boolean> {
  const file = new File([blob], fileName, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (!nav.share || !nav.canShare || !nav.canShare({ files: [file] })) return false;
  try {
    await nav.share({ files: [file], text });
    return true;
  } catch {
    return false; // user cancelled or the platform refused; the caller falls back to download
  }
}
