import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Download, Share2, Copy, Check, Loader2, Gift, Play } from 'lucide-react';
import type { Author } from '../types/scholar';
import { availableReviewYears, buildCaption, computeYearInReview, type CaptionOptions } from '../lib/yearInReview/compute';
import { CARD_SIZES, renderYearCardSvg, type CardFormat, type CardTheme } from '../lib/yearInReview/card';
import { cardFileName, downloadBlob, embeddedFontCss, renderYearCardPng } from '../lib/yearInReview/export';
import { shareYearInReview, type SharePlatform, type ShareResult } from '../lib/yearInReview/share';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { trackEvent } from '../lib/analytics';
import { yearInReviewLink } from '../lib/yearInReview/links';
import { ThemePicker } from './yearInReview/ThemePicker';
import { maskReview, type StorySlideId } from '../lib/yearInReview/slides';

interface YearInReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  author: Author;
  /** Canonical public URL of this profile (vanity slug when claimed). */
  profileUrl: string;
  /** e.g. "Google Scholar" or "OpenAlex". */
  sourceName: string;
  /** Date the data was fetched, for the card footer. */
  dataAsOf?: Date | null;
  /** Year to open on (from a shared ?review=YYYY link). */
  initialYear?: number;
  /** Card theme for the preview, the PNG and the shared link's preview. */
  theme?: CardTheme;
  /** Called when the visitor picks a theme; without it the choice stays local. */
  onThemeChange?: (theme: CardTheme) => void;
  /** Opens the animated story for the selected year. */
  onPlay?: (year: number) => void;
  /** Story slides the researcher left out; their facts leave the card too. */
  hidden?: StorySlideId[];
}

type Platform = NonNullable<CaptionOptions['platform']>;

const FORMATS: Array<{ id: CardFormat; label: string; hint: string }> = [
  { id: 'square', label: 'Square', hint: 'LinkedIn, Instagram, Threads' },
  { id: 'landscape', label: 'Wide', hint: 'X, Bluesky, link previews' },
  { id: 'story', label: 'Story', hint: 'Instagram and LinkedIn stories' },
];

const PLATFORMS: Array<{ id: SharePlatform; label: string }> = [
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'x', label: 'X' },
  { id: 'bluesky', label: 'Bluesky' },
  { id: 'threads', label: 'Threads' },
];

function shareMessage(r: ShareResult): string {
  if (r.imageCopied) return 'Card copied. Paste it into your post with Ctrl+V / Cmd+V.';
  if (r.imageDownloaded) return 'Card downloaded, attach it to your post.';
  if (r.method === 'native') return 'Card handed to your share sheet.';
  return 'Composer opened. Download the card and attach it to your post.';
}

