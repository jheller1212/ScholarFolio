import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Film, Loader2, RotateCcw, Share2, X as XIcon } from 'lucide-react';
import { buildCaption, type YearInReview } from '../../lib/yearInReview/compute';
import { renderYearCardSvg, type CardTheme } from '../../lib/yearInReview/card';
import { cardFileName, downloadBlob, embeddedFontCss, renderYearCardPng } from '../../lib/yearInReview/export';
import { shareYearInReview, type SharePlatform } from '../../lib/yearInReview/share';
import { yearInReviewLink } from '../../lib/yearInReview/links';
import { buildTimeline, canRecordVideo, recordStoryVideo, RecordingCancelled, videoFileName } from '../../lib/yearInReview/video';
import { trackEvent } from '../../lib/analytics';
import { ThemePicker } from './ThemePicker';
import type { StorySlide } from '../../lib/yearInReview/slides';

interface StorySummaryProps {
  review: YearInReview;
  slides: StorySlide[];
  theme: CardTheme;
  onThemeChange: (t: CardTheme) => void;
  profileUrl: string;
  urlLabel: string;
  sourceLabel: string;
  onReplay: () => void;
  /** Lets the player stop auto-advance and ignore taps while recording. */
  onBusyChange?: (busy: boolean) => void;
}

const PLATFORMS: Array<{ id: SharePlatform; label: string }> = [
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'x', label: 'X' },
  { id: 'bluesky', label: 'Bluesky' },
  { id: 'threads', label: 'Threads' },
];

type Busy = null | 'image' | 'video' | SharePlatform | 'native';

