import { CARD_SIZES, renderYearCardSvg, type CardTheme } from './card';
import type { YearInReview } from './compute';
import { embeddedFontCss } from './export';
import { fmt, plural, type StorySlide } from './slides';
import { storySkin, type StorySkin } from './storyTheme';

/**
 * The story as a short video. Pure timing helpers first (unit-tested), then
 * the canvas renderer and the MediaRecorder loop, which only run in a browser.
 * Frames are drawn with canvas 2D from the same slide data the on-screen
 * story uses, so the clip and the player always agree.
 */

/** On-screen story: how long each slide stays before advancing. */
export const STORY_SLIDE_MS = 4000;
/** Count-up length for the big numbers, on screen and in the video. */
export const COUNT_UP_MS = 1200;
/** Target clip length; per-slide time is derived from it. */
export const VIDEO_TARGET_MS = 26000;
export const VIDEO_MIN_SLIDE_MS = 3000;
export const VIDEO_MAX_SLIDE_MS = 5000;
/** The closing card stays a little longer so it can be read. */
export const VIDEO_SUMMARY_BONUS_MS = 1500;
export const VIDEO_FPS = 30;

export interface TimelineEntry { index: number; start: number; duration: number }
export interface Timeline { entries: TimelineEntry[]; totalMs: number }

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Per-slide time for the video: the target length split evenly, clamped. */
export function videoSlideMs(slideCount: number): number {
  if (slideCount <= 0) return VIDEO_MAX_SLIDE_MS;
  return clamp(Math.round(VIDEO_TARGET_MS / slideCount / 100) * 100, VIDEO_MIN_SLIDE_MS, VIDEO_MAX_SLIDE_MS);
}

export function buildTimeline(slides: StorySlide[], perSlideMs: number = videoSlideMs(slides.length)): Timeline {
  let t = 0;
  const entries = slides.map((s, index) => {
    const duration = perSlideMs + (s.id === 'summary' ? VIDEO_SUMMARY_BONUS_MS : 0);
    const e = { index, start: t, duration };
    t += duration;
    return e;
  });
  return { entries, totalMs: t };
}

/** Which slide is on screen at time t, and how far into it. */
export function slideAt(timeline: Timeline, t: number): { index: number; local: number } {
  const { entries } = timeline;
  if (entries.length === 0) return { index: 0, local: 0 };
  for (const e of entries) {
    if (t < e.start + e.duration) return { index: e.index, local: Math.max(0, t - e.start) };
  }
  const last = entries[entries.length - 1];
  return { index: last.index, local: last.duration };
}

export function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

/** Value shown during a count-up: eased, whole numbers, exact at the end. */
export function countUpValue(target: number, elapsedMs: number, durationMs: number = COUNT_UP_MS): number {
  if (durationMs <= 0 || elapsedMs >= durationMs) return target;
  if (elapsedMs <= 0) return 0;
  return Math.round(target * easeOutCubic(elapsedMs / durationMs));
}

/** 0..1 entrance progress for an element that starts after `delayMs`. */
export function entrance(localMs: number, delayMs: number, durationMs = 500): number {
  return easeOutCubic((localMs - delayMs) / durationMs);
}

export interface VideoFormat { mimeType: string; ext: 'mp4' | 'webm' }

