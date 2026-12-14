import { useEffect, useRef, useState } from 'react';
import { Share2, Check, Code, Download, ExternalLink, BadgeCheck, Link, FileText, Mail, Loader2, Sparkles } from 'lucide-react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { trackEvent } from '../lib/analytics';
import { OrcidIcon } from './OrcidIcon';
import { withRef } from '../lib/entryAttribution';
import type { Author, CoAuthorGeoData } from '../types/scholar';

interface ProfileActionsProps {
  data: Author;
  scholarId: string;
  claimAuthorId: string;
  signedIn: boolean;
  claimedSlug: string | null;
  claimedByCurrentUser: boolean;
  claimedVerified: boolean;
  prefetchedGeo: { mainAuthor: CoAuthorGeoData | null; coAuthors: CoAuthorGeoData[] } | null;
  onEmbed: () => void;
  onYearInReview: () => void;
  onClaim: () => void;
  onCorrect: () => void;
}

/** Share / embed / PDF / claim pills under the profile name. */
export function ProfileActions({
  data,
  scholarId,
  claimAuthorId,
  signedIn,
  claimedSlug,
  claimedByCurrentUser,
  claimedVerified,
  prefetchedGeo,
  onEmbed,
  onYearInReview,
  onClaim,
  onCorrect,
}: ProfileActionsProps) {
  const [copied, setCopied] = useState(false);
  const shareButtonRef = useRef<HTMLButtonElement>(null);
  const [showShareMenu, setShowShareMenu] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);

  useEffect(() => {
    if (!exportError) return;
    const t = setTimeout(() => setExportError(null), 5000);
    return () => clearTimeout(t);
  }, [exportError]);

  useEffect(() => {
    if (!shareError) return;
    const t = setTimeout(() => setShareError(null), 8000);
    return () => clearTimeout(t);
  }, [shareError]);

  // Escape closes the share menu (the trap returns focus to its button); a
  // click or tap anywhere outside closes it without an overlay that would
  // swallow clicks on the neighbouring PDF / ORCID buttons.
  const closeShareMenu = () => setShowShareMenu(false);
  const shareMenuRef = useFocusTrap<HTMLDivElement>(closeShareMenu, showShareMenu);
  useEffect(() => {
    if (!showShareMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (shareMenuRef.current?.contains(t) || shareButtonRef.current?.contains(t)) return;
      setShowShareMenu(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [showShareMenu, shareMenuRef]);

  // Shared links carry ?ref=share so the visits they bring are attributable.
  const shareUrl = () => withRef(window.location.href, 'share');
  const logShare = (channel: string) => trackEvent('share_click', { channel, is_owner: claimedByCurrentUser, context: 'profile' });

  const handleShare = async () => {
    logShare('copy');
    const url = shareUrl();
    setShowShareMenu(false);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Insecure context, denied permission or an old browser: show the link
      // so it can still be copied by hand.
      setShareError(`Couldn't copy automatically. The link is: ${url}`);
    }
  };

  return (
    <>
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <button
          ref={shareButtonRef}
          onClick={() => setShowShareMenu(!showShareMenu)}
          aria-haspopup="menu"
          aria-expanded={showShareMenu}
          aria-controls="profile-share-menu"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1f5c5c] dark:text-[#5bbdbd] hover:text-[#143f3f] bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 hover:bg-[#d5ecec] dark:hover:bg-[#2d7d7d]/30 px-3 py-3 sm:py-1 rounded-full transition-colors"
        >
          {copied ? <Check className="h-3 w-3" /> : <Share2 className="h-3 w-3" />}
          {copied ? 'Link copied!' : 'Share profile'}
        </button>
        {showShareMenu && (
          <>
            <div ref={shareMenuRef} id="profile-share-menu" role="menu" aria-label="Share profile" className="absolute left-0 top-full mt-1 z-50 bg-white dark:bg-slate-800 rounded-lg shadow-lg border border-gray-200 dark:border-slate-700 py-1 min-w-[180px]">
              <button role="menuitem" onClick={handleShare} className="w-full flex items-center gap-2 px-3 py-2.5 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700">
                <Link className="h-3 w-3" /> Copy link
              </button>
              <button onClick={() => {
                // share-offsite takes only a URL; the card text comes from our OG tags
                logShare('linkedin');
                window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl())}`, '_blank', 'width=600,height=400');
                setShowShareMenu(false);
              }} role="menuitem" className="w-full flex items-center gap-2 px-3 py-2.5 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700">
                <ExternalLink className="h-3 w-3" /> Share on LinkedIn
              </button>
              <button onClick={() => {
                const text = `${data.name}'s research profile — ${data.totalCitations.toLocaleString()} citations, h-index ${data.hIndex}`;
                logShare('x');
                window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl())}`, '_blank', 'width=600,height=400');
                setShowShareMenu(false);
              }} role="menuitem" className="w-full flex items-center gap-2 px-3 py-2.5 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700">
                <ExternalLink className="h-3 w-3" /> Share on X
              </button>
              <button onClick={() => {
                const subject = `${data.name} — Research Profile`;
                const body = `Check out ${data.name}'s research profile on ScholarFolio:\n\n${data.affiliation}\n${data.totalCitations.toLocaleString()} citations · h-index ${data.hIndex}\n\n${shareUrl()}`;
                logShare('email');
                window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
                setShowShareMenu(false);
              }} role="menuitem" className="w-full flex items-center gap-2 px-3 py-2.5 sm:py-1.5 min-h-[40px] sm:min-h-0 text-xs text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-slate-700">
                <Mail className="h-3 w-3" /> Send via email
              </button>
            </div>
          </>
        )}
      </div>
      {scholarId && (
        <button
          onClick={onEmbed}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1f5c5c] dark:text-[#5bbdbd] hover:text-[#143f3f] bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 hover:bg-[#d5ecec] dark:hover:bg-[#2d7d7d]/30 px-3 py-3 sm:py-1 rounded-full transition-colors"
        >
          <Code className="h-3 w-3" />
          Embed
        </button>
      )}
      <button
        onClick={onYearInReview}
        title="A shareable one-page card of this year's research, for LinkedIn, X, Bluesky or Threads"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1f5c5c] dark:text-[#5bbdbd] hover:text-[#143f3f] bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 hover:bg-[#d5ecec] dark:hover:bg-[#2d7d7d]/30 px-3 py-3 sm:py-1 rounded-full transition-colors"
      >
        <Sparkles className="h-3 w-3" aria-hidden="true" />
        Year in review
      </button>
      <button
        onClick={async () => {
          if (!data || exportingPdf) return;
          setExportingPdf(true);
          try {
            const { exportProfilePdf } = await import('../utils/pdfExport');
            await exportProfilePdf(data, scholarId || undefined, prefetchedGeo);
          } catch (err) {
            const { logCaughtError } = await import('../lib/errorLogger');
            logCaughtError(err, 'profile', 'ProfileView', 'export-pdf');
            setExportError('PDF export failed. Please try again. (SF-PDF)');
          } finally {
            setExportingPdf(false);
          }
        }}
        disabled={exportingPdf}
        aria-busy={exportingPdf}
        aria-live="polite"
        title="Download this profile as a PDF (takes about 10-15 seconds)"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1f5c5c] dark:text-[#5bbdbd] hover:text-[#143f3f] bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 hover:bg-[#d5ecec] dark:hover:bg-[#2d7d7d]/30 px-3 py-3 sm:py-1 rounded-full transition-colors disabled:opacity-70 disabled:cursor-wait"
      >
        {exportingPdf ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Download className="h-3 w-3" aria-hidden="true" />}
        {exportingPdf ? 'Preparing PDF…' : 'PDF'}
      </button>
      {claimedSlug ? (
        <span className="inline-flex items-center gap-1.5 text-xs text-emerald-800 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-3 py-3 sm:py-1 rounded-full font-medium">
          <BadgeCheck className="h-3.5 w-3.5" />
          {claimedByCurrentUser ? (
            <a href={`/${claimedSlug}`} className="hover:underline">scholarfolio.org/{claimedSlug}</a>
          ) : (
            'Verified profile'
          )}
        </span>
      ) : signedIn && claimAuthorId ? (
        <button
          onClick={onClaim}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1f5c5c] dark:text-[#5bbdbd] hover:text-[#143f3f] bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 hover:bg-[#d5ecec] dark:hover:bg-[#2d7d7d]/30 px-3 py-3 sm:py-1 rounded-full transition-colors"
        >
          <Link className="h-3 w-3" />
          Claim profile
        </button>
      ) : null}
      {claimedByCurrentUser && claimedVerified && (
        <button
          onClick={onCorrect}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1f5c5c] dark:text-[#5bbdbd] hover:text-[#143f3f] bg-[#eaf4f4] dark:bg-[#2d7d7d]/20 hover:bg-[#d5ecec] dark:hover:bg-[#2d7d7d]/30 px-3 py-3 sm:py-1 rounded-full transition-colors"
        >
          <FileText className="h-3 w-3" />
          Edit profile
        </button>
      )}
      {data.openAccess?.orcid && (
        <a
          href={`https://orcid.org/${data.openAccess.orcid}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-xs text-[#4d6b0f] dark:text-[#b5d64f] hover:text-[#3b5309] bg-[#f3f9e8] dark:bg-[#a6ce39]/15 hover:bg-[#e8f2d4] px-3 py-3 sm:py-1 rounded-full transition-colors font-medium"
          title="View ORCID profile"
        >
          <OrcidIcon className="h-3 w-3" />
          ORCID
          <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </div>
    {exportError && (
      <p className="text-xs text-red-600 dark:text-red-400 mt-1" role="alert">{exportError}</p>
    )}
    {shareError && (
      <p className="text-xs text-amber-700 dark:text-amber-400 mt-1 break-all" role="alert">{shareError}</p>
    )}
    </>
  );
}
