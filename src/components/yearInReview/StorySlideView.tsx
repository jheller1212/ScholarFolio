import { useState, type CSSProperties, type ReactNode } from 'react';
import { useCountUp } from '../../hooks/useCountUp';
import { fmt, type StorySlide } from '../../lib/yearInReview/slides';
import { NETWORK_BOX, NETWORK_LABEL_SIZE, nodeMap, type NetworkLayout } from '../../lib/yearInReview/network';
import { bigNumberCqw, nameCloudCqw, slideCopy, STAGE, STORY_STEP_MS, titleCqw, valueText, type SlideCopy } from '../../lib/yearInReview/storyCopy';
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

function NameCloud({ people, more, heading, animate }: { people: NonNullable<SlideCopy['people']>; more: number; heading: string; animate: boolean }) {
  const size = nameCloudCqw(people.length + (more ? 1 : 0));
  return (
    <ul
      className="mt-[3cqw] flex flex-wrap items-baseline gap-x-[2.6cqw] gap-y-[1.2cqw] text-[length:var(--fs)] leading-[1.25]"
      style={{ ['--fs' as string]: `${size}cqw` } as CSSProperties}
    >
      {people.map((p, i) => (
        <li
          key={`${p.name}-${i}`}
          className={`${heading} inline-flex max-w-full items-baseline gap-[0.8cqw] font-bold ${p.firstTime ? 'text-[color:var(--s-accent)]' : ''} ${animate ? `story-in ${step(STAGE.extra + Math.floor(i / 2))}` : ''}`}
        >
          <span className="truncate">{p.name}</span>
          {p.firstTime && (
            <span className="shrink-0 rounded-full bg-[var(--s-accent)] px-[1.2cqw] py-[0.2cqw] font-sans text-[2.4cqw] font-bold uppercase leading-none tracking-[0.06em] text-[color:var(--s-bg1)]">new</span>
          )}
        </li>
      ))}
      {more > 0 && (
        <li className={`font-semibold text-[color:var(--s-muted)] ${animate ? `story-in ${step(STAGE.extra + Math.ceil(people.length / 2))}` : ''}`}>+{fmt(more)} more</li>
      )}
    </ul>
  );
}

