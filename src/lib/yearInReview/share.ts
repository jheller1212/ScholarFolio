import { downloadBlob } from './export';

/**
 * Posting the year card. Intent URLs can prefill text but never attach an
 * image, so:
 *  - mobile (Web Share with files): the system share sheet gets the PNG and the
 *    caption, and the user picks the app;
 *  - desktop: the platform's composer opens prefilled with the caption, and the
 *    PNG goes to the clipboard (paste into the post) or, where the browser
 *    can't put images on the clipboard (Firefox), into Downloads.
 */
export type SharePlatform = 'linkedin' | 'x' | 'bluesky' | 'threads';

export interface ShareResult {
  method: 'native' | 'composer';
  imageCopied: boolean;
  imageDownloaded: boolean;
}

export interface ShareOptions {
  platform: SharePlatform | 'native';
  caption: string;
  /** The tagged profile link (normally already in the caption). */
  url: string;
  png: () => Promise<Blob>;
  fileName: string;
}

/**
 * Composer prefilled with the caption. LinkedIn's share-offsite endpoint only
 * takes a URL and opens an empty post, so it uses the feed composer instead,
 * which accepts text.
 */
export function composerUrl(platform: SharePlatform, caption: string, url: string): string {
  const text = encodeURIComponent(caption.includes(url) ? caption : `${caption} ${url}`.trim());
  switch (platform) {
    case 'linkedin': return `https://www.linkedin.com/feed/?shareActive=true&text=${text}`;
    case 'x': return `https://twitter.com/intent/tweet?text=${text}`;
    case 'bluesky': return `https://bsky.app/intent/compose?text=${text}`;
    case 'threads': return `https://www.threads.net/intent/post?text=${text}`;
  }
}

type ShareNavigator = Navigator & { canShare?: (data: ShareData) => boolean };

/** Whether the system share sheet can take a PNG; checked synchronously in the click. */
function canShareFiles(fileName: string): boolean {
  const nav = navigator as ShareNavigator;
  if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function' || typeof File === 'undefined') return false;
  try {
    return nav.canShare({ files: [new File([new Uint8Array(0)], fileName, { type: 'image/png' })] });
  } catch {
    return false;
  }
}

/** Phones and tablets, where the share sheet is the natural way to post. */
function isMobileLike(): boolean {
  const uaData = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (uaData?.mobile) return true;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) return true;
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}

/**
 * Starts the clipboard write synchronously (inside the click, while the page
 * still has focus) with a promised blob, which Safari requires and Chrome
 * accepts. Resolves false where images can't go on the clipboard.
 */
function copyImage(blob: Promise<Blob>): Promise<boolean> {
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) return Promise.resolve(false);
    if (typeof ClipboardItem.supports === 'function' && !ClipboardItem.supports('image/png')) return Promise.resolve(false);
    return navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => true, () => false);
  } catch {
    return Promise.resolve(false);
  }
}

async function shareNatively(opts: ShareOptions): Promise<ShareResult> {
  // Some apps drop the text when a file is shared; keep the caption pasteable.
  navigator.clipboard?.writeText?.(opts.caption).catch(() => {});
  const blob = await opts.png();
  const file = new File([blob], opts.fileName, { type: 'image/png' });
  try {
    await navigator.share({ files: [file], text: opts.caption });
    return { method: 'native', imageCopied: false, imageDownloaded: false };
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      return { method: 'native', imageCopied: false, imageDownloaded: false }; // user closed the sheet
    }
    // Refused (e.g. the click's activation expired while rendering): keep the image.
    downloadBlob(blob, opts.fileName);
    return { method: 'native', imageCopied: false, imageDownloaded: true };
  }
}

/**
 * Call directly from the click handler: everything that needs the user's
 * activation (share sheet check, clipboard write, popup) starts before the
 * first await.
 */
export async function shareYearInReview(opts: ShareOptions): Promise<ShareResult> {
  const wantsSheet = opts.platform === 'native' || isMobileLike();
  if (wantsSheet && canShareFiles(opts.fileName)) return shareNatively(opts);

  if (opts.platform === 'native') {
    // No share sheet here (most desktops): hand over the file instead.
    downloadBlob(await opts.png(), opts.fileName);
    return { method: 'native', imageCopied: false, imageDownloaded: true };
  }

  const pngPromise = opts.png();
  const copied = copyImage(pngPromise);
  // Open the window inside the click so popup blockers allow it, and point it
  // at the composer once the image is ready (pasting needs the clipboard set).
  const win = window.open('about:blank', '_blank', 'width=720,height=720');
  if (win) win.opener = null;

  let imageCopied = await copied;
  let imageDownloaded = false;
  if (!imageCopied) {
    try {
      downloadBlob(await pngPromise, opts.fileName);
      imageDownloaded = true;
    } catch {
      imageCopied = false; // rendering failed; the composer still opens with the caption
    }
  }

  const target = composerUrl(opts.platform, opts.caption, opts.url);
  if (win && !win.closed) win.location.href = target;
  else window.open(target, '_blank', 'noopener,noreferrer');
  return { method: 'composer', imageCopied, imageDownloaded };
}


/** Whether the share sheet here takes an MP4 file (most phones do, most desktops don't). */
export function canShareVideoFile(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function' || typeof navigator.share !== 'function' || typeof File === 'undefined') return false;
  try {
    return navigator.canShare({ files: [new File([], 'story.mp4', { type: 'video/mp4' })] });
  } catch {
    return false;
  }
}
