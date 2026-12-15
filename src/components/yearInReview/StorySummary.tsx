import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Film, Link2, Loader2, RotateCcw, Search, Send, Share2, SlidersHorizontal, X as XIcon } from 'lucide-react';
import { buildCaption, CAPTION_TONES, type CaptionTone, type YearInReview } from '../../lib/yearInReview/compute';
import { renderYearCardSvg, type CardTheme } from '../../lib/yearInReview/card';
import { cardFileName, downloadBlob, embeddedFontCss, renderYearCardPng } from '../../lib/yearInReview/export';
import { canShareVideoFile, shareYearInReview, type SharePlatform } from '../../lib/yearInReview/share';
import { yearInReviewLink, type CampaignSource } from '../../lib/yearInReview/links';
import { HIDEABLE_SLIDES, serializeHidden, videoStorySlides, type StorySlide, type StorySlideId } from '../../lib/yearInReview/slides';
import { SUMMARY_COPY } from '../../lib/yearInReview/storyCopy';
import { suggestedTheme } from '../../lib/yearInReview/storyTheme';
import { buildTimeline, canRecordVideo, recordStoryVideo, RecordingCancelled, videoFileName } from '../../lib/yearInReview/video';
import { trackEvent } from '../../lib/analytics';
import { useAuth } from '../../contexts/AuthContext';
import { openAuthDialog } from '../../lib/openAuth';
import { ThemePicker } from './ThemePicker';

interface StorySummaryProps {
  /** The review as shown (hidden slides already masked out). */
  review: YearInReview;
  /** Slides in the story (hidden ones removed); drives the video. */
  slides: StorySlide[];
  /** Every slide the data allows, for "Edit what's shown". */
  allSlides: StorySlide[];
  hidden: StorySlideId[];
  onHiddenChange?: (hidden: StorySlideId[]) => void;
  theme: CardTheme;
  onThemeChange: (t: CardTheme) => void;
  profileUrl: string;
  urlLabel: string;
  sourceLabel: string;
  onReplay: () => void;
  /** True for the profile's owner; false: a known visitor; null: unknown. */
  isOwner: boolean | null;
  onUnwrapOwn?: () => void;
  /** Lets the player stop auto-advance and ignore keys while recording. */
  onBusyChange?: (busy: boolean) => void;
}

const PLATFORMS: Array<{ id: SharePlatform; label: string }> = [
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'x', label: 'X' },
  { id: 'bluesky', label: 'Bluesky' },
  { id: 'threads', label: 'Threads' },
];

type Busy = null | 'image' | 'video' | 'video-share' | SharePlatform | 'native';