/** A short list: trophies (diamond markers) or venues (numbered). */
function ItemList({ items, numbered, heading, animate }: { items: NonNullable<SlideCopy['items']>; numbered: boolean; heading: string; animate: boolean }) {
  return (
    <ol className="mt-[4cqw] space-y-[3cqw]">
      {items.map((it, i) => (
        <li key={`${it.label}-${i}`} className={`flex items-start gap-[3cqw] ${animate ? `story-in ${step(STAGE.title + i * 2)}` : ''}`}>
          {numbered ? (
            <span className="w-[6cqw] shrink-0 text-[6.4cqw] font-bold leading-none tabular-nums text-[color:var(--s-accent)]">{i + 1}</span>
          ) : (
            <span className="mt-[1.4cqw] h-[3cqw] w-[3cqw] shrink-0 rotate-45 rounded-[0.6cqw] bg-[var(--s-accent)]" />
          )}
          <span className="min-w-0">
            <span className={`${heading} block text-[5.8cqw] font-bold leading-[1.15] [overflow-wrap:anywhere]`}>{it.label}</span>
            <span className="mt-[0.6cqw] block text-[3.9cqw] leading-snug text-[color:var(--s-muted)] [overflow-wrap:anywhere]">{it.detail}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Co-authors as small collectible cards, two to a row. */
function TradingCards({ cards, heading, animate }: { cards: NonNullable<SlideCopy['cards']>; heading: string; animate: boolean }) {
  return (
    <ul className="mt-[4cqw] grid grid-cols-2 gap-[2.6cqw]">
      {cards.map((c, i) => (
        <li
          key={`${c.name}-${i}`}
          className={`relative overflow-hidden rounded-[2.6cqw] border-[0.5cqw] border-[color:var(--s-accent)] bg-[var(--s-bg1)] px-[3cqw] pb-[2.4cqw] pt-[3cqw] ${i === 4 && cards.length === 5 ? 'col-span-2' : ''} ${animate ? `story-pop ${step(STAGE.title + i * 2)}` : ''}`}
        >
          <span className="absolute right-[2cqw] top-[1.4cqw] text-[3cqw] font-bold tabular-nums text-[color:var(--s-accent)]">#{i + 1}</span>
          <p className={`${heading} truncate pr-[5cqw] text-[4.6cqw] font-bold leading-tight`}>{c.name}</p>
          <dl className="mt-[1.4cqw] space-y-[0.4cqw] text-[3.3cqw] leading-tight">
            <div className="flex justify-between gap-[1cqw]"><dt className="text-[color:var(--s-muted)]">Papers</dt><dd className="font-bold tabular-nums">{fmt(c.papers)}</dd></div>
            <div className="flex justify-between gap-[1cqw]"><dt className="text-[color:var(--s-muted)]">Citations</dt><dd className="font-bold tabular-nums">{fmt(c.citations)}</dd></div>
            <div className="flex justify-between gap-[1cqw]"><dt className="text-[color:var(--s-muted)]">Since</dt><dd className="font-bold tabular-nums">{c.since ?? '–'}</dd></div>
          </dl>
        </li>
      ))}
    </ul>
  );
}

/** Papers and citations per year since the first paper, as two small bar rows. */
function CareerBars({ career, animate }: { career: NonNullable<SlideCopy['career']>; animate: boolean }) {
  const rows: Array<{ key: 'citations' | 'papers'; label: string; height: string; hi: boolean }> = [
    { key: 'citations', label: 'Citations', height: 'h-[18cqw]', hi: false },
    { key: 'papers', label: 'Papers', height: 'h-[11cqw]', hi: true },
  ];
  const first = career[0]?.year;
  const last = career[career.length - 1]?.year;
  return (
    <div className="mt-[4cqw] space-y-[2cqw]">
      {rows.map(row => {
        const max = Math.max(1, ...career.map(c => c[row.key]));
        return (
          <div key={row.key}>
            <p className="mb-[0.8cqw] text-[3cqw] font-semibold uppercase tracking-[0.1em] text-[color:var(--s-muted)]">{row.label}</p>
            <div className={`flex ${row.height} items-end gap-[0.6cqw]`}>
              {career.map((c, i) => (
                <div key={c.year} className="relative h-full flex-1">
                  {c[row.key] > 0 && (
                    <div
                      className={`absolute inset-x-0 bottom-0 h-[var(--h)] rounded-t-[0.6cqw] ${row.hi ? 'bg-[var(--s-bar-hi)]' : 'bg-[var(--s-bar)]'} ${animate ? `story-grow ${step(STAGE.title + Math.floor((i * 8) / Math.max(1, career.length)))}` : ''}`}
                      style={{ ['--h' as string]: `${Math.max(6, Math.round((c[row.key] / max) * 100))}%` } as CSSProperties}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
      <div className="flex justify-between text-[2.8cqw] font-bold">
        <span>{first}</span>
        <span>{last}</span>
      </div>
    </div>
  );
}

/**
 * Guess-first quiz: tapping an option reveals the answer with a kind line
 * either way. Options sit above the story's tap zone; once revealed they let
 * taps through again, so the next tap anywhere continues.
 */
function QuizOptions({ quiz, heading, animate }: { quiz: NonNullable<SlideCopy['quiz']>; heading: string; animate: boolean }) {
  const [picked, setPicked] = useState<number | null>(null);
  const revealed = picked !== null;
  return (
    <div className={`relative z-20 mt-[4cqw] ${revealed ? 'pointer-events-none' : ''}`} data-testid="story-quiz">
      <ul className="space-y-[2.4cqw]">
        {quiz.options.map((title, i) => {
          const right = i === quiz.answer;
          const state = !revealed ? '' : right ? 'bg-[var(--s-accent)] text-[color:var(--s-bg1)] border-[color:var(--s-accent)]' : i === picked ? 'opacity-60 line-through' : 'opacity-60';
          return (
            <li key={`${title}-${i}`} className={animate ? `story-in ${step(STAGE.title + i * 2)}` : ''}>
              <button
                type="button"
                aria-disabled={revealed}
                aria-pressed={i === picked}
                onPointerDown={e => e.stopPropagation()}
                onPointerUp={e => e.stopPropagation()}
                onClick={e => { e.stopPropagation(); if (!revealed) setPicked(i); }}
                className={`${heading} block w-full rounded-[2.4cqw] border-[0.5cqw] border-[color:var(--s-text)] px-[3.4cqw] py-[2.4cqw] text-left text-[4.4cqw] font-bold leading-[1.2] [overflow-wrap:anywhere] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--s-accent)] ${state}`}
              >
                {title}
              </button>
            </li>
          );
        })}
      </ul>
      <p aria-live="polite" className="mt-[3cqw] min-h-[6cqw] text-[4.8cqw] font-bold leading-snug">
        {revealed ? (picked === quiz.answer ? quiz.right : quiz.wrong) : ''}
      </p>
    </div>
  );
}

/** The network as SVG, from the same layout the video draws. */
function NetworkGraph({ network, animate }: { network: NetworkLayout; animate: boolean }) {
  const byId = nodeMap(network);
  const pop = (i: number) => (animate ? `story-pop [transform-box:fill-box] !origin-center ${step(STAGE.title + i)}` : '');
  return (
    <svg
      viewBox={`0 0 ${NETWORK_BOX} ${NETWORK_BOX}`}
      className={`mx-auto mt-[3cqw] block h-auto w-[min(84cqw,100%)] overflow-visible ${animate ? `story-in ${step(STAGE.title)}` : ''}`}
    >
      {network.edges.map(e => {
        const a = byId.get(e.from);
        const b = byId.get(e.to);
        if (!a || !b) return null;
        const owner = e.kind === 'owner';
        return (
          <line
            key={`${e.from}-${e.to}`}
            x1={a.x} y1={a.y} x2={b.x} y2={b.y}
            stroke="var(--s-text)"
            strokeOpacity={owner ? 0.38 : 0.2}
            strokeWidth={owner ? Math.min(1.4, 0.45 + 0.25 * e.weight) : Math.min(1, 0.3 + 0.15 * e.weight)}
            strokeLinecap="round"
          />
        );
      })}
      {network.nodes.map((n, i) => (n.id === -1 ? (
        <g key="owner" className={pop(0)}>
          <circle cx={n.x} cy={n.y} r={n.r} fill="var(--s-text)" stroke="var(--s-bg1)" strokeWidth={0.8} />
          <text x={n.x} y={n.y + 1.3} textAnchor="middle" fontSize={3.8} fontWeight={700} fill="var(--s-bg1)" className="font-sans">You</text>
        </g>
      ) : (
        <circle
          key={n.id}
          cx={n.x} cy={n.y} r={n.r}
          fill={n.firstTime ? 'var(--s-accent)' : 'var(--s-muted)'}
          stroke="var(--s-bg1)"
          strokeWidth={0.6}
          className={pop(1 + Math.floor(i / 2))}
        />
      )))}
      {network.nodes.filter(n => n.label).map(n => (
        <text
          key={`l-${n.id}`}
          x={n.labelX} y={n.labelY}
          textAnchor="middle"
          fontSize={NETWORK_LABEL_SIZE}
          fontWeight={700}
          fill={n.firstTime ? 'var(--s-accent)' : 'var(--s-text)'}
          stroke="var(--s-bg1)"
          strokeWidth={0.9}
          paintOrder="stroke"
          strokeLinejoin="round"
          className={`font-sans ${animate ? `story-in ${step(STAGE.sub)}` : ''}`}
        >
          {n.label}
        </text>
      ))}
    </svg>
  );
}

export function StorySlideView({ slide, skin, animate, today }: StorySlideViewProps) {
  const copy = slideCopy(slide, today);
  const heading = skin.serifHeadings ? 'font-serif' : 'font-sans';
  const a = (n: number) => (animate ? `story-in ${step(n)}` : '');
  const punch = 'text-[7.6cqw] font-bold leading-[1.1] tracking-[-0.01em]';
  let extra: ReactNode = null;

  if (copy.people?.length) {
    extra = <NameCloud people={copy.people} more={copy.more ?? 0} heading={heading} animate={animate} />;
  } else if (copy.items?.length) {
    extra = <ItemList items={copy.items} numbered={copy.numbered ?? false} heading={heading} animate={animate} />;
  } else if (copy.cards?.length) {
    extra = <TradingCards cards={copy.cards} heading={heading} animate={animate} />;
  } else if (copy.career?.length) {
    extra = <CareerBars career={copy.career} animate={animate} />;
  } else if (copy.network) {
    extra = <NetworkGraph network={copy.network} animate={animate} />;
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
          <p
            className={`${heading} mt-[2cqw] text-[length:var(--t)] font-bold leading-[1.12] [overflow-wrap:anywhere] ${a(STAGE.title)}`}
            style={{ ['--t' as string]: `${titleCqw(copy.title)}cqw` } as CSSProperties}
          >
            {copy.plainTitle ? copy.title : `“${copy.title}”`}
          </p>
        )}
        {copy.valuePrefix ? (
          <div className="mt-[4cqw] flex items-baseline gap-[2.5cqw]">
            <span className={`text-[6.4cqw] font-bold ${a(STAGE.number)}`}>{copy.valuePrefix}</span>
            <BigNumber copy={copy} animate={animate} />
            {copy.post && <span className={`text-[6.4cqw] font-bold ${a(STAGE.post)}`}>{copy.post}</span>}
          </div>
        ) : copy.value === null ? null : (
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
        {copy.source && <p data-testid="story-source" className={`mt-[3cqw] text-[3cqw] leading-snug text-[color:var(--s-muted)] ${a(STAGE.note)}`}>{copy.source}</p>}
      </div>
      {copy.quiz && <QuizOptions quiz={copy.quiz} heading={heading} animate={animate} />}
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