/** MP4 first (LinkedIn and X only take MP4), then WebM. */
export const VIDEO_MIME_CANDIDATES: VideoFormat[] = [
  { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
  { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4' },
  { mimeType: 'video/mp4', ext: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
  { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
  { mimeType: 'video/webm', ext: 'webm' },
];

export function pickVideoFormat(isTypeSupported: (type: string) => boolean): VideoFormat | null {
  for (const c of VIDEO_MIME_CANDIDATES) {
    try {
      if (isTypeSupported(c.mimeType)) return c;
    } catch {
      // Some browsers throw on unknown types; treat as unsupported.
    }
  }
  return null;
}

/** True when this browser can record the story at all. */
export function canRecordVideo(): boolean {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return false;
  if (typeof HTMLCanvasElement === 'undefined' || !('captureStream' in HTMLCanvasElement.prototype)) return false;
  return pickVideoFormat(t => MediaRecorder.isTypeSupported(t)) !== null;
}

export function videoFileName(review: YearInReview, ext: VideoFormat['ext']): string {
  const safe = review.name.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '') || 'researcher';
  return `ScholarFolio_${review.year}_in_review_${safe}.${ext}`;
}

// ---------------------------------------------------------------------------
// Canvas renderer
// ---------------------------------------------------------------------------

const SANS = "'DM Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";
const SERIF = "'Playfair Display', Georgia, serif";
const W = CARD_SIZES.story.width;
const H = CARD_SIZES.story.height;
const M = 96;

export interface FrameContext {
  slides: StorySlide[];
  theme: CardTheme;
  urlLabel: string;
  sourceLabel: string;
  /** Pre-rendered closing card (story format), drawn on the summary slide. */
  cardImage: CanvasImageSource | null;
}

function font(weight: number, size: number, family: string): string {
  return `${weight} ${Math.round(size)}px ${family}`;
}

/** Greedy word wrap using real text metrics; truncates with an ellipsis. */
export function wrapCanvasText(ctx: Pick<CanvasRenderingContext2D, 'measureText'>, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  let i = 0;
  for (; i < words.length; i++) {
    const next = current ? `${current} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= maxWidth || !current) { current = next; continue; }
    lines.push(current);
    current = words[i];
    if (lines.length === maxLines) { current = ''; break; }
  }
  if (current) lines.push(current);
  if (i < words.length && lines.length) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last.trimEnd()}…`;
  }
  return lines;
}

function drawBackground(ctx: CanvasRenderingContext2D, skin: StorySkin, local: number): void {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, skin.bg[0]);
  g.addColorStop(1, skin.bg[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  if (skin.block) {
    // A tilted colour block that slides in: the vivid theme's signature.
    const p = entrance(local, 0, 700);
    ctx.save();
    ctx.translate(W * 0.62 + (1 - p) * 500, H * 0.78);
    ctx.rotate(-0.32);
    ctx.fillStyle = skin.block;
    ctx.globalAlpha = 0.9;
    ctx.fillRect(-W * 0.6, -170, W * 1.4, 340);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  if (skin.grid) {
    ctx.save();
    ctx.strokeStyle = skin.barMuted;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 2;
    for (let y = 260; y < H - 200; y += 120) {
      ctx.beginPath();
      ctx.moveTo(M, y);
      ctx.lineTo(W - M, y);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = skin.accent;
    ctx.fillRect(0, 0, W, 14);
  }
}

function drawChrome(ctx: CanvasRenderingContext2D, fc: FrameContext, skin: StorySkin, index: number, progress: number): void {
  // Story progress segments
  const n = fc.slides.length;
  const gap = 10;
  const segW = (W - M * 2 - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const x = M + i * (segW + gap);
    ctx.fillStyle = skin.track;
    ctx.fillRect(x, 56, segW, 8);
    const fill = i < index ? 1 : i === index ? progress : 0;
    if (fill > 0) {
      ctx.fillStyle = skin.trackFill;
      ctx.fillRect(x, 56, segW * fill, 8);
    }
  }
  // Wordmark
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = font(700, 44, SERIF);
  ctx.fillStyle = skin.text;
  ctx.fillText('Scholar', M, 160);
  const w = ctx.measureText('Scholar').width;
  ctx.fillStyle = skin.accent;
  ctx.fillText('Folio', M + w, 160);
  // Profile link on every frame
  ctx.font = font(600, 40, SANS);
  ctx.fillStyle = skin.accent;
  ctx.fillText(fc.urlLabel, M, H - 128);
  ctx.font = font(400, 28, SANS);
  ctx.fillStyle = skin.muted;
  ctx.fillText(fc.sourceLabel, M, H - 76);
}

function withAlpha(ctx: CanvasRenderingContext2D, alpha: number, draw: () => void): void {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  draw();
  ctx.restore();
}

/** Text that fades in and rises into place. Returns the y after the block. */
function riseLines(ctx: CanvasRenderingContext2D, lines: string[], y: number, size: number, opts: { weight: number; family: string; color: string; p: number; lh?: number }): number {
  const lh = opts.lh ?? size * 1.18;
  withAlpha(ctx, opts.p, () => {
    ctx.font = font(opts.weight, size, opts.family);
    ctx.fillStyle = opts.color;
    lines.forEach((l, i) => ctx.fillText(l, M, y + i * lh + (1 - opts.p) * 40));
  });
  return y + lines.length * lh;
}

function bigNumber(ctx: CanvasRenderingContext2D, value: number, y: number, size: number, color: string, local: number, delay: number): void {
  const p = entrance(local, delay, 400);
  const shown = countUpValue(value, local - delay);
  withAlpha(ctx, p, () => {
    ctx.save();
    const scale = 0.82 + 0.18 * easeOutCubic((local - delay) / 600);
    ctx.translate(M, y);
    ctx.scale(scale, scale);
    ctx.font = font(700, size, SANS);
    ctx.fillStyle = color;
    ctx.fillText(fmt(shown), 0, 0);
    ctx.restore();
  });
}

function fitSize(ctx: CanvasRenderingContext2D, text: string, size: number, maxWidth: number, family = SANS, weight = 700): number {
  ctx.font = font(weight, size, family);
  const w = ctx.measureText(text).width;
  return w > maxWidth ? Math.floor(size * (maxWidth / w)) : size;
}

function kicker(ctx: CanvasRenderingContext2D, skin: StorySkin, text: string, y: number, local: number): void {
  withAlpha(ctx, entrance(local, 0, 400), () => {
    ctx.font = font(600, 32, SANS);
    ctx.fillStyle = skin.grid ? skin.accent : skin.muted;
    ctx.fillText(skin.grid ? text.toUpperCase() : text, M, y);
  });
}

function drawSlideContent(ctx: CanvasRenderingContext2D, fc: FrameContext, slide: StorySlide, skin: StorySkin, local: number): void {
  const headFamily = skin.serifHeadings ? SERIF : SANS;
  const maxW = W - M * 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  switch (slide.id) {
    case 'intro': {
      ctx.font = font(700, 120, headFamily);
      const nameLines = wrapCanvasText(ctx, `${slide.name},`, maxW, 3);
      const y = riseLines(ctx, nameLines, 760, 120, { weight: 700, family: headFamily, color: skin.text, p: entrance(local, 150) });
      ctx.font = font(500, 72, SANS);
      riseLines(ctx, ['your'], y + 40, 72, { weight: 500, family: SANS, color: skin.muted, p: entrance(local, 550) });
      riseLines(ctx, [`${slide.year} in research`], y + 130, 96, { weight: 700, family: SANS, color: skin.accent, p: entrance(local, 800) });
      return;
    }
    case 'published': {
      kicker(ctx, skin, `Publications · ${slide.year}`, 600, local);
      riseLines(ctx, ['You published'], 720, 64, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 100) });
      bigNumber(ctx, slide.count, 1010, fitSize(ctx, fmt(slide.count), 300, maxW), skin.accent, local, 300);
      riseLines(ctx, [`new ${plural(slide.count, 'paper', 'papers')} this year`], 1110, 64, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 700) });
      if (slide.topVenue) {
        ctx.font = font(400, 44, SANS);
        riseLines(ctx, ['Most often in'], 1260, 40, { weight: 400, family: SANS, color: skin.muted, p: entrance(local, 1000) });
        ctx.font = font(600, 52, headFamily);
        riseLines(ctx, wrapCanvasText(ctx, slide.topVenue, maxW, 3), 1330, 52, { weight: 600, family: headFamily, color: skin.text, p: entrance(local, 1150) });
      }
      return;
    }
    case 'total': {
      kicker(ctx, skin, 'Career total', 600, local);
      riseLines(ctx, ['That brings you to'], 720, 64, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 100) });
      bigNumber(ctx, slide.total, 1010, fitSize(ctx, fmt(slide.total), 300, maxW), skin.accent, local, 300);
      riseLines(ctx, [plural(slide.total, 'publication', 'publications')], 1110, 64, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 700) });
      if (slide.since) riseLines(ctx, [`since ${slide.since}`], 1200, 56, { weight: 400, family: SANS, color: skin.muted, p: entrance(local, 950) });
      return;
    }
    case 'citations': {
      kicker(ctx, skin, `Citations · ${slide.year}`, 420, local);
      riseLines(ctx, ['Your work was cited'], 540, 64, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 100) });
      bigNumber(ctx, slide.count, 820, fitSize(ctx, fmt(slide.count), 280, maxW), skin.accent, local, 300);
      riseLines(ctx, [`times in ${slide.year}${slide.partial ? ' so far' : ''}`], 920, 60, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 700) });
      if (slide.growth) {
        ctx.font = font(400, 44, SANS);
        riseLines(ctx, wrapCanvasText(ctx, slide.growth, maxW, 2), 1010, 44, { weight: 400, family: SANS, color: skin.muted, p: entrance(local, 950) });
      }
      if (slide.series.length) {
        const top = 1180;
        const h = 420;
        const gap = 24;
        const barW = (maxW - gap * (slide.series.length - 1)) / slide.series.length;
        const max = Math.max(1, ...slide.series.map(s => s.citations));
        slide.series.forEach((s, i) => {
          const grow = entrance(local, 1000 + i * 120, 700);
          const bh = Math.max(6, (s.citations / max) * (h - 60)) * grow;
          const x = M + i * (barW + gap);
          const isYear = i === slide.series.length - 1;
          ctx.fillStyle = isYear ? skin.barHighlight : skin.barMuted;
          ctx.fillRect(x, top + (h - 60) - bh, barW, bh);
          withAlpha(ctx, grow, () => {
            ctx.font = font(isYear ? 700 : 400, 30, SANS);
            ctx.fillStyle = isYear ? skin.text : skin.muted;
            ctx.textAlign = 'center';
            ctx.fillText(String(s.year), x + barW / 2, top + h - 12);
            ctx.textAlign = 'left';
          });
        });
      }
      return;
    }
    case 'mostCited': {
      kicker(ctx, skin, `Most cited · ${slide.year}`, 520, local);
      riseLines(ctx, [`Your most cited ${slide.year} paper`], 640, 56, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 100) });
      ctx.font = font(700, 76, headFamily);
      const lines = wrapCanvasText(ctx, `“${slide.title}”`, maxW, 5);
      // Reveal the title line by line.
      let y = 780;
      lines.forEach((l, i) => {
        y = riseLines(ctx, [l], y, 76, { weight: 700, family: headFamily, color: skin.text, p: entrance(local, 400 + i * 180), lh: 92 });
      });
      if (slide.venue) {
        ctx.font = font(400, 40, SANS);
        y = riseLines(ctx, wrapCanvasText(ctx, slide.venue, maxW, 2), y + 30, 40, { weight: 400, family: SANS, color: skin.muted, p: entrance(local, 900) });
      }
      bigNumber(ctx, slide.citations, y + 210, fitSize(ctx, fmt(slide.citations), 180, maxW), skin.accent, local, 1100);
      riseLines(ctx, [plural(slide.citations, 'citation', 'citations')], y + 290, 56, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 1400) });
      return;
    }
    case 'coauthors': {
      kicker(ctx, skin, `Collaboration · ${slide.year}`, 600, local);
      riseLines(ctx, ['You worked with'], 720, 64, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 100) });
      bigNumber(ctx, slide.count, 1010, fitSize(ctx, fmt(slide.count), 300, maxW), skin.accent, local, 300);
      riseLines(ctx, [slide.firstTime ? `first-time ${plural(slide.count, 'co-author', 'co-authors')}` : `${plural(slide.count, 'co-author', 'co-authors')} this year`], 1110, 64, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 700) });
      slide.names.forEach((n, i) => {
        ctx.font = font(600, 52, headFamily);
        riseLines(ctx, wrapCanvasText(ctx, n, maxW, 1), 1260 + i * 86, 52, { weight: 600, family: headFamily, color: skin.text, p: entrance(local, 1000 + i * 260) });
      });
      return;
    }
    case 'career': {
      kicker(ctx, skin, 'Career', 560, local);
      riseLines(ctx, ['Across your career'], 680, 64, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 100) });
      const stats: Array<{ value: number; label: string }> = [];
      if (slide.totalCitations > 0) stats.push({ value: slide.totalCitations, label: plural(slide.totalCitations, 'citation', 'citations') });
      if (slide.hIndex > 0) stats.push({ value: slide.hIndex, label: 'h-index' });
      stats.forEach((s, i) => {
        const y = 960 + i * 360;
        if (skin.grid) {
          withAlpha(ctx, entrance(local, 300 + i * 300), () => {
            ctx.strokeStyle = skin.accent;
            ctx.lineWidth = 4;
            ctx.strokeRect(M, y - 230, maxW, 320);
          });
        }
        const x = skin.grid ? 40 : 0;
        ctx.save();
        ctx.translate(x, 0);
        bigNumber(ctx, s.value, y, fitSize(ctx, fmt(s.value), 220, maxW - x * 2), skin.accent, local, 300 + i * 300);
        riseLines(ctx, [s.label], y + 70, 56, { weight: 500, family: SANS, color: skin.text, p: entrance(local, 600 + i * 300) });
        ctx.restore();
      });
      return;
    }
    case 'summary': {
      if (fc.cardImage) {
        withAlpha(ctx, entrance(local, 0, 600), () => ctx.drawImage(fc.cardImage as CanvasImageSource, 0, 0, W, H));
      } else {
        riseLines(ctx, [`Your ${slide.year} in review`], 900, 80, { weight: 700, family: headFamily, color: skin.text, p: entrance(local, 0) });
      }
      return;
    }
  }
}

