import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabase', () => ({ supabase: {} }));

import { OWNER_FIELDS, selfNameKey as serverKey, validateOwnerValue } from '../../../../supabase/functions/claim-profile/fields';
import { selfNameKey as clientKey } from '..';

describe('self_name in claim-profile', () => {
  it('is an owner-editable field', () => {
    expect(OWNER_FIELDS).toContain('self_name');
  });

  it('accepts a byline and trims whitespace', () => {
    expect(validateOwnerValue('self_name', '  C   Bazán ')).toEqual({ value: 'C Bazán' });
  });

  it('rejects empty, letterless, overlong and markup values', () => {
    expect(validateOwnerValue('self_name', '')).toHaveProperty('error');
    expect(validateOwnerValue('self_name', '1234 ...')).toHaveProperty('error');
    expect(validateOwnerValue('self_name', 'A'.repeat(121))).toHaveProperty('error');
    expect(validateOwnerValue('self_name', '<b>C Bazán</b>')).toHaveProperty('error');
  });

  it('normalises names exactly like the client, so undo finds the stored row', () => {
    for (const n of ['C. Bazán', 'CE Bazán Navarro', "S O'Brien", 'Md Asikur (Chy)', '  Ana   Couto ']) {
      expect(serverKey(n)).toBe(clientKey(n));
    }
  });
});
