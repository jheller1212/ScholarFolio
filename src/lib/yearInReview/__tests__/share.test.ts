import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock('../export', () => ({ downloadBlob }));

const { composerUrl, shareYearInReview } = await import('../share');

const CAPTION = 'My 2026 in research: 3 new papers. https://scholarfolio.org/ada?review=2026&utm_source=x #YearInReview';
const URL_ = 'https://scholarfolio.org/ada?review=2026&utm_source=x';
const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 Safari/537.36';
const MOBILE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148 Safari/604.1';

describe('composerUrl', () => {
  it('prefills the LinkedIn feed composer with the caption (not the empty share-offsite post)', () => {
    const u = new URL(composerUrl('linkedin', CAPTION, URL_));
    expect(u.origin + u.pathname).toBe('https://www.linkedin.com/feed/');
    expect(u.searchParams.get('shareActive')).toBe('true');
    expect(u.searchParams.get('text')).toBe(CAPTION);
  });
  it.each([
    ['x', 'https://twitter.com/intent/tweet'],
    ['bluesky', 'https://bsky.app/intent/compose'],
    ['threads', 'https://www.threads.net/intent/post'],
  ] as const)('builds the %s intent with the caption as text', (platform, base) => {
    const u = new URL(composerUrl(platform, CAPTION, URL_));
    expect(u.origin + u.pathname).toBe(base);
    expect(u.searchParams.get('text')).toBe(CAPTION);
  });
  it('encodes the tagged link so its own query survives', () => {
    expect(composerUrl('x', CAPTION, URL_)).toContain(encodeURIComponent('?review=2026&utm_source=x'));
  });
  it('appends the link when the caption lacks it', () => {
    expect(new URL(composerUrl('bluesky', 'Hello', URL_)).searchParams.get('text')).toBe(`Hello ${URL_}`);
  });
});

describe('shareYearInReview', () => {
  const blob = new Blob(['png'], { type: 'image/png' });
  const png = vi.fn(() => Promise.resolve(blob));
  let popup: { location: { href: string }; opener: unknown; closed: boolean };
  const open = vi.fn();
  const write = vi.fn();
  const writeText = vi.fn(() => Promise.resolve());
  const share = vi.fn();
  const canShare = vi.fn();

  function setNavigator(ua: string, opts: { share?: boolean; clipboardImages?: boolean } = {}) {
    Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
    Object.defineProperty(navigator, 'share', { value: opts.share ? share : undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: opts.share ? canShare : undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { write, writeText }, configurable: true });
    if (opts.clipboardImages === false) vi.stubGlobal('ClipboardItem', undefined);
    else vi.stubGlobal('ClipboardItem', class { constructor(public items: Record<string, unknown>) {} });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    popup = { location: { href: 'about:blank' }, opener: {}, closed: false };
    open.mockReturnValue(popup);
    vi.stubGlobal('open', open);
    canShare.mockReturnValue(true);
    share.mockResolvedValue(undefined);
    write.mockResolvedValue(undefined);
  });
  afterEach(() => vi.unstubAllGlobals());

  const run = (platform: Parameters<typeof shareYearInReview>[0]['platform']) =>
    shareYearInReview({ platform, caption: CAPTION, url: URL_, png, fileName: 'card.png' });

  it('desktop: opens a blank window synchronously, copies the PNG, then points it at the composer', async () => {
    setNavigator(DESKTOP_UA);
    const pending = run('linkedin');
    // Before any await resolves: the popup and the clipboard write already started.
    expect(open).toHaveBeenCalledWith('about:blank', '_blank', expect.any(String));
    expect(write).toHaveBeenCalledTimes(1);
    const result = await pending;
    expect(result).toEqual({ method: 'composer', imageCopied: true, imageDownloaded: false });
    expect(popup.opener).toBeNull();
    expect(popup.location.href).toBe(composerUrl('linkedin', CAPTION, URL_));
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('desktop without clipboard images (Firefox): downloads the PNG instead', async () => {
    setNavigator(DESKTOP_UA, { clipboardImages: false });
    const result = await run('bluesky');
    expect(result).toEqual({ method: 'composer', imageCopied: false, imageDownloaded: true });
    expect(downloadBlob).toHaveBeenCalledWith(blob, 'card.png');
    expect(popup.location.href).toContain('bsky.app/intent/compose');
  });

  it('desktop: a refused clipboard write falls back to download', async () => {
    setNavigator(DESKTOP_UA);
    write.mockRejectedValue(new DOMException('Document is not focused', 'NotAllowedError'));
    const result = await run('x');
    expect(result).toEqual({ method: 'composer', imageCopied: false, imageDownloaded: true });
  });

  it('desktop: opens the composer in a new tab when the popup was blocked', async () => {
    setNavigator(DESKTOP_UA);
    open.mockReturnValueOnce(null);
    await run('threads');
    expect(open).toHaveBeenLastCalledWith(composerUrl('threads', CAPTION, URL_), '_blank', 'noopener,noreferrer');
  });

  it('desktop: still opens the composer if the image fails to render', async () => {
    setNavigator(DESKTOP_UA, { clipboardImages: false });
    png.mockRejectedValueOnce(new Error('canvas'));
    const result = await run('x');
    expect(result).toEqual({ method: 'composer', imageCopied: false, imageDownloaded: false });
    expect(popup.location.href).toContain('twitter.com/intent/tweet');
  });

  it('desktop with a share-capable browser still uses the composer for a platform button', async () => {
    setNavigator(DESKTOP_UA, { share: true });
    const result = await run('linkedin');
    expect(result.method).toBe('composer');
    expect(share).not.toHaveBeenCalled();
  });

  it('mobile: shares the PNG and caption through the share sheet for every platform', async () => {
    setNavigator(MOBILE_UA, { share: true });
    for (const platform of ['linkedin', 'x', 'bluesky', 'threads'] as const) {
      share.mockClear();
      const result = await run(platform);
      expect(result).toEqual({ method: 'native', imageCopied: false, imageDownloaded: false });
      const data = share.mock.calls[0][0] as ShareData;
      expect(data.text).toBe(CAPTION);
      expect(data.files?.[0].name).toBe('card.png');
    }
    expect(open).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith(CAPTION);
  });

  it('mobile: a cancelled sheet is not an error and downloads nothing', async () => {
    setNavigator(MOBILE_UA, { share: true });
    share.mockRejectedValue(new DOMException('cancel', 'AbortError'));
    expect(await run('x')).toEqual({ method: 'native', imageCopied: false, imageDownloaded: false });
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('mobile: a refused share keeps the image as a download', async () => {
    setNavigator(MOBILE_UA, { share: true });
    share.mockRejectedValue(new DOMException('no activation', 'NotAllowedError'));
    expect(await run('linkedin')).toEqual({ method: 'native', imageCopied: false, imageDownloaded: true });
  });

  it('mobile without file sharing falls back to the composer', async () => {
    setNavigator(MOBILE_UA, { share: true });
    canShare.mockReturnValue(false);
    expect((await run('linkedin')).method).toBe('composer');
  });

  it('"native" on a desktop without a share sheet downloads the card', async () => {
    setNavigator(DESKTOP_UA);
    expect(await run('native')).toEqual({ method: 'native', imageCopied: false, imageDownloaded: true });
    expect(open).not.toHaveBeenCalled();
  });
});
