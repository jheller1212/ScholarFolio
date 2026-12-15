// Basic types without journal rankings
export interface Topic {
  name: string;
  url: string;
  paperCount: number;
}

export interface JournalRanking {
  sjr?: 'Q1' | 'Q2' | 'Q3' | 'Q4';
  jcr?: string; // Impact factor as string (e.g., "5.342")
  /** JCR edition year the `jcr` impact factor was taken from (e.g. 2021). Always set when `jcr` is. */
  jcrYear?: number;
  /** Edition label of the ranking lists the ABS/ABDC/SJR grades come from, when known (e.g. "ABS AJG 2021"). */
  edition?: string;
  ft50?: boolean;
  abs?: '4*' | '4' | '3' | '2' | '1';
  abdc?: 'A*' | 'A' | 'B' | 'C';
}

export interface Publication {
  title: string;
  authors: string[];
  venue: string;
  year: number;
  citations: number;
  url: string;
  journalRanking?: JournalRanking;
  /** OpenAlex work type (article, review, book-chapter, book, …). Absent for
   *  Google Scholar profiles, which don't expose a reliable work type. */
  type?: string;
}

export interface Metrics {
  hIndex: number;
  gIndex: number;
  i10Index: number;
  h5Index: number;
  totalPublications: number;
  publicationsPerYear: string;
  citationsPerYear: Record<string, number>;
  citationGraphSource?: 'cited_by_graph' | 'scraped_chart';
  acc5: number;
  avgCitationsPerYear: number;
  avgCitationsPerPaper: number;
  citationGrowthRate: number;
  yearlyGrowthRates: Record<number, number>;
  impactTrend: 'increasing' | 'stable' | 'decreasing';
  peakCitationYear: number;
  peakCitations: number;
  collaborationScore: number;
  soloAuthorScore: number;
  averageAuthors: number;
  totalCoAuthors: number;
  citationHalfLife: number;
  citationGini: number;
  ageNormalizedRate: number;
  topPaperCitations: number;
  topPaperTitle: string;
  topPaperUrl: string;
  topCoAuthor: string;
  topCoAuthorPapers: number;
  topCoAuthorCitations: number;
  topCoAuthorFirstYear: number;
  topCoAuthorLastYear: number;
  topCoAuthorFirstPaper: string;
  topCoAuthorLastPaper: string;
  topCoAuthors: Array<{ name: string; papers: number }>;
}

export type OaStatus = 'gold' | 'green' | 'hybrid' | 'bronze' | 'closed';

export interface OpenAccessStats {
  total: number;
  oa: number;
  gold: number;
  green: number;
  hybrid: number;
  bronze: number;
  closed: number;
  oaPercent: number;
  orcid?: string;
  /** Per-publication OA status, keyed by normalized title */
  publicationOa?: Record<string, { status: OaStatus; oaUrl?: string }>;
  /** DOI map from normalized title to DOI string (from OpenAlex) */
  doiMap?: Record<string, string>;
  /** Number of papers with a preprint (submittedVersion) available */
  preprintCount?: number;
  /** OA repository/source breakdown: display_name → count */
  repositoryCounts?: Record<string, number>;
  /** Works on the OpenAlex record that matched the profile's publication list */
  matchedWorks?: number;
  /** Short id (A…) of the OpenAlex author record these stats came from. */
  openAlexAuthorId?: string;
  /** Sum of OpenAlex cited_by_count over those matched works */
  openAlexCitations?: number;
}

export interface FieldNormalizedMetrics {
  /** Median of OpenAlex's native per-work FWCI (field/year/type-normalized; 1.0 = world average) */
  fwci: number | null;
  /** Mean of per-work FWCI — skew-prone (one viral paper dominates), shown as context only */
  fwciMean: number | null;
  /** % of classified works in the top 10% most-cited of their field (Leiden-style PP-top10%) */
  topDecileShare: number | null;
  /** Denominator of topDecileShare: works OpenAlex classified with a citation percentile */
  topDecileCount: number;
  meanCitedness: number | null;
  paperCount: number;
  rcrMean: number | null;
  rcrPaperCount: number;
}

export interface S2PublicationData {
  influentialCitationCount: number;
  tldr?: string;
  s2CitationCount?: number;
}

export interface S2Stats {
  matched: number;
  total: number;
  totalInfluentialCitations: number;
  papersWithTldr: number;
}

export interface Author {
  name: string;
  affiliation: string;
  imageUrl?: string;
  topics: Topic[];
  hIndex: number;
  totalCitations: number;
  publications: Publication[];
  metrics: Metrics;
  openAccess?: OpenAccessStats;
  openAccessFailed?: boolean;
  fieldMetrics?: FieldNormalizedMetrics;
  /** True while the OpenAlex field-normalized metrics are still being fetched. */
  fieldMetricsLoading?: boolean;
  /** Semantic Scholar per-publication data, keyed by normalized title */
  s2Data?: Record<string, S2PublicationData>;
  s2Stats?: S2Stats;
  cacheStatus?: 'hit' | 'miss';
  /** Verified corrections applied on top of the source data (for provenance UI). */
  corrections?: AppliedCorrection[];
  /** Self-declared pronouns for the generated narrative ('they' | 'she' | 'he').
   *  Only ever set from a verified correction — never inferred from a name.
   *  Absent means the neutral they/them default. */
  pronouns?: string;
  /** Academic title / position ("Associate Professor"). Only ever set by a
   *  verified correction — the sources don't carry it reliably. */
  title?: string;
}

export interface AppliedCorrection {
  field: string;
  note: string | null;
  verifiedVia: string;
}

export interface CoAuthorGeoData {
  name: string;
  /** Full display name from OpenAlex (for reliable Scholar search) */
  fullName?: string;
  /** OpenAlex author ID */
  openalexId?: string;
  institution: string;
  countryCode: string;
  lat: number;
  lng: number;
  sharedPapers: number;
  sharedCitations: number;
}

// Utility types
export type SortField = 'year' | 'citations' | 'title';
export type SortDirection = 'asc' | 'desc';
export type TimeRange = '5y' | '10y' | 'all';

export interface SortConfig {
  field: SortField;
  direction: SortDirection;
}
