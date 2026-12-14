/**
 * Playful shapes for the story: one per slide, drawn from the same SVG path
 * strings on screen (<path d>) and in the video (Path2D), in a 100×100 box.
 */
export type StickerKind = 'starburst' | 'ring' | 'squiggle' | 'sparkle';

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
    case 'sparkle':
      return { d: 'M50 0 C54 36 64 46 100 50 C64 54 54 64 50 100 C46 64 36 54 0 50 C36 46 46 36 50 0 Z', fill: true };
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

const PLACEMENTS: StickerPlacement[] = [
  { kind: 'starburst', x: 80, y: 21, size: 26, rotate: 12 },
  { kind: 'ring', x: 84, y: 74, size: 24, rotate: 0 },
  { kind: 'squiggle', x: 76, y: 22, size: 30, rotate: -14 },
  { kind: 'sparkle', x: 82, y: 76, size: 20, rotate: 0 },
  { kind: 'starburst', x: 84, y: 20, size: 22, rotate: -8 },
  { kind: 'squiggle', x: 72, y: 80, size: 32, rotate: 10 },
  { kind: 'sparkle', x: 80, y: 20, size: 22, rotate: 15 },
];

export function stickerFor(slideIndex: number): StickerPlacement {
  return PLACEMENTS[((slideIndex % PLACEMENTS.length) + PLACEMENTS.length) % PLACEMENTS.length];
}

/** Where the slide's colour block sits; varied per slide so each cut feels new. */
export type BlockLayout = 'circle-top' | 'band-bottom' | 'wedge-top' | 'circle-bottom';
const LAYOUTS: BlockLayout[] = ['circle-top', 'band-bottom', 'wedge-top', 'circle-bottom'];

export function blockLayoutFor(slideIndex: number): BlockLayout {
  return LAYOUTS[((slideIndex % LAYOUTS.length) + LAYOUTS.length) % LAYOUTS.length];
}
