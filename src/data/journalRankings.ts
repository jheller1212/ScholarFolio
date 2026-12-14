// Journal rankings data with extended information.
//
// Provenance: every `jcr` value is a Clarivate Journal Impact Factor from the
// JCR 2021 edition (`jcrYear: 2021`), so the UI must label it "JIF 2021", not
// "IF". Nature, Science and PNAS carry a JIF only: neither the ABS Academic
// Journal Guide nor the ABDC list ranks them, so they have no ABS/ABDC grade.
import type { JournalRanking } from '../types/scholar';
import { normalizeVenueName } from '../utils/venue';

const JCR_YEAR = 2021;

/** Attach the JCR edition year to every entry that carries an impact factor. */
function withJcrYear(entries: Record<string, JournalRanking>): Record<string, JournalRanking> {
  const out: Record<string, JournalRanking> = {};
  for (const [name, r] of Object.entries(entries)) {
    out[name] = r.jcr ? { ...r, jcrYear: JCR_YEAR } : { ...r };
  }
  return out;
}

export const JOURNAL_RANKINGS: Record<string, JournalRanking> = withJcrYear({
  // FT50 Journals (Complete list)
  'academy of management journal': { sjr: 'Q1', jcr: '10.192', ft50: true, abs: '4*', abdc: 'A*' },
  'academy of management review': { sjr: 'Q1', jcr: '11.784', ft50: true, abs: '4*', abdc: 'A*' },
  'accounting organizations and society': { sjr: 'Q1', jcr: '3.947', ft50: true, abs: '4*', abdc: 'A*' },
  'administrative science quarterly': { sjr: 'Q1', jcr: '8.024', ft50: true, abs: '4*', abdc: 'A*' },
  'american economic review': { sjr: 'Q1', jcr: '7.145', ft50: true, abs: '4*', abdc: 'A*' },
  'contemporary accounting research': { sjr: 'Q1', jcr: '3.239', ft50: true, abs: '4', abdc: 'A*' },
  'econometrica': { sjr: 'Q1', jcr: '8.529', ft50: true, abs: '4*', abdc: 'A*' },
  'entrepreneurship theory and practice': { sjr: 'Q1', jcr: '10.075', ft50: true, abs: '4', abdc: 'A*' },
  'harvard business review': { sjr: 'Q1', jcr: '7.820', ft50: true, abs: '3', abdc: 'A' },
  'human relations': { sjr: 'Q1', jcr: '5.236', ft50: true, abs: '4', abdc: 'A*' },
  'human resource management': { sjr: 'Q1', jcr: '5.078', ft50: true, abs: '4', abdc: 'A*' },
  'information systems research': { sjr: 'Q1', jcr: '4.802', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of accounting and economics': { sjr: 'Q1', jcr: '4.936', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of accounting research': { sjr: 'Q1', jcr: '5.333', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of applied psychology': { sjr: 'Q1', jcr: '7.429', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of business ethics': { sjr: 'Q1', jcr: '6.973', ft50: true, abs: '3', abdc: 'A' },
  'journal of business venturing': { sjr: 'Q1', jcr: '10.214', ft50: true, abs: '4', abdc: 'A*' },
  'journal of consumer psychology': { sjr: 'Q1', jcr: '4.427', ft50: true, abs: '4', abdc: 'A*' },
  'journal of consumer research': { sjr: 'Q1', jcr: '5.000', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of finance': { sjr: 'Q1', jcr: '8.902', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of financial and quantitative analysis': { sjr: 'Q1', jcr: '4.147', ft50: true, abs: '4', abdc: 'A*' },
  'journal of financial economics': { sjr: 'Q1', jcr: '8.018', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of international business studies': { sjr: 'Q1', jcr: '9.158', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of management': { sjr: 'Q1', jcr: '11.791', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of management information systems': { sjr: 'Q1', jcr: '5.676', ft50: true, abs: '4', abdc: 'A*' },
  'journal of management studies': { sjr: 'Q1', jcr: '7.134', ft50: true, abs: '4', abdc: 'A*' },
  'journal of marketing': { sjr: 'Q1', jcr: '12.367', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of marketing research': { sjr: 'Q1', jcr: '5.921', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of operations management': { sjr: 'Q1', jcr: '8.892', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of political economy': { sjr: 'Q1', jcr: '8.302', ft50: true, abs: '4*', abdc: 'A*' },
  'journal of the academy of marketing science': { sjr: 'Q1', jcr: '11.421', ft50: true, abs: '4', abdc: 'A*' },
  'management science': { sjr: 'Q1', jcr: '4.883', ft50: true, abs: '4*', abdc: 'A*' },
  'manufacturing and service operations management': { sjr: 'Q1', jcr: '3.568', ft50: true, abs: '4', abdc: 'A*' },
  'marketing science': { sjr: 'Q1', jcr: '3.605', ft50: true, abs: '4*', abdc: 'A*' },
  'mis quarterly': { sjr: 'Q1', jcr: '5.921', ft50: true, abs: '4*', abdc: 'A*' },
  'operations research': { sjr: 'Q1', jcr: '3.494', ft50: true, abs: '4*', abdc: 'A*' },
  'organization science': { sjr: 'Q1', jcr: '4.683', ft50: true, abs: '4', abdc: 'A*' },
  'organization studies': { sjr: 'Q1', jcr: '5.712', ft50: true, abs: '4', abdc: 'A*' },
  'organizational behavior and human decision processes': { sjr: 'Q1', jcr: '4.853', ft50: true, abs: '4', abdc: 'A*' },
  'production and operations management': { sjr: 'Q1', jcr: '4.965', ft50: true, abs: '4', abdc: 'A*' },
  'quarterly journal of economics': { sjr: 'Q1', jcr: '11.375', ft50: true, abs: '4*', abdc: 'A*' },
  'research policy': { sjr: 'Q1', jcr: '8.995', ft50: true, abs: '4', abdc: 'A*' },
  'review of accounting studies': { sjr: 'Q1', jcr: '3.682', ft50: true, abs: '4', abdc: 'A*' },
  'review of economic studies': { sjr: 'Q1', jcr: '6.673', ft50: true, abs: '4*', abdc: 'A*' },
  'review of finance': { sjr: 'Q1', jcr: '3.494', ft50: true, abs: '4', abdc: 'A*' },
  'review of financial studies': { sjr: 'Q1', jcr: '7.256', ft50: true, abs: '4*', abdc: 'A*' },
  'sloan management review': { sjr: 'Q1', jcr: '7.548', ft50: true, abs: '3', abdc: 'A' },
  'strategic entrepreneurship journal': { sjr: 'Q1', jcr: '6.200', ft50: true, abs: '4', abdc: 'A*' },
  'strategic management journal': { sjr: 'Q1', jcr: '7.841', ft50: true, abs: '4*', abdc: 'A*' },
  'the accounting review': { sjr: 'Q1', jcr: '4.562', ft50: true, abs: '4*', abdc: 'A*' },

  // Non-FT50 Journals. Nature, Science and PNAS: JIF only — not in ABS or ABDC.
  'proceedings of the national academy of sciences': { sjr: 'Q1', jcr: '11.205' },
  'nature': { sjr: 'Q1', jcr: '49.962' },
  'science': { sjr: 'Q1', jcr: '41.845' },
  'psychological science': { sjr: 'Q1', jcr: '6.585', abs: '4', abdc: 'A*' },
  'journal of experimental psychology': { sjr: 'Q1', jcr: '4.670', abs: '4', abdc: 'A*' },
  'psychological review': { sjr: 'Q1', jcr: '8.216', abs: '4*', abdc: 'A*' },
  'psychology and marketing': { sjr: 'Q1', jcr: '2.939', abs: '3', abdc: 'A' },
  'journal of business research': { sjr: 'Q1', jcr: '7.550', abs: '3', abdc: 'A' },
  'journal of retailing': { sjr: 'Q1', jcr: '7.590', abs: '4', abdc: 'A*' },
  'journal of service research': { sjr: 'Q1', jcr: '6.842', abs: '4', abdc: 'A*' },
  'journal of interactive marketing': { sjr: 'Q1', jcr: '4.719', abs: '3', abdc: 'A' },
  'journal of research in interactive marketing': { sjr: 'Q1', jcr: '3.417', abs: '2', abdc: 'A' },
  'journal of advertising': { sjr: 'Q1', jcr: '5.566', abs: '3', abdc: 'A*' },
  'computers in human behavior': { sjr: 'Q1', jcr: '7.959', abs: '3', abdc: 'A' },
  'international journal of physical distribution and logistics management': { sjr: 'Q1', jcr: '9.592', abs: '2', abdc: 'A' },
  'journal of wine research': { sjr: 'Q2', jcr: '1.426', abs: '2', abdc: 'B' },
  'international journal of information management': { sjr: 'Q1', jcr: '14.098', abs: '2', abdc: 'A' },
  'journal of service management': { sjr: 'Q1', jcr: '8.897', abs: '2', abdc: 'A' },
  'business horizons': { sjr: 'Q1', jcr: '7.430', abs: '2', abdc: 'B' },
  'journal of social marketing': { sjr: 'Q2', jcr: '3.207', abs: '2', abdc: 'B' },
  'australasian marketing journal': { sjr: 'Q2', jcr: '2.104', abs: '2', abdc: 'B' },
  'journal of retailing and consumer services': { sjr: 'Q1', jcr: '7.135', abs: '2', abdc: 'A' },
  'frontiers in sports and active living': { sjr: 'Q2', jcr: '2.231', abdc: 'C' },
  'advances in consumer research': { sjr: 'Q2', abs: '2', abdc: 'B' }
});

// PNAS is the one journal whose name the venue normaliser destroys
// (`proceedings…` is treated as a conference tail), so it is keyed by hand.
const PNAS_KEY = 'pnas';
const PNAS_PATTERN = /^\s*(?:pnas|proc(?:eedings|\.)?\s+(?:of\s+)?(?:the\s+)?nat(?:ional|l\.?)\s+acad(?:emy|\.?)\s+(?:of\s+)?sci(?:ences|\.?)\b.*)\s*$/i;

/**
 * The key a venue string is looked up under. Uses the SAME normaliser as the
 * narrative's venue counter so a journal that is counted is also found
 * ("The Accounting Review" loses its article in both places), with PNAS
 * special-cased because the normaliser strips "proceedings…".
 */
export function journalLookupKey(venue: string): string {
  if (!venue) return '';
  const stripped = venue.replace(/,.*$/, '');
  if (PNAS_PATTERN.test(stripped)) return PNAS_KEY;
  return normalizeVenueName(venue);
}

// Data keys normalised with the same function as incoming venues.
const RANKINGS_BY_KEY = new Map<string, JournalRanking>();
for (const [name, ranking] of Object.entries(JOURNAL_RANKINGS)) {
  const key = journalLookupKey(name);
  if (key && !RANKINGS_BY_KEY.has(key)) RANKINGS_BY_KEY.set(key, ranking);
}

/** Minimum share of tokens two same-length names must share to be the same journal. */
const TOKEN_MATCH_RATIO = 0.9;

/**
 * Find the ranking for a venue. Matches only when the normalised venue is the
 * journal name exactly (known ISO-4 abbreviations expand inside the
 * normaliser, so "J Mark Res" still resolves), or when both have the same
 * number of tokens and at least 90% of them coincide (a reordering or a
 * single differing token in a long name). There is deliberately NO substring
 * or word-subset matching: it tagged "International Journal of Research in
 * Marketing" as Journal of Marketing Research and "Journal of Applied Social
 * Psychology" as Journal of Applied Psychology.
 */
export function findJournalRanking(venue: string): JournalRanking | undefined {
  const key = journalLookupKey(venue);
  if (!key || key.length < 3) return undefined;

  const exact = RANKINGS_BY_KEY.get(key);
  if (exact) return exact;

  const venueTokens = key.split(' ').filter(Boolean);
  if (venueTokens.length === 0) return undefined;
  const venueSet = new Set(venueTokens);

  for (const [journalKey, ranking] of RANKINGS_BY_KEY) {
    const journalTokens = journalKey.split(' ').filter(Boolean);
    if (journalTokens.length !== venueTokens.length) continue;
    const journalSet = new Set(journalTokens);
    if (journalSet.size !== venueSet.size) continue;
    let shared = 0;
    for (const t of venueSet) if (journalSet.has(t)) shared++;
    if (shared / venueSet.size >= TOKEN_MATCH_RATIO) return ranking;
  }

  return undefined;
}
