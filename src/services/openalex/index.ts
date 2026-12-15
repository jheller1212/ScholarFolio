import type { OpenAccessStats, OaStatus } from '../../types/scholar';
import { findOpenAlexAuthor, oaFetchJson, OA_API_URL, OA_EMAIL } from './author-lookup';
import { fetchAuthorEnrichmentWorks } from './works';

export { searchOpenAlexAuthors, fetchOpenAlexProfile, resolveOpenAlexFallback, canonicalOpenAlexId, OPENALEX_ID_PREFIX, toOpenAlexShortId } from './profile';

export class OpenAlexService {
  /**
   * Search OpenAlex for an author by name + affiliation, return OA stats.
   * Non-blocking — returns null on any failure.
   */
  public async fetchOpenAccessStats(name: string, affiliation: string, publicationTitles?: string[]): Promise<OpenAccessStats | null> {
    try {
      // Use shared author lookup (cached across services)
      const author = await findOpenAlexAuthor(name, affiliation);
      if (!author) return null;
      const authorId = author.id;
      const shortId = authorId.replace('https://openalex.org/', '');

      // When the profile's real publication list is provided, restrict OA stats
      // to works whose title matches it. OpenAlex author disambiguation can merge
      // a different same-named person's works (e.g. an unrelated book) into the
      // record; without this filter those show up in the totals and the
      // repository breakdown. Keyed on the same alphanumeric normalization used
      // for publicationOa below.
      const titleFilter = publicationTitles && publicationTitles.length
        ? new Set(publicationTitles.map(t => (t || '').toLowerCase().replace(/[^a-z0-9]/g, '')).filter(Boolean))
        : null;

      // Kick off the (multi-page) shared works fetch immediately so it runs
      // concurrently with the cheap group_by request below. Also consumed by
      // the field-normalized metrics, so profile load does one works fetch
      // instead of two. oaFetchJson never rejects, so this can safely float
      // across the early returns.
      const worksPromise = fetchAuthorEnrichmentWorks(shortId);

      // Get works grouped by OA status
      const worksUrl = `${OA_API_URL}/works?filter=authorships.author.id:${authorId}&group_by=open_access.oa_status&per_page=10&mailto=${OA_EMAIL}`;
      const worksData = await oaFetchJson<{ group_by?: Array<{ key: string; count: number }> }>(worksUrl);
      if (!worksData) return null;

      const groups: Record<string, number> = {};
      let total = 0;
      for (const g of worksData.group_by || []) {
        groups[g.key] = g.count;
        total += g.count;
      }

      if (total === 0) return null;

      const gold = (groups['gold'] || 0) + (groups['diamond'] || 0);
      const green = groups['green'] || 0;
      const hybrid = groups['hybrid'] || 0;
      const bronze = groups['bronze'] || 0;
      const closed = groups['closed'] || 0;

      // ORCID is already fetched by shared author lookup
      const orcid = author.orcid;

      // Per-publication OA status + DOIs + repository/preprint info from the
      // shared works fetch started above.
      const publicationOa: Record<string, { status: OaStatus; oaUrl?: string }> = {};
      const doiMap: Record<string, string> = {};
      const repositoryCounts: Record<string, number> = {};
      let preprintCount = 0;

      // Filtered OA-status tallies (used instead of the group_by totals when a
      // publication list is supplied, so misattributed works don't count).
      let fTotal = 0, fGold = 0, fGreen = 0, fHybrid = 0, fBronze = 0, fClosed = 0;
      // OpenAlex's own citation count over the same matched works, for the
      // "why does this differ from Google Scholar" note on the profile.
      // Keyed by title so OpenAlex duplicate records aren't counted twice.
      let matchedWorks = 0, openAlexCitations = 0;
      const citationTitles = new Set<string>();

      const { works, incomplete } = await worksPromise;
      // A works list with holes would give an OA % and a repository breakdown
      // over a biased sample. Report "unavailable" instead (the UI already
      // handles null); the fetch is not cached when incomplete, so a reload
      // retries.
      if (incomplete) {
        console.warn('[OpenAlex] Works fetch incomplete — skipping OA stats');
        return null;
      }
      for (const work of works) {
        if (!work.title) continue;
        const normalizedTitle = work.title.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (titleFilter && !titleFilter.has(normalizedTitle)) continue; // skip misattributed works
        if (!citationTitles.has(normalizedTitle)) {
          citationTitles.add(normalizedTitle);
          matchedWorks++;
          openAlexCitations += work.cited_by_count ?? 0;
        }
        const rawStatus = work.open_access?.oa_status;
        const status: OaStatus = rawStatus === 'diamond'
          ? 'gold'
          : ((rawStatus as OaStatus) || 'closed');
        publicationOa[normalizedTitle] = {
          status,
          oaUrl: work.open_access?.oa_url || undefined,
        };
        // Extract DOI for Semantic Scholar batch lookup
        if (work.doi) {
          const doi = work.doi.replace('https://doi.org/', '');
          if (doi) doiMap[normalizedTitle] = doi;
        }
        // Extract preprint/repository info from best_oa_location
        const boa = work.best_oa_location;
        if (boa?.version === 'submittedVersion') {
          preprintCount++;
        }
        if (boa?.source?.display_name && boa?.is_oa) {
          const repoName = boa.source.display_name;
          repositoryCounts[repoName] = (repositoryCounts[repoName] || 0) + 1;
        }
        // Tally OA buckets for the filtered total. A work whose oa_status is
        // absent is unknown, not closed — counting it as closed can only drag
        // the percentage down.
        if (!rawStatus) continue;
        fTotal++;
        if (rawStatus === 'gold' || rawStatus === 'diamond') fGold++;
        else if (rawStatus === 'green') fGreen++;
        else if (rawStatus === 'hybrid') fHybrid++;
        else if (rawStatus === 'bronze') fBronze++;
        else fClosed++;
      }

      // Guard against a wrong author match: if almost none of the profile's
      // publications appear on the resolved OpenAlex record, its totals
      // describe somebody else. Reporting "unavailable" is far better than a
      // confident 0% — the failure mode a user hit when a sparse duplicate
      // record (1 work) was picked over their real one (61 works).
      // The bar is deliberately low so profiles that merely index poorly
      // (books, non-English venues) still get stats.
      if (titleFilter && titleFilter.size >= 5 && fTotal < titleFilter.size * 0.1) {
        console.warn(
          `[OpenAlex] Resolved author matches only ${fTotal}/${titleFilter.size} of the profile's publications — skipping OA stats`
        );
        return null;
      }

      // When filtering, report the counts recomputed from the matched works so
      // the headline totals and % exclude misattributed records.
      const useFiltered = !!titleFilter && fTotal > 0;
      const oTotal = useFiltered ? fTotal : total;
      const oGold = useFiltered ? fGold : gold;
      const oGreen = useFiltered ? fGreen : green;
      const oHybrid = useFiltered ? fHybrid : hybrid;
      const oBronze = useFiltered ? fBronze : bronze;
      const oClosed = useFiltered ? fClosed : closed;
      const oOa = oGold + oGreen + oHybrid + oBronze;

      return {
        total: oTotal,
        oa: oOa,
        gold: oGold,
        green: oGreen,
        hybrid: oHybrid,
        bronze: oBronze,
        closed: oClosed,
        oaPercent: oTotal > 0 ? Math.round((oOa / oTotal) * 100) : 0,
        orcid,
        publicationOa,
        doiMap,
        preprintCount,
        repositoryCounts,
        matchedWorks,
        openAlexAuthorId: shortId,
        openAlexCitations,
      };
    } catch (error) {
      console.warn('[OpenAlex] Error fetching OA stats:', error);
      return null;
    }
  }

  // getJournalMetrics/searchJournal used to live here, deriving an SJR
  // quartile and an ABDC grade from an OpenAlex concept score. Those grades
  // are editorial lists, not functions of a topic score, so the mapping was
  // fabricated; nothing called it. Journal rankings come only from the
  // curated table in src/data/journalRankings.ts.
}

export const openAlexService = new OpenAlexService();
