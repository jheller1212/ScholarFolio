/**
 * Playful shapes for the story: one per slide, drawn from the same SVG path
 * strings on screen (<path d>) and in the video (Path2D), in a 100×100 box.
 */
export type StickerKind = 'starburst' | 'ring' | 'squiggle' | 'dot';

function starPath(points: number, outer: number, inner: number): string {
  const parts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    const x = 50 + r * Math.cos(a);
    const y = 50 + r * Math.sin(a);
    parts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return `${parts.join(' ')} Z`;
}

/** Path data plus whether it is filled (true) or stroked (false). */
export function stickerPath(kind: StickerKind): { d: string; fill: boolean } {
  switch (kind) {
    case 'starburst':
      return { d: starPath(12, 50, 34), fill: true };
    case 'dot':
      return { d: 'M50 14 A36 36 0 1 1 49.9 14 Z', fill: true };
    case 'ring':
      return { d: 'M50 8 A42 42 0 1 1 49.9 8 Z', fill: false };
    case 'squiggle':
      return { d: 'M4 50 C16 20 28 20 40 50 S64 80 76 50 S92 26 98 40', fill: false };
  }
}

export interface StickerPlacement {
  kind: StickerKind;
  /** Centre, in percent of the slide's width and height. */
  x: number;
  y: number;
  /** Size in percent of the slide's width. */
  size: number;
  rotate: number;
}

// Stickers peek in from the right edge, half off the slide, so they stay out
// of the text column (which ends at 92% of the width) and away from the
// on-screen controls in the top-right corner. A sticker under a heading makes
// it unreadable, even though it is drawn behind the text.
const PLACEMENTS: StickerPlacement[] = [
  { kind: 'starburst', x: 99, y: 14, size: 15, rotate: 12 },
  { kind: 'ring', x: 98, y: 14, size: 11, rotate: 0 },
  { kind: 'squiggle', x: 100, y: 14, size: 18, rotate: -14 },
  { kind: 'dot', x: 98, y: 88, size: 9, rotate: 0 },
  { kind: 'starburst', x: 99, y: 14, size: 14, rotate: -8 },
  { kind: 'squiggle', x: 101, y: 89, size: 18, rotate: 10 },
  { kind: 'ring', x: 98, y: 89, size: 9, rotate: 0 },
];

/** Bottom-left on the summary, clear of the headline and the card. */
export const SUMMARY_STICKER: StickerPlacement = { kind: 'starburst', x: 10, y: 66, size: 14, rotate: 10 };

export function stickerFor(slideIndex: number): StickerPlacement {
  return PLACEMENTS[((slideIndex % PLACEMENTS.length) + PLACEMENTS.length) % PLACEMENTS.length];
}

/** Where the slide's colour block sits; varied per slide so each cut feels new. */
export type BlockLayout = 'circle-top' | 'band-bottom' | 'wedge-top' | 'circle-bottom';
const LAYOUTS: BlockLayout[] = ['circle-top', 'band-bottom', 'wedge-top', 'circle-bottom'];

export function blockLayoutFor(slideIndex: number): BlockLayout {
  return LAYOUTS[((slideIndex % LAYOUTS.length) + LAYOUTS.length) % LAYOUTS.length];
}
