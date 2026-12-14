# p-index validation

Stand-alone scripts (own `package.json`, run with `npm install` then `npm run test:openalex`, `test:wos` or `test:compare` inside this folder) that compute the p-index (Pham, Wu & Wang 2024) for a set of researchers from OpenAlex and from Web of Science and compare the two, to check how far the OpenAlex-based number shown in Scholar Folio (`src/services/openalex/pindex.ts`) drifts from the Web of Science original. They need a `WOS_API_KEY` in a local `.env` (see `.env.example`), call live APIs, and are not part of the app build, lint, or test run.