/** Draw one frame of the story at `t` ms into the timeline. */
export function drawStoryFrame(ctx: CanvasRenderingContext2D, fc: FrameContext, timeline: Timeline, t: number): void {
  const { index, local } = slideAt(timeline, t);
  const slide = fc.slides[index];
  const skin = storySkin(fc.theme, index);
  const duration = timeline.entries[index]?.duration ?? 1;
  ctx.clearRect(0, 0, W, H);
  if (slide.id === 'summary' && fc.cardImage) {
    // The card has its own background, footer and link; fade it over the
    // previous slide's colours.
    drawBackground(ctx, skin, duration);
    drawSlideContent(ctx, fc, slide, skin, local);
    return;
  }
  drawBackground(ctx, skin, local);
  drawChrome(ctx, fc, skin, index, clamp(local / duration, 0, 1));
  drawSlideContent(ctx, fc, slide, skin, local);
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not render the card image'));
    img.src = src;
  });
}

async function ensureFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load(`400 40px 'DM Sans'`),
      document.fonts.load(`500 40px 'DM Sans'`),
      document.fonts.load(`600 40px 'DM Sans'`),
      document.fonts.load(`700 40px 'DM Sans'`),
      document.fonts.load(`700 40px 'Playfair Display'`),
      document.fonts.load(`600 40px 'Playfair Display'`),
    ]);
  } catch {
    // System fonts are an acceptable fallback.
  }
}

