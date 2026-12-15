import { CARD_SIZES, renderYearCardSvg, type CardTheme } from './card';
import type { YearInReview } from './compute';
import { embeddedFontCss } from './export';
import { fmt, videoStorySlides, type StorySlide } from './slides';
import { NETWORK_BOX, NETWORK_LABEL_SIZE, nodeMap, type NetworkLayout } from './network';
import { bigNumberCqw, nameCloudCqw, slideCopy, STAGE, STORY_STEP_MS, SUMMARY_COPY, titleCqw, valueText, type SlideCopy } from './storyCopy';
import { blockLayoutFor, stickerFor, stickerPath } from './stickers';
import { storySkin, type StorySkin } from './storyTheme';

/**
 * The story as a short video. Pure timing helpers first (unit-tested), then
 * the canvas renderer and the MediaRecorder loop, which only run in a browser.
 * Frames are drawn with canvas 2D from the same copy, colour blocks and
 * stickers as the on-screen story, so the clip looks like the story.
 */

/** Hard cap for the whole story and the video, intro and outro included. */
export const STORY_MAX_MS = 30000;
/** Count-up length for the big numbers, on screen and in the video. */
export const COUNT_UP_MS = 1100;
export const VIDEO_MIN_SLIDE_MS = 2500;
export const VIDEO_MAX_SLIDE_MS = 4000;
/** The closing card stays a little longer so it can be read. */
export const VIDEO_SUMMARY_BONUS_MS = 1500;
export const VIDEO_FPS = 30;

export interface TimelineEntry { index: number; start: number; duration: number }
export interface Timeline { entries: TimelineEntry[]; totalMs: number }

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/**
 * On-screen time per slide: 4 s, shortened so the whole story (outro
 * included) never runs past 30 s.
 */
export function storySlideMs(slideCount: number): number {
  if (slideCount <= 0) return 4000;
  return Math.min(4000, Math.floor(STORY_MAX_MS / slideCount / 50) * 50);
}

