/**
 * jsPDF's built-in fonts (Helvetica etc.) only carry the WinAnsi (cp1252)
 * character set. Anything outside it — Polish ł, Turkish ı, Vietnamese tone
 * marks, Cyrillic, CJK — renders as garbage boxes or shifts the whole line.
 * Embedding a Unicode TTF would add several hundred kB to the bundle, so the
 * export instead folds text into cp1252 as faithfully as it can and tells the
 * reader when something had to change.
 */

// cp1252 code points above 0x7F that are not in Latin-1 (0x80–0x9F block).
const CP1252_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

// Letters that NFD decomposition cannot reduce to a cp1252 base letter.
const FALLBACKS: Record<string, string> = {
  'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ħ': 'h', 'Ħ': 'H', 'ı': 'i', 'ŧ': 't', 'Ŧ': 'T',
  'ŋ': 'n', 'Ŋ': 'N', 'ĸ': 'k', 'ẞ': 'SS', 'ſ': 's', 'Ǆ': 'DZ', 'ǆ': 'dz', 'Ĳ': 'IJ', 'ĳ': 'ij',
  'ƒ': 'f', 'ʼ': "'", '′': "'", '″': '"', '‟': '"', '‐': '-', '‑': '-', '‒': '-', '−': '-',
  '∙': '·', '・': '·', ' ': ' ', ' ': ' ', '​': '', '‌': '', '‍': '', '﻿': '',
};

function inWinAnsi(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0;
  if (code < 0x80) return true;
  if (code >= 0xa0 && code <= 0xff) return true;
  return CP1252_EXTRA.has(ch);
}

export interface WinAnsiText {
  text: string;
  /** True when at least one character was simplified (diacritic dropped) or replaced. */
  replaced: boolean;
}

/**
 * Fold a string into the WinAnsi character set. Characters are kept when the
 * font has them; otherwise their diacritics are dropped (Ščepanović →
 * Scepanovic), known look-alikes are substituted (Łukasz → Lukasz), and
 * anything else — non-Latin scripts in particular — becomes "?". `replaced`
 * reports whether the output differs from the input so the PDF can say so.
 */
export function toWinAnsi(input: string): WinAnsiText {
  let out = '';
  let replaced = false;
  for (const ch of input ?? '') {
    if (inWinAnsi(ch)) { out += ch; continue; }

    const fallback = FALLBACKS[ch];
    if (fallback !== undefined) { out += fallback; replaced = true; continue; }

    // Strip combining marks; keep the result only if every remaining character fits.
    const bare = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (bare && [...bare].every(c => inWinAnsi(c) || FALLBACKS[c] !== undefined)) {
      out += [...bare].map(c => (inWinAnsi(c) ? c : FALLBACKS[c])).join('');
      replaced = true;
      continue;
    }

    // Combining marks on their own carry nothing once the base is handled.
    if (/[̀-ͯ]/.test(ch)) { replaced = true; continue; }

    out += '?';
    replaced = true;
  }
  return { text: out, replaced };
}
