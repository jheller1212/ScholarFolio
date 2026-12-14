import type { ReactNode } from 'react';
import { useCountUp } from '../../hooks/useCountUp';
import { fmt, plural, slideSentence, type StorySlide } from '../../lib/yearInReview/slides';
import type { StorySkin } from '../../lib/yearInReview/storyTheme';

/**
 * One story slide, sized in container units (cqw) so the same markup works
 * full-screen on a phone, in the desktop 9:16 frame and in the small landing
 * page preview. The parent sets `[container-type:inline-size]`.
 */
interface StorySlideViewProps {
  slide: Exclude<StorySlide, { id: 'summary' }>;
  skin: StorySkin;
  /** False for reduced motion: no count-up, no entrance animation. */
  animate: boolean;
}

/** Entrance animation class with a delay, or nothing when motion is off. */
function anim(animate: boolean, kind: 'in' | 'pop', delay: 0 | 100 | 300 | 500 | 700 | 900 | 1100 | 1300 | 1500): string {
  if (!animate) return '';
  const base = kind === 'pop' ? 'story-pop' : 'story-in';
  const delays: Record<typeof delay, string> = {
    0: '',
    100: '[animation-delay:100ms]',
    300: '[animation-delay:300ms]',
    500: '[animation-delay:500ms]',
    700: '[animation-delay:700ms]',
    900: '[animation-delay:900ms]',
    1100: '[animation-delay:1100ms]',
    1300: '[animation-delay:1300ms]',
    1500: '[animation-delay:1500ms]',
  };
  return `${base} ${delays[delay]}`;
}

const STAGGER = [900, 1100, 1300] as const;

function Kicker({ skin, children, animate }: { skin: StorySkin; children: string; animate: boolean }) {
  return (
    <p className={`mb-[3cqw] text-[3.6cqw] font-semibold tracking-wide ${skin.grid ? 'uppercase text-[color:var(--s-accent)]' : 'text-[color:var(--s-muted)]'} ${anim(animate, 'in', 0)}`}>
      {children}
    </p>
  );
}

function BigNumber({ value, animate, delayMs = 300, className = '' }: { value: number; animate: boolean; delayMs?: number; className?: string }) {
  const shown = useCountUp(value, { animate, delayMs });
  const text = fmt(value);
  // Long numbers shrink so they never wrap.
  const size = text.length > 7 ? 'text-[17cqw]' : text.length > 5 ? 'text-[21cqw]' : 'text-[28cqw]';
  return (
    <p aria-hidden="true" className={`${size} font-bold leading-[0.95] tabular-nums tracking-tight text-[color:var(--s-accent)] ${anim(animate, 'pop', 300)} ${className}`}>
      {fmt(shown)}
    </p>
  );
}

function Lead({ children, animate, delay = 100 }: { children: ReactNode; animate: boolean; delay?: 0 | 100 | 300 }) {
  return <p className={`text-[6.4cqw] font-medium leading-tight ${anim(animate, 'in', delay)}`}>{children}</p>;
}

function Label({ children, animate }: { children: ReactNode; animate: boolean }) {
  return <p className={`mt-[2cqw] text-[6.4cqw] font-medium leading-tight ${anim(animate, 'in', 700)}`}>{children}</p>;
}

function Detail({ children, animate, delay = 900 }: { children: ReactNode; animate: boolean; delay?: 900 | 1100 }) {
  return <p className={`mt-[4cqw] text-[4.4cqw] leading-snug text-[color:var(--s-muted)] ${anim(animate, 'in', delay)}`}>{children}</p>;
}

