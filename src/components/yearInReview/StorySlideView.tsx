import type { CSSProperties, ReactNode } from 'react';
import { useCountUp } from '../../hooks/useCountUp';
import { fmt, type StorySlide } from '../../lib/yearInReview/slides';
import { bigNumberCqw, slideCopy, STAGE, STORY_STEP_MS, valueText, type SlideCopy } from '../../lib/yearInReview/storyCopy';
import { blockLayoutFor, stickerFor, stickerPath, SUMMARY_STICKER } from '../../lib/yearInReview/stickers';
import type { StorySkin } from '../../lib/yearInReview/storyTheme';

/**
 * One story slide, sized in container units (cqw) so the same markup works
 * full-screen on a phone, in the desktop 9:16 frame and in the small landing
 * preview. The parent sets `[container-type:inline-size]` and the skin's CSS
 * variables. All words come from storyCopy, shared with the video.
 */
interface StorySlideViewProps {
  slide: Exclude<StorySlide, { id: 'summary' }>;
  skin: StorySkin;
  /** False for reduced motion: static slide, no count-up. */
  animate: boolean;
  /** Fixed date for the per-day line (tests); defaults to today. */
  today?: Date;
}

/** Animation delays in 70 ms steps (literal class names for Tailwind). */
const STEP = [
  '[animation-delay:0ms]', '[animation-delay:70ms]', '[animation-delay:140ms]', '[animation-delay:210ms]',
  '[animation-delay:280ms]', '[animation-delay:350ms]', '[animation-delay:420ms]', '[animation-delay:490ms]',
  '[animation-delay:560ms]', '[animation-delay:630ms]', '[animation-delay:700ms]', '[animation-delay:770ms]',
  '[animation-delay:840ms]', '[animation-delay:910ms]', '[animation-delay:980ms]', '[animation-delay:1050ms]',
  '[animation-delay:1120ms]', '[animation-delay:1190ms]', '[animation-delay:1260ms]', '[animation-delay:1330ms]',
  '[animation-delay:1400ms]', '[animation-delay:1470ms]', '[animation-delay:1540ms]', '[animation-delay:1610ms]',
  '[animation-delay:1680ms]', '[animation-delay:1750ms]',
];

function step(n: number): string {
  return STEP[Math.min(STEP.length - 1, Math.max(0, n))];
}

function Words({ text, start, animate, className }: { text: string; start: number; animate: boolean; className: string }) {
  if (!animate) return <p className={className}>{text}</p>;
  return (
    <p className={className}>
      {text.split(/\s+/).filter(Boolean).map((w, i) => (
        <span key={`${w}-${i}`} className={`story-word ${step(start + i)}`}>{w}{' '}</span>
      ))}
    </p>
  );
}

function BigNumber({ copy, animate }: { copy: SlideCopy; animate: boolean }) {
  const target = copy.value ?? 0;
  const shown = useCountUp(target, { animate: animate && copy.countUp, delayMs: STAGE.number * STORY_STEP_MS });
  const finalText = valueText(copy);
  const size = bigNumberCqw(finalText, copy.valueSize);
  return (
    <p
      className={`font-bold leading-[0.88] tabular-nums tracking-[-0.055em] text-[color:var(--s-accent)] text-[length:var(--n)] ${animate ? `story-pop ${step(STAGE.number)}` : ''}`}
      style={{ ['--n' as string]: `${size}cqw` } as CSSProperties}
    >
      {valueText(copy, shown)}
    </p>
  );
}

function Bars({ series, animate }: { series: NonNullable<SlideCopy['series']>; animate: boolean }) {
  const max = Math.max(1, ...series.map(s => s.citations));
  return (
    <div className="mt-[5cqw] flex h-[22cqw] items-end gap-[2cqw]">
      {series.map((s, i) => {
        const isYear = i === series.length - 1;
        return (
          <div key={s.year} className="flex h-full flex-1 flex-col justify-end">
            <div className="relative flex-1">
              <div
                className={`absolute inset-x-0 bottom-0 h-[var(--h)] rounded-t-[1cqw] ${isYear ? 'bg-[var(--s-bar-hi)]' : 'bg-[var(--s-bar)]'} ${animate ? `story-grow ${step(STAGE.note + i)}` : ''}`}
                style={{ ['--h' as string]: `${Math.max(4, Math.round((s.citations / max) * 100))}%` } as CSSProperties}
              />
            </div>
            <p className={`mt-[1cqw] text-center text-[2.8cqw] ${isYear ? 'font-bold' : 'text-[color:var(--s-muted)]'}`}>{s.year}</p>
          </div>
        );
      })}
    </div>
  );
}