/** The closing slide: the static card plus every way to share it. */
export function StorySummary({ review, slides, theme, onThemeChange, profileUrl, urlLabel, sourceLabel, onReplay, onBusyChange }: StorySummaryProps) {
  const [fontCss, setFontCss] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const canVideo = useMemo(() => canRecordVideo(), []);
  const canNativeShare = typeof navigator !== 'undefined' && 'share' in navigator && 'canShare' in navigator;

  useEffect(() => {
    let cancelled = false;
    embeddedFontCss().then(css => { if (!cancelled) setFontCss(css); }).catch(() => {});
    return () => { cancelled = true; abortRef.current?.abort(); };
  }, []);

  useEffect(() => { onBusyChange?.(busy === 'video'); }, [busy, onBusyChange]);

  const cardSrc = useMemo(() => {
    const svg = renderYearCardSvg(review, { format: 'story', sourceLabel, urlLabel, theme, fontCss });
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [review, sourceLabel, urlLabel, theme, fontCss]);

  const makePng = () => renderYearCardPng(review, { format: 'story', sourceLabel, urlLabel, theme });
  const fileName = cardFileName(review, 'story');

  const share = async (platform: SharePlatform | 'native') => {
    setBusy(platform);
    setError(null);
    setNote(null);
    try {
      const source = platform === 'native' ? 'generic' : platform;
      const url = yearInReviewLink(profileUrl, review.year, source, theme);
      const caption = buildCaption(review, { profileUrl: url, platform: source });
      const res = await shareYearInReview({ platform, caption, url, png: makePng, fileName });
      trackEvent('year_in_review_share', { year: review.year, format: 'story', channel: platform, surface: 'story', theme });
      if (res.method === 'native' && res.imageDownloaded) {
        setNote('Sharing is not available here, so the image was downloaded.');
      } else if (res.method === 'composer') {
        setNote(res.imageCopied
          ? 'Image copied. Paste it into your post.'
          : res.imageDownloaded
            ? 'Image downloaded. Attach it to your post.'
            : 'Post opened in a new tab. Download the image to attach it.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not share.');
    } finally {
      setBusy(null);
    }
  };

  const downloadImage = async () => {
    setBusy('image');
    setError(null);
    setNote(null);
    try {
      downloadBlob(await makePng(), fileName);
      trackEvent('year_in_review_download', { year: review.year, format: 'story', surface: 'story', theme });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the image.');
    } finally {
      setBusy(null);
    }
  };

  const downloadVideo = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy('video');
    setProgress(0);
    setError(null);
    setNote(null);
    try {
      const { blob, format } = await recordStoryVideo({ review, slides, theme, urlLabel, sourceLabel, onProgress: setProgress, signal: controller.signal });
      downloadBlob(blob, videoFileName(review, format.ext));
      trackEvent('year_in_review_video', { year: review.year, theme, ext: format.ext });
      setNote(format.ext === 'mp4'
        ? 'Video saved (MP4). Attach it to your post.'
        : 'Video saved as WebM. LinkedIn and X need MP4: convert it first, or post the image instead.');
    } catch (e) {
      if (!(e instanceof RecordingCancelled)) setError(e instanceof Error ? e.message : 'Could not record the video.');
    } finally {
      abortRef.current = null;
      setBusy(null);
    }
  };

  const btn = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-60';
  const solid = `${btn} bg-[var(--s-accent)] text-[color:var(--s-bg1)] hover:opacity-90`;
  const ghost = `${btn} border border-[color:var(--s-muted)] bg-[var(--s-bg1)] text-[color:var(--s-text)] hover:bg-[var(--s-bg2)]`;
  const disabled = busy !== null;

  return (
    <div className="absolute inset-0 overflow-y-auto px-[6cqw] pb-6 pt-[22cqw]">
      <h2 className="sr-only">Your {review.year} in review</h2>
      <img
        src={cardSrc}
        width={1080}
        height={1920}
        alt={`${review.name}'s ${review.year} in review card`}
        className="story-in mx-auto block w-[46cqw] max-w-[260px] rounded-xl shadow-2xl ring-1 ring-black/10"
      />
      <a href={yearInReviewLink(profileUrl, review.year, 'generic', theme)} className="mt-3 block truncate text-center text-sm font-semibold text-[color:var(--s-accent)] underline-offset-2 hover:underline">
        {urlLabel}
      </a>

      <ThemePicker value={theme} onChange={onThemeChange} tone={theme === 'light' || theme === 'sport' ? 'page' : 'onDark'} className="mx-auto mt-4 max-w-sm" />

      <div className="mx-auto mt-4 max-w-sm space-y-2">
        {canNativeShare && (
          <button type="button" onClick={() => share('native')} disabled={disabled} className={`${solid} w-full`}>
            {busy === 'native' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
            Share
          </button>
        )}
        <div className="grid grid-cols-4 gap-2" role="group" aria-label="Post on">
          {PLATFORMS.map(p => (
            <button key={p.id} type="button" onClick={() => share(p.id)} disabled={disabled} aria-label={`Post on ${p.label}`} className={`${ghost} px-1 text-xs`}>
              {busy === p.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={downloadImage} disabled={disabled} className={canNativeShare ? ghost : solid}>
            {busy === 'image' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
            Download image
          </button>
          {canVideo ? (
            <button type="button" onClick={downloadVideo} disabled={disabled} className={ghost}>
              {busy === 'video' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Film className="h-4 w-4" aria-hidden="true" />}
              Download video
            </button>
          ) : (
            <button type="button" onClick={onReplay} disabled={disabled} className={ghost}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Replay
            </button>
          )}
        </div>
        {canVideo && (
          <button type="button" onClick={onReplay} disabled={disabled} className={`${ghost} w-full`}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Replay
          </button>
        )}

        {busy === 'video' && (
          <div className="rounded-lg bg-black/25 p-3 text-white" role="status">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span>Recording your video… {Math.round(progress * 100)}%</span>
              <button type="button" onClick={() => abortRef.current?.abort()} className="inline-flex min-h-[40px] items-center gap-1 rounded-md px-2 font-semibold hover:bg-white/10">
                <XIcon className="h-3.5 w-3.5" aria-hidden="true" /> Cancel
              </button>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/25">
              <div className="h-full origin-left rounded-full bg-white transition-transform duration-200 scale-x-[var(--p)]" style={{ ['--p' as string]: String(progress) }} />
            </div>
            <p className="mt-1 text-[11px] opacity-80">Keep this tab open; the clip records in real time (about {Math.round(buildTimeline(slides).totalMs / 1000)} seconds).</p>
          </div>
        )}
        {note && <p role="status" className="text-center text-xs text-[color:var(--s-muted)]">{note}</p>}
        {error && <p role="alert" className="rounded-md bg-red-600/90 px-2 py-1 text-center text-xs text-white">{error}</p>}
        {!canVideo && <p className="text-center text-[11px] text-[color:var(--s-muted)]">Video export is not available in this browser; the image works everywhere.</p>}
      </div>
    </div>
  );
}