export function StorySlideView({ slide, skin, animate }: StorySlideViewProps) {
  const heading = skin.serifHeadings ? 'font-serif' : 'font-sans';
  let body: ReactNode = null;

  switch (slide.id) {
    case 'intro':
      body = (
        <>
          <p className={`${heading} text-[12cqw] font-bold leading-[1.05] break-words ${anim(animate, 'in', 100)}`}>{slide.name},</p>
          <p className={`mt-[4cqw] text-[7cqw] font-medium text-[color:var(--s-muted)] ${anim(animate, 'in', 500)}`}>your</p>
          <p className={`text-[10cqw] font-bold leading-tight text-[color:var(--s-accent)] ${anim(animate, 'pop', 700)}`}>{slide.year} in research</p>
        </>
      );
      break;
    case 'published':
      body = (
        <>
          <Kicker skin={skin} animate={animate}>{`Publications · ${slide.year}`}</Kicker>
          <Lead animate={animate}>You published</Lead>
          <BigNumber value={slide.count} animate={animate} />
          <Label animate={animate}>new {plural(slide.count, 'paper', 'papers')} this year</Label>
          {slide.topVenue && (
            <Detail animate={animate}>
              Most often in <span className={`${heading} block font-semibold text-[5.2cqw] text-[color:var(--s-text)]`}>{slide.topVenue}</span>
            </Detail>
          )}
        </>
      );
      break;
    case 'total':
      body = (
        <>
          <Kicker skin={skin} animate={animate}>Career total</Kicker>
          <Lead animate={animate}>That brings you to</Lead>
          <BigNumber value={slide.total} animate={animate} />
          <Label animate={animate}>{plural(slide.total, 'publication', 'publications')}</Label>
          {slide.since && <Detail animate={animate}>since {slide.since}</Detail>}
        </>
      );
      break;
    case 'citations': {
      const max = Math.max(1, ...slide.series.map(s => s.citations));
      body = (
        <>
          <Kicker skin={skin} animate={animate}>{`Citations · ${slide.year}`}</Kicker>
          <Lead animate={animate}>Your work was cited</Lead>
          <BigNumber value={slide.count} animate={animate} />
          <Label animate={animate}>{plural(slide.count, 'time', 'times')} in {slide.year}{slide.partial ? ' so far' : ''}</Label>
          {slide.growth && <Detail animate={animate}>{slide.growth}</Detail>}
          {slide.series.length > 0 && (
            <div aria-hidden="true" className="mt-[7cqw] flex h-[34cqw] items-end gap-[2.4cqw]">
              {slide.series.map((s, i) => {
                const isYear = i === slide.series.length - 1;
                const pct = Math.max(3, Math.round((s.citations / max) * 100));
                return (
                  <div key={s.year} className="flex h-full flex-1 flex-col justify-end">
                    <div className="relative flex-1">
                      {/* Height is data; one CSS variable keeps it out of a style object for colours. */}
                      <div
                        className={`absolute inset-x-0 bottom-0 rounded-t-[1.2cqw] h-[var(--h)] ${isYear ? 'bg-[var(--s-bar-hi)]' : 'bg-[var(--s-bar)]'} ${animate ? `story-grow ${BAR_DELAYS[i] ?? ''}` : ''}`}
                        style={{ ['--h' as string]: `${pct}%` }}
                      />
                    </div>
                    <p className={`mt-[1.4cqw] text-center text-[3cqw] ${isYear ? 'font-bold' : 'text-[color:var(--s-muted)]'}`}>{s.year}</p>
                  </div>
                );
              })}
            </div>
          )}
        </>
      );
      break;
    }
    case 'mostCited':
      body = (
        <>
          <Kicker skin={skin} animate={animate}>{`Most cited · ${slide.year}`}</Kicker>
          <Lead animate={animate}>Your most cited {slide.year} paper</Lead>
          <p className={`${heading} mt-[4cqw] text-[7.2cqw] font-bold leading-[1.15] line-clamp-5 ${anim(animate, 'in', 500)}`}>“{slide.title}”</p>
          {slide.venue && <p className={`mt-[3cqw] text-[4cqw] text-[color:var(--s-muted)] line-clamp-2 ${anim(animate, 'in', 700)}`}>{slide.venue}</p>}
          <div className="mt-[6cqw] flex items-baseline gap-[3cqw]">
            <BigNumber value={slide.citations} animate={animate} delayMs={1100} className="!text-[18cqw]" />
            <p className={`text-[6cqw] font-medium ${anim(animate, 'in', 1300)}`}>{plural(slide.citations, 'citation', 'citations')}</p>
          </div>
        </>
      );
      break;
    case 'coauthors':
      body = (
        <>
          <Kicker skin={skin} animate={animate}>{`Collaboration · ${slide.year}`}</Kicker>
          <Lead animate={animate}>You worked with</Lead>
          <BigNumber value={slide.count} animate={animate} />
          <Label animate={animate}>
            {slide.firstTime ? `first-time ${plural(slide.count, 'co-author', 'co-authors')}` : `${plural(slide.count, 'co-author', 'co-authors')} this year`}
          </Label>
          {slide.names.length > 0 && (
            <ul className="mt-[5cqw] space-y-[2cqw]">
              {slide.names.map((n, i) => (
                <li key={n} className={`${heading} truncate text-[5.6cqw] font-semibold ${anim(animate, 'in', STAGGER[i] ?? 1300)}`}>{n}</li>
              ))}
            </ul>
          )}
        </>
      );
      break;
    case 'career': {
      const stats: Array<{ value: number; label: string }> = [];
      if (slide.totalCitations > 0) stats.push({ value: slide.totalCitations, label: plural(slide.totalCitations, 'citation', 'citations') });
      if (slide.hIndex > 0) stats.push({ value: slide.hIndex, label: 'h-index' });
      body = (
        <>
          <Kicker skin={skin} animate={animate}>Career</Kicker>
          <Lead animate={animate}>Across your career</Lead>
          <div className={`mt-[5cqw] grid gap-[4cqw] ${skin.grid ? 'grid-cols-1' : ''}`}>
            {stats.map((s, i) => (
              <div key={s.label} className={skin.grid ? `border-[0.8cqw] border-[color:var(--s-accent)] px-[5cqw] py-[4cqw] ${anim(animate, 'in', i === 0 ? 300 : 700)}` : ''}>
                <BigNumber value={s.value} animate={animate} delayMs={300 + i * 400} className="!text-[20cqw]" />
                <p className={`text-[6cqw] font-medium ${anim(animate, 'in', i === 0 ? 700 : 1100)}`}>{s.label}</p>
              </div>
            ))}
          </div>
        </>
      );
      break;
    }
  }

  return (
    <div className="absolute inset-0 flex flex-col justify-center px-[9cqw] pt-[24cqw] pb-[30cqw]">
      <p className="sr-only">{slideSentence(slide)}</p>
      <div aria-hidden="true">{body}</div>
    </div>
  );
}