export function StorySlideView({ slide, skin, animate, today }: StorySlideViewProps) {
  const copy = slideCopy(slide, today);
  const heading = skin.serifHeadings ? 'font-serif' : 'font-sans';
  const a = (n: number) => (animate ? `story-in ${step(n)}` : '');
  const punch = 'text-[7.6cqw] font-bold leading-[1.1] tracking-[-0.01em]';
  let extra: ReactNode = null;

  if (copy.names?.length) {
    extra = (
      <ul className="mt-[2cqw] space-y-[1cqw]">
        {copy.names.map((n, i) => (
          <li key={n} className={`${heading} truncate text-[6cqw] font-bold ${a(STAGE.extra + i * 3)}`}>{n}</li>
        ))}
      </ul>
    );
  } else if (copy.series?.length) {
    extra = <Bars series={copy.series} animate={animate} />;
  }

  return (
    <div className="absolute inset-0 flex flex-col justify-center px-[8cqw] pb-[24cqw] pt-[22cqw]">
      <p className="sr-only">{copy.sentence}</p>
      <div aria-hidden="true">
        <p className={`mb-[2cqw] truncate text-[3.4cqw] font-semibold uppercase tracking-[0.12em] text-[color:var(--s-muted)] ${a(0)}`}>{copy.kicker}</p>
        <Words text={copy.pre} start={STAGE.pre} animate={animate} className={punch} />
        {copy.title && (
          <p className={`${heading} mt-[2cqw] text-[7.4cqw] font-bold leading-[1.1] line-clamp-5 ${a(STAGE.title)}`}>“{copy.title}”</p>
        )}
        {copy.valuePrefix ? (
          <div className="mt-[4cqw] flex items-baseline gap-[2.5cqw]">
            <span className={`text-[6.4cqw] font-bold ${a(STAGE.number)}`}>{copy.valuePrefix}</span>
            <BigNumber copy={copy} animate={animate} />
            {copy.post && <span className={`text-[6.4cqw] font-bold ${a(STAGE.post)}`}>{copy.post}</span>}
          </div>
        ) : (
          <>
            <div className="my-[1cqw]"><BigNumber copy={copy} animate={animate} /></div>
            {copy.post && <Words text={copy.post} start={STAGE.post} animate={animate} className={punch} />}
          </>
        )}
        {copy.stat && (
          <p className={`mt-[2cqw] text-[9cqw] font-bold leading-none tracking-[-0.03em] ${a(STAGE.sub - 2)}`}>
            {copy.stat.label} <span className="text-[color:var(--s-accent)]">{fmt(copy.stat.value)}</span>.
          </p>
        )}
        {copy.sub && <p className={`mt-[3.5cqw] text-[4.8cqw] font-medium leading-snug text-[color:var(--s-muted)] ${a(STAGE.sub)}`}>{copy.sub}</p>}
        {extra}
        {copy.note && <p className={`mt-[2.5cqw] text-[4cqw] leading-snug text-[color:var(--s-muted)] ${a(STAGE.note)}`}>{copy.note}</p>}
      </div>
    </div>
  );
}

/** Background, the slide's colour block and its sticker. */
export function StoryBackdrop({ skin, animate, slideIndex, summary = false }: { skin: StorySkin; animate: boolean; slideIndex: number; summary?: boolean }) {
  const layout = blockLayoutFor(slideIndex);
  // The summary has a headline and a card up top; keep its sticker out of the way.
  const sticker = summary ? SUMMARY_STICKER : stickerFor(slideIndex);
  const path = stickerPath(sticker.kind);
  const blockAnim = animate ? 'story-block' : '';
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-[linear-gradient(160deg,var(--s-bg1),var(--s-bg2))]">
      {layout === 'circle-top' && <div className={`absolute -right-[26cqw] -top-[30cqw] h-[92cqw] w-[92cqw] origin-top-right rounded-full bg-[var(--s-block)] ${blockAnim}`} />}
      {layout === 'circle-bottom' && <div className={`absolute -bottom-[22cqw] -right-[24cqw] h-[80cqw] w-[80cqw] origin-bottom-right rounded-full bg-[var(--s-block)] ${blockAnim}`} />}
      {layout === 'band-bottom' && (
        <div className="absolute -bottom-[4%] -left-[20%] h-[26cqw] w-[150%] -rotate-[10deg]">
          <div className={`h-full w-full origin-right bg-[var(--s-block)] ${blockAnim}`} />
        </div>
      )}
      {layout === 'wedge-top' && (
        <div className="absolute -right-[30cqw] top-[6%] h-[22cqw] w-[90cqw] rotate-[32deg]">
          <div className={`h-full w-full origin-right rounded-[4cqw] bg-[var(--s-block)] ${blockAnim}`} />
        </div>
      )}
      {skin.grid && <div className="absolute inset-x-0 top-0 h-[1.4cqw] bg-[var(--s-accent)]" />}
      <div
        className="absolute left-[var(--x)] top-[var(--y)] w-[var(--w)] -translate-x-1/2 -translate-y-1/2 rotate-[var(--r)]"
        style={{ ['--x' as string]: `${sticker.x}%`, ['--y' as string]: `${sticker.y}%`, ['--w' as string]: `${sticker.size}cqw`, ['--r' as string]: `${sticker.rotate}deg` } as CSSProperties}
      >
        <svg viewBox="-6 -6 112 112" className={`block h-auto w-full overflow-visible ${animate ? `story-sticker ${step(STAGE.post)}` : ''}`}>
          <path
            d={path.d}
            fill={path.fill ? 'var(--s-sticker)' : 'none'}
            stroke={path.fill ? 'none' : 'var(--s-sticker)'}
            strokeWidth={path.fill ? 0 : 9}
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
}

/** Wordmark at the top and the profile link, on a chip, at the bottom. */
export function StoryChrome({ urlLabel, skin }: { urlLabel: string; skin: StorySkin }) {
  return (
    <>
      <p aria-hidden="true" className={`pointer-events-none absolute left-[8cqw] top-[11cqw] ${skin.serifHeadings ? 'font-serif' : 'font-sans'} text-[4.8cqw] font-bold`}>
        Scholar<span className="text-[color:var(--s-accent)]">Folio</span>
      </p>
      <p className="pointer-events-none absolute bottom-[7cqw] left-[8cqw] max-w-[84cqw] truncate rounded-full bg-[var(--s-bg1)] px-[3cqw] py-[1.2cqw] text-[3.8cqw] font-semibold text-[color:var(--s-accent)] shadow-sm">
        {urlLabel}
      </p>
    </>
  );
}