export interface RecordOptions {
  review: YearInReview;
  slides: StorySlide[];
  theme: CardTheme;
  urlLabel: string;
  sourceLabel: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export interface RecordedVideo { blob: Blob; format: VideoFormat; durationMs: number }

export class RecordingCancelled extends Error {
  constructor() { super('Recording cancelled'); this.name = 'RecordingCancelled'; }
}

/**
 * Plays the story onto an off-screen 1080×1920 canvas and records it in real
 * time with MediaRecorder. Resolves with the finished clip; rejects with
 * RecordingCancelled when the signal aborts.
 */
export async function recordStoryVideo(opts: RecordOptions): Promise<RecordedVideo> {
  const format = pickVideoFormat(t => MediaRecorder.isTypeSupported(t));
  if (!format) throw new Error('This browser cannot record video. Download the image instead.');

  await ensureFonts();
  const fontCss = await embeddedFontCss();
  const svg = renderYearCardSvg(opts.review, { format: 'story', sourceLabel: opts.sourceLabel, urlLabel: opts.urlLabel, theme: opts.theme, fontCss });
  const cardUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  let cardImage: HTMLImageElement | null = null;
  try {
    cardImage = await loadImage(cardUrl);
  } catch {
    cardImage = null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const fc: FrameContext = { slides: opts.slides, theme: opts.theme, urlLabel: opts.urlLabel, sourceLabel: opts.sourceLabel, cardImage };
  const timeline = buildTimeline(opts.slides);
  drawStoryFrame(ctx, fc, timeline, 0);

  const stream = canvas.captureStream(VIDEO_FPS);
  const recorder = new MediaRecorder(stream, { mimeType: format.mimeType, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = e => { if (e.data && e.data.size > 0) chunks.push(e.data); };

  return new Promise<RecordedVideo>((resolve, reject) => {
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    let start = 0;

    const cleanup = () => {
      cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
      stream.getTracks().forEach(tr => tr.stop());
      URL.revokeObjectURL(cardUrl);
      opts.signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      cancelled = true;
      if (recorder.state !== 'inactive') recorder.stop();
      else { cleanup(); reject(new RecordingCancelled()); }
    };
    opts.signal?.addEventListener('abort', onAbort);

    recorder.onstop = () => {
      cleanup();
      if (cancelled) { reject(new RecordingCancelled()); return; }
      const type = format.mimeType.split(';')[0];
      resolve({ blob: new Blob(chunks, { type }), format, durationMs: timeline.totalMs });
    };
    recorder.onerror = () => { cleanup(); reject(new Error('Recording failed')); };

    // Draw from requestAnimationFrame, with a timer backup so a throttled tab
    // still finishes; time comes from the clock, so the clip keeps its pace.
    const tick = () => {
      cancelAnimationFrame(raf);
      if (timer) { clearTimeout(timer); timer = null; }
      if (cancelled) return;
      const t = performance.now() - start;
      drawStoryFrame(ctx, fc, timeline, Math.min(t, timeline.totalMs));
      opts.onProgress?.(clamp(t / timeline.totalMs, 0, 1));
      if (t >= timeline.totalMs) {
        if (recorder.state !== 'inactive') recorder.stop();
        return;
      }
      raf = requestAnimationFrame(tick);
      timer = setTimeout(tick, (1000 / VIDEO_FPS) * 2);
    };

    if (opts.signal?.aborted) { onAbort(); return; }
    recorder.start(1000);
    start = performance.now();
    tick();
  });
}