const BAR_DELAYS = [
  '[animation-delay:1000ms]',
  '[animation-delay:1100ms]',
  '[animation-delay:1200ms]',
  '[animation-delay:1300ms]',
  '[animation-delay:1400ms]',
  '[animation-delay:1500ms]',
];

/** Background, colour block and chrome shared by every slide of a theme. */
export function StoryBackdrop({ skin, animate }: { skin: StorySkin; animate: boolean }) {
  return (
    <div aria-hidden="true" className="absolute inset-0 overflow-hidden bg-[linear-gradient(160deg,var(--s-bg1),var(--s-bg2))]">
      {skin.block && (
        <div className={`absolute left-[-20%] top-[64%] h-[34cqw] w-[160%] -rotate-[18deg] bg-[var(--s-block)] opacity-90 ${animate ? 'story-block' : ''}`} />
      )}
      {skin.grid && (
        <>
          <div className="absolute inset-x-0 top-0 h-[1.4cqw] bg-[var(--s-accent)]" />
          <div className="absolute inset-x-[9cqw] top-[24cqw] bottom-[22cqw] bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_calc(11cqw-2px),var(--s-bar)_calc(11cqw-2px),var(--s-bar)_11cqw)] opacity-40" />
        </>
      )}
    </div>
  );
}

/** Wordmark at the top and the profile link at the bottom of every slide. */
export function StoryChrome({ urlLabel, skin }: { urlLabel: string; skin: StorySkin }) {
  return (
    <>
      <p aria-hidden="true" className={`pointer-events-none absolute left-[9cqw] top-[11cqw] ${skin.serifHeadings || skin.theme !== 'sport' ? 'font-serif' : 'font-sans'} text-[4.8cqw] font-bold`}>
        Scholar<span className="text-[color:var(--s-accent)]">Folio</span>
      </p>
      <p className="pointer-events-none absolute bottom-[8cqw] left-[9cqw] right-[9cqw] truncate text-[4cqw] font-semibold text-[color:var(--s-accent)]">
        {urlLabel}
      </p>
    </>
  );
}