/** Video time per slide: fits the cap with the longer outro, within bounds. */
export function videoSlideMs(slideCount: number): number {
  if (slideCount <= 0) return VIDEO_MAX_SLIDE_MS;
  const fit = Math.floor((STORY_MAX_MS - VIDEO_SUMMARY_BONUS_MS) / slideCount / 100) * 100;
  return clamp(fit, VIDEO_MIN_SLIDE_MS, VIDEO_MAX_SLIDE_MS);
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
export function entrance(localMs: number, delayMs: number, durationMs = 480): number {
  return easeOutCubic((localMs - delayMs) / durationMs);
}

/** The punch-in on big numbers: 0.6 -> 1.05 -> 1 (matches the CSS keyframes). */
export function punchScale(p: number): number {
  const x = clamp(p, 0, 1);
  if (x < 0.55) return 0.6 + 0.45 * easeOutCubic(x / 0.55);
  if (x < 0.78) return 1.05 - 0.065 * easeOutCubic((x - 0.55) / 0.23);
  return 0.985 + 0.015 * easeOutCubic((x - 0.78) / 0.22);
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
// Canvas renderer. Units mirror the on-screen story: U = 1cqw = 1% of width.
// ---------------------------------------------------------------------------

const SANS = "'DM Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";
const SERIF = "'Playfair Display', Georgia, serif";
const W = CARD_SIZES.story.width;
const H = CARD_SIZES.story.height;
const U = W / 100;
const PAD = 8 * U;
const MAXW = W - PAD * 2;

export interface FrameContext {
  slides: StorySlide[];
  theme: CardTheme;
  urlLabel: string;
  sourceLabel: string;
  /** Pre-rendered closing card (story format), drawn on the summary slide. */
  cardImage: CanvasImageSource | null;
  year: number;
  /** Date for the per-day line, fixed for the whole clip. */
  today: Date;
}

function font(weight: number, size: number, family: string): string {
  return `${weight} ${Math.round(size)}px ${family}`;
}

function setTracking(ctx: CanvasRenderingContext2D, em: number, size: number): void {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in c) c.letterSpacing = `${Math.round(em * size)}px`;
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

function withAlpha(ctx: CanvasRenderingContext2D, alpha: number, draw: () => void): void {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  draw();
  ctx.restore();
}

const at = (stage: number) => stage * STORY_STEP_MS;

function drawBackdrop(ctx: CanvasRenderingContext2D, skin: StorySkin, index: number, local: number): void {
  const g = ctx.createLinearGradient(0, 0, W * 0.6, H);
  g.addColorStop(0, skin.bg[0]);
  g.addColorStop(1, skin.bg[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  const s = punchScale(entrance(local, 0, 520));
  ctx.fillStyle = skin.block;
  ctx.save();
  switch (blockLayoutFor(index)) {
    case 'circle-top': {
      const r = 46 * U;
      ctx.translate(W + 26 * U, -30 * U);
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.arc(-r, r, r, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'circle-bottom': {
      const r = 40 * U;
      ctx.translate(W + 24 * U, H + 22 * U);
      ctx.scale(s, s);
      ctx.beginPath();
      ctx.arc(-r, -r, r, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'band-bottom': {
      ctx.translate(W * 0.55, H * 1.04 - 13 * U);
      ctx.rotate(-10 * Math.PI / 180);
      ctx.translate(W * 0.75, 0);
      ctx.scale(s, 1);
      ctx.fillRect(-W * 1.5, -13 * U, W * 1.5, 26 * U);
      break;
    }
    case 'wedge-top': {
      ctx.translate(W + 30 * U - 45 * U, H * 0.06 + 11 * U);
      ctx.rotate(32 * Math.PI / 180);
      ctx.translate(45 * U, 0);
      ctx.scale(s, 1);
      ctx.beginPath();
      ctx.roundRect(-90 * U, -11 * U, 90 * U, 22 * U, 4 * U);
      ctx.fill();
      break;
    }
  }
  ctx.restore();

  if (skin.grid) {
    ctx.fillStyle = skin.accent;
    ctx.fillRect(0, 0, W, 1.4 * U);
  }

  // Sticker: pops in with the punchline's second half, then wobbles.
  const st = stickerFor(index);
  const path = stickerPath(st.kind);
  const p = entrance(local, at(STAGE.post), 650);
  if (p > 0) {
    const size = (st.size * U) / 112;
    const wobble = local > at(STAGE.post) + 900 ? Math.sin(((local - at(STAGE.post) - 900) / 2400) * Math.PI * 2) : 0;
    ctx.save();
    ctx.translate((st.x / 100) * W, (st.y / 100) * H);
    ctx.rotate(((st.rotate + (1 - p) * -60 + wobble * 5) * Math.PI) / 180);
    const sc = punchScale(p) * (1 + wobble * 0.03);
    ctx.scale(size * sc, size * sc);
    ctx.translate(-50, -50);
    const p2d = new Path2D(path.d);
    ctx.globalAlpha = clamp(p * 2, 0, 1);
    if (path.fill) {
      ctx.fillStyle = skin.sticker;
      ctx.fill(p2d);
    } else {
      ctx.strokeStyle = skin.sticker;
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.stroke(p2d);
    }
    ctx.restore();
  }
}

function drawChrome(ctx: CanvasRenderingContext2D, fc: FrameContext, skin: StorySkin, index: number, progress: number): void {
  const n = fc.slides.length;
  const gap = 1 * U;
  const x0 = 4 * U;
  const segW = (W - x0 * 2 - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + i * (segW + gap);
    ctx.fillStyle = skin.track;
    ctx.fillRect(x, 3.4 * U, segW, 0.8 * U);
    const fill = i < index ? 1 : i === index ? progress : 0;
    if (fill > 0) {
      ctx.fillStyle = skin.trackFill;
      ctx.fillRect(x, 3.4 * U, segW * fill, 0.8 * U);
    }
  }
  drawWordmark(ctx, skin, PAD, 15.5 * U);
  drawUrlChip(ctx, fc, skin);
}

function drawWordmark(ctx: CanvasRenderingContext2D, skin: StorySkin, x: number, y: number): void {
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  setTracking(ctx, 0, 1);
  ctx.font = font(700, 4.8 * U, skin.serifHeadings ? SERIF : SANS);
  ctx.fillStyle = skin.text;
  ctx.fillText('Scholar', x, y);
  const w = ctx.measureText('Scholar').width;
  ctx.fillStyle = skin.accent;
  ctx.fillText('Folio', x + w, y);
}

/** The profile link on every frame, on a chip so it reads over any block. */
function drawUrlChip(ctx: CanvasRenderingContext2D, fc: FrameContext, skin: StorySkin): void {
  setTracking(ctx, 0, 1);
  ctx.font = font(600, 3.8 * U, SANS);
  const tw = Math.min(ctx.measureText(fc.urlLabel).width, MAXW - 6 * U);
  const h = 3.8 * U + 2.4 * U;
  const y = H - 7 * U - h;
  ctx.fillStyle = skin.bg[0];
  ctx.beginPath();
  ctx.roundRect(PAD, y, tw + 6 * U, h, h / 2);
  ctx.fill();
  ctx.fillStyle = skin.accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(fc.urlLabel, PAD + 3 * U, y + h / 2 + 2, tw);
  ctx.textBaseline = 'alphabetic';
}

interface Block { height: number; draw: (y: number) => void }

/** Lines revealed word by word, like the on-screen story. */
function wordBlock(ctx: CanvasRenderingContext2D, text: string, size: number, color: string, startStage: number, local: number, mt = 0): Block {
  ctx.font = font(700, size, SANS);
  setTracking(ctx, -0.01, size);
  const lines = wrapCanvasText(ctx, text, MAXW, 4);
  const lh = size * 1.1;
  return {
    height: mt + lines.length * lh,
    draw: y => {
      ctx.font = font(700, size, SANS);
      setTracking(ctx, -0.01, size);
      ctx.fillStyle = color;
      let wi = 0;
      lines.forEach((line, li) => {
        let x = PAD;
        for (const word of line.split(' ')) {
          const p = entrance(local, at(startStage + wi), 380);
          const piece = `${word} `;
          withAlpha(ctx, p, () => ctx.fillText(piece, x, y + mt + li * lh + size * 0.85 + (1 - p) * size * 0.45));
          x += ctx.measureText(piece).width;
          wi++;
        }
      });
    },
  };
}

function plainBlock(ctx: CanvasRenderingContext2D, text: string, size: number, opts: { weight: number; family: string; color: string; stage: number; local: number; mt: number; lh?: number; maxLines?: number; tracking?: number }): Block {
  ctx.font = font(opts.weight, size, opts.family);
  setTracking(ctx, opts.tracking ?? 0, size);
  const lines = wrapCanvasText(ctx, text, MAXW, opts.maxLines ?? 3);
  const lh = size * (opts.lh ?? 1.3);
  return {
    height: opts.mt + lines.length * lh,
    draw: y => {
      const p = entrance(opts.local, at(opts.stage));
      withAlpha(ctx, p, () => {
        ctx.font = font(opts.weight, size, opts.family);
        setTracking(ctx, opts.tracking ?? 0, size);
        ctx.fillStyle = opts.color;
        lines.forEach((l, i) => ctx.fillText(l, PAD, y + opts.mt + i * lh + size * 0.85 + (1 - p) * 24));
      });
    },
  };
}

function numberBlock(ctx: CanvasRenderingContext2D, copy: SlideCopy, skin: StorySkin, local: number, mt: number): Block {
  const finalText = valueText(copy);
  const size = bigNumberCqw(finalText, copy.valueSize) * U;
  const h = size * 0.88;
  return {
    height: mt + h,
    draw: y => {
      const elapsed = local - at(STAGE.number);
      const p = entrance(local, at(STAGE.number), 620);
      if (p <= 0) return;
      const shown = copy.countUp ? countUpValue(copy.value ?? 0, elapsed) : copy.value ?? 0;
      const base = y + mt + h * 0.94;
      let x = PAD;
      ctx.save();
      if (copy.valuePrefix) {
        const ps = 6.4 * U;
        ctx.font = font(700, ps, SANS);
        setTracking(ctx, 0, ps);
        ctx.fillStyle = skin.text;
        withAlpha(ctx, p, () => ctx.fillText(copy.valuePrefix ?? '', x, base));
        x += ctx.measureText(`${copy.valuePrefix} `).width;
      }
      ctx.translate(x, base);
      const sc = punchScale(elapsed / 620);
      ctx.scale(sc, sc);
      ctx.globalAlpha = clamp(p * 1.6, 0, 1);
      ctx.font = font(700, size, SANS);
      setTracking(ctx, -0.055, size);
      ctx.fillStyle = skin.accent;
      const text = valueText(copy, shown);
      ctx.fillText(text, 0, 0);
      const nw = ctx.measureText(finalText).width;
      ctx.restore();
      if (copy.valuePrefix && copy.post) {
        const ps = 6.4 * U;
        ctx.font = font(700, ps, SANS);
        setTracking(ctx, 0, ps);
        ctx.fillStyle = skin.text;
        withAlpha(ctx, entrance(local, at(STAGE.post)), () => ctx.fillText(copy.post ?? '', x + nw * 1.02 + 2.5 * U, base));
      }
    },
  };
}

function barsBlock(ctx: CanvasRenderingContext2D, series: NonNullable<SlideCopy['series']>, skin: StorySkin, local: number): Block {
  const mt = 5 * U;
  const h = 22 * U;
  const label = 4 * U;
  return {
    height: mt + h + label,
    draw: y => {
      const gap = 2 * U;
      const barW = (MAXW - gap * (series.length - 1)) / series.length;
      const max = Math.max(1, ...series.map(s => s.citations));
      series.forEach((s, i) => {
        const grow = entrance(local, at(STAGE.note + i), 700);
        const bh = Math.max(0.04, s.citations / max) * h * grow;
        const x = PAD + i * (barW + gap);
        const isYear = i === series.length - 1;
        ctx.fillStyle = isYear ? skin.barHighlight : skin.barMuted;
        ctx.fillRect(x, y + mt + h - bh, barW, bh);
        withAlpha(ctx, grow, () => {
          ctx.font = font(isYear ? 700 : 400, 2.8 * U, SANS);
          setTracking(ctx, 0, 1);
          ctx.fillStyle = isYear ? skin.text : skin.muted;
          ctx.textAlign = 'center';
          ctx.fillText(String(s.year), x + barW / 2, y + mt + h + 3.4 * U);
          ctx.textAlign = 'left';
        });
      });
    },
  };
}

/** Co-author names flowing left to right, first-timers in the accent with a "new" tag. */
function nameCloudBlock(ctx: CanvasRenderingContext2D, people: NonNullable<SlideCopy['people']>, more: number, skin: StorySkin, family: string, local: number): Block {
  const size = nameCloudCqw(people.length + (more ? 1 : 0)) * U;
  const tagSize = 2.4 * U;
  const gapX = 2.6 * U;
  const lh = size * 1.25 + 1.2 * U;
  const mt = 3 * U;
  type Item = { text: string; x: number; row: number; w: number; tagW: number; fresh: boolean; muted: boolean; i: number };
  const items: Item[] = [];
  let x = 0;
  let row = 0;
  const place = (text: string, fresh: boolean, muted: boolean, i: number) => {
    ctx.font = font(muted ? 600 : 700, size, muted ? SANS : family);
    setTracking(ctx, 0, size);
    const tagW = fresh ? (() => { ctx.font = font(700, tagSize, SANS); return ctx.measureText('NEW').width + 2.4 * U + 0.8 * U; })() : 0;
    ctx.font = font(muted ? 600 : 700, size, muted ? SANS : family);
    let label = text;
    while (label.length > 1 && ctx.measureText(label).width + tagW > MAXW) label = label.slice(0, -1);
    if (label !== text) label = `${label.slice(0, -1)}…`;
    const w = ctx.measureText(label).width + tagW;
    if (x > 0 && x + w > MAXW) { x = 0; row++; }
    items.push({ text: label, x, row, w, tagW, fresh, muted, i });
    x += w + gapX;
  };
  people.forEach((p, i) => place(p.name, p.firstTime, false, i));
  if (more > 0) place(`+${fmt(more)} more`, false, true, people.length);
  return {
    height: mt + (row + 1) * lh,
    draw: y => {
      for (const it of items) {
        const p = entrance(local, at(STAGE.extra + Math.floor(it.i / 2)));
        withAlpha(ctx, p, () => {
          const base = y + mt + it.row * lh + size * 0.95 + (1 - p) * 24;
          ctx.font = font(it.muted ? 600 : 700, size, it.muted ? SANS : family);
          setTracking(ctx, 0, size);
          ctx.fillStyle = it.muted ? skin.muted : it.fresh ? skin.accent : skin.text;
          ctx.fillText(it.text, PAD + it.x, base);
          if (it.fresh) {
            const tw = it.tagW - 0.8 * U;
            const tx = PAD + it.x + it.w - tw;
            const th = tagSize + 0.8 * U;
            ctx.fillStyle = skin.accent;
            ctx.beginPath();
            ctx.roundRect(tx, base - th + 0.2 * U, tw, th, th / 2);
            ctx.fill();
            ctx.font = font(700, tagSize, SANS);
            setTracking(ctx, 0.06, tagSize);
            ctx.fillStyle = skin.bg[0];
            ctx.fillText('NEW', tx + 1.2 * U, base - 0.25 * U);
          }
        });
      }
    },
  };
}

/** The network drawing, from the same layout the story renders as SVG. */
function networkBlock(ctx: CanvasRenderingContext2D, network: NetworkLayout, skin: StorySkin, local: number): Block {
  const mt = 3 * U;
  const side = Math.min(84 * U, MAXW);
  const k = side / NETWORK_BOX;
  const byId = nodeMap(network);
  return {
    height: mt + side,
    draw: y => {
      const ox = (W - side) / 2;
      const oy = y + mt;
      const X = (v: number) => ox + v * k;
      const Y = (v: number) => oy + v * k;
      const edgesIn = entrance(local, at(STAGE.title));
      withAlpha(ctx, edgesIn, () => {
        ctx.strokeStyle = skin.text;
        ctx.lineCap = 'round';
        for (const e of network.edges) {
          const a = byId.get(e.from);
          const b = byId.get(e.to);
          if (!a || !b) continue;
          const owner = e.kind === 'owner';
          ctx.globalAlpha = edgesIn * (owner ? 0.38 : 0.2);
          ctx.lineWidth = (owner ? Math.min(1.4, 0.45 + 0.25 * e.weight) : Math.min(1, 0.3 + 0.15 * e.weight)) * k;
          ctx.beginPath();
          ctx.moveTo(X(a.x), Y(a.y));
          ctx.lineTo(X(b.x), Y(b.y));
          ctx.stroke();
        }
      });
      network.nodes.forEach((n, i) => {
        const stage = n.id === -1 ? STAGE.title : STAGE.title + 1 + Math.floor(i / 2);
        const p = entrance(local, at(stage), 620);
        if (p <= 0) return;
        const sc = punchScale(p);
        ctx.save();
        ctx.globalAlpha = clamp(p * 1.6, 0, 1);
        ctx.beginPath();
        ctx.arc(X(n.x), Y(n.y), n.r * k * sc, 0, Math.PI * 2);
        ctx.fillStyle = n.id === -1 ? skin.text : n.firstTime ? skin.accent : skin.muted;
        ctx.fill();
        ctx.lineWidth = (n.id === -1 ? 0.8 : 0.6) * k;
        ctx.strokeStyle = skin.bg[0];
        ctx.stroke();
        if (n.id === -1) {
          ctx.font = font(700, 3.8 * k * sc, SANS);
          setTracking(ctx, 0, 1);
          ctx.textAlign = 'center';
          ctx.fillStyle = skin.bg[0];
          ctx.fillText('You', X(n.x), Y(n.y + 1.3));
          ctx.textAlign = 'left';
        }
        ctx.restore();
      });
      const labelsIn = entrance(local, at(STAGE.sub));
      withAlpha(ctx, labelsIn, () => {
        ctx.font = font(700, NETWORK_LABEL_SIZE * k, SANS);
        setTracking(ctx, 0, 1);
        ctx.textAlign = 'center';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 0.9 * k;
        ctx.strokeStyle = skin.bg[0];
        for (const n of network.nodes) {
          if (!n.label) continue;
          ctx.strokeText(n.label, X(n.labelX), Y(n.labelY));
          ctx.fillStyle = n.firstTime ? skin.accent : skin.text;
          ctx.fillText(n.label, X(n.labelX), Y(n.labelY));
        }
        ctx.textAlign = 'left';
      });
    },
  };
}

/** Trophies and venues: a marker (diamond or number), a bold label and a quieter detail. */
function listBlock(ctx: CanvasRenderingContext2D, items: NonNullable<SlideCopy['items']>, numbered: boolean, skin: StorySkin, family: string, local: number): Block {
  const mt = 4 * U;
  const ls = 5.8 * U;
  const ds = 3.9 * U;
  const indent = 9 * U;
  const gap = 3 * U;
  const laid = items.map(it => {
    ctx.font = font(700, ls, family);
    setTracking(ctx, 0, ls);
    const label = wrapCanvasText(ctx, it.label, MAXW - indent, 2);
    ctx.font = font(400, ds, SANS);
    const detail = wrapCanvasText(ctx, it.detail, MAXW - indent, 2);
    return { label, detail, h: label.length * ls * 1.15 + 0.6 * U + detail.length * ds * 1.35 };
  });
  return {
    height: mt + laid.reduce((sum, l) => sum + l.h, 0) + gap * Math.max(0, laid.length - 1),
    draw: y => {
      let top = y + mt;
      laid.forEach((l, i) => {
        const p = entrance(local, at(STAGE.title + i * 2));
        const rowTop = top;
        withAlpha(ctx, p, () => {
          const dy = (1 - p) * 24;
          ctx.fillStyle = skin.accent;
          if (numbered) {
            ctx.font = font(700, 6.4 * U, SANS);
            setTracking(ctx, 0, 1);
            ctx.fillText(String(i + 1), PAD, rowTop + 6.4 * U * 0.85 + dy);
          } else {
            const c = 1.5 * U;
            ctx.save();
            ctx.translate(PAD + c, rowTop + 1.4 * U + c + dy);
            ctx.rotate(Math.PI / 4);
            ctx.fillRect(-c, -c, c * 2, c * 2);
            ctx.restore();
          }
          ctx.font = font(700, ls, family);
          setTracking(ctx, 0, ls);
          ctx.fillStyle = skin.text;
          l.label.forEach((line, li) => ctx.fillText(line, PAD + indent, rowTop + li * ls * 1.15 + ls * 0.85 + dy));
          ctx.font = font(400, ds, SANS);
          ctx.fillStyle = skin.muted;
          const dTop = rowTop + l.label.length * ls * 1.15 + 0.6 * U;
          l.detail.forEach((line, li) => ctx.fillText(line, PAD + indent, dTop + li * ds * 1.35 + ds * 0.85 + dy));
        });
        top += l.h + gap;
      });
    },
  };
}

/**
 * Vertical layout of one co-author card, in multiples of U. The card's height
 * follows from its text (name, then three stat rows), so the last row can
 * never spill over the card's border.
 */
export function coAuthorCardLayout(u: number = U): { height: number; nameSize: number; nameBaseline: number; statSize: number; statBaselines: number[] } {
  const padTop = 3 * u;
  const padBottom = 2.6 * u;
  const nameSize = 4.6 * u;
  const statSize = 3.3 * u;
  const rowH = statSize * 1.3;
  const nameBaseline = padTop + nameSize * 0.9;
  const statTop = nameBaseline + nameSize * 0.3 + 1.6 * u;
  const statBaselines = [0, 1, 2].map(i => statTop + i * rowH + statSize * 0.85);
  const height = statBaselines[2] + statSize * 0.25 + padBottom;
  return { height, nameSize, nameBaseline, statSize, statBaselines };
}

/** Co-author trading cards, two to a row (a fifth card spans the row). */
function cardsBlock(ctx: CanvasRenderingContext2D, cards: NonNullable<SlideCopy['cards']>, skin: StorySkin, family: string, local: number): Block {
  const mt = 4 * U;
  const gap = 2.6 * U;
  const layout = coAuthorCardLayout();
  const ch = layout.height;
  const rows = Math.ceil(cards.length / 2);
  const colW = (MAXW - gap) / 2;
  return {
    height: mt + rows * ch + (rows - 1) * gap,
    draw: y => {
      cards.forEach((c, i) => {
        const p = entrance(local, at(STAGE.title + i * 2), 620);
        if (p <= 0) return;
        const row = Math.floor(i / 2);
        const span = i === 4 && cards.length === 5;
        const w = span ? MAXW : colW;
        const x = PAD + (span ? 0 : (i % 2) * (colW + gap));
        const top = y + mt + row * (ch + gap);
        ctx.save();
        ctx.globalAlpha = clamp(p * 1.6, 0, 1);
        ctx.translate(x + w / 2, top + ch / 2);
        const sc = punchScale(p);
        ctx.scale(sc, sc);
        ctx.translate(-w / 2, -ch / 2);
        ctx.fillStyle = skin.bg[0];
        ctx.strokeStyle = skin.accent;
        ctx.lineWidth = 0.5 * U;
        ctx.beginPath();
        ctx.roundRect(0, 0, w, ch, 2.6 * U);
        ctx.fill();
        ctx.stroke();
        const px = 3 * U;
        ctx.textAlign = 'right';
        ctx.font = font(700, 3 * U, SANS);
        setTracking(ctx, 0, 1);
        ctx.fillStyle = skin.accent;
        ctx.fillText(`#${i + 1}`, w - 2 * U, 4.2 * U);
        ctx.textAlign = 'left';
        // Shrink a long name to fit (down to 70%) before cutting it with an ellipsis.
        const nameMaxW = w - px * 2 - 5 * U;
        ctx.font = font(700, layout.nameSize, family);
        const fullW = ctx.measureText(c.name).width;
        if (fullW > nameMaxW) ctx.font = font(700, Math.max(layout.nameSize * 0.7, layout.nameSize * (nameMaxW / fullW)), family);
        ctx.fillStyle = skin.text;
        const [name] = wrapCanvasText(ctx, c.name, nameMaxW, 1);
        ctx.fillText(name ?? '', px, layout.nameBaseline);
        const stats: Array<[string, string]> = [['Papers', fmt(c.papers)], ['Citations', fmt(c.citations)], ['Since', c.since ? String(c.since) : '–']];
        stats.forEach(([k, v], si) => {
          const by = layout.statBaselines[si];
          ctx.font = font(400, layout.statSize, SANS);
          ctx.fillStyle = skin.muted;
          ctx.textAlign = 'left';
          ctx.fillText(k, px, by);
          ctx.font = font(700, layout.statSize, SANS);
          ctx.fillStyle = skin.text;
          ctx.textAlign = 'right';
          ctx.fillText(v, w - px, by);
        });
        ctx.textAlign = 'left';
        ctx.restore();
      });
    },
  };
}

/** Time machine: citations and papers per year as two bar rows, first and last year below. */
function careerBlock(ctx: CanvasRenderingContext2D, career: NonNullable<SlideCopy['career']>, skin: StorySkin, local: number): Block {
  const mt = 4 * U;
  const labelH = 3.8 * U;
  const rows: Array<{ key: 'citations' | 'papers'; label: string; h: number; hi: boolean }> = [
    { key: 'citations', label: 'CITATIONS', h: 18 * U, hi: false },
    { key: 'papers', label: 'PAPERS', h: 11 * U, hi: true },
  ];
  const gap = 0.6 * U;
  const barW = (MAXW - gap * (career.length - 1)) / Math.max(1, career.length);
  const rowGap = 2 * U;
  const height = mt + rows.reduce((s, r) => s + labelH + r.h + rowGap, 0) + 3.4 * U;
  return {
    height,
    draw: y => {
      let top = y + mt;
      for (const row of rows) {
        const max = Math.max(1, ...career.map(c => c[row.key]));
        withAlpha(ctx, entrance(local, at(STAGE.title)), () => {
          ctx.font = font(600, 3 * U, SANS);
          setTracking(ctx, 0.1, 3 * U);
          ctx.fillStyle = skin.muted;
          ctx.fillText(row.label, PAD, top + 3 * U);
          setTracking(ctx, 0, 1);
        });
        const base = top + labelH + row.h;
        career.forEach((c, i) => {
          if (c[row.key] <= 0) return;
          const grow = entrance(local, at(STAGE.title + Math.floor((i * 8) / Math.max(1, career.length))), 700);
          const bh = Math.max(0.06, c[row.key] / max) * row.h * grow;
          ctx.fillStyle = row.hi ? skin.barHighlight : skin.barMuted;
          ctx.fillRect(PAD + i * (barW + gap), base - bh, barW, bh);
        });
        top = base + rowGap;
      }
      withAlpha(ctx, entrance(local, at(STAGE.title)), () => {
        ctx.font = font(700, 2.8 * U, SANS);
        ctx.fillStyle = skin.text;
        ctx.fillText(String(career[0]?.year ?? ''), PAD, top + 2.8 * U);
        ctx.textAlign = 'right';
        ctx.fillText(String(career[career.length - 1]?.year ?? ''), PAD + MAXW, top + 2.8 * U);
        ctx.textAlign = 'left';
      });
    },
  };
}

function drawSlideContent(ctx: CanvasRenderingContext2D, fc: FrameContext, slide: Exclude<StorySlide, { id: 'summary' }>, skin: StorySkin, local: number): void {
  const copy = slideCopy(slide, fc.today);
  const heading = skin.serifHeadings ? SERIF : SANS;
  const blocks: Block[] = [];
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  blocks.push(plainBlock(ctx, copy.kicker.toUpperCase(), 3.4 * U, { weight: 600, family: SANS, color: skin.muted, stage: 0, local, mt: 0, maxLines: 1, tracking: 0.12, lh: 1.6 }));
  blocks.push(wordBlock(ctx, copy.pre, 7.6 * U, skin.text, STAGE.pre, local));
  if (copy.title) blocks.push(plainBlock(ctx, copy.plainTitle ? copy.title : `“${copy.title}”`, titleCqw(copy.title) * U, { weight: 700, family: heading, color: skin.text, stage: STAGE.title, local, mt: 2 * U, lh: 1.12, maxLines: 24 }));
  if (copy.value !== null) blocks.push(numberBlock(ctx, copy, skin, local, copy.valuePrefix ? 4 * U : 1 * U));
  if (copy.post && !copy.valuePrefix && copy.value !== null) blocks.push(wordBlock(ctx, copy.post, 7.6 * U, skin.text, STAGE.post, local, 1 * U));
  if (copy.stat) blocks.push(plainBlock(ctx, `${copy.stat.label} ${valueText({ ...copy, valueText: undefined }, copy.stat.value)}.`, 9 * U, { weight: 700, family: SANS, color: skin.accent, stage: STAGE.sub - 2, local, mt: 2 * U, lh: 1.05, tracking: -0.03 }));
  if (copy.sub) blocks.push(plainBlock(ctx, copy.sub, 4.8 * U, { weight: 500, family: SANS, color: skin.muted, stage: STAGE.sub, local, mt: 3.5 * U, lh: 1.35 }));
  if (copy.people?.length) {
    blocks.push(nameCloudBlock(ctx, copy.people, copy.more ?? 0, skin, heading, local));
  } else if (copy.items?.length) {
    blocks.push(listBlock(ctx, copy.items, copy.numbered ?? false, skin, heading, local));
  } else if (copy.cards?.length) {
    blocks.push(cardsBlock(ctx, copy.cards, skin, heading, local));
  } else if (copy.career?.length) {
    blocks.push(careerBlock(ctx, copy.career, skin, local));
  } else if (copy.network) {
    blocks.push(networkBlock(ctx, copy.network, skin, local));
  } else if (copy.series?.length) {
    blocks.push(barsBlock(ctx, copy.series, skin, local));
  }
  if (copy.note) blocks.push(plainBlock(ctx, copy.note, 4 * U, { weight: 400, family: SANS, color: skin.muted, stage: STAGE.note, local, mt: 2.5 * U, lh: 1.35 }));

  // Centre the stack between the header and the footer, like flex justify-center.
  const top = 22 * U;
  const bottom = H - 24 * U;
  const total = blocks.reduce((sum, b) => sum + b.height, 0);
  let y = top + Math.max(0, (bottom - top - total) / 2);
  for (const b of blocks) {
    b.draw(y);
    y += b.height;
  }
  setTracking(ctx, 0, 1);
}

function drawSummary(ctx: CanvasRenderingContext2D, fc: FrameContext, skin: StorySkin, local: number): void {
  const p = entrance(local, 0, 500);
  withAlpha(ctx, p, () => {
    ctx.font = font(700, 8.6 * U, SANS);
    setTracking(ctx, -0.02, 8.6 * U);
    ctx.fillStyle = skin.text;
    ctx.fillText(SUMMARY_COPY.title(fc.year), PAD, 27 * U + (1 - p) * 30);
    setTracking(ctx, 0, 1);
  });
  if (fc.cardImage) {
    const cw = 62 * U;
    const ch = (cw * H) / W;
    const s = punchScale(entrance(local, 200, 620));
    ctx.save();
    ctx.translate(W / 2, 33 * U + ch / 2);
    ctx.scale(s, s);
    ctx.globalAlpha = clamp(entrance(local, 200, 300), 0, 1);
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 40;
    ctx.drawImage(fc.cardImage, -cw / 2, -ch / 2, cw, ch);
    ctx.restore();
  }
}

/** Draw one frame of the story at `t` ms into the timeline. */
export function drawStoryFrame(ctx: CanvasRenderingContext2D, fc: FrameContext, timeline: Timeline, t: number): void {
  const { index, local } = slideAt(timeline, t);
  const slide = fc.slides[index];
  const skin = storySkin(fc.theme, index);
  const duration = timeline.entries[index]?.duration ?? 1;
  ctx.clearRect(0, 0, W, H);
  drawBackdrop(ctx, skin, index, local);
  if (slide.id === 'summary') drawSummary(ctx, fc, skin, local);
  else drawSlideContent(ctx, fc, slide, skin, local);
  drawChrome(ctx, fc, skin, index, clamp(local / duration, 0, 1));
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

  // The video plays its own fixed subset: no interactive slides, at most VIDEO_MAX_SLIDES.
  const slides = videoStorySlides(opts.slides);
  const fc: FrameContext = { slides, theme: opts.theme, urlLabel: opts.urlLabel, sourceLabel: opts.sourceLabel, cardImage, year: opts.review.year, today: new Date() };
  const timeline = buildTimeline(slides);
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
