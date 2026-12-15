import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StorySummary } from '../StorySummary';
import { buildAllStorySlides, buildStorySlides, exampleReview } from '../../../lib/yearInReview/slides';
import { trackEvent } from '../../../lib/analytics';
import { downloadBlob } from '../../../lib/yearInReview/export';

vi.mock('../../../lib/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../../../lib/yearInReview/export', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../lib/yearInReview/export')>()),
  embeddedFontCss: () => Promise.resolve(''),
  downloadBlob: vi.fn(),
}));
const recordFormat = { current: { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4' as 'mp4' | 'webm' } };
vi.mock('../../../lib/yearInReview/video', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../lib/yearInReview/video')>()),
  canRecordVideo: () => true,
  recordStoryVideo: vi.fn(() => Promise.resolve({ blob: new Blob(['v'], { type: recordFormat.current.mimeType }), format: recordFormat.current, durationMs: 1000 })),
}));

const review = exampleReview(2026);

function renderSummary() {
  return render(
    <StorySummary
      review={review}
      slides={buildStorySlides(review)}
      allSlides={buildAllStorySlides(review)}
      hidden={[]}
      theme="dark"
      onThemeChange={vi.fn()}
      profileUrl="https://scholarfolio.org/a-researcher"
      urlLabel="scholarfolio.org/a-researcher"
      sourceLabel="Data: Google Scholar, 14 Dec 2026"
      onReplay={vi.fn()}
      isOwner
    />
  );
}

const nav = navigator as unknown as Record<string, unknown>;

describe('StorySummary: share video', () => {
  let share: ReturnType<typeof vi.fn>;
  let writeText: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    recordFormat.current = { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4' };
    share = vi.fn(() => Promise.resolve());
    writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });
  afterEach(() => {
    delete nav.share;
    delete nav.canShare;
  });

  it('hands the MP4, caption and link to the share sheet where files can be shared', async () => {
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: vi.fn((d: { files?: File[] }) => !!d.files?.every(f => f.type === 'video/mp4')), configurable: true });
    renderSummary();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Share video' })); });
    expect(share).toHaveBeenCalledTimes(1);
    const data = share.mock.calls[0][0] as ShareData;
    expect(data.files?.[0].name).toMatch(/\.mp4$/);
    expect(data.files?.[0].type).toBe('video/mp4');
    expect(data.text).toContain('My 2026 in research');
    expect(data.text).toContain('scholarfolio.org/a-researcher');
    expect(downloadBlob).not.toHaveBeenCalled();
    expect(trackEvent).toHaveBeenCalledWith('year_in_review_share', expect.objectContaining({ channel: 'video', method: 'native' }));
  });

  it('treats a dismissed share sheet as no error and no share', async () => {
    Object.defineProperty(navigator, 'share', { value: vi.fn(() => Promise.reject(new DOMException('cancel', 'AbortError'))), configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    renderSummary();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Share video' })); });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(trackEvent).not.toHaveBeenCalledWith('year_in_review_share', expect.anything());
  });

  it('falls back to downloading the video and copying the caption without a file share sheet', async () => {
    renderSummary();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save video and copy caption' })); });
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/\.mp4$/));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('scholarfolio.org/a-researcher'));
    expect(screen.getByText(/Video saved and caption copied/)).toBeInTheDocument();
    expect(trackEvent).toHaveBeenCalledWith('year_in_review_share', expect.objectContaining({ channel: 'video', method: 'download' }));
  });

  it('falls back when only WebM could be recorded, even with a share sheet', async () => {
    recordFormat.current = { mimeType: 'video/webm', ext: 'webm' };
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    renderSummary();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Share video' })); });
    expect(share).not.toHaveBeenCalled();
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/\.webm$/));
  });
});
