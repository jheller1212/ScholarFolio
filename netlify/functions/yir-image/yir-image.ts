import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import type { Config } from '@netlify/functions';
import type { CardTheme } from '../../../src/lib/yearInReview/card';
import { fetchYearSource, isCardTheme, isReviewYear, yearCardSvgFor } from './data.ts';

// 1200×630 PNG of a profile's "year in review" card, used as og:image by the
// og-meta edge function for profile links shared with ?review=YYYY.
//   /og/yir/<year>/<url-encoded author id>.png?theme=dark|light|vivid|sport&v=<data date>
// Reads only the cache — never triggers a paid fetch. No cached profile (or a
// name the fonts can't draw) redirects to the normal profile card, which in
// turn falls back to the static default, so a preview never breaks.

export const config: Config = { path: '/og/yir/:year/:file' };

const FONT_FILES = ['dm-sans-400.ttf', 'dm-sans-700.ttf', 'playfair-display-700.ttf'];
const WASM_FILE = 'node_modules/@resvg/resvg-wasm/index_bg.wasm';
const FONT_DIR = 'netlify/functions/og-image/fonts';
const DEFAULT_CARD = '/og-default.png';

// included_files (netlify.toml) keep their repo-relative paths, but the root
// they hang off differs between Lambda and `netlify dev`.
function resolveIncluded(relPath: string): string {
  const roots = [process.cwd(), process.env.LAMBDA_TASK_ROOT, '/var/task'].filter((r): r is string => !!r);
  for (const root of roots) {
    const candidate = join(root, relPath);
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`yir-image: missing bundled file ${relPath}`);
}

let renderer: Promise<Uint8Array[]> | null = null;

function loadRenderer(): Promise<Uint8Array[]> {
  if (!renderer) {
    renderer = (async () => {
      await initWasm(await readFile(resolveIncluded(WASM_FILE)));
      return Promise.all(FONT_FILES.map(async (f) => new Uint8Array(await readFile(resolveIncluded(`${FONT_DIR}/${f}`)))));
    })();
    renderer.catch(() => { renderer = null; });
  }
  return renderer;
}

function redirect(location: string): Response {
  return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'public, max-age=300' } });
}

export interface ParsedRequest { year: number; authorId: string; theme: CardTheme }

function themeOf(v: string | null): CardTheme {
  return isCardTheme(v) ? v : 'dark';
}

export function parseRequest(url: URL, now: Date = new Date()): ParsedRequest | null {
  const m = url.pathname.match(/^\/og\/yir\/(\d{4})\/([^/]+)\.png$/);
  if (!m) return null;
  const year = Number(m[1]);
  if (!isReviewYear(year, now)) return null;
  let authorId: string;
  try {
    authorId = decodeURIComponent(m[2]);
  } catch {
    return null;
  }
  return authorId ? { year, authorId, theme: themeOf(url.searchParams.get('theme')) } : null;
}

export default async function handler(req: Request): Promise<Response> {
  const parsed = parseRequest(new URL(req.url));
  if (!parsed) return redirect(DEFAULT_CARD);
  const profileCard = `/og/${encodeURIComponent(parsed.authorId)}.png`;

  try {
    const source = await fetchYearSource(parsed.authorId);
    const svg = source && yearCardSvgFor(parsed.authorId, source, parsed.year, parsed.theme);
    if (!svg) return redirect(profileCard);

    const fontBuffers = await loadRenderer();
    const png = new Resvg(svg, {
      fitTo: { mode: 'original' },
      font: { fontBuffers, loadSystemFonts: false, defaultFontFamily: 'DM Sans' },
    }).render().asPng();

    return new Response(png, {
      status: 200,
      headers: {
        'Content-Type': 'image/png',
        // og-meta versions the URL with the year (path) and the data date (?v=),
        // so a cached card is never stale for the numbers it shows.
        'Cache-Control': 'public, max-age=86400',
        'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=2592000, stale-while-revalidate=86400',
        'Netlify-Vary': 'query=v|theme',
      },
    });
  } catch (err) {
    console.error('[yir-image] render failed', parsed.authorId, parsed.year, err);
    return redirect(profileCard);
  }
}
