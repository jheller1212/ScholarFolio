import { h5SinceYear } from '../services/metrics/citation/h-index';

const H5_SINCE_YEAR = h5SinceYear();

export const metricInfo = {
  citations: {
    description: "Total number of times all publications have been cited by other works",
    pros: "Provides a direct and widely recognized measure of overall research impact across all publications.",
    cons: "Can be skewed by self-citations, field-specific citation patterns, and publication age.",
    link: "https://en.wikipedia.org/wiki/Citation_impact"
  },
  avgCitationsPerPaper: {
    description: "Mean number of citations across all publications (total citations divided by number of papers)",
    pros: "Normalizes impact across different publication counts and career lengths, enabling fair comparison between researchers.",
    cons: "Can be heavily skewed by a few highly-cited papers and doesn't show citation distribution.",
    link: "https://en.wikipedia.org/wiki/Citation_impact#Citations_per_paper"
  },
  citationGrowth: {
    description: "The plain average of the year-over-year percentage changes in citations between the last three complete years in the citation graph — that is, at most two changes (year −3 → −2 and year −2 → −1). The current year is left out because it is still accumulating; a change whose previous year had zero citations is skipped.\n\nExample calculation:\n2021: 100 citations\n2022: 120 citations (+20% vs 2021)\n2023: 150 citations (+25% vs 2022)\nGrowth Rate = (20% + 25%) / 2 = +22.5%\n\nNegative example:\n2021: 200 citations\n2022: 180 citations (−10%)\n2023: 170 citations (−5.6%)\nGrowth Rate = (−10% + −5.6%) / 2 = −7.8%",
    pros: "• Focuses on recent impact trajectory\n• Excludes the current incomplete year\n• Simple to recompute from the citation chart",
    cons: "• Only two year-over-year changes, so one unusual year moves it a lot\n• Volatile for small citation counts\n• Sensitive to field citation patterns",
    link: "https://en.wikipedia.org/wiki/Citation_impact#Citation_velocity"
  },
  peak: {
    description: "Highest annual citation count achieved throughout the researcher's career",
    pros: "Identifies periods of maximum influence and breakthrough research impact, helps track career milestones and research peaks.",
    cons: "Single-year metric that may reflect temporary spikes rather than sustained impact, can be influenced by individual highly-cited papers.",
    link: "https://en.wikipedia.org/wiki/Citation_impact#Citation_patterns"
  },
  trend: {
    description: "The direction of a straight line fitted (ordinary least squares) through citations per year over ALL complete years in the citation graph; the current year is left out. 'Increasing' when the line rises by more than 5% of the average annual citations per year (and by at least 1 citation), 'decreasing' when it falls by more than that, otherwise 'stable'.",
    pros: "Uses every complete year, so a single unusual year does not flip it. The 5% threshold scales with citation volume.",
    cons: "A long career with an early peak reads as 'decreasing' even when recent years are steady. Does not reflect papers still accumulating citations.",
    link: "https://en.wikipedia.org/wiki/Citation_impact#Citation_trends"
  },
  citationsPerYear: {
    description: "The average of the yearly citation counts in the citation graph over its complete years (the current year is left out): the sum of those yearly counts divided by the number of years in the graph. Google Scholar's graph starts with the first year that received citations; OpenAlex's covers at most the last ten years.\n\nExample calculation:\nGraph: 2020: 50, 2021: 100, 2022: 150, 2023: 200 (2024 in progress, excluded)\nCitations per year = (50 + 100 + 150 + 200) / 4 = 125",
    pros: "• Read straight off the citation chart\n• Excludes the current incomplete year",
    cons: "• Years before the first citation are not in the graph, so this is a per-graph-year mean, not a per-career-year mean (see Citations/Career Year)\n• Does not show how citations are distributed over time",
    link: "https://en.wikipedia.org/wiki/Citation_impact#Time-normalized_metrics"
  },
  acc5: {
    description: "Accumulated Citation Count for the last 5 years (ACC5), showing recent research impact",
    pros: "Captures recent research relevance and current impact in the field more accurately than lifetime metrics.",
    cons: "May undervalue seminal older works and disadvantage researchers with longer career histories.",
    link: "https://en.wikipedia.org/wiki/Citation_impact#Time_windows"
  },
  // One definition of "co-author" is shared by the metric cards, the
  // Collaboration Insights panel and the network graph (utils/coAuthorCounts.ts):
  //  - counted over journal-type publications only (books, chapters, theses,
  //    working papers and preprints are left out; if none is detected, every
  //    publication counts);
  //  - a co-author is a named author who is not the profile owner under any
  //    spelling; Google Scholar's "..." marker and "Unknown" placeholders are
  //    not authors.
  network: {
    description: "Number of distinct named co-authors over the researcher's journal-type publications (books, chapters, theses, working papers and preprints are left out; if none is detected, every publication counts). Google Scholar's \"...\" marker on long author lists and \"Unknown\" placeholders are not counted as co-authors, and the researcher's own name variants are excluded.",
    pros: "Demonstrates breadth of research network and collaborative reach within the field.",
    cons: "May include one-time collaborations and doesn't indicate collaboration frequency or depth. Authors hidden behind Google Scholar's \"...\" marker are not counted.",
    link: "https://en.wikipedia.org/wiki/Scientific_collaboration#Network_analysis"
  },
  collaborationScore: {
    description: "Percentage of journal-type publications that are not single-authored. A publication counts as co-authored when it lists more than one named author or carries Google Scholar's \"...\" marker (hidden authors).",
    pros: "Effectively measures research team integration and collaborative research tendency.",
    cons: "Doesn't reflect individual contribution levels or the quality of collaborations.",
    link: "https://en.wikipedia.org/wiki/Scientific_collaboration"
  },
  coAuthors: {
    description: "Number of distinct named co-authors over the researcher's journal-type publications — the same count the Collaboration Insights panel and the network graph use. \"...\" markers and \"Unknown\" placeholders are not authors; the researcher's own name variants are excluded.",
    pros: "Shows the size and diversity of research collaborations and academic network.",
    cons: "Doesn't distinguish between frequent collaborators and one-time co-authors.",
    link: "https://en.wikipedia.org/wiki/Co-author"
  },
  topCoAuthor: {
    description: "The co-author who shares the most journal-type publications with the researcher (ties broken by shared citations). The paper count is the same one shown on the network graph.",
    pros: "Identifies strongest research collaborations and key research partnerships.",
    cons: "Doesn't reflect the impact or quality of the collaborative work.",
    link: "https://en.wikipedia.org/wiki/Scientific_collaboration#Collaboration_patterns"
  },
  soloAuthor: {
    description: "Percentage of journal-type publications with exactly one named author and no \"...\" marker (a truncated author list is never counted as solo).",
    pros: "Clearly demonstrates independent research capability and individual scholarly contributions.",
    cons: "May suggest limited collaboration in fields where team science is increasingly important.",
    link: "https://en.wikipedia.org/wiki/Scientific_collaboration#Solo_research"
  },
  averageAuthors: {
    description: "Mean number of named authors per journal-type publication. Publications whose author list Google Scholar truncates with \"...\" are left out of the mean because their full author count is unknown.",
    pros: "Provides insight into typical research team size and collaboration intensity patterns.",
    cons: "Doesn't reflect contribution levels or account for field-specific authorship conventions. Leaving truncated lists out understates team size for researchers with many large-team papers.",
    link: "https://en.wikipedia.org/wiki/Scientific_collaboration#Team_size"
  },
  hIndex: {
    description: "Number h of papers with at least h citations each",
    pros: "Balances productivity and impact while being robust to outliers and low-cited papers.",
    cons: "Disadvantages early career researchers and varies significantly across different fields.",
    link: "https://en.wikipedia.org/wiki/H-index"
  },
  gIndex: {
    description: "Largest number g where g most cited papers have at least g² citations in total",
    pros: "Better captures the impact of highly-cited papers while maintaining citation balance.",
    cons: "More complex to calculate and interpret than other citation metrics.",
    link: "https://en.wikipedia.org/wiki/G-index"
  },
  i10Index: {
    description: "Number of publications with at least 10 citations",
    pros: "Provides a simple and easily understood measure of consistent research impact.",
    cons: "Uses an arbitrary threshold and doesn't account for field-specific citation patterns.",
    link: "https://scholar.google.com/intl/en/scholar/metrics.html#metrics"
  },
  h5Index: {
    description: `h-index of the papers published since ${H5_SINCE_YEAR} (the current year and the four before it), using each paper's all-time citation count: the largest h such that h of those papers have at least h citations.\n\nThis is not Google Scholar Metrics' h5-index, which counts the citations a journal's articles received in the last five years. The two measure different things and only coincide by chance.`,
    pros: "Captures the impact of recent work and is unaffected by older papers.",
    cons: "Recent papers have had little time to be cited, so it understates researchers whose best work is older. The window moves every January.",
    link: "https://en.wikipedia.org/wiki/H-index"
  },
  halfLife: {
    description: "How many of the most recent complete years account for half of all citations in the citation graph. Yearly citation counts are added up from the last complete year backwards until the running total reaches 50%; the current year is left out because it is still accumulating. A half-life of 3 means the last three complete years hold half of all citations.\n\nThis describes WHEN citations arrived, not how old the cited papers were.",
    pros: "Reveals whether a researcher's citations are recent or come mainly from older years. A short half-life signals current attention.",
    cons: "Says nothing about which papers are cited. Can be misleading for researchers with very few total citations or a single breakout paper.",
    link: "https://en.wikipedia.org/wiki/Citation_impact#Citation_half-life"
  },
  gini: {
    description: "Measures how evenly citations are distributed across all publications, on a 0–1 scale. 0 means every paper has equal citations; 1 means all citations come from a single paper.\n\nExample:\n• Gini ≈ 0.3 — citations are spread fairly evenly\n• Gini ≈ 0.7 — citations are concentrated in a few papers\n• Gini ≈ 0.9 — almost all citations come from one or two works",
    pros: "Complements h-index by revealing whether impact is broad or concentrated in a few 'hit' papers. Useful for understanding research portfolio balance.",
    cons: "Sensitive to publication count — researchers with few papers will naturally show higher concentration.",
    link: "https://en.wikipedia.org/wiki/Gini_coefficient"
  },
  ageNormalized: {
    description: "Total citations divided by the number of complete career years: from the first publication year through the last complete year (the current year is left out; minimum one year). The first year comes from the publication list, not from the citation graph, so it is the same for Google Scholar and OpenAlex profiles.\n\nExample: 5,000 citations, first publication 2005, now 2025 → 20 complete years → 250 citations per career year.",
    pros: "Enables fairer comparison between early-career and established researchers by accounting for career length. Shows sustained impact rate.",
    cons: "The first publication year is taken from the indexed record (early misattributed works are filtered as outliers), which may not match the actual career start. Doesn't account for career breaks.",
    link: "https://en.wikipedia.org/wiki/Citation_impact#Time-normalized_metrics"
  },
  pubsPerYear: {
    description: "Publications dated up to the last complete year, divided by the number of years from the first publication year through the last complete year (minimum one). The current year is left out of both because it is still accumulating. A record whose first publication is in the current year divides all of its works by one.\n\nExample: 24 publications dated 2018–2024 plus 2 in 2025 (in progress) → 24 / 7 = 3.4 per year.",
    pros: "Shows research productivity consistency and output level throughout career.",
    cons: "Doesn't reflect publication quality or account for varying career stage demands. Depends on how complete the indexed record is.",
    link: "https://en.wikipedia.org/wiki/Academic_publishing"
  },
  oaPercent: {
    description: "Percentage of publications that are freely accessible (gold, green, hybrid, or bronze open access) according to OpenAlex.",
    pros: "Indicates commitment to open science and research accessibility. Higher OA rates increase visibility and citation potential.",
    cons: "OpenAlex coverage may not be complete. Bronze OA (free to read but no open license) is included in the OA count.",
    link: "https://en.wikipedia.org/wiki/Open_access"
  },
  goldOa: {
    description: "Publications in fully open access journals where the publisher makes all articles freely available (e.g. PLOS ONE, Nature Communications).",
    pros: "Highest level of guaranteed permanent access. Articles are immediately and permanently free.",
    cons: "Often requires article processing charges (APCs) paid by the author or their institution.",
    link: "https://en.wikipedia.org/wiki/Open_access#Gold_OA"
  },
  greenOa: {
    description: "Publications deposited in a repository (institutional or preprint server like SSRN, arXiv) that may differ from the published version.",
    pros: "No cost to the author. Repositories provide long-term preservation and often broader discoverability.",
    cons: "May be a preprint or accepted manuscript rather than the final published version. Some embargo periods apply.",
    link: "https://en.wikipedia.org/wiki/Open_access#Green_OA"
  },
  hybridOa: {
    description: "Open access articles published in subscription journals, typically made OA through an APC or a transformative agreement.",
    pros: "Combines the prestige of established journals with open access. Increasingly supported by institutional agreements.",
    cons: "Can result in 'double dipping' where publishers charge both subscriptions and APCs.",
    link: "https://en.wikipedia.org/wiki/Hybrid_open-access_journal"
  },
  bronzeOa: {
    description: "Publications free to read on the publisher's website but without a formal open license. Access may be temporary.",
    pros: "Provides free readability without any cost to the author.",
    cons: "No guarantee of permanent access. Cannot be legally redistributed or archived. Publisher may revoke access.",
    link: "https://en.wikipedia.org/wiki/Open_access#Bronze_OA"
  },
  fwci: {
    description: "Field-Weighted Citation Impact — OpenAlex's per-paper FWCI, normalized by subfield, publication year, and publication type. Shown as the MEDIAN across the researcher's papers.\n\nA value of 1.0 means a typical paper is cited at the world average for its field. Values above 1.0 indicate above-average impact. The median is used because a single highly-cited paper can inflate a mean far beyond what is typical.",
    pros: "Directly comparable across disciplines — a 1.5 means the same thing in history as in medicine. Median is robust to one-hit outliers. Same concept as Scopus/SciVal's FWCI, but from open data.",
    cons: "Depends on OpenAlex field classification accuracy. May differ from Elsevier's proprietary FWCI calculation in Scopus/SciVal.",
    link: "https://en.wikipedia.org/wiki/Field-weighted_citation_impact"
  },
  topDecile: {
    description: "Share of the researcher's papers ranking in the top 10% most-cited works of their field, publication year, and publication type — the PP(top 10%) indicator used by the CWTS Leiden Ranking.\n\nBased on OpenAlex's citation-normalized percentiles. The world baseline is 10%: a value above that means the researcher places papers in their field's top decile more often than average.",
    pros: "Field-normalized and robust — unaffected by how extreme the top papers are, only by how many reach the top decile. A standard indicator in research evaluation (Leiden Ranking).",
    cons: "Insensitive to impact differences within the top 10%. Recent papers have had less time to accumulate citations, which can understate the share for early-career researchers.",
    link: "https://www.leidenranking.com/information/indicators"
  },
  rcr: {
    description: "Relative Citation Ratio — developed by NIH, measures how a paper's citation rate compares to the average for its field and age. An RCR of 1.0 means average; 2.0 means twice the expected citations.\n\nData sourced from NIH's iCite database. Only available for papers indexed in PubMed.",
    pros: "Rigorous field normalization using co-citation networks rather than journal categories. Peer-reviewed methodology. Free and transparent.",
    cons: "Only covers PubMed-indexed publications (primarily biomedical/health sciences). Not available for humanities, social sciences, or recent papers.",
    link: "https://icite.od.nih.gov/help"
  },
  meanIF: {
    description: "Mean Journal Impact — the average 2-year citation rate of the journals where this researcher publishes, based on OpenAlex source statistics.\n\nThis is analogous to the Journal Impact Factor but uses OpenAlex's open data rather than Clarivate's proprietary JCR.",
    pros: "Indicates the quality tier of journals the researcher targets. Higher values suggest publications in more impactful venues.",
    cons: "Journal-level metric applied to individual researchers. Publishing in high-IF journals doesn't guarantee individual paper impact.",
    link: "https://en.wikipedia.org/wiki/Impact_factor"
  },
  pindex: {
    description: "The p-index measures the average citation percentile rank of a researcher's papers relative to other papers published in the same journal in the same year. A score of 70 means the researcher's papers are, on average, in the 70th percentile within their journals.\n\nBased on: Pham, Wu & Wang (2024), 'Benchmarking Scholarship in Consumer Research: The p-Index of Thought Leadership,' Journal of Consumer Research, 51(1), 191–203.",
    pros: "Field-normalized and career-stage independent. Comparable across disciplines. Not inflated by publishing in high-citation fields. Resistant to manipulation.",
    cons: "Computed from OpenAlex data, which may differ from Web of Science. Coverage varies by discipline. Conference papers and book chapters may have fewer reference papers in the distribution.",
    link: "https://www.p-index.net/"
  },
  owpi: {
    description: "Ownership-Weighted P-Index — a variant of the p-index that gives more weight to publications where the researcher is a lead or sole author, using the Abbas (2011) positional weighting formula.\n\nFirst author gets more credit than middle authors. For a paper with k authors, the weight of the j-th author is: w = 2(k−j+1) / k(k+1).",
    pros: "Rewards intellectual leadership and first-authorship. Differentiates between leading research and contributing to large teams.",
    cons: "Assumes author order reflects contribution, which varies by field (e.g., alphabetical ordering in economics). May disadvantage researchers in large collaborative teams.",
    link: "https://www.p-index.net/"
  },
  weightedCitations: {
    description: "Sum of each article's citations multiplied by the researcher's authorship weight for that article, using the Abbas (2011) positional weighting formula.\n\nFor a paper with k authors, the weight of the j-th author is: w = 2(k−j+1) / k(k+1). A sole-authored paper with 100 citations contributes 100; a 4th-of-5 author paper with 100 citations contributes about 13 (w = 2(5−4+1) / (5×6) = 4/30 ≈ 0.133).",
    pros: "Accounts for authorship position when counting total citations. Rewards lead authorship and penalizes free-riding on large author lists.",
    cons: "Assumes author order reflects contribution level, which varies by field. Always lower than raw citation count.",
    link: "https://link.springer.com/article/10.1007/s11192-011-0389-7"
  },
  closedAccess: {
    description: "Publications behind a paywall, accessible only through subscriptions or individual purchase.",
    pros: "Traditional publishing model with established peer review processes.",
    cons: "Limits research accessibility and may reduce citation potential and societal impact.",
    link: "https://en.wikipedia.org/wiki/Paywall#Academic_publishing"
  }
};