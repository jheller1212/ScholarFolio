# ScholarFolio

**Claim your research profile. Share it with one link.**

[Live App](https://scholarfolio.org/) | [Report an Issue](https://github.com/JonasHeller1212/ResearchFolio/issues)

ScholarFolio turns a Google Scholar profile into a shareable research portfolio page — citation metrics, collaboration network, open access stats, and a plain-language research narrative. Claim a permanent vanity URL like `scholarfolio.org/your-name` and put it in your email signature, CV, or LinkedIn.

> Numbers here are context, not verdict. Use them to tell your story.

---

## Features

### Claim Your Profile
Sign in, pick a slug, and get a permanent URL. Claimed profiles are always public and free to view — no login needed for visitors. Each claimed profile is served from cache, so it costs nothing to host.

### Research Reach
Citation counts, h-index, g-index, i10-index, h5-index, growth trends, and per-year citation breakdowns. For cross-discipline comparison: median Field-Weighted Citation Impact (OpenAlex's native per-work FWCI), the share of papers in their field's top 10% most-cited (Leiden PP(top 10%)), and mean journal impact.

### P-Index
Publication-level percentile metric (Pham, Wu & Wang, 2024) that ranks papers within their own journal and publication year. Includes a review step so researchers control which publications are included.

### Collaboration Network
Interactive co-authorship graph (D3.js) with four view modes: publications, citations, temporal, and cluster detection. Includes collaboration insights — most frequent collaborator, highest-impact collaborator, one-time collaborator analysis, and bridge author detection.

### Co-Author World Map
Interactive globe showing where your collaborators are based, with continent coloring and region presets. Data sourced from OpenAlex institution affiliations.

### Open Science
Open access stats via OpenAlex — gold, green, hybrid, bronze breakdown with per-publication OA badges, interactive OA trend chart, and ORCID integration.

### Citation Trends
Year-by-year citation charts with interactive hover breakdown.

### Publication History
Sortable, filterable table with venue, year, citation counts, and journal rankings (FT50, ABS, SJR).

### Researcher Narrative
Auto-generated plain-language summary of career stage, collaboration patterns, publication venues, and impact trajectory. Includes a typewriter animation on first view. Users can report errors directly from the profile.

### Narrative CV Export
One-click Word download formatted for NWO, ERC, and MSCA grant applications. Auto-fills from ORCID (education, employment, grants, awards).

---

## How It Works

1. Paste a Google Scholar profile URL (or search by author name)
2. ScholarFolio fetches profile data via SerpAPI
3. Results are cached for 14 days; claimed profiles serve from cache indefinitely (refreshed in the background once stale)
4. Data is visualized across multiple tabs: Impact Metrics, Citation Trends, Co-author Network, Open Science, Publications, and more
5. After viewing, sign in to claim the profile with a vanity URL

### Usage Model

| Tier | Fresh lookups | Cost |
|------|---------------|------|
| Guest (no account) | 2 | Free |
| Free account | 20 per calendar month | Free |
| Supporter | +25 extra (never expire) | EUR 5 |
| Open Science Supporter | +75 extra (never expire) | EUR 10 |

The numbers live in `src/lib/constants.ts` (`ANON_FREE_LOOKUPS`, `MONTHLY_FREE_LOOKUPS`, `SUPPORT_PACKS`) and the monthly allowance is enforced server-side. Cache hits, direct profile links, claimed profile views and OpenAlex-sourced profiles never consume a lookup. You can also earn extra lookups by reporting profile errors. This is an open science project — supporter packs cover API costs, not profit.

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, TypeScript, Tailwind CSS, Vite |
| Visualization | Recharts (charts), D3.js (network graphs, world map) |
| Backend | Supabase Edge Functions (Deno) |
| Database | Supabase PostgreSQL |
| Auth | Supabase Auth (email/password + Google OAuth) |
| Payments | Stripe Checkout (EUR) |
| Email | Resend (custom SMTP for branded transactional emails) |
| Data Sources | SerpAPI (Google Scholar), OpenAlex (OA stats, affiliations, field metrics, name search fallback), Semantic Scholar (influential citations), ORCID, NIH iCite |
| Hosting | Netlify (auto-deploy on push to main) |

---

## Project Structure

```
src/
  components/         UI components
  contexts/           Auth context (Supabase session + credits)
  services/
    scholar/           Profile fetching, parsing, caching
    openalex/          Open access stats, field metrics, affiliations
    semanticscholar/   Influential-citation enrichment
    metrics/           h-index, g-index, i10-index, collaboration scores
  types/              TypeScript type definitions
  utils/              Name normalization, URL validation, PDF export
  data/               Journal rankings (74 curated business/management journals), metric descriptions

supabase/
  functions/
    scholar/           Main data-fetching edge function
    create-checkout/   Stripe checkout session creation
    stripe-webhook/    Payment webhook handler
    delete-account/    GDPR account deletion
    export-data/       GDPR data export
```

---

## Database Schema

| Table | Purpose |
|-------|---------|
| `scholar_cache` | Cached profile data with 14-day TTL |
| `user_credits` | Per-user extra-lookup balance (on top of the 20 free lookups per month) |
| `credit_purchases` | Stripe purchase records |
| `request_logs` | Usage analytics (user, source, IP, timestamp) |
| `claimed_profiles` | Vanity URL claims (slug, author_id, user_id) |
| `profile_reports` | User-submitted error reports with resolve status |
| `analytics_events` | Page view tracking |
| `feedback` | Bug reports and feature requests (with credit rewards) |

Row-level security is enabled on all tables.

---

## Getting Started

### Prerequisites

- Node.js 18+
- A [Supabase](https://supabase.com) project
- A [SerpAPI](https://serpapi.com) key
- A [Stripe](https://stripe.com) account (only needed for supporter packs)

### Setup

```bash
git clone https://github.com/JonasHeller1212/ResearchFolio.git
cd ResearchFolio
npm install
```

Create a `.env` file:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Set Supabase edge function secrets:

```bash
supabase secrets set SERPAPI_KEY=your-serpapi-key
supabase secrets set STRIPE_SECRET_KEY=your-stripe-secret-key
supabase secrets set STRIPE_WEBHOOK_SECRET=your-webhook-signing-secret
```

### Development

```bash
npm run dev
```

### Build

```bash
npm run build
```

---

## Key Design Decisions

- **Not a ranking tool** — Terms of Use prohibit using ScholarFolio for evaluating researchers for employment or promotion.
- **Cache hits are free** — Only fresh API calls consume a lookup, for guests and accounts alike. Claimed profiles always serve from cache.
- **One claim per user** — Each account can claim one profile to prevent abuse.
- **Vanity URLs are public** — No login needed to view a claimed profile.
- **Error reporting** — Users can flag inaccuracies in auto-generated narratives. Reports appear in the admin dashboard.
- **Open science commitment** — Any surplus after costs is donated to open science initiatives. Transparency report published quarterly.
- **No data monetization** — Nothing is stored permanently beyond a 14-day cache (claimed profiles stay cached while claimed). No researcher data is sold, shared, or monetized.

---

## Built By

[Jonas Heller](https://jonasheller.info) — Assistant Professor of Marketing, Maastricht University.

---

## Contributing

Contributions welcome. Please open an issue before submitting large PRs.

## License

MIT — see [LICENSE](LICENSE) for details.
