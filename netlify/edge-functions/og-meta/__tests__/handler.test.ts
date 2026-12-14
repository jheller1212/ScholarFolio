// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context } from '@netlify/edge-functions';

const db = vi.hoisted(() => ({
  claims: new Map<string, { authorId: string; slug: string; displayName: string | null }>(),
  data: new Map<string, { name: string }>(),
  down: false,
}));

vi.mock('../supabase.ts', () => {
  const guard = <T>(v: T): Promise<T> => (db.down ? Promise.reject(new Error('down')) : Promise.resolve(v));
  return {
    fetchClaimBySlug: (slug: string) => guard(db.claims.get(slug) ?? null),
    fetchClaimByAuthor: (id: string) => guard([...db.claims.values()].find((c) => c.authorId === id) ?? null),
    fetchScholarData: (id: string) => guard(db.data.get(id) ?? null),
    fetchProfileIndex: () => Promise.resolve([]),
    fetchAuthorStrings: () => Promise.resolve([]),
    logAgentFetch: () => Promise.resolve(),
  };
});

const { default: handler } = await import('../og-meta.ts');

const SHELL = '<html><head><title>ScholarFolio</title><link rel="canonical" href="https://scholarfolio.org/" /></head><body><div id="root"></div></body></html>';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const BROWSER = 'Mozilla/5.0 (Macintosh) Chrome/130 Safari/537.36';

async function get(path: string, ua = GOOGLEBOT): Promise<Response> {
  const context = { next: async () => new Response(SHELL, { headers: { 'content-type': 'text/html' } }) } as unknown as Context;
  return handler(new Request(`https://scholarfolio.org${path}`, { headers: { 'user-agent': ua } }), context);
}

beforeEach(() => {
  db.claims.clear();
  db.data.clear();
  db.down = false;
  db.claims.set('jonas-heller', { authorId: 'JH0000000000', slug: 'jonas-heller', displayName: null });
  db.data.set('JH0000000000', { name: 'Jonas Heller' });
  db.data.set('NOSPtp8AAAAJ', { name: 'Ada Lovelace' });
});

describe('og-meta handler', () => {
  it('404s unknown slugs and paths for crawlers, without a canonical', async () => {
    for (const path of ['/this-is-not-a-real-slug', '/foo/bar']) {
      const res = await get(path);
      expect(res.status).toBe(404);
      expect(res.headers.get('x-robots-tag')).toContain('noindex');
      const html = await res.text();
      expect(html).not.toContain('canonical');
      expect(html).toContain('<div id="root">'); // still the SPA shell
    }
  });

  it('noindexes an uncached, unclaimed /scholar/<id> but keeps it 200', async () => {
    const res = await get('/scholar/ZZZZZZZZZZZZ');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toContain('noindex');
    expect(await res.text()).not.toContain('canonical');
  });

  it('serves valid profiles with their own canonical', async () => {
    const slug = await get('/jonas-heller');
    expect(slug.status).toBe(200);
    expect(await slug.text()).toContain('href="https://scholarfolio.org/jonas-heller"');
    const id = await get('/scholar/NOSPtp8AAAAJ');
    expect(id.status).toBe(200);
    expect(await id.text()).toContain('<title>Ada Lovelace — ScholarFolio</title>');
  });

  it('never 404s when the lookup itself fails', async () => {
    db.down = true;
    const res = await get('/jonas-heller');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBeNull();
  });

  it('gives every visitor a distinct head on content pages', async () => {
    for (const ua of [GOOGLEBOT, BROWSER]) {
      const home = await (await get('/', ua)).text();
      expect(home).toContain('<link rel="canonical" href="https://scholarfolio.org/" />');
      expect(home).toContain('<title>ScholarFolio — Your research, at a glance</title>');
      const about = await (await get('/about', ua)).text();
      expect(about).toContain('<link rel="canonical" href="https://scholarfolio.org/about" />');
      expect(about).toContain('<title>About &amp; Funding — ScholarFolio</title>');
      expect(about).toContain('og-default.png');
    }
    expect(await (await get('/?page=privacy', BROWSER)).text()).toContain('href="https://scholarfolio.org/privacy"');
  });

  it('passes humans and non-page routes straight through', async () => {
    expect((await get('/this-is-not-a-real-slug', BROWSER)).status).toBe(200);
    expect(await (await get('/jonas-heller', BROWSER)).text()).toBe(SHELL);
    for (const path of ['/guides/', '/badge/abc', '/admin', '/unsubscribe']) {
      const res = await get(path);
      expect(res.status).toBe(200);
      expect(res.headers.get('x-robots-tag')).toBeNull();
    }
  });

  it('unfurls a ?review=YYYY link as the year card for preview bots', async () => {
    const year = new Date().getFullYear();
    const LINKEDIN = 'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)';
    const res = await get(`/jonas-heller?review=${year}&utm_source=linkedin`, LINKEDIN);
    const html = await res.text();
    expect(html).toContain(`<meta property="og:title" content="Jonas Heller's ${year} in research" />`);
    expect(html).toContain(`https://scholarfolio.org/og/yir/${year}/JH0000000000.png`);
    expect(html).toContain(`<meta property="og:url" content="https://scholarfolio.org/jonas-heller?review=${year}" />`);

    const scholar = await (await get(`/scholar/NOSPtp8AAAAJ?review=${year}`, LINKEDIN)).text();
    expect(scholar).toContain(`/og/yir/${year}/NOSPtp8AAAAJ.png`);
  });

  it('ignores an invalid review year and leaves humans alone', async () => {
    const bad = await (await get('/jonas-heller?review=1999')).text();
    expect(bad).not.toContain('/og/yir/');
    expect(bad).toContain('Jonas Heller — ScholarFolio');
    const human = await (await get(`/jonas-heller?review=${new Date().getFullYear()}`, BROWSER)).text();
    expect(human).not.toContain('og:title');
  });
});