function formatDate(d: Date): string {
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * "Your year in research": a Spotify-Wrapped-style card any researcher can
 * download and post. Free, no account needed, computed from the profile that
 * is already on screen. Honest by construction: every number on the card is
 * also on the profile page, labelled with its source and date.
 */
export function YearInReviewModal({ isOpen, onClose, author, profileUrl, sourceName, dataAsOf, initialYear, theme: themeProp = 'dark', onThemeChange, onPlay, hidden }: YearInReviewModalProps) {
  const [localTheme, setLocalTheme] = useState<CardTheme>(themeProp);
  const theme = onThemeChange ? themeProp : localTheme;
  const pickTheme = (t: CardTheme) => { setLocalTheme(t); onThemeChange?.(t); };
  const years = useMemo(() => availableReviewYears(author), [author]);
  const [year, setYear] = useState<number>(initialYear && years.includes(initialYear) ? initialYear : years[0]);
  const [format, setFormat] = useState<CardFormat>('square');
  const [platform, setPlatform] = useState<Platform>('linkedin');
  const [fontCss, setFontCss] = useState<string>('');
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const trapRef = useFocusTrap<HTMLDivElement>(onClose, isOpen);

  const review = useMemo(() => maskReview(computeYearInReview(author, year), hidden ?? []), [author, year, hidden]);
  const urlLabel = profileUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const sourceLabel = `Data: ${sourceName}${dataAsOf ? `, ${formatDate(dataAsOf)}` : ''}`;
  const linkFor = (source: Platform) => yearInReviewLink(profileUrl, year, source, theme);
  const caption = useMemo(
    () => buildCaption(review, { profileUrl: yearInReviewLink(profileUrl, year, platform, theme), platform }),
    [review, profileUrl, year, platform, theme]
  );

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    embeddedFontCss().then(css => { if (!cancelled) setFontCss(css); });
    trackEvent('year_in_review_open', { year, source: sourceName });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- log once per open
  }, [isOpen]);

  const previewSvg = useMemo(
    () => renderYearCardSvg(review, { format, sourceLabel, urlLabel, theme, fontCss }),
    [review, format, sourceLabel, urlLabel, theme, fontCss]
  );
  const previewSrc = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(previewSvg)}`, [previewSvg]);
  const { width, height } = CARD_SIZES[format];

  if (!isOpen) return null;

  const makePng = () => renderYearCardPng(review, { format, sourceLabel, urlLabel, theme });

  const showToast = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(t => (t === message ? null : t)), 6000);
  };

  const handleDownload = async () => {
    setBusy('download');
    setError(null);
    try {
      const blob = await makePng();
      downloadBlob(blob, cardFileName(review, format));
      trackEvent('year_in_review_download', { year, format });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the image.');
    } finally {
      setBusy(null);
    }
  };

  // Not async before the share call: the share sheet, clipboard and popup all
  // need the click's user activation.
  const handleNativeShare = async () => {
    setBusy('share');
    setError(null);
    try {
      const result = await shareYearInReview({
        platform: 'native', caption, url: linkFor(platform), png: makePng, fileName: cardFileName(review, format),
      });
      showToast(shareMessage(result));
      trackEvent('year_in_review_share', { year, format, theme, channel: result.imageDownloaded ? 'download' : 'native' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not share the image.');
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(caption);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      trackEvent('year_in_review_copy', { year, platform });
    } catch {
      setError('Could not copy automatically. Select the text above and copy it.');
    }
  };

  const handlePost = async (p: typeof PLATFORMS[number]) => {
    setError(null);
    const url = linkFor(p.id);
    try {
      const result = await shareYearInReview({
        platform: p.id,
        caption: buildCaption(review, { profileUrl: url, platform: p.id }),
        url,
        png: makePng,
        fileName: cardFileName(review, format),
      });
      showToast(shareMessage(result));
      trackEvent('year_in_review_share', { year, format, theme, channel: p.id, method: result.method, image: result.imageCopied ? 'clipboard' : result.imageDownloaded ? 'download' : 'none' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the post composer.');
    }
  };

  const canNativeShare = typeof navigator !== 'undefined' && 'share' in navigator && 'canShare' in navigator;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4" onClick={onClose}>
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="yir-title"
        className="w-full sm:max-w-4xl max-h-[95vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl shadow-2xl border border-gray-200 dark:border-slate-700"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 p-5 border-b border-gray-100 dark:border-slate-800">
          <div>
            <h2 id="yir-title" className="flex items-center gap-2 text-lg font-semibold text-gray-900 dark:text-white">
              <Gift className="h-5 w-5 text-[#2d7d7d]" aria-hidden="true" />
              {review.year} in review
            </h2>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
              A one-page card of your research year, ready to post. Free for every researcher.
            </p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 -m-2 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-gray-100 dark:hover:bg-slate-800 min-w-[40px] min-h-[40px]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid md:grid-cols-[1fr_300px] gap-6 p-5">
          <div>
            <div className="rounded-xl overflow-hidden bg-slate-900 shadow-inner mx-auto" style={{ maxWidth: format === 'story' ? 320 : '100%' }}>
              <img src={previewSrc} width={width} height={height} alt={`Preview of ${review.name}'s ${review.year} in review card`} className="w-full h-auto block" />
            </div>
            <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
              Every figure is also on this profile page. Numbers are context, not a verdict; the citation count for the current year is a running total.
            </p>
          </div>

          <div className="space-y-5">
            {onPlay && (
              <button type="button" onClick={() => onPlay(year)} className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#1f5c5c] to-[#3d9494] text-white px-4 py-2.5 text-sm font-semibold shadow-btn-lift hover:opacity-95 min-h-[44px]">
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                Play your year
              </button>
            )}
            {years.length > 1 && (
              <div>
                <label htmlFor="yir-year" className="block text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">Year</label>
                <select id="yir-year" value={year} onChange={e => setYear(Number(e.target.value))} className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-gray-900 dark:text-white px-3 py-2 text-sm min-h-[40px]">
                  {years.map(y => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
            )}

            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">Theme</p>
              <ThemePicker value={theme} onChange={pickTheme} />
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">Format</p>
              <div role="radiogroup" aria-label="Card format" className="grid grid-cols-3 gap-2">
                {FORMATS.map(f => (
                  <button key={f.id} role="radio" aria-checked={format === f.id} onClick={() => setFormat(f.id)} title={f.hint}
                    className={`rounded-lg border px-2 py-2 text-sm min-h-[40px] ${format === f.id ? 'border-[#2d7d7d] bg-[#2d7d7d]/10 text-[#1f5c5c] dark:text-[#8fd3d3]' : 'border-gray-300 dark:border-slate-600 text-gray-700 dark:text-gray-200'}`}>
                    {f.label}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{FORMATS.find(f => f.id === format)?.hint}</p>
            </div>

            <div className="space-y-2">
              <button onClick={handleDownload} disabled={busy !== null} className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#2d7d7d] text-white px-4 py-2.5 text-sm font-medium hover:bg-[#256868] disabled:opacity-60 min-h-[44px]">
                {busy === 'download' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
                Download PNG
              </button>
              {canNativeShare && (
                <button onClick={handleNativeShare} disabled={busy !== null} className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 dark:border-slate-600 px-4 py-2.5 text-sm font-medium text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-slate-800 disabled:opacity-60 min-h-[44px]">
                  {busy === 'share' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
                  Share image…
                </button>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="yir-caption" className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">Caption</label>
                <div role="radiogroup" aria-label="Caption style" className="flex gap-1">
                  {PLATFORMS.map(p => (
                    <button key={p.id} role="radio" aria-checked={platform === p.id} onClick={() => setPlatform(p.id)}
                      className={`px-2 py-1 rounded text-xs min-h-[28px] ${platform === p.id ? 'bg-[#2d7d7d] text-white' : 'bg-gray-100 dark:bg-slate-800 text-gray-700 dark:text-gray-200'}`}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <textarea id="yir-caption" readOnly value={caption} rows={6} className="w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-gray-50 dark:bg-slate-800 text-gray-900 dark:text-gray-100 px-3 py-2 text-sm" />
              <div className="mt-2 flex flex-wrap gap-2">
                <button onClick={handleCopy} className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-slate-600 px-3 py-2 text-sm text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-slate-800 min-h-[40px]">
                  {copied ? <Check className="h-4 w-4 text-green-600" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                  {copied ? 'Copied' : 'Copy caption'}
                </button>
                {PLATFORMS.map(p => (
                  <button key={p.id} onClick={() => handlePost(p)} className="rounded-lg border border-gray-300 dark:border-slate-600 px-3 py-2 text-sm text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-slate-800 min-h-[40px]">
                    Post on {p.label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                Posting opens the composer with this caption and copies the card, ready to paste (or downloads it where copying images isn't supported). The link in the caption opens this profile with the card.
              </p>
            </div>

            {toast && <p role="status" className="text-sm text-[#1f5c5c] dark:text-[#8fd3d3]">{toast}</p>}
            {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
