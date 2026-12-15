import { describe, expect, it } from 'vitest';
import { BIO_MAX_LENGTH, sanitizeBio } from '../../../supabase/functions/claim-profile/bio';
import { OWNER_BIO_MAX_LENGTH } from '../constants';

describe('sanitizeBio (claim-profile)', () => {
  it('keeps the client and server limits in step', () => {
    expect(OWNER_BIO_MAX_LENGTH).toBe(BIO_MAX_LENGTH);
    expect(BIO_MAX_LENGTH).toBe(1000);
  });

  it('keeps line breaks and trims the ends', () => {
    expect(sanitizeBio('  Line one\r\nLine two\n\n\n\nLine three  ')).toEqual({ value: 'Line one\nLine two\n\nLine three' });
  });

  it('strips control characters and bidi overrides', () => {
    expect(sanitizeBio('Re\u0000search\u0007 in‮ finance\u0085')).toEqual({ value: 'Research in finance' });
    expect(sanitizeBio('Tab\tseparated')).toEqual({ value: 'Tab separated' });
  });

  it('keeps accented letters and ordinary punctuation', () => {
    const bio = 'Profesor en la Universidad; investiga economía & finanzas (Perú).';
    expect(sanitizeBio(bio)).toEqual({ value: bio });
  });

  it('maps empty or missing input to null (removes the bio)', () => {
    expect(sanitizeBio('')).toEqual({ value: null });
    expect(sanitizeBio('   \n ')).toEqual({ value: null });
    expect(sanitizeBio(undefined)).toEqual({ value: null });
    expect(sanitizeBio(null)).toEqual({ value: null });
  });

  it('enforces the length limit after cleaning', () => {
    expect(sanitizeBio('a'.repeat(1000))).toEqual({ value: 'a'.repeat(1000) });
    expect('error' in sanitizeBio('a'.repeat(1001))).toBe(true);
    // Control characters don't count toward the limit once stripped.
    expect(sanitizeBio('a'.repeat(1000) + '\u0000\u0000')).toEqual({ value: 'a'.repeat(1000) });
  });

  it('rejects non-text input', () => {
    expect('error' in sanitizeBio(42)).toBe(true);
    expect('error' in sanitizeBio({ bio: 'x' })).toBe(true);
  });
});