/** The closing slide: share first, then downloads, then the fine print. */
export function StorySummary(props: StorySummaryProps) {
  const { review, slides, allSlides, hidden, onHiddenChange, theme, onThemeChange, profileUrl, urlLabel, sourceLabel, onReplay, isOwner, onUnwrapOwn, onBusyChange } = props;
  const { user } = useAuth();
  const [fontCss, setFontCss] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [progress, setProgress] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [platform, setPlatform] = useState<SharePlatform>('linkedin');
  const [tone, setTone] = useState<CaptionTone>('grateful');
  const [copied, setCopied] = useState<'caption' | 'names' | 'link' | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const canVideo = useMemo(() => canRecordVideo(), []);
  const canShareVideo = useMemo(() => canShareVideoFile(), []);
  const canNativeShare = typeof navigator !== 'undefined' && 'share' in navigator && 'canShare' in navigator;
  const hideParam = serializeHidden(hidden);
  const knownVisitor = isOwner === false;

  useEffect(() => {
    let cancelled = false;
    embeddedFontCss().then(css => { if (!cancelled) setFontCss(css); }).catch(() => {});
    return () => { cancelled = true; abortRef.current?.abort(); };
  }, []);

  const recording = busy === 'video' || busy === 'video-share';
  useEffect(() => { onBusyChange?.(recording); }, [recording, onBusyChange]);

  const cardSrc = useMemo(() => {
    const svg = renderYearCardSvg(review, { format: 'story', sourceLabel, urlLabel, theme, fontCss });
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [review, sourceLabel, urlLabel, theme, fontCss]);

  const linkFor = (source: CampaignSource) => yearInReviewLink(profileUrl, review.year, source, theme, hideParam || undefined);
  const captionFor = (p: SharePlatform | 'generic') => buildCaption(review, { profileUrl: linkFor(p), platform: p, tone });
  const caption = captionFor(platform);
  const makePng = () => renderYearCardPng(review, { format: 'story', sourceLabel, urlLabel, theme });
  const fileName = cardFileName(review, 'story');
  const coAuthors = review.newCoAuthors;

  const share = async (target: SharePlatform | 'native') => {
    setBusy(target);
    setError(null);
    setNote(null);
    try {
      const source = target === 'native' ? 'generic' : target;
      const res = await shareYearInReview({ platform: target, caption: captionFor(source), url: linkFor(source), png: makePng, fileName });
      trackEvent('year_in_review_share', { year: review.year, format: 'story', channel: target, surface: 'story', theme, tone });
      if (res.method === 'native' && res.imageDownloaded) setNote('No share sheet here, so the image was downloaded.');
      else if (res.method === 'composer') {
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

  const pickPlatform = (p: SharePlatform) => {
    setPlatform(p);
    const t = suggestedTheme(p);
    if (t && t !== theme) onThemeChange(t);
  };

  const primaryShare = () => {
    if (canNativeShare) share('native');
    else setPanelOpen(o => !o);
  };

  const copyLink = () => {
    copyText(linkFor('dm'), 'link');
    trackEvent('year_in_review_share', { year: review.year, format: 'story', channel: 'link', surface: 'story', theme, tone });
  };

  const copyText = async (text: string, what: 'caption' | 'names' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(c => (c === what ? null : c)), 2000);
    } catch {
      setError('Could not copy automatically. Select the text and copy it.');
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

  /**
   * Record the story and hand the MP4 to the share sheet with the caption
   * (which carries the link). Where the sheet takes no video files, or the
   * browser only records WebM, save the video and copy the caption instead.
   */
  const shareVideo = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy('video-share');
    setProgress(0);
    setError(null);
    setNote(null);
    const text = captionFor('generic');
    try {
      const { blob, format } = await recordStoryVideo({ review, slides, theme, urlLabel, sourceLabel, onProgress: setProgress, signal: controller.signal });
      const name = videoFileName(review, format.ext);
      const file = new File([blob], name, { type: `video/${format.ext}` });
      const native = format.ext === 'mp4' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
      if (native) {
        try {
          await navigator.share({ files: [file], title: `My ${review.year} in research`, text });
        } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') return;
          throw e;
        }
      } else {
        downloadBlob(blob, name);
        let copiedCaption = false;
        try { await navigator.clipboard.writeText(text); copiedCaption = true; } catch { /* clipboard blocked */ }
        setNote(copiedCaption
          ? 'Video saved and caption copied. Attach the video and paste the caption.'
          : 'Video saved. Attach it to your post.');
      }
      trackEvent('year_in_review_share', { year: review.year, format: 'story', channel: 'video', surface: 'story', theme, tone, method: native ? 'native' : 'download', ext: format.ext });
    } catch (e) {
      if (!(e instanceof RecordingCancelled)) setError(e instanceof Error ? e.message : 'Could not share the video.');
    } finally {
      abortRef.current = null;
      setBusy(null);
    }
  };

  const toggleHidden = (id: StorySlideId) => {
    onHiddenChange?.(hidden.includes(id) ? hidden.filter(h => h !== id) : [...hidden, id]);
  };

  const disabled = busy !== null;
  const btn = 'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-transform disabled:opacity-60';
  const hero = `${btn} min-h-[56px] w-full px-4 text-lg bg-[var(--s-text)] text-[color:var(--s-bg1)] shadow-xl hover:scale-[1.02] active:scale-[0.99]`;
  const heroAlt = `${btn} min-h-[52px] w-full px-4 text-base bg-[var(--s-accent)] text-[color:var(--s-bg1)] shadow-lg hover:scale-[1.02]`;
  const ghost = `${btn} min-h-[44px] px-3 text-sm border border-[color:var(--s-muted)] bg-[var(--s-bg1)] text-[color:var(--s-text)] hover:bg-[var(--s-bg2)]`;
  const chip = (on: boolean) => `min-h-[40px] rounded-full border px-3 text-xs font-semibold ${on ? 'border-[color:var(--s-text)] bg-[var(--s-text)] text-[color:var(--s-bg1)]' : 'border-[color:var(--s-muted)] bg-[var(--s-bg1)] text-[color:var(--s-text)]'}`;
  const durationS = Math.round(buildTimeline(videoStorySlides(slides)).totalMs / 1000);

  const unwrapButton = onUnwrapOwn && (
    <button type="button" onClick={onUnwrapOwn} disabled={disabled} className={knownVisitor ? hero : heroAlt}>
      <Search className="h-5 w-5" aria-hidden="true" />
      {SUMMARY_COPY.visitorCta}
    </button>
  );

  return (
    <div className="absolute inset-0 overflow-y-auto overscroll-contain px-[6cqw] pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(72px,24cqw)]">
      <h2 className="story-in text-[8cqw] font-bold leading-tight tracking-[-0.02em]">{SUMMARY_COPY.title(review.year)}</h2>
      <img
        src={cardSrc}
        width={1080}
        height={1920}
        alt={`${review.name}'s ${review.year} in review card`}
        className="story-pop mx-auto mt-3 block h-auto w-[40cqw] max-w-[200px] max-h-[30vh] object-contain rounded-xl shadow-2xl ring-1 ring-black/10"
      />
      <a href={linkFor('generic')} className="mx-auto mt-2 block w-fit max-w-full truncate rounded-full bg-[var(--s-bg1)] px-3 py-1 text-center text-sm font-semibold text-[color:var(--s-accent)] underline-offset-2 hover:underline">
        {urlLabel}
      </a>

      <div className="mx-auto mt-4 max-w-sm space-y-2">
        {knownVisitor && unwrapButton}
        <button type="button" onClick={primaryShare} disabled={disabled} aria-expanded={canNativeShare ? undefined : panelOpen} className={knownVisitor ? heroAlt : hero}>
          {busy === 'native' ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Share2 className="h-5 w-5" aria-hidden="true" />}
          {SUMMARY_COPY.cta}
        </button>
        <button type="button" onClick={copyLink} className={`${ghost} w-full`}>
          {copied === 'link' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />}
          {copied === 'link' ? 'Link copied' : 'Copy link to send to friends'}
        </button>
        {canNativeShare && (
          <button type="button" onClick={() => setPanelOpen(o => !o)} aria-expanded={panelOpen} className="w-full min-h-[40px] text-center text-xs font-semibold underline underline-offset-2">
            Pick a platform and caption
          </button>
        )}

        {panelOpen && (
          <div className="story-in space-y-3 rounded-xl bg-black/20 p-3 text-[color:var(--s-text)] backdrop-blur-sm">
            <div role="radiogroup" aria-label="Platform" className="flex flex-wrap gap-1.5">
              {PLATFORMS.map(p => (
                <button key={p.id} type="button" role="radio" aria-checked={platform === p.id} onClick={() => pickPlatform(p.id)} className={chip(platform === p.id)}>{p.label}</button>
              ))}
            </div>
            <div role="radiogroup" aria-label="Caption tone" className="flex flex-wrap gap-1.5">
              {CAPTION_TONES.map(t => (
                <button key={t.id} type="button" role="radio" aria-checked={tone === t.id} title={t.hint} onClick={() => setTone(t.id)} className={chip(tone === t.id)}>{t.label}</button>
              ))}
            </div>
            <label className="block">
              <span className="sr-only">Caption</span>
              <textarea readOnly value={caption} rows={5} className="w-full rounded-lg border border-[color:var(--s-muted)] bg-[var(--s-bg1)] p-2 text-xs leading-snug text-[color:var(--s-text)]" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => copyText(caption, 'caption')} className={ghost}>
                {copied === 'caption' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                {copied === 'caption' ? 'Copied' : 'Copy caption'}
              </button>
              <button type="button" onClick={() => share(platform)} disabled={disabled} className={`${btn} min-h-[44px] px-3 text-sm bg-[var(--s-text)] text-[color:var(--s-bg1)]`}>
                {busy === platform ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                Post on {PLATFORMS.find(p => p.id === platform)?.label}
              </button>
            </div>
            {coAuthors.length > 0 && (
              <div className="rounded-lg border border-dashed border-[color:var(--s-muted)] p-2">
                <p className="text-xs font-semibold">Tag your co-authors? They&rsquo;re on your card.</p>
                <p className="mt-1 text-xs text-[color:var(--s-muted)]">{coAuthors.join(', ')}</p>
                <button type="button" onClick={() => copyText(coAuthors.join(', '), 'names')} className="mt-1 inline-flex min-h-[40px] items-center gap-1 text-xs font-semibold underline underline-offset-2">
                  {copied === 'names' ? 'Names copied' : 'Copy names'}
                </button>
                <p className="text-[11px] text-[color:var(--s-muted)]">We never tag or notify anyone. You decide who to mention.</p>
              </div>
            )}
          </div>
        )}

        {!knownVisitor && unwrapButton}

        {canVideo && (
          <button type="button" onClick={shareVideo} disabled={disabled} className={`${ghost} w-full`}>
            {busy === 'video-share' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
            {canShareVideo ? 'Share video' : 'Save video and copy caption'}
          </button>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1">
          {canVideo && (
            <button type="button" onClick={downloadVideo} disabled={disabled} className={ghost} aria-label="Download video">
              {busy === 'video' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Film className="h-4 w-4" aria-hidden="true" />}
              Video
            </button>
          )}
          <button type="button" onClick={downloadImage} disabled={disabled} className={`${ghost} ${canVideo ? '' : 'col-span-2'}`} aria-label="Download image">
            {busy === 'image' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
            Image
          </button>
        </div>

        {recording && (
          <div className="rounded-lg bg-black/30 p-3 text-white" role="status">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span>Recording your video… {Math.round(progress * 100)}%</span>
              <button type="button" onClick={() => abortRef.current?.abort()} className="inline-flex min-h-[40px] items-center gap-1 rounded-md px-2 font-semibold hover:bg-white/10">
                <XIcon className="h-3.5 w-3.5" aria-hidden="true" /> Cancel
              </button>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/25">
              <div className="h-full origin-left scale-x-[var(--p)] rounded-full bg-white transition-transform duration-200" style={{ ['--p' as string]: String(progress) }} />
            </div>
            <p className="mt-1 text-[11px] opacity-80">Keep this tab open. It records in real time ({durationS} seconds).</p>
          </div>
        )}
        {note && <p role="status" className="text-center text-xs text-[color:var(--s-muted)]">{note}</p>}
        {error && <p role="alert" className="rounded-md bg-black/60 px-2 py-1 text-center text-xs text-white">{error}</p>}

        <ThemePicker value={theme} onChange={onThemeChange} tone={theme === 'light' || theme === 'sport' ? 'page' : 'onDark'} className="pt-2" />

        {onHiddenChange && (
          <details className="rounded-lg bg-black/15 px-3 py-1 text-sm">
            <summary className="flex min-h-[40px] cursor-pointer items-center gap-2 font-semibold">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Edit what&rsquo;s shown
            </summary>
            <p className="text-xs text-[color:var(--s-muted)]">Unticked slides leave the story, the video and the card. Your shared link keeps the choice.</p>
            <ul className="mt-1 pb-2">
              {HIDEABLE_SLIDES.filter(h => allSlides.some(s => s.id === h.id)).map(h => (
                <li key={h.id}>
                  <label className="flex min-h-[40px] cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={!hidden.includes(h.id)} onChange={() => toggleHidden(h.id)} className="h-4 w-4" />
                    {h.label}
                  </label>
                </li>
              ))}
            </ul>
          </details>
        )}

        {!user && (
          <p className="text-center text-sm text-[color:var(--s-muted)]">
            Keep this at your own link and fix anything that is off.{' '}
            <button
              type="button"
              onClick={() => openAuthDialog({ signUp: true, context: isOwner === false ? 'story-visitor' : 'story' })}
              className="font-semibold underline underline-offset-2 text-[color:var(--s-text)] min-h-[40px]"
            >
              Create a free account
            </button>
          </p>
        )}
        <button type="button" onClick={onReplay} disabled={disabled} className="mx-auto flex min-h-[40px] items-center gap-1.5 text-sm font-semibold opacity-80 hover:opacity-100">
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Replay
        </button>
        {!canVideo && <p className="text-center text-[11px] text-[color:var(--s-muted)]">This browser cannot record video. The image works everywhere.</p>}
      </div>
    </div>
  );
}
