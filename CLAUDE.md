# Project Instructions

## Stack
React + TypeScript, Vite, Tailwind CSS.

## Code conventions
- Functional components only, named exports preferred.
- Organize `src/` by role: `components/`, `lib/`, `types/`, `utils/`, `services/`, `contexts/`.
- Tailwind for all styling — no CSS modules or inline style objects.
- TypeScript strict mode. Avoid `any`; use proper types or `unknown`.
- Imports: React/libraries first, then local modules, then types.

## Build & deploy
- Build gate: `npm run build` must pass before pushing.
- Workflow: build check → branch → commit → push → PR → merge. No confirmation needed.
- One change per deploy. Never bundle unrelated changes.

## Git
- Commit as: `Jonas Heller <168646044+jheller1212@users.noreply.github.com>`
  (GitHub email privacy is enabled — pushes using `jonasheller89@gmail.com` are rejected.)

## Product facts (keep copy in sync)
- Lookup allowance lives in `src/lib/constants.ts`: `ANON_FREE_LOOKUPS = 2` fresh lookups without an account, `MONTHLY_FREE_LOOKUPS = 20` per calendar month with a free account, `PROFILE_CACHE_DAYS = 14`. Cache hits, direct profile links, claimed profiles, the example portfolio and OpenAlex-sourced profiles never consume a lookup.
- Journal rankings (`src/data/journalRankings.ts`) cover 74 curated business/management journals, not a general database.
- Data sources: SerpAPI (Google Scholar) with OpenAlex as the fallback, plus Semantic Scholar, ORCID and NIH iCite. There is no CrossRef or Scimago integration and no Chrome extension.
- Live site: https://scholarfolio.org/ · Repo: https://github.com/JonasHeller1212/ResearchFolio
